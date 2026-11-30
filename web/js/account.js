// Sign-in (P7-L1–L3), Founder paywall (NOW · 07), account area (P7-05)
// and saved lists (NOW · 08). app.js passes in the helpers it owns (ctx).
import { pay } from "./pay.js";
import { pushLists } from "./sync.js";
import { PREVIEW, MIN_PASSWORD, getSession, plan, canSave, canMakeLists, requestCode, verifyCode, signInWithPassword, createAccount, requestPasswordReset, confirmPasswordReset, confirmVerification, signOut, deleteAccount } from "./auth.js";

let ctx;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const I = {
  x: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  back: '<svg viewBox="0 0 24 24"><path d="M19 12H5M11 6l-6 6 6 6"/></svg>',
  arrow: '<svg viewBox="0 0 24 24"><path d="M5 12h14M13 6l6 6-6 6"/></svg>',
  mail: '<svg viewBox="0 0 24 24"><rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4 7 8 6 8-6"/></svg>',
  star: '<svg viewBox="0 0 24 24"><path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.4L12 16l-4.9 2.7 1.1-5.4-4-3.7 5.4-.6z"/></svg>',
  check: '<svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  shield: '<svg viewBox="0 0 24 24"><path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/></svg>',
  home: '<svg viewBox="0 0 24 24"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/></svg>',
  plus: '<svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>',
  card: '<svg viewBox="0 0 24 24"><rect x="3" y="6" width="18" height="12" rx="2"/><path d="M3 10h18"/></svg>',
  sliders: '<svg viewBox="0 0 24 24"><path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/></svg>',
  out: '<svg viewBox="0 0 24 24"><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 16l-4-4 4-4M6 12h10"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/></svg>',
  user: '<svg viewBox="0 0 24 24"><circle cx="12" cy="9" r="3.5"/><path d="M5 19c1.5-3 4-4.5 7-4.5s5.5 1.5 7 4.5"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  dots: '<svg viewBox="0 0 24 24"><circle cx="5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="19" cy="12" r="1.2"/></svg>',
};
const initial = (s) => esc((s?.name || s?.email || "?")[0].toUpperCase());
const founderBadge = (s) => s?.plan === "founder" ? `<span class="badge-founder">${I.star} FOUNDER${s.founderNo ? ` #${String(s.founderNo).padStart(4, "0")}` : ""}</span>`
  : s?.plan === "supporter" ? '<span class="badge-founder badge-founder--sup">♥ SUPPORTER</span>' : "";

export function initAccount(c) {
  ctx = c;
  migrateSaved();
  window.addEventListener("saorsa:session", () => ctx.refresh());
}

/* ================= modal shell ================= */
let onModalClose = null;
let closing = false;
function openModal(html, { wide = false, onClose = null } = {}) {
  const root = $("modalRoot");
  closing = false;
  onModalClose = onClose;
  root.innerHTML = `<div class="modal-scrim" data-mclose></div><div class="modal ${wide ? "modal--wide" : ""}" role="dialog" aria-modal="true">${html}</div>`;
  root.classList.remove("is-hidden");
  root.querySelectorAll("[data-mclose]").forEach((b) => b.addEventListener("click", closeModal));
  if (!calm()) {
    root.querySelector(".modal-scrim").animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
    root.querySelector(".modal").animate([{ opacity: 0, transform: "translateY(12px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 260, easing: "cubic-bezier(.22,.8,.24,1)" });
  }
  setTimeout(() => (root.querySelector(".modal input") || root.querySelector(".modal .m-btn") || root.querySelector(".modal button"))?.focus(), 30);
  return root.querySelector(".modal");
}
function swapModal(html) {
  const m = $("modalRoot").querySelector(".modal");
  if (!m || closing) return openModal(html);
  m.innerHTML = html;
  m.querySelectorAll("[data-mclose]").forEach((b) => b.addEventListener("click", closeModal));
  if (!calm()) [...m.children].forEach((el) => el.animate([{ opacity: 0, transform: "translateX(16px)" }, { opacity: 1, transform: "none" }], { duration: 220, easing: "cubic-bezier(.22,.8,.24,1)" }));
  setTimeout(() => (m.querySelector("input") || m.querySelector(".m-btn") || m.querySelector("button"))?.focus(), 30);
  return m;
}
export function closeModal() {
  const root = $("modalRoot");
  if (root.classList.contains("is-hidden") || closing) return;
  closing = true;
  const done = () => { if (!closing) return; closing = false; root.classList.add("is-hidden"); root.innerHTML = ""; const f = onModalClose; onModalClose = null; f?.(); };
  if (calm()) return done();
  root.querySelector(".modal").animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(8px)" }], { duration: 160 });
  root.querySelector(".modal-scrim").animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160 }).onfinish = done;
}
export const modalOpen = () => !$("modalRoot").classList.contains("is-hidden") && !closing;
document.addEventListener("keydown", (e) => {
  if (!modalOpen()) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); e.preventDefault(); closeModal(); }
  else if (!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) e.stopImmediatePropagation(); // no shortcuts behind a modal
}, true);

