import { tr, english } from "./language.js";
// Decode full and incremental snapshots without exposing queries to the URL.
import { ui, token } from "./session.js";
function unpack(cells, columns) {
  const [row, a, budget, calc, conservative, ceiling, realized, sale, last] =
    columns.map((keys, n) => {
      const values = cells[n];
      if (!values) return null;
      const obj = {};
      for (let i = 0; i < keys.length; i++) obj[keys[i]] = values[i];
      return obj;
    });
  return Object.assign(row, {
    brief: true,
    analysis: Object.assign(a, {
      budget,
      calc: Object.assign(calc, { conservative, ceiling }),
    }),
    sale,
    realized,
    paid: !!realized,
    quotes: last ? [{ plan: last }] : [],
  });
}
async function api(path, body, headers = {}) {
  const before = ui.data;
  if (path === "state")
    headers = {
      ...headers,
      "X-Revision": headers["X-Revision"] ?? before?.revision ?? "",
      "X-Focus": ui.current,
    };
  const response = await fetch("/api/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      "Content-Type": "application/json",
      "X-Solo": token,
      "X-Language": english ? "en" : "zh",
      ...headers,
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => {
    throw Error(tr("未能连接工作台，请检查本机服务是否仍在运行。"));
  });
  const data = await response.json().catch(() => {
    throw Error(tr("服务返回异常，请检查本机服务与页面版本。"));
  });
  if (!response.ok)
    throw Object.assign(new Error(data.error || tr("工作台暂时不可用")), {
      status: response.status,
    });
  if (path === "state" && data.columns) {
    const columns = Object.values(data.columns);
    const rows = data.items.map((c) => unpack(c, columns));
    if (data.delta) {
      const changes = new Map(rows.map((x) => [x.id, x]));
      const old = before.items.map((x) => {
        const next = changes.get(x.id);
        changes.delete(x.id);
        return next || x;
      });
      data.items = [...changes.values(), ...old];
    } else data.items = rows;
    if (data.focus) {
      const idx = data.items.findIndex((x) => x.id === data.focus.id);
      if (idx >= 0) data.items[idx] = data.focus;
      delete data.focus;
    }
    if (ui.query.trim())
      await searchIndex(
        data,
        ui.query.trim().toLowerCase(),
        headers["X-Language"],
      );
  }
  return data;
}
async function searchIndex(data, term, lang) {
  const { ids, first } = await api(
    "search",
    {
      query: term,
      revision: data.revision,
    },
    lang ? { "X-Language": lang } : {},
  );
  if (ui.query.trim().toLowerCase() !== term) return;
  if (first) {
    const i = data.items.findIndex((x) => x.id === first.id);
    if (i >= 0 && data.items[i].brief && data.items[i].v === first.v)
      data.items[i] = first;
  }
  data.search = { term, hits: new Set(ids) };
}
export { api, searchIndex };
