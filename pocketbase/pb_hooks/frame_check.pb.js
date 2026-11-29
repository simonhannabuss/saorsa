/// <reference path="../pb_data/types.d.ts" />
// GET /api/saorsa/frame-check?url=https://site.com/
// Tells the front end whether a source allows itself to be shown inside Saorsa.
// Some publishers send X-Frame-Options or a CSP frame-ancestors rule; the
// browser then shows a blank "sad page" with no way for Saorsa to notice.
// Only sites in the `sources` collection are checked (so this can't be used
// to fetch arbitrary addresses), and answers are cached for 12 hours.
// Reply: { ok: true | false | null, reason }
routerAdd("GET", "/api/saorsa/frame-check", (e) => {
  const raw = String(e.request.url.query().get("url") || "");
  const m = raw.match(/^https?:\/\/([^\/?#:]+)/i);
  if (!m) return e.json(400, { ok: null, reason: "bad url" });
  const host = m[1].toLowerCase();
  const bare = host.replace(/^www\./, "");

  let known = null;
  for (const d of [host, bare, "www." + bare]) {
    try { known = $app.findFirstRecordByFilter("sources", "domain = {:d}", { d }); break; } catch (_) {}
  }
  if (!known) return e.json(200, { ok: null, reason: "not a Saorsa source" });

  const key = "frame:" + bare;
  const hit = $app.store().get(key);
  if (hit && Date.now() - hit.t < 12 * 3600 * 1000) return e.json(200, { ok: hit.ok, reason: hit.reason, cached: true });

  let ok = null, reason = "";
  try {
    const res = $http.send({
      url: raw, method: "GET", timeout: 8,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; SaorsaFrameCheck/1.0; +https://saorsa.space)" },
    });
    const h = {};
    for (const k in res.headers) { const v = res.headers[k]; h[k.toLowerCase()] = Array.isArray(v) ? v.join(",") : String(v); }
    const xfo = (h["x-frame-options"] || "").toLowerCase().trim();
    const csp = (h["content-security-policy"] || "").toLowerCase();
    const fa = (csp.match(/frame-ancestors([^;]*)/) || [])[1];
    if (xfo && xfo !== "allowall") { ok = false; reason = "x-frame-options: " + xfo; }
    else if (fa !== undefined) {
      const v = fa.trim();
      const allows = v.split(/\s+/).some((t) => t === "*" || t === "https:" || t.includes("saorsa.space"));
      ok = allows; reason = "frame-ancestors " + (v || "(empty)");
    } else ok = true;
    if (res.statusCode >= 500) { ok = null; reason = "site error " + res.statusCode; }
  } catch (err) {
    ok = null; reason = "couldn't reach the site";
  }
  if (ok !== null) $app.store().set(key, { ok, reason, t: Date.now() });
  return e.json(200, { ok, reason });
});