/* ================= sign in: password first, email code as backup ================= */
const topBar = (back) => `<div class="m-step"><span class="grow"></span>
  <button class="icon-btn" ${back ? "data-mback" : "data-mclose"} aria-label="${back ? "Back" : "Close"}">${back ? I.back : I.x}</button></div>`;
const field = (id, label, icon, type, attrs = "", extra = "") => `<label class="m-field"><span class="m-field__row">${label}${extra}</span>
  <span class="m-input">${icon}<input id="${id}" type="${type}" ${attrs}>${type === "password" ? `<button type="button" class="m-eye" data-eye="${id}" aria-label="Show password">${I.eye}</button>` : ""}</span></label>`;
const wireEyes = (root) => root.querySelectorAll("[data-eye]").forEach((b) => b.addEventListener("click", () => {
  const inp = $(b.dataset.eye); const show = inp.type === "password"; inp.type = show ? "text" : "password";
  b.classList.toggle("is-on", show); b.setAttribute("aria-label", show ? "Hide password" : "Show password");
}));
const modalEl = () => $("modalRoot").querySelector(".modal");
/** Problems while a sign-in box is open show inside the box (a toast would sit under the blur). */
function say(msg) {
  const m = modalEl();
  if (!modalOpen() || !m) return ctx.toast(msg);
  let p = m.querySelector(".m-error");
  if (!p) {
    p = document.createElement("p"); p.className = "m-error"; p.setAttribute("role", "alert");
    const anchor = m.querySelector("form .m-btn, #siVerify, form button[type=submit]");
    anchor ? anchor.before(p) : m.appendChild(p);
  }
  p.textContent = msg;
  if (!calm()) p.animate([{ opacity: 0, transform: "translateY(-3px)" }, { opacity: 1, transform: "none" }], { duration: 200, easing: "ease-out" });
  m.querySelectorAll("input").forEach((inp) => inp.addEventListener("input", () => p.remove(), { once: true }));
}
const busyBtn = (btn, on, label) => { btn.disabled = on; if (label) btn.innerHTML = label; };

/** opts.site: the site they were saving (shows "Sign in to save …"). opts.after: run once signed in.
 *  opts.mode: "signin" (default) | "create" */
