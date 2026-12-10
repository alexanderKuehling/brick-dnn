# Paid plans with Paddle

A server can sell its [plans](training.md#plans-and-limits) as monthly subscriptions. The
payments run through [Paddle Billing](https://www.paddle.com): Paddle is the *merchant of
record*, i.e. the seller. It shows the checkout, takes the payment, charges and pays the VAT of
the buyer's country, sends the invoice and handles refunds; the operator gets payouts from
Paddle. Brick DNN only learns which subscription an account has and gives it the matching plan.

**The whole feature is off unless it is configured**, and then the app looks and behaves as
without it: no prices, no pricing page, no request to Paddle, and every billing endpoint except
`GET /api/billing/` answers 404.

- [How it works](#how-it-works)
- [Settings](#settings)
- [Setting it up, step by step](#setting-it-up-step-by-step)
- [Running it](#running-it)
- [Where limits lead](#where-limits-lead)
- [Paying per year](#paying-per-year)
- [A plan for some months, paid once](#a-plan-for-some-months-paid-once)
- [What plans gate](#what-plans-gate)
- [The prices to create in Paddle](#the-prices-to-create-in-paddle)
- [Overage](#overage-compute-beyond-the-allowance)
- [Privacy and legal texts](#privacy-and-legal-texts)

## How it works

1. **Plans** come from `BRICKDNN_PLANS` (limits and the prices that are *shown*). Each paid
   plan gets a *price* in Paddle's catalog; `BRICKDNN_PADDLE_PRICES` says which Paddle price
   belongs to which plan. The plan without a price there is the free plan
   (`BRICKDNN_DEFAULT_PLAN`). What a customer really pays is the price in Paddle: keep the two
   in line (`manage.py billing_sync --check` compares them).
2. **Checkout.** `/pricing` lists the plans. A logged-in user chooses one; the server creates
   a *customer* at Paddle with the account's e-mail address (once) and tells the browser the
   price and the customer. Only then does the browser load Paddle.js from `cdn.paddle.com` and
   open Paddle's overlay checkout. Payment data is entered there and never reaches this server.
3. **Notifications.** Paddle reports every change of a subscription to
   `/api/billing/paddle/webhook/`. The server checks the signature (HMAC-SHA256 with the
   secret of the notification destination, over the body as received, at most
   `BRICKDNN_PADDLE_WEBHOOK_TOLERANCE` seconds old), processes each event once, ignores events
   that are older than what it already knows, and sets the account's plan:

   | Paddle says                         | The account has                                        |
   | ----------------------------------- | ------------------------------------------------------ |
   | `active`, `trialing`                | the plan of the subscription's price                   |
   | a cancellation is scheduled         | the plan until Paddle reports the end of the period    |
   | `past_due` (a payment failed)       | the plan for `BRICKDNN_PADDLE_GRACE_DAYS`, then free   |
   | `paused`, `canceled`                | the free plan                                          |

   Nothing the browser says is trusted: a subscription only counts for the account whose
   Paddle customer it belongs to (the server created that customer), and the plan comes from
   the price Paddle reports. Nothing is deleted when a plan ends; the limits of the free plan
   apply (uploads are refused while more is stored than the free plan allows).
4. **The settings** ("Plan & usage", `/settings/plan`) show the plan and when it renews or
   ends; their "Compare plans" leads to the pricing page, which changes the plan (an upgrade is
   charged pro rata at once, a downgrade is credited to the next invoice; an upgrade whose
   charge would be below Paddle's minimum of about 70 US cents, e.g. after a credit, is added
   to the next invoice instead; the dialog shows the amount Paddle previews). Their card
   "Billing" cancels to the end of the paid period, takes a cancellation back, and opens
   Paddle's customer portal for the payment method and the invoices.
5. **Once a day** the `cleanup` service runs `manage.py billing_sync`: it asks Paddle for
   every subscription again (in case a notification was lost), ends grace periods and bills
   [overage](#overage-compute-beyond-the-allowance).

Accounts marked **unlimited** (staff by default, or `manage.py set_plan <user> --unlimited`)
cannot buy a plan and are never changed by billing. A plan the operator sets by hand stays
until that account's own subscription changes. **Deleting an account** cancels its
subscription at Paddle at once; if Paddle cannot be reached, the deletion is refused (and can
be repeated), because otherwise somebody would go on paying for an account that no longer
exists. Accounts with a subscription are never deleted for inactivity.

## Settings

| Variable | Where | Meaning |
| --- | --- | --- |
| `BRICKDNN_PADDLE_ENV` | site settings or `.env` | `sandbox` (Paddle's test system) or `live` |
| `BRICKDNN_PADDLE_CLIENT_TOKEN` | site settings or `.env` | Client-side token for Paddle.js (`test_…` / `live_…`); public |
| `BRICKDNN_PADDLE_PRICES` | site settings or `.env` | `starter=pri_…,plus=pri_…,pro=pri_…`: the Paddle price of each paid plan. Several prices of one plan are separated by `\|`: the first is sold, the others stay valid for whoever subscribed to them (after a price change) |
| `BRICKDNN_PADDLE_PRICES_YEARLY` | site settings or `.env`, optional | `plus=pri_…,pro=pri_…`: the yearly Paddle price of the plans that can be paid per year too ([Paying per year](#paying-per-year)). Unset: plans are sold per month only |
| `BRICKDNN_PADDLE_PRICES_PASS` | site settings or `.env`, optional | `starter=pri_…`: the one-time Paddle price of the plans that can be bought for some months without a subscription ([a semester pass](#a-plan-for-some-months-paid-once)). Unset: no pass is offered |
| `BRICKDNN_PLANS_ON_REQUEST` | site settings, optional | Offers named on the pricing page with a contact line and not sold in the app, as JSON: `[{"key": "team", "price": 149, "seats": 5}, {"key": "course"}]` (`price` per month as the operator invoices it; the pricing page shows it with the wording of its language file, e.g. brickdnn.com's small-business note, never "incl. VAT") |
| `BRICKDNN_PADDLE_OVERAGE_PRODUCT` | site settings or `.env` | Paddle product (`pro_…`) that overage is billed as; empty: overage is not offered |
| `BRICKDNN_PADDLE_API_KEY` | **`.env` only** | Server-side API key (secret) |
| `BRICKDNN_PADDLE_WEBHOOK_SECRET` | **`.env` only** | Secret of the notification destination (secret); two separated by a comma while rotating |
| `BRICKDNN_PADDLE_GRACE_DAYS` | optional, default `7` | Days an account keeps its plan after a failed payment |
| `BRICKDNN_PADDLE_WEBHOOK_TOLERANCE` | optional, default `300` | Seconds a notification's signature may be old (`0`: any age) |
| `BRICKDNN_PADDLE_OVERAGE_MIN_CHARGE` | optional, default `0.5` | Overage below this amount is not billed for a month |
| `BRICKDNN_BILLING_RATE`, `BRICKDNN_BILLING_WEBHOOK_RATE` | optional | Rate limits: `60/hour` per account for checkout and changes, `600/minute` per IP address for notifications |

"Site settings" is `deploy/sites/<domain>/settings.env` in the repository (public!), `.env`
is the file on the server. With the *Deploy server* workflow all of them, the secrets
included, can also be set as GitHub repository variables and secrets, which every deploy
writes into `.env` ([Settings from GitHub](../deploy/server/README.md#settings-from-github)). The two secrets are ignored if they appear in the site settings.
Billing is on only if the first three and the two secrets are set, every price belongs to an
existing plan and the token fits the environment; otherwise it stays off and
`manage.py check` (every start) and `manage.py billing_sync --check` say what is missing.

## Setting it up, step by step

Do everything in the **sandbox** first, then repeat it live: the sandbox is a separate Paddle
account with its own ids, tokens and keys, and no real money.

1. **Paddle account.** Sign up at paddle.com (live) and for a sandbox account (linked from
   Paddle's developer documentation). The live account needs identity and business
   verification and an approved website; that takes days, the sandbox works at once.
2. **Website approval** (live, *Checkout → Website approval*): request approval for the
   domain. Paddle looks at the site: it wants to see what is sold and for how much (the
   pricing page; switch billing on in the sandbox first so `/pricing` is there; brickdnn.com's
   landing page at `/` also lists the plans, from `frontend/landing/site.ts`), the terms of use, the privacy policy and a refund policy,
   all reachable without logging in. See [Privacy and legal texts](#privacy-and-legal-texts).
3. **Default payment link** (*Checkout → Checkout settings*): `https://<domain>/pricing`.
   Paddle sends customers there from its e-mails (e.g. to pay an open invoice); the pricing
   page then opens the checkout for that transaction.
4. **Products and prices** (*Catalog → Products*): one product per paid plan (e.g. "Brick DNN
   Starter"), each with one price: billed **monthly**, in the currency of
   `BRICKDNN_PRICE_CURRENCY`, with the amount of the plan in `BRICKDNN_PLANS` and tax
   **included in the price** (the app shows prices incl. VAT). Note the price ids (`pri_…`).
   For overage, one more product without a price (e.g. "Brick DNN extra compute"); note its
   id (`pro_…`).
5. **Client-side token** (*Developer tools → Authentication*): create one →
   `BRICKDNN_PADDLE_CLIENT_TOKEN`.
6. **API key** (same page): create one that may read and write customers, subscriptions and
   customer portal sessions and read products, prices and transactions (a refund names the
   transaction it pays back) → `BRICKDNN_PADDLE_API_KEY` in the
   server's `.env`.
7. **Notification destination** (*Developer tools → Notifications*): type *URL*,
   `https://<domain>/api/billing/paddle/webhook/`, with the events `subscription.created`,
   `subscription.activated`, `subscription.trialing`, `subscription.updated`,
   `subscription.past_due`, `subscription.paused`, `subscription.resumed`,
   `subscription.canceled`, `transaction.completed`, `transaction.payment_failed`,
   `adjustment.created` and `adjustment.updated` (refunds, see
   [Refunds](#refunds)). Its secret key → `BRICKDNN_PADDLE_WEBHOOK_SECRET` in the server's `.env`.
8. **Customer portal** (*Checkout → Customer portal*): leave it enabled; "Payment method and
   invoices" in the settings (Plan & usage) opens it.
9. **Settings.** Put `BRICKDNN_PADDLE_ENV`, `BRICKDNN_PADDLE_CLIENT_TOKEN`,
   `BRICKDNN_PADDLE_PRICES` and `BRICKDNN_PADDLE_OVERAGE_PRODUCT` into the site settings (the
   placeholders are there) or the `.env`, the two secrets into the `.env`, deploy, and check:

   ```bash
   docker compose exec backend python manage.py billing_sync --check
   ```

   It lists every price with its amount, currency, tax mode and interval as Paddle has them
   and says what does not fit the plans.
10. **Test in the sandbox:** buy a plan with Paddle's test card `4242 4242 4242 4242` (any
    future date, CVC `100`; Paddle's documentation lists more, e.g. cards that are declined
    or need 3-D Secure). Check that the settings (Plan & usage) show the plan within a few seconds,
    change the plan, cancel, continue, open the customer portal, and look at
    *Billing events* in the Django admin. Paddle's *Developer tools → Simulations* can send
    events such as a failed payment.
11. **Go live:** repeat steps 3 to 8 in the live account and replace the values
    (`BRICKDNN_PADDLE_ENV=live`, the live token, prices, product, key and secret). Sandbox
    subscriptions of test accounts end with the next daily run. Have the legal texts checked
    before (below).

## Running it

- **Django admin:** *Billing customers* (the subscription of each account as Paddle last
  reported it), *Billing events* (every notification and what was done with it) and *Overage
  charges*, all read-only and linked to the user. Refunds, credits and cancelling for a
  customer are done in Paddle; the notification brings the result.
- <a id="refunds"></a>**Refunds** are made in Paddle (or by Paddle on the customer's request).
  When Paddle reports a refund of the **whole** payment for a plan as approved
  (`adjustment.created`/`adjustment.updated` with the action `refund`, type `full`, status
  `approved`), the server reads the refunded transaction and, as the refund policy promises,
  ends the plan at once: a subscription is cancelled immediately at Paddle (its
  `subscription.canceled` notification follows), and a semester pass ends now (or loses its
  months if a second pass of the plan follows it). **Partial refunds** (e.g. a share for an
  outage), credits, chargebacks and refunds of overage charges change nothing and are only
  recorded in *Billing events*; to give money back without ending the plan, refund part of
  the payment. If Paddle cannot be reached, the notification is refused and Paddle sends it
  again; if it refuses to cancel, the log says so (cancel by hand in Paddle).
- **Logs** (`docker compose logs backend cleanup | grep Billing`): plan changes, refused
  notifications (wrong signature), events for customers no account has, charges.
- An event with the outcome *rejected* means that somebody paid in a way that does not belong
  to the account: a second subscription for an account that has one, or a checkout that named
  another account. Nothing was changed; look at it in Paddle and refund if needed.
- **Changing a price:** create a new price in Paddle and put it first:
  `plus=pri_new|pri_old`. New checkouts use the new one, existing subscribers keep theirs.
- **Notifications that did not arrive** are retried by Paddle; whatever is still missing is
  caught by the daily `billing_sync`, and the pricing page asks Paddle itself after a
  checkout when the notification takes longer than a few seconds.
- The `backend` and the `cleanup` service both need the Paddle settings **and the plans**
  (`BRICKDNN_PLANS`): `docker-compose.yml` passes both to both, and a server set up with
  `deploy/server` reads the public ones from the site settings. If the cleanup log says
  "paid plans are OFF, the settings are incomplete", that service lacks one of them.
- **Where users are led to the pricing page:** the header, the account menu ("Compare
  plans"), "Compare plans" in the settings (Plan & usage), the usage
  line of the training panel from 80 % of a limit, and the message of every limit a plan
  lifts ([Where limits lead](#where-limits-lead)).
- **Whether it works as a business:** `manage.py business_report` and *Business report* in
  the admin ([operations.md](operations.md)).

## Where limits lead

Wherever a limit of the plan stops a user, the message names the limit and, **only on a
server that sells plans**, the next plan that lifts it: the cheapest plan on sale that costs
at least what the account's plan costs, allows more of what ran out and has room for what was
asked for (the upload, the estimated training). It is shown with its price and what it
includes, and one button leads to `/pricing?plan=<key>`, where that plan is marked and its
button is the main one. Nothing opens by itself, and there are no banners or pop-ups: the
offer appears at the limit, in the usage line of the training panel and on the pricing page.

| Limit | Where it is met | Leads to |
| --- | --- | --- |
| Compute of the month (`cpu_time`) | starting a training, predictions; a run stopped by it | the next plan; for a paid plan also the switch for compute beyond it (overage), offered right there with the user's own limit; else the day it is back |
| Per training (`run_time`) | the check before the start (refused if even the low end of the estimate is above it, a warning if the estimate is); a run stopped at it | the plan whose trainings may run long enough |
| Storage (`storage`) | uploads, imports in the Data tab, starting a training (its weights need room), runs logged from scripts | the plan with room for it |
| Trainings at a time (`concurrent_trainings`) | starting a second training | the plan that trains more at a time |
| Trainings waiting (`queued_trainings`) | starting one more with the training queue | a plan that lets more wait, if there is one |
| Own budgets (`own_budget`, `token_budget`, `app_budget`, `overage_cap`) | as for compute | the settings (Plan & usage), where the user set them: never a plan |
| Limits of the server (`upload_size`, `external_runs`, `external_active_runs`, `external_points`, a busy server) | uploads, runs logged from scripts | nothing to buy: they are the same for every plan |

The REST API answers with the same in JSON (`code`, `limit`, `plan`, `upgrade`, see
[api.md](api.md#limits-in-answers)), the message for scripts and AI assistants names the plan
with its price and address, and the error of an MCP tool carries the JSON as
`structuredContent`. On a server without paid plans `upgrade` is null, no price appears
anywhere and `/pricing` says in a sentence that no plans are sold there.

## Paying per year

Optional, and off unless both are set:

1. In `BRICKDNN_PLANS`, `"price_per_year": <amount>` for each plan that can be paid per year
   (the amount that is shown, like `price`).
2. `BRICKDNN_PADDLE_PRICES_YEARLY=plus=pri_…,pro=pri_…`: for each of those plans a second
   price in Paddle, billed **yearly**, same currency, tax included.

The pricing page then has a switch *Monthly | Yearly*, with how much less a year costs at most
next to it. A yearly price is shown with what it
is per month and how much less than twelve months it costs, both computed from the two
prices. A plan without a yearly price keeps its monthly one and says "Only monthly".
`manage.py billing_sync --check` checks the yearly prices too (interval, amount, currency).

The plan and its monthly allowances are the same either way; only the price and the period
Paddle bills differ. Overage is still billed per calendar month. **A subscription keeps its
interval**: changing its plan moves it to the new plan's price for the same interval, and a
plan without such a price cannot be chosen. Moving a running subscription from monthly to
yearly (or back) is not offered here, because Paddle then starts a new period and bills it at
once; the way is to cancel to the end of the paid period and choose the plan again.

## A plan for some months, paid once

A semester pass: a plan for a fixed number of months for one payment, without a subscription.
Optional, and off unless both are set:

1. In `BRICKDNN_PLANS`, `"pass_price": <amount>` and `"pass_months": <months>` for the plan.
2. `BRICKDNN_PADDLE_PRICES_PASS=starter=pri_…`: a price in Paddle for that plan's product that
   is **not recurring** (one-time), same currency, tax included.

The plan's card on the pricing page then says "Or once: €39 for 6 months, without a
subscription" with a link that opens Paddle's checkout for that price. The checkout makes a
*transaction* at Paddle, no subscription. When Paddle reports it as completed
(`transaction.completed`, which the notification destination already sends), the account gets
the plan until the months are over (`pass_plan` and `pass_until` of its profile, visible and
editable in the admin). Nothing renews and nothing has to be cancelled; afterwards the limits
of the free plan apply and nothing is deleted. A second pass of the same plan follows the
first. A subscription, if the account has one, decides the plan while it runs; when it ends,
a pass that still runs is the plan again.

Limits of this: overage needs a subscription, so a pass has none (a full **refund** of a pass
in Paddle ends it at once, see [Refunds](#refunds)); and a notification that
never arrives is not caught by the daily `billing_sync`, which only knows subscriptions
(Paddle retries notifications for days; the transaction is visible in Paddle).

## What plans gate

Besides compute and storage, a plan can say what only some plans include (`"features"`) and
how much of something it allows (`"limits"`, a name that is missing is unlimited):

```json
"free":    {"…": "…", "limits": {"search_trials": 5, "predict_file_rows": 10000,
                                 "external_runs_per_month": 10, "collaborators": 1}},
"starter": {"…": "…", "features": ["share_comparisons"],
            "limits": {"search_trials": 20, "predict_file_rows": 1000000,
                       "external_runs_per_month": 200, "collaborators": 3}}
```

| Name | What it gates | Where it is enforced |
| --- | --- | --- |
| `search_trials` (limit) | Trials of one hyperparameter search (a grid search: its combinations) | starting a training (web, REST, MCP) and the check before it |
| `predict_file_rows` (limit) | Rows predicted from one file; never more than `BRICKDNN_PREDICT_FILE_MAX_ROWS` | the file prediction; the form shows the plan's number |
| `external_runs_per_month` (limit) | Runs logged from own scripts per calendar month | `POST /api/tracking/runs/` |
| `collaborators` (limit) | People one network is shared with (of its owner's plan). Sharing by link is not limited | inviting somebody to a network |
| `share_comparisons` (feature) | Sharing a comparison of runs by link | creating a shared comparison |
| `agent_write` (feature) | API tokens and connected apps (MCP) may change things. Without it they read, analyse, generate code, check a training, predict and log runs from scripts; the web app is never read-only. brickdnn.com lists it in no plan: there agents may do on every plan, Free included, what the web app may, with the same limits, approvals and budgets | every write of the REST API with an API token, every MCP tool that changes something |

Rules that hold for all of them:

- **Gates only apply where plans are sold** (billing is on). A server of your own, and a
  hosted one before Paddle is switched on, has none: nobody could lift a gate there.
  Accounts without limits (staff, `set_plan --unlimited`) have none either.
- **A feature is gated only once a plan lists it**, a limit only for the plans that set it.
- **What exists stays.** A network keeps the people it is shared with, a shared comparison
  its link, logged runs stay: only a new action above the limit is refused. Nothing is
  deleted when a plan ends.
- A refusal is a limit like the others ([Where limits lead](#where-limits-lead)): `403` with
  `"code": "plan_limit_exceeded"` or `"feature_not_in_plan"`, `limit` (the name as `kind`, or
  `kind` `feature` with `feature`), the account's `plan` and `upgrade`, the cheapest plan on
  sale that allows it. The message names that plan with its price and address; MCP errors
  carry the JSON as `structuredContent`.
- Always free, on every plan: building networks, exporting code, the examples and guides,
  sharing networks by link. On brickdnn.com also API tokens and AI assistants (MCP) with full
  access: what an account may do in the web app, its agents may do too, within the same
  compute, storage, per-training cap and named limits; what is paid in the web app (sharing
  comparisons, more search trials, more collaborators) is paid for agents too.

The queue priority (`priority`) and the help that comes with a plan (`"support"`: `docs`,
`email`, `email_preferred`, `email_1_day`) are shown on the pricing page in the same table. That
table, *Compare all features*, has everything the plans include side by side (compute,
storage, longest training, trainings at a time, extra compute, the named limits and features,
API tokens and AI assistants, the queue and the help); it is open on wide screens and one tap
away below the cards on a phone, whose cards keep to the price and the four key allowances.
`cpu_minutes_unconfirmed` is the monthly compute of a plan until the account's e-mail address
is confirmed: only on a server that sends e-mail, and not for accounts from before addresses
were confirmed. Its limit message leads to the settings, where the confirmation link is sent
again (Profile), not to a plan.

To gate something new, call `budgets.check_plan_limit(user, "<name>", wanted, message)` or
`budgets.require_feature(user, "<name>", "What it is called")` where it happens, add the name
to the plans, and give the pricing page and the limit message their words
(`frontend/src/i18n/locales/*/plans.ts`).

## The prices to create in Paddle

For brickdnn.com's plans (`deploy/sites/brickdnn.com/settings.env`); all in EUR, tax
**included**, one product per plan:

| Price | Billing | Amount | Goes into |
| --- | --- | ---: | --- |
| Starter monthly | every month | 9.00 | `BRICKDNN_PADDLE_PRICES` (`starter=pri_…`) |
| Plus monthly | every month | 24.00 | `BRICKDNN_PADDLE_PRICES` (`plus=pri_…`) |
| Pro monthly | every month | 69.00 | `BRICKDNN_PADDLE_PRICES` (`pro=pri_…`) |
| Starter yearly | every year | 90.00 | `BRICKDNN_PADDLE_PRICES_YEARLY` (`starter=pri_…`) |
| Plus yearly | every year | 240.00 | `BRICKDNN_PADDLE_PRICES_YEARLY` (`plus=pri_…`) |
| Pro yearly | every year | 690.00 | `BRICKDNN_PADDLE_PRICES_YEARLY` (`pro=pri_…`) |
| Starter semester pass | one-time (not recurring) | 39.00 | `BRICKDNN_PADDLE_PRICES_PASS` (`starter=pri_…`) |
| Extra compute | a product without a price | – | `BRICKDNN_PADDLE_OVERAGE_PRODUCT` (`pro_…`); billed at 0.80 / 0.70 / 0.50 per CPU hour from the plans |

`manage.py billing_sync --check` compares the monthly and yearly prices with the plans
(interval, amount, currency, tax mode). Changing an amount later: a new price in Paddle, put
first (`plus=pri_new|pri_old`); existing subscribers keep theirs.

## Overage: compute beyond the allowance

Plans can have `overage_price_per_cpu_hour`. Users of such a plan can switch overage on for
their account (with a cap of their own); the usage ledger then marks what goes beyond the
monthly allowance. With billing on, overage is only possible while it can be billed: an
overage product is configured and the account has a subscription that is paid and not
cancelled.

After a calendar month (UTC) ends, the daily run bills the month's overage to the
subscription as a one-time charge: one transaction, named e.g. "Brick DNN: 3.25 CPU hours
beyond the Plus plan in October 2026 (0.40 EUR per CPU hour)", tax included, at most up to the
account's cap. When a subscription is cancelled (in the settings, Plan & usage) or the account is
deleted, what is open is billed right away, because no later chance comes.

Every charge is a row in *Overage charges*, saved as *pending* before Paddle is asked:

- *charged*: Paddle accepted it.
- *failed*: Paddle refused it (e.g. the card was declined). It is tried again with the next
  daily runs, five times in total.
- *pending*: the answer got lost (a timeout or a crash). It is **never billed again by
  itself**. Look in Paddle whether the subscription has a transaction of that amount, then
  use the admin action "Paddle did charge it" or "Paddle did not charge it (bill it again)".
- *skipped*: the subscription ended before it could be billed (e.g. cancelled in Paddle's
  portal at once). It is recorded so that you can see it; nothing is collected.

Paddle takes its fee per transaction, so very small charges cost more than they bring:
amounts below `BRICKDNN_PADDLE_OVERAGE_MIN_CHARGE` are not billed.

## Privacy and legal texts

What goes to Paddle and what this server keeps is described in
[privacy.md](privacy.md#paid-plans-paddle). The templates in `deploy/legal/` have a section on
Paddle for the privacy policy and one on paid plans for the terms of use. Before going live:

- Have the terms checked by a lawyer, in particular what the templates say about a
  "non-commercial" project, a service "free of charge" and liability: with paid plans the
  operator runs a business (in Germany: imprint with a postal address, trade registration and
  taxes are the operator's own matters; Paddle handles the VAT of the sales).
- Paddle asks for a **refund policy** on the site. As the seller, Paddle applies its own
  buyer terms and refund rules; the terms should say so and say what the operator grants on
  top, if anything.
- Paddle's fees are a percentage plus a fixed amount per transaction, which weighs on cheap
  plans, and Paddle may ask for separate terms for products below about 10 USD: clarify this
  with Paddle before offering a plan below that (Starter at 9 EUR is close to it).
