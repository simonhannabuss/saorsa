// Accounts: sign in with email + password, or with an emailed code as a
// backup; plan (Free / Supporter / Founder).
//
// With POCKETBASE_URL set, this uses PocketBase's own password and
// one-time-password sign-in (users collection). Without a server it runs in PREVIEW mode:
// no email is sent, any 6 digits sign you in, and the plan comes from the
// tweak panel (press T → "Preview account as"). Nothing leaves the browser.
import { POCKETBASE_URL, ACCOUNTS_LIVE } from "./config.js";

const KEY = "saorsa.session";
export const PREVIEW = !POCKETBASE_URL || !ACCOUNTS_LIVE;

export function getSession() {
  try { return JSON.parse(localStorage.getItem(KEY)) || null; } catch { return null; }
}
function setSession(s) {
  try { s ? localStorage.setItem(KEY, JSON.stringify(s)) : localStorage.removeItem(KEY); } catch {}
  window.dispatchEvent(new CustomEvent("saorsa:session"));
}

export const previewPlan = () => { try { return localStorage.getItem("saorsa.previewPlan") || "free"; } catch { return "free"; } };
export function setPreviewPlan(plan) {
  try { localStorage.setItem("saorsa.previewPlan", plan); } catch {}
  const s = getSession();
  if (s?.preview) setSession({ ...s, plan, founderNo: plan === "founder" ? s.founderNo || 127 : null });
}

/** "anon" when signed out, otherwise "free" | "supporter" | "founder". */
export const plan = () => getSession()?.plan || "anon";
export const canSave = () => ["supporter", "founder"].includes(plan());
export const canMakeLists = () => plan() === "founder";

const nameFrom = (email) => {
  const local = email.split("@")[0].replace(/[._-]+/g, " ").trim();
  return local ? local.replace(/\b\w/g, (c) => c.toUpperCase()).split(" ")[0] : "there";
};

async function pb(path, body, token) {
  const res = await fetch(`${POCKETBASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: token } : {}) },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || `Error ${res.status}`), { status: res.status, data: data.data || {} });
  return data;
}

/** Step 1: send a code. Returns an otpId for step 2. */
export async function requestCode(email) {
  if (PREVIEW) return { otpId: "preview", email };
  // New readers: create the account first (fails harmlessly if it exists).
  const pw = crypto.getRandomValues(new Uint32Array(4)).join("-");
  await pb("/api/collections/users/records", { email, password: pw, passwordConfirm: pw }).catch(() => {});
  const { otpId } = await pb("/api/collections/users/request-otp", { email });
  return { otpId, email };
}

const toSession = (token, record, isNew = false) => ({
  email: record.email, name: record.name || nameFrom(record.email), id: record.id, token,
  plan: record.founder ? "founder" : record.supporter ? "supporter" : "free",
  founderNo: record.founder_number || null, joined: record.created, verified: !!record.verified, isNew,
});
const previewSession = (email, name, isNew) => {
  const p = previewPlan();
  return { email, name: name || nameFrom(email), plan: p, founderNo: p === "founder" ? 127 : null, joined: new Date().toISOString(), preview: true, isNew };
};
export const MIN_PASSWORD = 10;

/** Sign in with email + password. */
export async function signInWithPassword(email, password) {
  let s;
  if (PREVIEW) s = previewSession(email, null, false);
  else {
    const { token, record } = await pb("/api/collections/users/auth-with-password", { identity: email, password });
    s = toSession(token, record);
  }
  setSession(s);
  return s;
}

/** New account with a password. Sends the confirm-your-email link, then signs in. */
export async function createAccount({ name, email, password }) {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  let s;
  if (PREVIEW) s = previewSession(email, name, true);
  else {
    try { await pb("/api/collections/users/records", { name, email, password, passwordConfirm: password }); }
    catch (err) {
      if (err.data?.email) throw Object.assign(new Error("There’s already an account with this email. Sign in instead, or reset your password."), { exists: true });
      if (err.data?.password) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
      throw err;
    }
    await pb("/api/collections/users/request-verification", { email }).catch(() => {});
    const { token, record } = await pb("/api/collections/users/auth-with-password", { identity: email, password });
    s = toSession(token, record, true);
  }
  setSession(s);
  return s;
}

/** Emails a link to set a new password (works for anyone, even code-only accounts). */
export async function requestPasswordReset(email) {
  if (PREVIEW) return;
  await pb("/api/collections/users/request-password-reset", { email });
}
/** From the emailed link: saorsa.space/#/reset/TOKEN */
export async function confirmPasswordReset(token, password) {
  if (password.length < MIN_PASSWORD) throw new Error(`Use at least ${MIN_PASSWORD} characters.`);
  if (PREVIEW) return;
  await pb("/api/collections/users/confirm-password-reset", { token, password, passwordConfirm: password });
}
/** From the emailed link: saorsa.space/#/verify/TOKEN */
export async function confirmVerification(token) {
  if (PREVIEW) return;
  await pb("/api/collections/users/confirm-verification", { token });
  const s = getSession(); if (s) setSession({ ...s, verified: true });
}

/** Step 2: check the 6-digit code. Resolves to the session, or throws. */
export async function verifyCode({ otpId, email }, code) {
  if (!/^\d{6}$/.test(code)) throw new Error("Enter all 6 digits.");
  let s;
  if (PREVIEW) s = previewSession(email, null, !getSession());
  else {
    const { token, record } = await pb("/api/collections/users/auth-with-otp", { otpId, password: code });
    s = toSession(token, record, !record.name);
  }
  setSession(s);
  return s;
}

export function signOut() { setSession(null); }

// On each visit, check the account with the server: picks up a new plan
// (e.g. after paying, or when you mark yourself Founder in the admin) and
// signs out if the sign-in has expired.
export async function refreshSession() {
  const s = getSession();
  if (PREVIEW || !s?.token) return;
  try {
    const { token, record } = await pb("/api/collections/users/auth-refresh", {}, s.token);
    setSession({ ...s, token, name: record.name || s.name, email: record.email, verified: !!record.verified,
      plan: record.founder ? "founder" : record.supporter ? "supporter" : "free", founderNo: record.founder_number || null });
  } catch (err) {
    if (err.status === 401 || err.status === 403 || err.status === 404) setSession(null);
  }
}

/** Removes the account on the server (live) — the browser data is cleared by the caller. */
export async function deleteAccount() {
  const s = getSession();
  if (PREVIEW || !s?.token || !s.id) return;
  const res = await fetch(`${POCKETBASE_URL}/api/collections/users/records/${s.id}`, { method: "DELETE", headers: { Authorization: s.token } });
  if (!res.ok && res.status !== 404) throw new Error(`Could not delete (${res.status})`);
}