export function openSignIn(opts = {}) {
  const mode = opts.mode || "signin";
  const email = opts.email ?? getSession()?.email ?? "";
  const ctxLine = opts.site ? `<div class="m-context">${I.star}<span>Sign in to save ${esc(opts.site.domain)}</span></div>` : "";
  const tabs = `<div class="mini-seg m-tabs" role="tablist"><button type="button" data-mode="signin" class="${mode === "signin" ? "is-on" : ""}">Sign in</button><button type="button" data-mode="create" class="${mode === "create" ? "is-on" : ""}">Create account</button></div>`;
  const html = mode === "signin" ? `${topBar()}${ctxLine}
    <h2 class="m-title">Welcome back</h2>${tabs}
    <form id="siForm" class="m-form" novalidate>
      ${field("siEmail", "Email", I.mail, "email", `placeholder="alex@example.com" autocomplete="email" required value="${esc(email)}"`)}
      ${field("siPass", "Password", I.lock, "password", 'autocomplete="current-password" required', '<button type="button" class="m-textlink" id="siForgot">Forgot password?</button>')}
      <button class="btn btn--accent m-btn" type="submit" id="siGo">Sign in ${I.arrow}</button>
    </form>
    <div class="m-or"><span></span>or<span></span></div>
    <button class="btn btn--ghost m-btn" id="siCode">${I.mail} Email me a sign-in code instead</button>
    ${PREVIEW ? '<p class="m-preview">Preview mode: nothing is sent — any password works.</p>' : ""}`
  : `${topBar()}${ctxLine}
    <h2 class="m-title">Create your free account</h2>${tabs}
    <form id="siForm" class="m-form" novalidate>
      ${field("siName", "Name", I.user, "text", 'placeholder="What should we call you?" autocomplete="given-name" maxlength="40"')}
      ${field("siEmail", "Email", I.mail, "email", `placeholder="alex@example.com" autocomplete="email" required value="${esc(email)}"`)}
      ${field("siPass", "Password", I.lock, "password", `autocomplete="new-password" required minlength="${MIN_PASSWORD}"`)}
      <div class="m-meter" id="siMeter"><i></i><span>At least ${MIN_PASSWORD} characters</span></div>
      <button class="btn btn--accent m-btn" type="submit" id="siGo">Create account ${I.arrow}</button>
    </form>
    <p class="m-note">We’ll email you a link to confirm your address. By creating an account you agree to our <a href="/terms.html" target="_blank">Terms</a> and <a href="/privacy.html" target="_blank">Privacy policy</a>.</p>`;
  modalOpen() ? swapModal(html) : openModal(html);
  const m = modalEl(); wireEyes(m);
  m.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => openSignIn({ ...opts, mode: b.dataset.mode, email: $("siEmail").value.trim() })));
  const go = $("siGo"), goLabel = go.innerHTML;
  if (mode === "create") {
    $("siPass").addEventListener("input", () => {
      const v = $("siPass").value, n = v.length, kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^\w]/].filter((r) => r.test(v)).length;
      const lvl = n === 0 ? 0 : n < MIN_PASSWORD ? 1 : n >= 14 || kinds >= 3 ? 3 : 2;
      $("siMeter").dataset.lvl = lvl;
      $("siMeter").querySelector("span").textContent = ["At least " + MIN_PASSWORD + " characters", `${MIN_PASSWORD - n} more character${MIN_PASSWORD - n === 1 ? "" : "s"}`, "Good", "Strong"][lvl];
    });
  } else {
    $("siForgot").addEventListener("click", () => forgotStep({ ...opts, email: $("siEmail").value.trim() }));
    $("siCode").addEventListener("click", async () => {
      const em = $("siEmail").value.trim();
      if (!em || !$("siEmail").checkValidity()) { $("siEmail").focus(); return say("Enter your email first."); }
      $("siCode").disabled = true;
      try { const req = await requestCode(em); codeStep(req, opts); }
      catch (err) { console.error(err); say("Couldn’t send a code just now. Please try again."); $("siCode").disabled = false; }
    });
  }
  $("siForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const em = $("siEmail").value.trim(), pw = $("siPass").value;
    if (!em || !$("siEmail").checkValidity()) { $("siEmail").focus(); return say("Check the email address."); }
    if (!pw) { $("siPass").focus(); return say("Enter your password."); }
    if (mode === "create" && pw.length < MIN_PASSWORD) { $("siPass").focus(); return say(`Use at least ${MIN_PASSWORD} characters.`); }
    busyBtn(go, true, mode === "create" ? "Creating account…" : "Signing in…");
    try {
      const s = mode === "create" ? await createAccount({ name: $("siName").value.trim(), email: em, password: pw }) : await signInWithPassword(em, pw);
      welcomeStep(s, opts);
    } catch (err) {
      busyBtn(go, false, goLabel);
      if (mode === "create") return say(err.exists || err.message?.startsWith("Use") ? err.message : "Couldn’t create the account just now. Please try again.");
      if (err.status === 400) { $("siPass").select(); return say("That email and password don’t match. Try again, or use Forgot password."); }
      if (err.status === 429) return say("Too many tries — wait a minute and try again.");
      say("Couldn’t sign in just now. Please try again.");
    }
  });
  setTimeout(() => (email && mode === "signin" ? $("siPass") : mode === "create" ? $("siName") : $("siEmail"))?.focus(), 30);
}

