/// <reference path="../pb_data/types.d.ts" />
// Saved lists sync (Supporters & Founders).
// Tightens the rules so a reader can only ever create or move lists for their
// own account, and adds a sort order so lists come back in the same order.
migrate((app) => {
  const c = app.findCollectionByNameOrId("saved_lists");
  c.createRule = "@request.auth.id != '' && (@request.auth.founder = true || @request.auth.supporter = true) && @request.body.user = @request.auth.id";
  c.updateRule = "user = @request.auth.id && (@request.body.user:isset = false || @request.body.user = @request.auth.id)";
  if (!c.fields.getByName("position")) c.fields.add(new NumberField({ name: "position", onlyInt: true }));
  app.save(c);
}, (app) => {});
