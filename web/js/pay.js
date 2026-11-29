// Payments: every "Support monthly", "Become a Founder" and "Donate" button
// comes here. With Stripe set up on the server, it opens Stripe's secure
// checkout; Stripe sends the reader back to saorsa.space/#/thanks/… and the
// server's webhook puts the plan on their account.
// Ko-fi, Buy Me a Coffee, Bitcoin and PayPal stay as plain links (config.js).
import { POCKETBASE_URL, SUPPORT_LINKS } from "./config.js";
import { getSession, PREVIEW, refreshSession, plan } from "./auth.js";

let ctx = { toast: () => {}, openSignIn: () => {} };
export function initPay(c) { ctx = { ...ctx, ...c }; }

async function post(path, body) {
  const s = getSession();
  const res = await fetch(`${POCKETBASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(s?.token ? { Authorization: s.token } : {}) },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.message || "Something went wrong."), { status: res.status });
  return data;
}

/**
 * kind: "supporter" | "founder" | "donation" | a SUPPORT_LINKS key (kofi, buymeacoffee, bitcoin, paypal)
 * amount: for donations (number) — or "other" to let Stripe ask
 */
export async function pay(kind, { amount, btn } = {}) {
  const map = { monthly: "supporter", donate: "donation" };
  kind = map[kind] || kind;
  if (!["supporter", "founder", "donation"].includes(kind)) {
    const url = SUPPORT_LINKS[kind];
    if (!url) return ctx.toast("That option isn’t set up yet — coming soon.");
    return window.open(url, "_blank", "noopener");
  }
  if ((kind === "supporter" || kind === "founder") && !getSession()) {
    ctx.toast("Create a free account (or sign in) first, so your plan goes on it.");
    return ctx.openSignIn({ mode: "create" });
  }
  if (PREVIEW || !POCKETBASE_URL) return ctx.toast("Payments aren’t set up yet — coming soon.");
  if (kind === "donation" && (amount === "other" || amount == null)) {
    const v = prompt("How much would you like to give? (£1 – £1,000)", "15");
    if (v === null) return;
    amount = Number(String(v).replace(/[£,\s]/g, ""));
    if (!Number.isFinite(amount) || amount < 1 || amount > 1000) return ctx.toast("Please choose an amount between £1 and £1,000.");
  }
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = "Opening secure checkout…"; }
  try {
    const { url } = await post("/api/saorsa/checkout", { kind, amount: kind === "donation" ? amount : undefined });
    location.href = url;
  } catch (err) {
    if (btn) { btn.disabled = false; btn.innerHTML = label; }
    if (err.status === 401) return ctx.openSignIn({ mode: "signin" });
    ctx.toast(err.status === 503 || err.status === 404 ? "Payments aren’t set up yet — coming soon." : err.message);
  }
}

/** Supporters: Stripe's page to change card or cancel. */
export async function manageBilling(btn) {
  const label = btn?.innerHTML;
  if (btn) { btn.disabled = true; btn.textContent = "Opening…"; }
  try { const { url } = await post("/api/saorsa/billing"); location.href = url; }
  catch (err) { if (btn) { btn.disabled = false; btn.innerHTML = label; } ctx.toast(err.message); }
}

/** Back from Stripe (#/thanks/supporter|founder|donation): wait for the plan to land, then say thanks. */
export async function afterCheckout(kind, showThanks) {
  if (kind === "donation") return showThanks(kind);
  const want = kind === "founder" ? "founder" : "supporter";
  for (let i = 0; i < 8; i++) {
    await refreshSession();
    if (plan() === want || plan() === "founder") break;
    await new Promise((r) => setTimeout(r, 1500));
  }
  showThanks(kind, plan() === want || plan() === "founder");
}