/* forgot password → email a link */
function forgotStep(opts) {
  swapModal(`${topBar(true)}
    <h2 class="m-title">Reset your password</h2>
    <p class="m-sub">Enter your email and we’ll send you a link to set a new password. It works for accounts made with a sign-in code too.</p>
    <form id="fpForm" class="m-form" novalidate>
      ${field("fpEmail", "Email", I.mail, "email", `placeholder="alex@example.com" autocomplete="email" required value="${esc(opts.email || "")}"`)}
      <button class="btn btn--accent m-btn" type="submit" id="fpGo">Send reset link ${I.arrow}</button>
    </form>`);
  modalEl().querySelector("[data-mback]").addEventListener("click", () => openSignIn(opts));
  $("fpForm").addEventListener("submit", async (e) => {
    e.preventDefault(); const em = $("fpEmail").value.trim();
    if (!em || !$("fpEmail").checkValidity()) { $("fpEmail").focus(); return say("Check the email address."); }
    busyBtn($("fpGo"), true, "Sending…");
    try { await requestPasswordReset(em); }
    catch (err) { busyBtn($("fpGo"), false, `Send reset link ${I.arrow}`); return say(err.status === 429 ? "Too many tries — wait a minute and try again." : "Couldn’t send that just now. Please try again."); }
    swapModal(`${topBar()}<div class="m-welcome"><span class="m-avatar">${I.mail}</span>
      <h2 class="m-title">Check your email</h2>
      <p class="m-sub">If there’s an account for <b>${esc(em)}</b>, a link to set a new password is on its way. It works for 30 minutes.</p></div>
      <button class="btn btn--accent m-btn" data-mclose>Done</button>
      <button class="m-textlink m-center" id="fpBack">Back to sign in</button>`);
    $("fpBack").addEventListener("click", () => openSignIn({ ...opts, email: em }));
  });
  setTimeout(() => $("fpEmail")?.focus(), 30);
}

/** Opened from the emailed link: saorsa.space/#/reset/TOKEN */
export function openResetPassword(token) {
  const html = `${topBar()}
    <h2 class="m-title">Set a new password</h2>
    <p class="m-sub">Choose a password with at least ${MIN_PASSWORD} characters.</p>
    <form id="rsForm" class="m-form" novalidate>
      ${field("rsPass", "New password", I.lock, "password", `autocomplete="new-password" required minlength="${MIN_PASSWORD}"`)}
      ${field("rsPass2", "Type it again", I.lock, "password", 'autocomplete="new-password" required')}
      <button class="btn btn--accent m-btn" type="submit" id="rsGo">Save password ${I.arrow}</button>
    </form>`;
  modalOpen() ? swapModal(html) : openModal(html);
  wireEyes(modalEl());
  $("rsForm").addEventListener("submit", async (e) => {
    e.preventDefault(); const a = $("rsPass").value, b = $("rsPass2").value;
    if (a.length < MIN_PASSWORD) { $("rsPass").focus(); return say(`Use at least ${MIN_PASSWORD} characters.`); }
    if (a !== b) { $("rsPass2").select(); return say("The two passwords don’t match."); }
    busyBtn($("rsGo"), true, "Saving…");
    try { await confirmPasswordReset(token, a); }
    catch (err) {
      busyBtn($("rsGo"), false, `Save password ${I.arrow}`);
      return say(err.status === 400 ? "That link has expired or was already used. Ask for a new one." : "Couldn’t save that just now. Please try again.");
    }
    signOut(); // the server signs out every device when a password changes
    openSignIn({ mode: "signin" });
    ctx.toast("Password saved — sign in with your new password.");
  });
}

/** Opened from the emailed link: saorsa.space/#/verify/TOKEN */
export async function handleVerifyLink(token) {
  try { await confirmVerification(token); ctx.toast("Email confirmed — thanks!"); }
  catch { ctx.toast("That confirmation link has expired or was already used."); }
}

/** Settings → Change password: emails a set-password link to the signed-in reader. */
export async function sendPasswordLink() {
  const s = getSession(); if (!s) return;
  try { await requestPasswordReset(s.email); ctx.toast(`We’ve emailed ${s.email} a link to set a new password.`); }
  catch { ctx.toast("Couldn’t send that just now. Please try again."); }
}

