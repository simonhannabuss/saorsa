/// <reference path="../pb_data/types.d.ts" />
// Stripe payments for Saorsa (see deploy/STRIPE.md for the one-off setup).
//
//   POST /api/saorsa/checkout   { kind: "supporter" | "founder" | "donation", amount? }
//        → { url } of a Stripe Checkout page. Supporter and Founder need a signed-in reader.
//   POST /api/saorsa/billing    → { url } of Stripe's page to manage / cancel a subscription
//   POST /api/saorsa/stripe-webhook   (Stripe calls this) — turns payments into plans:
//        checkout.session.completed      → Founder (with the next number) or Supporter
//        customer.subscription.updated   → Supporter on/off by subscription status
//        customer.subscription.deleted   → Supporter off
//   GET  /api/saorsa/payments   → { ready, foundersLeft } so the site knows what to show
//
// Each handler runs on its own, so the shared helpers are required inside it.

routerAdd("GET", "/api/saorsa/payments", (e) => {
  const L = require(`${__hooks}/stripe_lib.js`);
  const ready = !!(L.env("STRIPE_SECRET_KEY") && L.env("STRIPE_PRICE_SUPPORTER") && L.env("STRIPE_PRICE_FOUNDER"));
  return e.json(200, { ready, foundersLeft: Math.max(0, L.FOUNDER_LIMIT - L.foundersSoFar()) });
});

routerAdd("POST", "/api/saorsa/checkout", (e) => {
  const L = require(`${__hooks}/stripe_lib.js`);
  const info = e.requestInfo();
  const kind = String(info.body.kind || "");
  const user = e.auth && e.auth.collection().name === "users" ? e.auth : null;
  if (!L.env("STRIPE_SECRET_KEY")) return e.json(503, { message: "Payments aren’t set up yet." });

  const back = `${L.SITE}/#/thanks/${kind}?session={CHECKOUT_SESSION_ID}`;
  const cancel = `${L.SITE}/#/membership`;
  const p = { success_url: back, cancel_url: cancel, "allow_promotion_codes": "true", metadata: { kind } };

  if (kind === "supporter" || kind === "founder") {
    if (!user) return e.json(401, { message: "Sign in first, so the plan can go on your account." });
    if (kind === "founder" && user.getBool("founder")) return e.json(400, { message: "You’re already a Founder — thank you!" });
    if (kind === "supporter" && (user.getBool("supporter") || user.getBool("founder"))) return e.json(400, { message: "Your plan already includes this." });
    if (kind === "founder" && L.foundersSoFar() >= L.FOUNDER_LIMIT) return e.json(409, { message: "All 1,000 Founder places have gone. Supporter is still open." });
    const price = L.env(kind === "founder" ? "STRIPE_PRICE_FOUNDER" : "STRIPE_PRICE_SUPPORTER");
    if (!price) return e.json(503, { message: "Payments aren’t set up yet." });
    p.client_reference_id = user.id;
    p.metadata.user = user.id;
    p.line_items = { 0: { price, quantity: 1 } };
    const cust = user.getString("stripe_customer");
    if (cust) p.customer = cust; else p.customer_email = user.email();
    if (kind === "supporter") {
      p.mode = "subscription";
      p.subscription_data = { metadata: { user: user.id } };
    } else {
      p.mode = "payment";
      if (!cust) p.customer_creation = "always";
      p.payment_intent_data = { metadata: { user: user.id, kind } };
    }
  } else if (kind === "donation") {
    const custom = L.env("STRIPE_PRICE_DONATION_CUSTOM");
    const amount = Number(info.body.amount);
    p.mode = "payment";
    p.submit_type = "donate";
    if (user) { p.client_reference_id = user.id; p.metadata.user = user.id; p.customer_email = user.email(); }
    if (Number.isFinite(amount) && amount >= 1 && amount <= 1000) {
      p.line_items = { 0: { quantity: 1, price_data: { currency: "gbp", unit_amount: Math.round(amount * 100), product_data: { name: "Donation to Saorsa", description: "Keeps Saorsa free to read — thank you." } } } };
    } else if (custom) {
      p.line_items = { 0: { price: custom, quantity: 1 } }; // "customer chooses the amount" price
    } else {
      return e.json(400, { message: "Pick an amount between £1 and £1,000." });
    }
  } else {
    return e.json(400, { message: "Unknown payment." });
  }

  try {
    const s = L.stripe("POST", "/checkout/sessions", p);
    return e.json(200, { url: s.url });
  } catch (err) {
    e.app.logger().error("Stripe checkout failed", "error", String(err));
    return e.json(502, { message: "Couldn’t start the checkout just now. Please try again." });
  }
}, $apis.bodyLimit(16 * 1024));

