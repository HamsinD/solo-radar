"""Secret values never enter SQLite or browser storage. No subprocess arguments."""

import ctypes as c
import os
import re
import secrets
import sys

from .model import digest, require

KEYCHAIN = sys.platform == "darwin"
ERROR = "系统凭据库不可用或访问未获允许，请检查权限，或选择环境变量与仅本次运行"
SERVICE = "SoloRadar.local.model"


def native(action, account, value=""):
    """A single generic-password entry in the current user's macOS Keychain."""
    require(KEYCHAIN, ERROR)
    ptr = c.c_void_p
    cf = c.CDLL("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation")
    sec = c.CDLL("/System/Library/Frameworks/Security.framework/Security")

    def fn(lib, name, result, *types):
        method = getattr(lib, name)
        method.restype = result
        method.argtypes = types
        return method

    release = fn(cf, "CFRelease", None, ptr)
    text = fn(cf, "CFStringCreateWithCString", ptr, ptr, c.c_char_p, c.c_uint32)
    data = fn(cf, "CFDataCreate", ptr, ptr, c.c_char_p, c.c_long)
    length = fn(cf, "CFDataGetLength", c.c_long, ptr)
    addr = fn(cf, "CFDataGetBytePtr", ptr, ptr)
    dictionary = fn(cf, "CFDictionaryCreate", ptr, ptr, ptr, ptr, c.c_long, ptr, ptr)

    def constant(name):
        return ptr.in_dll(sec, "kSec" + name).value

    def callbacks(kind):
        return c.addressof(c.c_byte.in_dll(cf, "kCFTypeDictionary" + kind + "CallBacks"))

    created = []

    def own(item):
        require(item, ERROR)
        created.append(item)
        return item

    def label(s):
        return own(text(None, s.encode(), 0x08000100))

    try:
        items = {
            "Class": constant("ClassGenericPassword"),
            "AttrService": label(SERVICE),
            "AttrAccount": label(account),
        }
        if action == "get":
            items["ReturnData"] = ptr.in_dll(cf, "kCFBooleanTrue").value
            items["MatchLimit"] = constant("MatchLimitOne")
        elif action == "add":
            raw = value.encode()
            items["ValueData"] = own(data(None, raw, len(raw)))
        keys = (ptr * len(items))(*(constant(k) for k in items))
        vals = (ptr * len(items))(*items.values())
        query = own(
            dictionary(None, keys, vals, len(items), callbacks("Key"), callbacks("Value"))
        )
        if action == "get":
            out = ptr()
            status = fn(sec, "SecItemCopyMatching", c.c_int32, ptr, ptr)(query, c.byref(out))
            if status == -25300:
                return ""
            require(not status and out.value, ERROR)
            own(out.value)
            return c.string_at(addr(out), length(out)).decode("ascii")
        if action == "delete":
            status = fn(sec, "SecItemDelete", c.c_int32, ptr)(query)
            require(status in (0, -25300), ERROR)
        else:
            require(
                action == "add" and fn(sec, "SecItemAdd", c.c_int32, ptr, ptr)(query, None) == 0,
                ERROR,
            )
    finally:
        for obj in reversed(created):
            release(obj)


def keychain(*args):
    try:
        return native(*args)
    except Exception:
        raise ValueError(ERROR) from None


def valid(secret):
    require(
        isinstance(secret, str) and re.fullmatch(r"[!-~]{6,512}", secret),
        "请检查密钥格式，不含空格、换行或前缀",
    )
    return secret


def environ_name(config):
    return "SOLORADAR_" + config["provider"].upper() + "_KEY"


def scoped(store, config):
    # A copied DB, changed endpoint, environment or provider must not inherit
    # a saved Keychain credential just because a record has a reference.
    require(re.fullmatch("[0-9a-f]{32}", config.get("ref", "")), "凭据引用失效，请重新配置")
    return digest(
        str(store.file.resolve())
        + "\n"
        + config["provider"]
        + "\n"
        + config["base"]
        + "\n"
        + config["ref"]
    )


def state(store, config):
    mode = config["storage"]
    if mode == "env":
        return bool(os.environ.get(environ_name(config), "").strip()) and (
            config["provider"] != "custom"
            or os.environ.get("SOLORADAR_CUSTOM_BASE", "").rstrip("/") == config["base"]
        )
    if mode == "session":
        return bool(config.get("ref") and scoped(store, config) in store.secrets)
    if mode == "keychain":
        return bool(KEYCHAIN and config.get("ref"))
    return mode == "none" and config["provider"] == "ollama"


def load(store, config):
    require(not store.demo, "演示模式不读取凭据")
    if config["provider"] == "ollama":
        return ""
    mode = config["storage"]
    require(state(store, config), "凭据未就绪")
    if mode == "env":
        return valid(os.environ.get(environ_name(config), ""))
    account = scoped(store, config)
    if mode == "session":
        return valid(store.secrets.get(account, ""))
    require(mode == "keychain", "凭据不可用")
    return valid(keychain("get", account))


def forget(store, config):
    if config.get("ref"):
        account = scoped(store, config)
        if config["storage"] == "session":
            store.secrets.pop(account, None)
        elif config["storage"] == "keychain":
            keychain("delete", account)


def replace(tx, previous, config, secret, receipt):
    """Use a fresh account for replacement. Never move a secret to a new base."""
    store = tx.store
    require(not store.demo, "合成演示不保存模型凭据")
    if config["storage"] in ("session", "keychain"):
        if secret:
            valid(secret)
            config["ref"] = secrets.token_hex(16)
            account = scoped(store, config)
            if config["storage"] == "session":
                store.secrets[account] = secret
            else:
                keychain("add", account, secret)
            tx.on_rollback.append(lambda: forget(store, config))
        else:
            require(
                previous.get("ref")
                and state(store, previous)
                and all(previous[k] == config[k] for k in ("provider", "base", "storage")),
                "新地址或凭据方式需要重新填写密钥",
            )
            config["ref"] = previous["ref"]
            return
    else:
        require(not secret, "此方式无需填写密钥")

    # A database error must never discard the previous working key. Only retire
    # that key after commit. A denied deletion leaves the old account unbound.
    def retire():
        try:
            forget(store, previous)
        except ValueError:
            receipt["warning"] = (
                "配置已更新，旧凭据已解除绑定。系统未允许删除旧项，请在钥匙串检查 SoloRadar.local.model。"
            )

    tx.on_commit.append(retire)