function codeStep(req, opts) {
  swapModal(`${topBar(true)}
    <h2 class="m-title">Check your email</h2>
    <p class="m-sub">Enter the 6-digit code we sent to <b>${esc(req.email)}</b></p>
    ${PREVIEW ? '<p class="m-preview">Preview mode: no email is sent — any 6 digits will work.</p>' : ""}
    <div class="m-code" id="siCode">${Array.from({ length: 6 }, (_, i) => `<input inputmode="numeric" autocomplete="${i ? "off" : "one-time-code"}" maxlength="1" aria-label="Digit ${i + 1}">`).join("")}</div>
    <div class="m-resend"><span id="siTimer"></span><span class="grow"></span><button class="m-textlink" data-mback>Use a different email</button></div>
    <button class="btn btn--accent m-btn" id="siVerify">Verify</button>
    <p class="m-note">Codes expire after 10 minutes. It signs you in automatically when the 6th digit is entered.</p>`);
  const m = $("modalRoot").querySelector(".modal");
  m.querySelectorAll("[data-mback]").forEach((b) => b.addEventListener("click", () => { clearInterval(timer); openSignIn(opts); }));
  const boxes = [...m.querySelectorAll("#siCode input")];
  const code = () => boxes.map((b) => b.value).join("");
  let busy = false;
  const go = async () => {
    if (busy) return; busy = true;
    try { const s = await verifyCode(req, code()); clearInterval(timer); welcomeStep(s, opts); }
    catch (err) { busy = false; say(err.status ? "That code didn’t work. Check it or send a new one." : err.message); boxes.forEach((b) => (b.value = "")); boxes[0].focus(); }
  };
  boxes.forEach((b, i) => {
    b.addEventListener("input", () => {
      b.value = b.value.replace(/\D/g, "").slice(-1);
      if (b.value && i < 5) boxes[i + 1].focus();
      if (code().length === 6) go();
    });
    b.addEventListener("keydown", (e) => { if (e.key === "Backspace" && !b.value && i) { boxes[i - 1].focus(); boxes[i - 1].value = ""; } });
    b.addEventListener("paste", (e) => {
      const d = (e.clipboardData.getData("text") || "").replace(/\D/g, "").slice(0, 6); if (!d) return;
      e.preventDefault(); d.split("").forEach((c, j) => { if (boxes[j]) boxes[j].value = c; }); boxes[Math.min(d.length, 5)].focus();
      if (d.length === 6) go();
    });
  });
  $("siVerify").addEventListener("click", go);
  let left = 59;
  const tick = () => {
    const t = $("siTimer"); if (!t) return clearInterval(timer);
    t.innerHTML = left > 0 ? `Resend code in 0:${String(left).padStart(2, "0")}` : '<button class="m-textlink" id="siResend">Resend code</button>';
    if (left <= 0) { clearInterval(timer); $("siResend").addEventListener("click", async () => { await requestCode(req.email).catch(() => {}); ctx.toast("New code sent."); left = 59; timer = setInterval(() => { left--; tick(); }, 1000); tick(); }); }
  };
  let timer = setInterval(() => { left--; tick(); }, 1000); tick();
}

function welcomeStep(s, opts) {
  let line;
  if (opts.site && canSave()) { ctx.saveSite(opts.site, { quiet: true }); line = `${esc(opts.site.domain)} is saved. Your ${savedIds().length} saved source${savedIds().length === 1 ? " is" : "s are"} on this device${PREVIEW ? "" : " and synced"}.`; }
  else if (opts.site) line = "You’re signed in. Saving favourites comes with Supporter or Founder.";
  else line = canSave() ? `Your ${savedIds().length} saved source${savedIds().length === 1 ? " is" : "s are"} ready.` : "You’re signed in. Saorsa stays free to read, always.";
  swapModal(`${topBar()}
    <div class="m-welcome">
      <span class="m-avatar">${initial(s)}</span>
      <h2 class="m-title">${s.isNew ? "Welcome to Saorsa" : "Welcome back"}, ${esc(s.name)}</h2>
      ${founderBadge(s)}
      <p class="m-sub">${line}</p>
      ${s.isNew && !s.verified && !PREVIEW ? `<p class="m-note">We’ve sent a link to <b>${esc(s.email)}</b> to confirm your email.</p>` : ""}
    </div>
    <button class="btn btn--accent m-btn" data-mclose>${opts.site && !canSave() ? "See options" : "Continue reading"}</button>
    <button class="m-textlink m-center" id="siAccount">View account</button>`);
  $("siAccount").addEventListener("click", () => { closeModal(); openAccount(); });
  if (opts.site && !canSave()) $("modalRoot").querySelector(".m-btn").addEventListener("click", () => setTimeout(() => openPaywall({ site: opts.site }), 200));
  opts.after?.(s);
}

