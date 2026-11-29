// Saved lists sync for Supporters & Founders (PocketBase `saved_lists`).
// The browser keeps working from its own copy ("saorsa.lists"); this keeps the
// account's copy in step:
//   pullLists()  on each visit and after signing in — the account wins, but
//                anything saved on this device before signing in is kept
//   pushLists()  a moment after any change — creates, renames, deletes lists
// Free accounts and preview mode do nothing here.
import { POCKETBASE_URL } from "./config.js";
import { getSession, canSave, PREVIEW } from "./auth.js";

const KEY = "saorsa.lists", SEEN = "saorsa.listsSynced"; // SEEN: { user, snap: {id: json} }
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
const on = () => !PREVIEW && POCKETBASE_URL && canSave() && getSession()?.token && getSession()?.id;

async function api(path, method = "GET", body) {
  const s = getSession();
  const res = await fetch(`${POCKETBASE_URL}/api/collections/saved_lists/records${path}`, {
    method, headers: { Authorization: s.token, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || res.status), { status: res.status });
  return data;
}
const serverId = (id) => /^[a-z0-9]{15}$/.test(id); // PocketBase record ids
const fp = (x, i) => JSON.stringify([x.name, x.items, i]);

let onChange = () => {};
export function initSync(cb) { onChange = cb; }

/** Fetch the account's lists and merge them into this browser. */
export async function pullLists() {
  if (!on()) return;
  const me = getSession().id;
  let rows;
  try { rows = (await api(`?perPage=200&sort=position,created&filter=${encodeURIComponent(`user="${me}"`)}`)).items || []; }
  catch (e) { console.warn("Saved lists: couldn't fetch", e); return; }
  const local = get(KEY, []);
  const seen = get(SEEN, {});
  const firstTime = seen.user !== me;
  let merged = rows.map((r) => ({ id: r.id, name: r.name, items: Array.isArray(r.sources) ? r.sources : [] }));

  if (!merged.length) {
    // nothing on the account yet: this device's lists become the account's
    merged = local.length ? local : [{ id: "saved", name: "Saved", items: [] }];
    set(KEY, merged); set(SEEN, { user: me, snap: {} });
    onChange(); return pushLists(true);
  }
  // keep sites saved on this device that the account doesn't have yet
  // (first sign-in here, or saves made while offline / before a push finished)
  const onServer = new Set(merged.flatMap((l) => l.items));
  const extra = local.flatMap((l) => (firstTime || !serverId(l.id) || seen.snap?.[l.id] !== fp(l, local.indexOf(l)) ? l.items : [])).filter((id) => !onServer.has(id));
  if (extra.length) merged[0].items = [...new Set([...extra, ...merged[0].items])];
  set(KEY, merged);
  set(SEEN, { user: me, snap: Object.fromEntries(rows.map((r, i) => [r.id, fp({ name: r.name, items: r.sources || [] }, i)])) });
  if (!merged.some((l) => l.id === get("saorsa.lastList", null))) set("saorsa.lastList", merged[0].id);
  onChange();
  if (extra.length) pushLists(true);
}

let timer = null, busy = false, again = false;
/** Send changes up (debounced). */
export function pushLists(now = false) {
  if (!on()) return;
  clearTimeout(timer);
  timer = setTimeout(run, now ? 0 : 800);
}
async function run() {
  if (busy) { again = true; return; }
  busy = true;
  try {
    const me = getSession().id;
    const seen = get(SEEN, {}); const snap = seen.user === me ? { ...(seen.snap || {}) } : {};
    let l = get(KEY, []);
    const renamed = {};
    for (const [i, x] of l.entries()) {
      const body = { name: x.name, sources: x.items, position: i };
      if (!serverId(x.id)) {
        const r = await api("", "POST", { ...body, user: me });
        renamed[x.id] = r.id; snap[r.id] = fp(x, i);
      } else if (snap[x.id] !== fp(x, i)) {
        await api(`/${x.id}`, "PATCH", body);
        snap[x.id] = fp(x, i);
      }
    }
    for (const id of Object.keys(snap)) {
      if (!l.some((x) => x.id === id || renamed[x.id] === id)) { await api(`/${id}`, "DELETE").catch((e) => { if (e.status !== 404) throw e; }); delete snap[id]; }
    }
    if (Object.keys(renamed).length) {
      // swap the temporary ids for the server's, in case lists changed meanwhile
      l = get(KEY, []).map((x) => (renamed[x.id] ? { ...x, id: renamed[x.id] } : x));
      set(KEY, l);
      const last = get("saorsa.lastList", null); if (renamed[last]) set("saorsa.lastList", renamed[last]);
      onChange();
    }
    set(SEEN, { user: me, snap });
  } catch (e) {
    console.warn("Saved lists: couldn't sync", e);
  } finally {
    busy = false;
    if (again) { again = false; run(); }
  }
}

/** Signing out: this browser forgets whose lists it had. */
export function forgetSync() { try { localStorage.removeItem(SEEN); } catch {} }
