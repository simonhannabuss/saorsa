/// <reference path="../pb_data/types.d.ts" />
// Password sign-in (with the emailed code kept as a backup).
// - turns password sign-in on for readers (email + password, at least 10 characters)
// - branded "confirm your email" and "set a new password" emails; their links
//   open saorsa.space, which finishes the job (#/verify/TOKEN, #/reset/TOKEN)
// - turns on PocketBase's built-in rate limiting so passwords can't be guessed endlessly
const wrap = (title, text, button, url, foot) => `
<div style="margin:0;padding:32px 16px;background:#1c1c1e;font-family:Quicksand,Helvetica,Arial,sans-serif;color:#ffffff">
  <div style="max-width:440px;margin:0 auto;background:#2c2c2c;border-radius:16px;padding:32px 28px;text-align:center">
    <div style="font-family:Raleway,Helvetica,Arial,sans-serif;font-weight:700;letter-spacing:.32em;font-size:20px;margin-bottom:24px">SAORSA</div>
    <h1 style="margin:0 0 8px;font-size:20px;font-weight:700">${title}</h1>
    <p style="margin:0 0 24px;font-size:14px;line-height:1.5;color:#c6c6cb">${text}</p>
    <a href="${url}" style="display:inline-block;padding:13px 26px;border-radius:10px;background:#50bfe3;color:#0d2a33;font-weight:700;font-size:15px;text-decoration:none">${button}</a>
    <p style="margin:24px 0 0;font-size:12px;line-height:1.5;color:#a3a3aa">${foot}</p>
  </div>
  <p style="max-width:440px;margin:16px auto 0;text-align:center;font-size:11px;color:#a3a3aa">Saorsa · independent media, one window · <a href="https://saorsa.space" style="color:#a3a3aa">saorsa.space</a></p>
</div>`;

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");
  users.passwordAuth = { enabled: true, identityFields: ["email"] };
  const pw = users.fields.getByName("password");
  if (pw) pw.min = 10;
  users.verificationTemplate = {
    subject: "Confirm your email for Saorsa",
    body: wrap("Confirm your email", "Tap the button to confirm this is your email address. It keeps your account safe and lets you reset your password.",
      "Confirm email", "https://saorsa.space/#/verify/{TOKEN}", "If you didn’t create a Saorsa account, you can ignore this email."),
  };
  users.resetPasswordTemplate = {
    subject: "Set a new Saorsa password",
    body: wrap("Set a new password", "Someone (hopefully you) asked to set a new password for your Saorsa account. The link works for 30 minutes.",
      "Set new password", "https://saorsa.space/#/reset/{TOKEN}", "If you didn’t ask for this, ignore this email — your password won’t change."),
  };
  users.passwordResetToken.duration = 1800;
  app.save(users);

  const settings = app.settings();
  settings.rateLimits.enabled = true;
  app.save(settings);
}, (app) => {
  const users = app.findCollectionByNameOrId("users");
  users.passwordAuth = { enabled: false, identityFields: ["email"] };
  app.save(users);
});
