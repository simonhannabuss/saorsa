/// <reference path="../pb_data/types.d.ts" />
// Stripe payments.
// 1. Plan fields can only be changed by the server (the Stripe webhook or you
//    in the admin) — never by a reader through the API. Before this, a signed-in
//    reader could have marked their own account as Founder.
// 2. Two hidden fields remember each member's Stripe customer and subscription,
//    so Supporters can manage or cancel their subscription.
const LOCKED = ["founder", "supporter", "founder_number", "stripe_customer", "stripe_subscription", "verified"];
const untouched = LOCKED.map((f) => `@request.body.${f}:isset = false`).join(" && ");

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  if (!users.fields.getByName("stripe_customer")) users.fields.add(new TextField({ name: "stripe_customer", hidden: true }));
  if (!users.fields.getByName("stripe_subscription")) users.fields.add(new TextField({ name: "stripe_subscription", hidden: true }));
  users.createRule = untouched;
  users.updateRule = `id = @request.auth.id && ${untouched}`;
  app.save(users);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.createRule = "";
  users.updateRule = "id = @request.auth.id";
  app.save(users);
});