/* ================= Founder paywall (NOW · 07) ================= */
export function openPaywall({ site = null } = {}) {
  const p = plan();
  const benefit = (t) => `<li>${I.check}<span>${t}</span></li>`;
  openModal(`<button class="icon-btn m-x" data-mclose aria-label="Close">${I.x}</button>
    <span class="pw-icon">${I.star}</span>
    <h2 class="pw-title">${site ? `Save ${esc(site.domain)} as a member` : "Saving favourites comes with membership"}</h2>
    <p class="pw-sub">Saorsa stays free to read, always. Supporters and Founders pay for the servers and new sources — and keep their favourite sites, synced across devices.</p>
    <div class="plans">
      <div class="plan ${p === "free" || p === "anon" ? "is-mine" : ""}"><h3>Free</h3><p class="plan__price">£0</p><ul>${benefit("Every source & category")}${benefit("Search & Shuffle")}${benefit("Recent history on this device")}</ul>
        <button class="btn plan__btn plan__btn--grey" disabled>${p === "free" || p === "anon" ? "Current plan" : "Included"}</button>
        ${p === "anon" ? '<small class="plan__note">No account needed</small>' : ""}</div>
      <div class="plan ${p === "founder" ? "" : "plan--hi"} ${p === "supporter" ? "is-mine" : ""}"><h3>Supporter</h3><p class="plan__price">£3 <small>/ month</small></p><ul>${benefit("Everything in Free")}${benefit("Saved favourites, synced across devices")}${benefit("Supporter badge")}</ul>
        ${p === "supporter" ? '<button class="btn plan__btn plan__btn--grey" disabled>✓ Your plan</button>' : p === "founder" ? '<button class="btn plan__btn plan__btn--grey" disabled>Included in Founder</button>' : '<button class="btn plan__btn plan__btn--white" data-link="monthly">Support monthly · £3</button>'}
        <small class="plan__note">Cancel anytime</small></div>
      <div class="plan plan--gold ${p === "founder" ? "is-mine" : ""}"><h3>Founder <em>BEST VALUE</em></h3><p class="plan__price">£24.99 <small>one-off</small></p><ul>${benefit("Everything, for life")}${benefit("Saved favourites + your own lists")}${benefit("Founder badge & name on the About page")}</ul>
        <button class="btn plan__btn plan__btn--gold" data-link="founder" ${p === "founder" ? "disabled" : ""}>${p === "founder" ? "✓ Your plan" : "Become a Founder"}</button>
        <small class="plan__note">Limited to the first 1,000 Founders</small></div>
    </div>
    <div class="pw-pay">${I.shield}<span>Secure checkout ·</span><b>Card</b><b>Apple Pay</b><b>Google Pay</b><b>PayPal</b></div>
    <p class="pw-legal">Prices include VAT where it applies. 14-day refund if you change your mind · <a href="/terms.html#memberships" target="_blank">Terms</a> · <a href="/privacy.html" target="_blank">Privacy</a></p>
    <div class="pw-foot">${p === "anon" ? '<span>Already a member?</span><button class="m-textlink" id="pwSignIn">Sign in</button><span class="pw-dot">·</span>' : ""}<button class="m-textlink" id="pwAll">All plans & ways to give →</button><span class="grow"></span><button class="m-textlink m-textlink--grey" data-mclose>Maybe later</button></div>`, { wide: true });
  const m = $("modalRoot").querySelector(".modal");
  m.addEventListener("click", (e) => {
    const b = e.target.closest("[data-link]"); if (!b) return;
    // paying needs an account, so the plan can be added to it
    if (!getSession()) return openSignIn({ site, mode: "create" });
    pay(b.dataset.link, { btn: b });
  });
  $("pwSignIn")?.addEventListener("click", () => openSignIn({ site }));
  $("pwAll").addEventListener("click", () => { closeModal(); setTimeout(() => ctx.openArea("membership"), 180); });
}

