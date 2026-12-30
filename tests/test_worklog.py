"""Synthetic contracts only. Freeze the clock for timer assertions."""

import tempfile
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from soloradar import projects, worklog
from soloradar.httpd import dispatch
from soloradar.model import DEFAULT, now
from soloradar.store import Conflict, Store
from tests.test_pricing import CONFIG, FACTS, QUOTE


class Worklog(unittest.TestCase):
    def setUp(self):
        home = tempfile.TemporaryDirectory()
        self.addCleanup(home.cleanup)
        self.store = Store(home.name)
        with self.store.session(True) as tx:
            tx.configure(dict(CONFIG, v=0))
        self.day = now().date().isoformat()

    def apply(self, r, op, **payload):
        with self.store.session(True) as tx:
            return projects.change(tx, dict(op=op, id=r["id"], v=r["v"], **payload))

    def work(self, r, action, **payload):
        return self.apply(r, "work", action=action, **payload)

    def open(self, title="对账单"):
        with self.store.session(True) as tx:
            return projects.add(tx, dict(text="需要Excel合并" + title + "，预算1800元"))[0]

    def won(self, title="对账单", **overrides):
        row = self.open(title)
        row = self.apply(row, "facts", facts=FACTS)
        row = self.apply(row, "plan", plan=dict(QUOTE, **overrides))
        row = self.apply(row, "quoted")
        return self.apply(row, "won", amount=1800, quote=1, reason="合成确认")

    def settle(self, r):
        return self.apply(
            r, "settled", **dict(QUOTE, amount=1800, on=self.day, reason="回款凭据")
        )

    def test_shortcuts_edit_undo_and_history(self):
        r = self.won()
        for kind in worklog.KINDS:
            for minutes in (15, 30, 60):
                r = self.work(r, "add", seconds=minutes * 60, workKind=kind)
        view = worklog.summary(r, DEFAULT)
        self.assertEqual(view["seconds"], 7 * 3600)
        self.assertEqual(set(view["settlement"].values()), {1.75})
        self.assertEqual(view["plannedSeconds"], 6 * 3600)
        self.assertEqual(view["current"], dict(hourly=225.71, meets=True))
        self.assertEqual(view["plusOne"], dict(hourly=197.5, meets=False))
        first = r["worklog"][0]["workId"]
        yesterday = (now().date() - timedelta(days=1)).isoformat()
        amended = self.work(
            r,
            "edit",
            workId=first,
            workKind="meeting",
            workDate=yesterday,
            seconds=99,
            note="合成 13812345678",
        )
        self.assertEqual(amended["worklog"][0]["note"], "合成 [已隐藏]")
        self.assertEqual(amended["worklog"][0]["workDate"], yesterday)
        view = worklog.summary(amended, DEFAULT)
        self.assertEqual(view["actual"]["meeting"], 6399)
        self.assertEqual(view["settlement"]["meeting"], 1.78)
        removed = self.work(amended, "undo", workId=first)
        self.assertEqual(len(removed["worklog"]), 11)
        self.assertEqual(removed["quotes"], r["quotes"])
        with self.assertRaises(ValueError):
            self.work(removed, "undo", workId=first)
        with self.store.session() as tx:
            self.assertEqual(tx.history(r["id"])[2]["row"], r)
            self.assertEqual(projects.dashboard(tx)["stats"]["total"]["settled"], 0)

    def test_invalid_inputs_and_stale_write(self):
        row = self.open()
        self.assertIsNone(worklog.summary(row, DEFAULT))
        with self.assertRaises(ValueError):
            self.work(row, "start", workKind="production")
        row = self.apply(
            row, "won", amount=1700, quote=0, direct="线下确定金额", reason="合成回执"
        )
        future = (now().date() + timedelta(days=1)).isoformat()
        for bad in [dict(seconds=n) for n in (0, -1, 1.1, False, 36_000_001)] + [
            {"workDate": future},
            {"workDate": "2023-02-29"},
            {"workDate": "20250102"},
            {"workKind": "fee"},
            {"workKind": []},
            {"action": []},
        ]:
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                self.work(row, **dict(dict(action="add", workKind="meeting", seconds=360), **bad))
        r = self.work(row, "add", workKind="acquisition", seconds=120)
        with self.assertRaises(Conflict):
            self.work(row, "add", workKind="acquisition", seconds=120)
        view = worklog.summary(r, DEFAULT)
        for k in ("planned", "cost", "fee", "net", "current", "plusOne"):
            self.assertIsNone(view[k])
        self.assertEqual(view["settlement"]["production"], 0)
        self.assertEqual(view["settlement"]["acquisition"], 0.03)

    def test_timer_reopen_pause_resume_and_settle(self):
        r = self.won()
        base = now().replace(hour=23, minute=59, second=10)
        with patch("soloradar.worklog.now") as clock:
            clock.return_value = base
            r = self.work(r, "start", workKind="production")
            with self.assertRaises(ValueError):
                self.work(r, "start", workKind="meeting")
            self.store = Store(self.store.file.parent)
            with self.store.session() as tx:
                self.assertEqual(tx.one(r["id"]), r)
            clock.return_value = base + timedelta(seconds=25)
            self.assertEqual(worklog.summary(r, DEFAULT)["seconds"], 25)
            with self.assertRaisesRegex(ValueError, "计时"):
                self.settle(r)
            r = self.work(r, "pause")
            with self.assertRaisesRegex(ValueError, "计时"):
                self.settle(r)
            clock.return_value = base + timedelta(hours=3)
            self.assertEqual(worklog.summary(r, DEFAULT)["seconds"], 25)
            r = self.work(r, "resume")
            clock.return_value += timedelta(seconds=14)
            r = self.work(r, "stop")
            self.assertEqual(r["worklog"][0]["seconds"], 39)
            self.assertEqual(r["worklog"][0]["workDate"], base.date().isoformat())
            self.assertNotIn("workTimer", r)
            with self.assertRaises(ValueError):
                self.work(r, "stop")
            self.assertEqual(worklog.summary(r, DEFAULT)["settlement"]["production"], 0.01)
            r = self.settle(r)
            self.assertEqual(r["paid"]["production"], 4)
            self.assertEqual(worklog.summary(r, DEFAULT)["seconds"], 39)
            with self.assertRaisesRegex(ValueError, "未结算"):
                self.work(r, "undo", workId=r["worklog"][0]["workId"])

    def test_short_timer_crossing_wall_second_never_counts_a_second(self):
        row = self.won()
        start = now().replace(hour=8, minute=0, second=0, microsecond=970_000)
        # Mock datetime itself to exercise the worklog clock, not only _elapsed().
        with patch("soloradar.worklog.datetime", wraps=datetime) as clock:
            clock.now.return_value = start
            row = self.work(row, "start", workKind="meeting")
            self.assertEqual(row["workTimer"]["started"], start.isoformat())
            clock.now.return_value = start + timedelta(milliseconds=95)
            view = worklog.summary(row, DEFAULT)
            self.assertEqual(view["elapsed"], 0)
            self.assertEqual(view["tickOffsetMicros"], 30_000)
            row = self.work(row, "stop")
            self.assertEqual(row["worklog"], [])
            self.assertNotIn("workTimer", row)
        with self.store.session() as tx:
            self.assertIn("不足 1 秒", tx.history(row["id"])[0]["action"])
            self.assertIsNone(tx.meta(worklog.ACTIVE))

    def test_pause_carries_fractions_across_reopen_and_excludes_idle_time(self):
        row = self.won()
        base = now().replace(microsecond=970_000)
        with patch("soloradar.worklog.now", return_value=base) as clock:
            row = self.work(row, "start", workKind="meeting")
            clock.return_value += timedelta(microseconds=95_000)
            row = self.work(row, "pause")
            self.store = Store(self.store.file.parent)
            with self.store.session() as tx:
                row = tx.one(row["id"])
            self.assertEqual(row["workTimer"]["micros"], 95_000)
            clock.return_value += timedelta(hours=3)
            self.assertEqual(worklog.summary(row, DEFAULT)["seconds"], 0)
            row = self.work(row, "resume")
            clock.return_value -= timedelta(microseconds=1)
            self.assertTrue(worklog.summary(row, DEFAULT)["clockSkew"])
            with self.assertRaisesRegex(ValueError, "时间已回退"):
                self.work(row, "pause")
            clock.return_value += timedelta(microseconds=905_000)
            self.assertEqual(worklog.summary(row, DEFAULT)["elapsed"], 0)
            clock.return_value += timedelta(microseconds=1)
            self.assertEqual(worklog.summary(row, DEFAULT)["elapsed"], 1)
            row = self.work(row, "pause")
            self.assertEqual(row["workTimer"]["micros"], 0)
            row = self.work(row, "resume")
            clock.return_value += timedelta(microseconds=999_999)
            self.assertEqual(self.work(row, "stop")["worklog"][0]["seconds"], 1)

    def test_legacy_timer_no_microseconds(self):
        row = self.won()
        base = now()
        with patch("soloradar.worklog.now", return_value=base) as clock:
            row = self.work(row, "start", workKind="production")
            self.assertNotIn("micros", row["workTimer"])
            self.assertEqual(row["workTimer"]["started"], base.isoformat())
            clock.return_value += timedelta(days=1, seconds=2, microseconds=999_999)
            self.assertEqual(self.work(row, "stop")["worklog"][0]["seconds"], 86_402)
            self.assertEqual(
                worklog._elapsed(dict(started=None, seconds=11), base), (11, 0, False)
            )

    def test_no_simultaneous_timers_and_recovery(self):
        a, b = self.won(), self.won("合成第二单")
        a = self.work(a, "start", workKind="meeting")
        with self.assertRaisesRegex(ValueError, "请先暂停"):
            self.work(b, "start", workKind="production")
        a = self.work(a, "pause")
        b = self.work(b, "start", workKind="production")
        with self.assertRaises(ValueError):
            self.work(a, "resume")
        self.work(a, "cancel")
        with patch("soloradar.worklog.now", return_value=now() - timedelta(days=1)):
            self.assertTrue(worklog.summary(b, DEFAULT)["clockSkew"])
            with self.assertRaisesRegex(ValueError, "时间已回退"):
                self.work(b, "stop")
            self.work(b, "cancel")
        with self.store.session() as tx:
            self.assertIsNone(tx.meta(worklog.ACTIVE))

    def test_quote_snapshot_target_and_extras_only_once(self):
        r = self.won()
        r.update(
            extras=[dict(amount=300, cost=30, hours=1.25), dict(amount=100, cost=15, hours=0.5)]
        )
        r["sale"]["amount"] = 2200
        r["quotes"].append(dict(plan=dict(QUOTE, production=88, fee=20, cost=99, target=900)))
        r["plan"] = dict(QUOTE, fee=30, cost=80)
        v = worklog.summary(r, dict(DEFAULT, target=400))
        self.assertEqual((v["target"], v["fee"], v["cost"], v["net"]), (200, 10, 85, 1895))
        self.assertEqual(v["plannedSeconds"], 7.75 * 3600)
        self.assertEqual(v["settlement"]["production"], 0)
        self.assertIsNone(v["current"])

    def test_sub_cent_comparison_and_short_intervals(self):
        r = self.won(cost=20.01)
        r = self.work(r, "add", workKind="production", seconds=8 * 3600)
        view = worklog.summary(r, DEFAULT)
        self.assertEqual(view["current"], dict(hourly=200, meets=False))
        self.assertEqual(view["netMicros"], "1599990000")
        for _ in range(3):
            r = self.work(r, "add", workKind="meeting", seconds=6)
        self.assertEqual(worklog.summary(r, DEFAULT)["settlement"]["meeting"], 0.01)
        with patch("soloradar.worklog.now", return_value=now()):
            r = self.work(r, "start", workKind="meeting")
            end = self.work(r, "stop")
            self.assertEqual(end["worklog"], r["worklog"])

    def test_confirmed_amendment_and_actual_time_once(self):
        r = self.won()
        r = self.apply(
            r,
            "amend",
            hours=1.5,
            cost=25.5,
            amount=600,
            confirmed=True,
            scope="合成新增月度汇总页",
            reason="已确认新增一页",
        )
        r = self.work(r, "add", seconds=9 * 3600, workKind="production")
        with self.store.session() as tx:
            item = projects.dashboard(tx)["items"][0]
            view = item["workSummary"]
            self.assertNotIn("workSummary", tx.one(r["id"]))
            self.assertEqual(
                (item["sale"]["amount"], view["cost"], view["plannedSeconds"]),
                (2400, 65.5, 27000),
            )
            self.assertEqual(view["current"], dict(hourly=232.72, meets=True))
            self.assertEqual(view["plusOne"], dict(hourly=209.45, meets=True))
            self.assertEqual(item["quotes"][0]["plan"]["price"], 1800)

    def test_replay_receipt_does_not_duplicate(self):
        r = self.won()
        args = (
            self.store,
            "/api/change",
            dict(op="work", id=r["id"], v=r["v"], action="add", seconds=1800, workKind="meeting"),
            "a" * 32,
        )
        dispatch(*args)
        with self.assertRaisesRegex(ValueError, "操作已登记"):
            dispatch(*args)
        with self.store.session() as tx:
            self.assertEqual(len(tx.one(r["id"])["worklog"]), 1)
