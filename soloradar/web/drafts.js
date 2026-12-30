// Session memory only. Keys include the project and the selected operation, or
// the channel for unallocated hours. Never put form data in URLs or web storage.
const controls = (form) =>
  [...form.elements].filter(
    (el) =>
      el.name &&
      el.name !== "op" &&
      !(form.id === "extra" && el.name === "source") &&
      el.type !== "file",
  );
const label = (el) =>
  [el.closest("[data-sid]")?.dataset.sid, el.name].filter(Boolean).join("/");
export const snapshot = (form) =>
  Object.fromEntries(
    controls(form).map((el) => [
      label(el),
      el.type === "checkbox" ? el.checked : el.value,
    ]),
  );
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export function putBack(form, values) {
  for (const el of controls(form)) {
    const name = label(el);
    if (!Object.hasOwn(values, name)) continue;
    if (el.type === "checkbox") el.checked = values[name];
    else el.value = values[name];
  }
}
export class DraftBook {
  #notes = new Map();
  #baseline = new WeakMap();
  get dirty() {
    return this.#notes.size > 0;
  }
  get keys() {
    return [...this.#notes.keys()];
  }
  get(key) {
    return this.#notes.get(key);
  }
  discard(key) {
    this.#notes.delete(key);
  }
  clear() {
    this.#notes.clear();
  }
  attach(form, key, version) {
    form.dataset.draft = key;
    const initial = snapshot(form);
    this.#baseline.set(form, { initial, version });
    const saved = this.get(key);
    if (saved) {
      putBack(form, saved.fields);
      // A draft from an older revision must never inherit a remote revision.
      this.#baseline.set(form, { initial, version: saved.version });
    }
    this.update(form);
  }
  update(form) {
    if (!this.#baseline.has(form)) return;
    const { initial, version } = this.#baseline.get(form);
    const fields = snapshot(form);
    const dirty =
      !equal(initial, fields) ||
      controls(form).some((el) => el.validity.badInput);
    if (dirty) this.#notes.set(form.dataset.draft, { fields, version });
    else this.discard(form.dataset.draft);
    form.dataset.dirty = dirty ? "yes" : "no";
  }
  submitted(form) {
    if (!form?.dataset.draft) return null;
    return {
      form,
      key: form.dataset.draft,
      version: this.#baseline.get(form).version,
      fields: snapshot(form),
    };
  }
  acknowledge(sent, version) {
    if (!sent) return;
    const { key, fields, form } = sent;
    const latest =
      form.isConnected && form.dataset.draft === key
        ? snapshot(form)
        : this.get(key)?.fields;
    if (!latest || equal(fields, latest)) this.discard(key);
    else this.#notes.set(key, { fields: latest, version });
    // Only our own successful write can advance sibling drafts for the same aggregate.
    const prefix = key.split(":")[0] + ":";
    for (const [k, entry] of this.#notes)
      if (k.startsWith(prefix) && entry.version === sent.version)
        entry.version = version;
  }
}