/** Back from Stripe. ok = the plan is already on the account. */
export function openThanks(kind, ok = true) {
  const s = getSession();
  const title = kind === "founder" ? "Welcome, Founder" : kind === "supporter" ? "Thank you for supporting Saorsa" : "Thank you for your donation";
  const line = kind === "donation" ? "Every gift keeps Saorsa free to read, for everyone. A receipt is on its way to your email."
    : ok ? (kind === "founder" ? "Your Founder plan is on your account, for life. Save favourites, make your own lists, and look out for your name on the About page."
      : "Your Supporter plan is on your account. Tap ☆ on any site to save it — your favourites follow you to every device.")
    : "Your payment went through. Your plan can take a minute to appear — refresh the page shortly. A receipt is on its way to your email.";
  openModal(`<button class="icon-btn m-x" data-mclose aria-label="Close">${I.x}</button>
    <div class="m-welcome">
      <span class="pw-icon ${kind === "founder" ? "" : "pw-icon--red"}">${kind === "founder" ? I.star : "♥"}</span>
      <h2 class="m-title">${title}${s?.name && kind !== "donation" ? `, ${esc(s.name)}` : ""}</h2>
      ${kind !== "donation" && ok ? founderBadge(s) : ""}
      <p class="m-sub">${line}</p>
    </div>
    <button class="btn btn--accent m-btn" data-mclose>Continue reading</button>`);
}

/* ================= saved lists (NOW · 08) ================= */
// store "lists": [{ id, name, items: [sourceId] }]. Everyone who can save has
// one list ("Saved"); Founders can add their own (Morning read, Deep dives…).
export function lists() {
  let l = ctx.store.get("lists", null);
  if (!Array.isArray(l) || !l.length) l = [{ id: "saved", name: "Saved", items: [] }];
  return l;
}
const saveLists = (l) => { ctx.store.set("lists", l); ctx.refresh(); pushLists(); };
export const savedIds = () => [...new Set(lists().flatMap((l) => l.items))];
function migrateSaved() {
  const old = ctx.store.get("saved", null);
  if (Array.isArray(old) && old.length && !ctx.store.get("lists", null)) ctx.store.set("lists", [{ id: "saved", name: "Saved", items: old }]);
}
export function toggleSaved(s) {
  const l = lists();
  if (savedIds().includes(s.id)) { l.forEach((x) => (x.items = x.items.filter((id) => id !== s.id))); saveLists(l); return false; }
  const target = l.find((x) => x.id === ctx.store.get("lastList", l[0].id)) || l[0];
  target.items.unshift(s.id); saveLists(l);
  return target;
}
export function moveToList(sourceId, listId) {
  const l = lists(); l.forEach((x) => (x.items = x.items.filter((id) => id !== sourceId)));
  const t = l.find((x) => x.id === listId); t.items.unshift(sourceId); ctx.store.set("lastList", listId); saveLists(l);
}
export function newList(name) {
  const l = lists(); const id = "l" + Date.now().toString(36);
  l.push({ id, name: name.trim().slice(0, 40) || "New list", items: [] }); saveLists(l); return id;
}
export function renameList(id, name) { const l = lists(); const x = l.find((y) => y.id === id); if (x && name.trim()) { x.name = name.trim().slice(0, 40); saveLists(l); } }
export function deleteList(id) {
  let l = lists(); if (l.length < 2) return;
  const gone = l.find((x) => x.id === id); l = l.filter((x) => x.id !== id);
  l[0].items = [...new Set([...l[0].items, ...gone.items])]; saveLists(l);
}

/** The Saved tab's contents (left column). */
export function savedListHTML(rowHTML) {
  if (!canSave()) {
    return `<li class="gate">
      <span class="gate__icon">${I.star}</span>
      <strong>Keep your favourite sites here</strong>
      <p>Saved favourites come with Supporter and Founder. Saorsa itself stays free to read.</p>
      <button class="btn btn--accent" data-gate="plans">See options</button>
      ${plan() === "anon" ? '<button class="m-textlink" data-gate="signin">Already a member? Sign in</button>' : ""}
    </li>`;
  }
  const l = lists();
  const founder = canMakeLists();
  const body = l.map((x) => {
    const rows = x.items.map(ctx.findById).filter(Boolean);
    return `<li class="list-head" data-list="${x.id}"><span>${esc(x.name)}<small> · ${rows.length}</small></span>${founder ? `<button class="icon-btn" data-listmenu="${x.id}" aria-label="List options">${I.dots}</button>` : ""}</li>`
      + (rows.length ? rows.map((s) => rowHTML(s, { star: true, list: x.id })).join("") : '<li class="list__empty list__empty--sm">Nothing here yet.</li>');
  }).join("");
  return body + (founder ? `<li><button class="new-list" data-newlist>${I.plus} New list</button></li>` : "")
    + `<li class="synced">${I.star}<span>${PREVIEW ? "Saved on this device · syncs once accounts are live" : "Synced across your devices"}</span></li>`;
}