routerAdd("POST", "/api/saorsa/billing", (e) => {
  const L = require(`${__hooks}/stripe_lib.js`);
  const user = e.auth && e.auth.collection().name === "users" ? e.auth : null;
  if (!user) return e.json(401, { message: "Sign in first." });
  const cust = user.getString("stripe_customer");
  if (!cust) return e.json(404, { message: "There’s no subscription on this account yet." });
  try {
    const s = L.stripe("POST", "/billing_portal/sessions", { customer: cust, return_url: `${L.SITE}/#/membership` });
    return e.json(200, { url: s.url });
  } catch (err) {
    e.app.logger().error("Stripe billing portal failed", "error", String(err));
    return e.json(502, { message: "Couldn’t open the billing page just now. Please try again." });
  }
});

routerAdd("POST", "/api/saorsa/stripe-webhook", (e) => {
  const L = require(`${__hooks}/stripe_lib.js`);
  const raw = readerToString(e.request.body);
  if (!L.verifySignature(raw, e.request.header.get("Stripe-Signature"))) return e.json(400, { message: "bad signature" });
  let ev;
  try { ev = JSON.parse(raw); } catch (_) { return e.json(400, { message: "bad json" }); }
  const obj = (ev.data && ev.data.object) || {};
  const findUser = (id) => { try { return id ? e.app.findRecordById("users", id) : null; } catch (_) { return null; } };
  const bySub = (sub) => { try { return e.app.findFirstRecordByFilter("users", "stripe_subscription = {:s}", { s: sub }); } catch (_) { return null; } };

  try {
    if (ev.type === "checkout.session.completed" && obj.payment_status !== "unpaid") {
      const kind = obj.metadata && obj.metadata.kind;
      const u = findUser((obj.metadata && obj.metadata.user) || obj.client_reference_id);
      if (u && obj.customer) u.set("stripe_customer", obj.customer);
      if (kind === "founder" && u) {
        if (!u.getBool("founder")) {
          u.set("founder", true);
          u.set("founder_number", L.nextFounderNumber());
          e.app.save(u);
          L.tellAdmins(`Saorsa · New Founder #${u.getInt("founder_number")}`, `${u.getString("name") || ""} <${u.email()}> became Founder #${u.getInt("founder_number")} (${((obj.amount_total || 0) / 100).toFixed(2)} ${String(obj.currency || "").toUpperCase()}).`);
        } else e.app.save(u);
      } else if (kind === "supporter" && u) {
        u.set("supporter", true);
        if (obj.subscription) u.set("stripe_subscription", obj.subscription);
        e.app.save(u);
        L.tellAdmins("Saorsa · New Supporter", `${u.getString("name") || ""} <${u.email()}> is now a Supporter.`);
      } else if (kind === "donation") {
        const amt = ((obj.amount_total || 0) / 100).toFixed(2) + " " + String(obj.currency || "").toUpperCase();
        L.tellAdmins(`Saorsa · Donation ${amt}`, `A one-off donation of ${amt}${obj.customer_details && obj.customer_details.email ? ` from ${obj.customer_details.email}` : ""}. Thank you, reader!`);
      }
    }
    if (ev.type === "customer.subscription.updated" || ev.type === "customer.subscription.deleted") {
      const u = bySub(obj.id) || findUser(obj.metadata && obj.metadata.user);
      if (u) {
        const live = ev.type === "customer.subscription.updated" && ["active", "trialing", "past_due"].indexOf(obj.status) >= 0;
        u.set("supporter", live);
        if (live) u.set("stripe_subscription", obj.id);
        e.app.save(u);
        if (!live) L.tellAdmins("Saorsa · Supporter ended", `${u.email()}'s Supporter subscription has ended (${obj.status}).`);
      }
    }
  } catch (err) {
    e.app.logger().error("Stripe webhook failed", "type", ev.type, "error", String(err));
    return e.json(500, { message: "failed" }); // Stripe will retry
  }
  return e.json(200, { received: true });
});
