"""Local database. A write and its immutable history record share a transaction."""

import json
import secrets
import sqlite3
import stat
import threading
from contextlib import contextmanager
from pathlib import Path

from . import settings
from .insights import learn
from .model import DEFAULT, clean, digest, mapping, number, profile, require, stamp

HOME = Path(__file__).resolve().parent.parent / ".local"
SCHEMA = """
CREATE TABLE IF NOT EXISTS meta(key TEXT PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS leads(id TEXT PRIMARY KEY, fingerprint TEXT UNIQUE NOT NULL, doc TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS history(id TEXT NOT NULL REFERENCES leads(id), v INTEGER NOT NULL, at TEXT NOT NULL, action TEXT NOT NULL, doc TEXT NOT NULL, PRIMARY KEY(id,v));
CREATE TABLE IF NOT EXISTS pulls(id INTEGER PRIMARY KEY, at TEXT NOT NULL, source TEXT NOT NULL, detail TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS discoveries(
    seq INTEGER PRIMARY KEY, project TEXT NOT NULL REFERENCES leads(id),
    first_hit INTEGER NOT NULL CHECK(first_hit IN (0,1)),
    at TEXT NOT NULL, batch TEXT NOT NULL, channel TEXT NOT NULL, evidence TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS discovery_first ON discoveries(project) WHERE first_hit=1;
CREATE INDEX IF NOT EXISTS discovery_trace ON discoveries(project, first_hit, seq);
"""


# Stable since 0.1.0. A matching filename alone does not identify a workbench.
_BASE_COLUMNS = {
    "meta": ("key", "json"),
    "leads": ("id", "fingerprint", "doc"),
    "history": ("id", "v", "at", "action", "doc"),
    "pulls": ("id", "at", "source", "detail"),
}


def initialize(con):
    if con.execute("SELECT 1 FROM sqlite_master LIMIT 1").fetchone():
        for table, expected in _BASE_COLUMNS.items():
            columns = tuple(row[1] for row in con.execute(f"PRAGMA table_info({table})"))
            require(
                columns == expected,
                "已有文件的表结构与 SoloRadar 不符，未升级。请核对个人数据目录。",
            )
    # executescript commits a pending transaction first. Run the fixed DDL
    # individually so the schema check and additive migration stay atomic.
    for statement in SCHEMA.split(";"):
        if statement.strip():
            con.execute(statement)


class Conflict(ValueError):
    pass


def check_version(current, version):
    if type(version) != int or version != current:
        raise Conflict("另一页面已修改。草稿仍保留，请对照最新版后提交。")


def dump(v):
    return json.dumps(v, ensure_ascii=False, allow_nan=False, separators=(",", ":"))


class Store:
    def __init__(self, path=HOME, demo=False):
        home = Path(path)
        home.mkdir(mode=0o700, parents=True, exist_ok=True)
        self.file = home / ("demo.sqlite3" if demo else "solo.sqlite3")
        try:
            info = self.file.lstat()
        except FileNotFoundError:
            pass
        else:
            require(
                stat.S_ISREG(info.st_mode) and info.st_nlink == 1,
                "数据库文件应为独立普通文件，请改用数据目录或独立备份。",
            )
        self.demo = demo
        self.secrets = {}
        self.index = None
        self.index_lock = threading.Lock()
        with self.session(True) as db:
            initialize(db.con)
        self.file.chmod(0o600)

    @contextmanager
    def session(self, write=False):
        con = sqlite3.connect(self.file, timeout=6)
        tx = Tx(con, self)
        try:
            con.execute("PRAGMA foreign_keys=ON")
            con.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield tx
            con.commit()
        except BaseException:
            con.rollback()
            for undo in reversed(tx.on_rollback):
                undo()
            raise
        else:
            for finish in tx.on_commit:
                finish()
        finally:
            con.close()


class Tx:
    def __init__(self, con, store=None):
        self.con = con
        self.store = store
        self.on_commit = []
        self.on_rollback = []

    def meta(self, key, default=None):
        r = self.con.execute("select json from meta where key=?", (key,)).fetchone()
        return json.loads(r[0]) if r else default

    def put(self, key, value):
        self.con.execute(
            "insert into meta values(?,?) on conflict(key) do update set json=excluded.json",
            (key, dump(value)),
        )

    def configure(self, x):
        old = self.meta("profile", DEFAULT)
        check_version(old["v"], mapping(x).get("v"))
        result = dict(profile(x, settings.catalog(settings.read(self))), v=old["v"] + 1)
        self.put("profile", result)
        return result

    def track(self, x):
        source = clean(x.get("source"), 45, True)
        before = self.meta("extra", {})
        check_version(self.meta("ev", 0), x.get("v"))
        require(any(item["source"] == source for item in self.all()), "请选择已有渠道")
        self.put("extra", dict(before, **{source: number(x.get("hours"), 0, 100000)}))
        self.put("ev", x["v"] + 1)

    def rotate(self):
        token = secrets.token_urlsafe(32)
        self.put("clip", digest(token))
        return token

    def token(self, value):
        return bool(value) and secrets.compare_digest(digest(value), self.meta("clip", ""))

    def all(self):
        return [
            json.loads(d)
            for (d,) in self.con.execute("select doc from leads order by rowid desc")
        ]

    def latest(self, limit):
        return [
            json.loads(doc)
            for (doc,) in self.con.execute(
                "select doc from leads order by rowid desc limit ?", (limit,)
            )
        ]

    def paid(self):
        # Canonical JSON keys are unescaped. No JSON1 extension required.
        return [
            row
            for (doc,) in self.con.execute(
                """SELECT doc FROM leads WHERE instr(doc, '"paid"') > 0"""
            )
            if (row := json.loads(doc)).get("paid")
        ]

    def context(self):
        return dict(
            self.meta("profile", DEFAULT), _services=settings.catalog(settings.read(self))
        ), learn(self.paid())

    def one(self, key):
        require(isinstance(key, str), "项目编号无效")
        obj = self.con.execute("select doc from leads where id=?", (key,)).fetchone()
        require(obj, "未找到项目")
        return json.loads(obj[0])

    def history(self, key):
        self.one(key)
        return [
            dict(at=at, action=action, row=json.loads(doc))
            for at, action, doc in self.con.execute(
                "select at,action,doc from history where id=? order by v desc", (key,)
            )
        ]

    def add(self, row, fingerprint):
        found = self.con.execute(
            "select id from leads where fingerprint=?", (fingerprint,)
        ).fetchone()
        if found:
            return self.one(found[0]), False
        self.con.execute("insert into leads values(?,?,?)", (row["id"], fingerprint, "{}"))
        return self.save(row, "录入"), True

    def save(self, row, action):
        row["v"] += 1
        row["updated"] = stamp()
        doc = dump(row)
        self.con.execute("update leads set doc=? where id=?", (doc, row["id"]))
        self.con.execute(
            "insert into history values(?,?,?,?,?)",
            (row["id"], row["v"], row["updated"], action, doc),
        )
        return row

    def record(self, source, detail):
        self.con.execute(
            "insert into pulls(at,source,detail) values(?,?,?)",
            (stamp(), source, dump(detail)),
        )

    def pulls(self):
        return [
            dict(at=t, source=s, **json.loads(d))
            for t, s, d in self.con.execute(
                "select at,source,detail from pulls order by id desc limit 30"
            )
        ]