/** Handles clicks inside the Saved tab. Returns true if it dealt with it. */
export function handleSavedClick(e) {
  const g = e.target.closest("[data-gate]");
  if (g) { g.dataset.gate === "plans" ? openPaywall() : openSignIn(); return true; }
  const star = e.target.closest("[data-unsave]");
  if (star) { const s = ctx.findById(star.dataset.unsave); if (s) { toggleSaved(s); ctx.toast(`Removed ${s.domain} from Saved.`); } return true; }
  if (e.target.closest("[data-newlist]")) {
    const name = prompt("Name the new list", "Morning read");
    if (name !== null) { newList(name); ctx.toast(`List “${name.trim() || "New list"}” added.`); }
    return true;
  }
  const lm = e.target.closest("[data-listmenu]");
  if (lm) { listMenu(lm); return true; }
  return false;
}

function listMenu(btn) {
  const id = btn.dataset.listmenu;
  const x = lists().find((y) => y.id === id); if (!x) return;
  document.querySelector(".pop-menu")?.remove();
  const menu = document.createElement("div");
  menu.className = "pop-menu";
  menu.innerHTML = `<button data-a="rename">Rename</button>${lists().length > 1 ? '<button data-a="delete" class="danger">Delete list</button>' : ""}<button data-a="default">Save new sites here</button>`;
  document.body.appendChild(menu);
  const r = btn.getBoundingClientRect();
  menu.style.left = Math.min(r.right - menu.offsetWidth, innerWidth - menu.offsetWidth - 8) + "px";
  menu.style.top = r.bottom + 4 + "px";
  const close = () => { menu.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = (e) => { if (!menu.contains(e.target)) close(); };
  setTimeout(() => document.addEventListener("pointerdown", outside, true));
  menu.addEventListener("click", (e) => {
    const a = e.target.closest("[data-a]")?.dataset.a; if (!a) return; close();
    if (a === "rename") { const n = prompt("Rename list", x.name); if (n) renameList(id, n); }
    if (a === "delete" && confirm(`Delete “${x.name}”? Its sites move to “${lists().find((y) => y.id !== id).name}”.`)) deleteList(id);
    if (a === "default") { ctx.store.set("lastList", id); ctx.toast(`New saves go to “${x.name}”.`); }
  });
}

/** After saving: offer to move it to another list (Founders with 2+ lists). */
export function afterSaveToast(s, target) {
  const l = lists();
  if (l.length > 1) ctx.toast(target.name === "Saved" ? "Saved." : `Saved to ${target.name}.`, { label: "Change list", fn: () => pickList(s) });
  else ctx.toast("Saved.");
}
function pickList(s) {
  openModal(`<button class="icon-btn m-x" data-mclose aria-label="Close">${I.x}</button>
    <h2 class="m-title">Save ${esc(s.domain)} to…</h2>
    <div class="pick-lists">${lists().map((x) => `<button class="m-link" data-to="${x.id}">${esc(x.name)}<small>${x.items.length}</small></button>`).join("")}</div>`);
  $("modalRoot").querySelector(".pick-lists").addEventListener("click", (e) => {
    const b = e.target.closest("[data-to]"); if (!b) return;
    moveToList(s.id, b.dataset.to); closeModal(); ctx.toast(`Moved to ${lists().find((x) => x.id === b.dataset.to).name}.`);
  });
}

/* ================= account area: now full-window, see area.js ================= */
export function openAccount(page = "overview") {
  if (!getSession() && page === "overview") return openSignIn();
  ctx.openArea(page);
}
export function closeAccount() { ctx.closeArea(); }
