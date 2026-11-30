# Setting up Stripe for Saorsa

Supporter (£3 a month), Founder (£24.99 once, first 1,000) and one-off donations go
through Stripe Checkout. When a payment completes, Stripe tells PocketBase
(the webhook) and the reader's account becomes Supporter or Founder by itself.

Do everything in **Test mode** first (toggle at the top right of the Stripe
dashboard), check it works with a test card, then repeat steps 2–6 in Live mode.

Keep all keys on the server only. Never paste them into chat, email or the code.

---

## 1. Stripe account

1. Create a Stripe account for Saorsa (separate from any other business).
2. Settings → Business: add the limited company details, bank account for payouts,
   and the public business name "Saorsa" with `saorsa.space` as the website.
3. Settings → Branding: logo, accent colour `#50bfe3`, so Checkout looks like Saorsa.

## 2. Products and prices

Product catalogue → **+ Add product**

| Product   | Price                              | Copy this            |
|-----------|------------------------------------|----------------------|
| Supporter | £3.00 GBP, **Recurring**, Monthly  | the Price ID `price_…` |
| Founder   | £24.99.00 GBP, **One-off**            | the Price ID `price_…` |

Donations need no product: the site sends the amount the reader picked.

## 3. Payment methods

Settings → Payments → Payment methods: switch on **Cards, Apple Pay, Google Pay**
and **PayPal** (if offered for your account). Checkout shows whichever apply.

## 4. Customer portal (lets Supporters change card or cancel)

Settings → Billing → **Customer portal** → turn on: update payment method,
cancel subscriptions (at end of period), view invoices. Save.

## 5. Webhook

Developers → Webhooks → **+ Add endpoint**

- Endpoint URL: `https://api.saorsa.space/api/saorsa/stripe-webhook`
- Events:
  - `checkout.session.completed`
  - `customer.subscription.updated`
  - `customer.subscription.deleted`

Then open the endpoint and **Reveal** the signing secret `whsec_…`.

## 6. Put the keys on the server

Developers → API keys: copy the **Secret key** (`sk_test_…` in test mode).

In the **WHM Terminal as root**:

```
nano /opt/pocketbase/.env
```

Type these four lines, using your own values, then Ctrl+O, Enter, Ctrl+X:

```
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_SUPPORTER=price_...
STRIPE_PRICE_FOUNDER=price_...
```

Lock the file so only root can read it, and tell PocketBase to load it:

```
chmod 600 /opt/pocketbase/.env
grep -q EnvironmentFile /etc/systemd/system/pocketbase.service || sed -i '/^\[Service\]/a EnvironmentFile=/opt/pocketbase/.env' /etc/systemd/system/pocketbase.service
systemctl daemon-reload
```

## 7. Install the new server files

After cPanel → Git → **Update from Remote** → **Deploy HEAD Commit**:

```
cp /home/saorspace/repositories/saorsa/pocketbase/pb_migrations/1763460005_stripe.js /opt/pocketbase/pb_migrations/
cp /home/saorspace/repositories/saorsa/pocketbase/pb_hooks/stripe.pb.js /home/saorspace/repositories/saorsa/pocketbase/pb_hooks/stripe_lib.js /opt/pocketbase/pb_hooks/
systemctl restart pocketbase
```

Check (after a few seconds):

```
systemctl status pocketbase
curl -s http://127.0.0.1:8090/api/saorsa/payments
```

`{"ready":true,"foundersLeft":1000}` (or fewer if you've marked Founders) means it's ready.

## 8. Test

On saorsa.space, signed in with a test account:

- **Support monthly** → Stripe Checkout → card `4242 4242 4242 4242`, any future
  date, any CVC, any postcode → you return to Saorsa with a thank-you, and the
  account shows Supporter. Membership → **Manage or cancel** opens Stripe's page.
- **Become a Founder** on another test account → Founder #0001 (or the next number).
- **Donate £5** (signed out is fine).
- Stripe → Developers → Webhooks → the endpoint should show the events as **200**.
- You get an email for each new Founder, Supporter and donation.

## 9. Go live

Switch Stripe to Live mode, repeat steps 2, 4 and 5 (live prices, portal, webhook
with its own new `whsec_…`), then update `/opt/pocketbase/.env` with the live
`sk_live_…`, live `whsec_…` and live price IDs, and `systemctl restart pocketbase`.

Test accounts you made Supporter/Founder in test mode: untick them in the
PocketBase admin (users) before launch.
