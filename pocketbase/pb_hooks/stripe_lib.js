// Shared helpers for stripe.pb.js (loaded with require; not a hook file itself).
// Settings come from /opt/pocketbase/.env (see deploy/STRIPE.md) — never from code.

const SITE = "https://saorsa.space";
const FOUNDER_LIMIT = 1000;

function env(name) { return String($os.getenv(name) || "").trim(); }

/** Stripe wants form encoding with brackets: line_items[0][price]=… */
function form(obj, prefix, out) {
  out = out || [];
  for (const k in obj) {
    const v = obj[k];
    if (v === undefined || v === null || v === "") continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === "object") form(v, key, out);
    else out.push(encodeURIComponent(key) + "=" + encodeURIComponent(String(v)));
  }
  return out.join("&");
}

/** Call the Stripe API. Throws with Stripe's own message on failure. */
function stripe(method, path, params) {
  const key = env("STRIPE_SECRET_KEY");
  if (!key) throw new Error("Stripe isn't set up yet");
  const body = params ? form(params) : "";
  const res = $http.send({
    url: "https://api.stripe.com/v1" + path + (method === "GET" && body ? "?" + body : ""),
    method,
    body: method === "GET" ? "" : body,
    headers: { Authorization: "Bearer " + key, "Content-Type": "application/x-www-form-urlencoded" },
    timeout: 20,
  });
  const data = res.json || {};
  if (res.statusCode >= 400) throw new Error((data.error && data.error.message) || ("Stripe error " + res.statusCode));
  return data;
}

/** Checks the Stripe-Signature header (HMAC-SHA256 of "timestamp.payload"). */
function verifySignature(raw, header) {
  const secret = env("STRIPE_WEBHOOK_SECRET");
  if (!secret || !header) return false;
  let t = "", sigs = [];
  String(header).split(",").forEach((part) => {
    const [k, v] = part.split("=");
    if (k === "t") t = v;
    if (k === "v1") sigs.push(v);
  });
  if (!t || !sigs.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > 600) return false; // older than 10 minutes
  const expected = $security.hs256(t + "." + raw, secret);
  return sigs.some((s) => $security.equal(s, expected));
}

function foundersSoFar() {
  try { return $app.countRecords("users", $dbx.hashExp({ founder: true })); } catch (_) { return 0; }
}
function nextFounderNumber() {
  try {
    const top = $app.findRecordsByFilter("users", "founder_number > 0", "-founder_number", 1, 0);
    return top.length ? top[0].getInt("founder_number") + 1 : 1;
  } catch (_) { return 1; }
}

/** Email every admin (uses the same Brevo SMTP as the other alerts). */
function tellAdmins(subject, text) {
  try {
    const admins = $app.findAllRecords("_superusers");
    const from = $app.settings().meta;
    for (const a of admins) {
      $app.newMailClient().send(new MailerMessage({
        from: { address: from.senderAddress, name: from.senderName },
        to: [{ address: a.email() }],
        subject,
        html: `<div style="font-family:Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5">${String(text).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(/\n/g, "<br>")}</div>`,
      }));
    }
  } catch (e) { console.log("stripe: couldn't email admins", e); }
}

module.exports = { SITE, FOUNDER_LIMIT, env, stripe, verifySignature, foundersSoFar, nextFounderNumber, tellAdmins };
