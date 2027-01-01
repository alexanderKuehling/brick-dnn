# Privacy and legal pages

For operators of a Brick DNN server that other people use: what the app stores about them,
where and for how long, what users can do themselves, how to publish an imprint, privacy
policy and terms of use, and what is left for you to do. The technical parts are built in;
the legal texts are yours to write. German templates and a checklist for the privacy policy
are in [`deploy/legal/`](../deploy/legal/README.md). None of this is legal advice.

## What is stored, where, for how long

| Data | Where | Kept until |
| ---- | ----- | ---------- |
| **Accounts:** username, e-mail address, password hash, sign-up, last login and last activity, accepted terms of use (time and version), which page of the website the sign-up link was on (`signup_source`, e.g. `agents`; from the link's `?src=`, for the business report; no tracking) | database | the account is deleted: by its owner, an admin, or the purge of inactive accounts |
| **Logins:** refresh tokens (with their id, user and expiry) | database | 7 days after their last use; `purge_old_data` removes expired ones daily. Access tokens (30 minutes) are not stored |
| **E-mail** (only with [e-mail set up](email.md)): when and which address was confirmed, whether the address dates from before addresses were confirmed, when the account was last warned of its deletion. The e-mails themselves are not stored | database | with the account; a changed address is unconfirmed again |
| **Two-factor authentication** (optional): the TOTP secret (encrypted with a key derived from `DJANGO_SECRET_KEY`), when it was set up, the time step of the last code used, the recovery codes as SHA-256 hashes | database | turned off by the user, or with the account |
| **Networks:** graph, description, version history, comments, members, share link | database | deleted by their owner (or with the account) |
| **Data tab imports:** the uploaded or downloaded file (CSV, Excel, JSON, Parquet ...), the link it came from (without its query) and the table read from it | `BRICKDNN_DATA_DIR/prepare/sources/<id>/` | deleted by the user, with the account, or when unused (below) |
| **Data preparations:** steps and settings | database | deleted by the user, with the account or with their source |
| **Training datasets:** an uploaded CSV file or the images of a ZIP file | `BRICKDNN_DATA_DIR/training/datasets/<id>/` | as imports |
| **Label sets** ([labeling.md](labeling.md)): name, classes and notes on them; for every labeled item its value, state, source, confidence, the training or assistant it came from, who set it and when. For images: the uploaded images without their metadata (EXIF: place, device, time are removed on upload), thumbnails (longest side 256 px) and masks | database; `BRICKDNN_DATA_DIR/training/labelsets/<id>/` | as imports; one with at least 100 confirmed labels only after an e-mail 14 days before (below) |
| **Labeling together** ([labeling.md](labeling.md#labeling-together-phase-e)): a label set shared in a project is seen by its members with who set each label; items given to a person and second opinions (`LabelReview`: item, class, who, when) | database | with the label set; a person's assignments and second opinions with their account; in their export (`label_reviews.json`) |
| **Training runs:** network, settings and metrics; job, state, log and trained weights; for a segmentation, eight small preview images (validation images of the dataset with their masks and the predicted masks) | database; `BRICKDNN_DATA_DIR/training/runs/<id>/` | as imports (finished runs only) |
| **Files to predict** (“Predict a file” in the run view): the uploaded CSV file and the result file with its rows and the predictions | `BRICKDNN_DATA_DIR/training/predict-files/<id>/` | the uploaded file as soon as the prediction has ended; the result with its download, at the latest `BRICKDNN_PREDICT_FILE_KEEP_MINUTES` (60) minutes after it was made. Not part of backups or of the account's export |
| **One call for a table** ([mcp.md](mcp.md#one-call-for-a-table)): the options of the call (names of columns and files), the progress, the report, a hash of the link's key; the file to predict and the predictions. The table itself is a normal import | database; `BRICKDNN_DATA_DIR/training/quick/<id>/` | the file to predict as soon as the prediction has ended; the rest like the result of a predicted file, unfinished ones after 24 hours. The options and the report are part of the account's export, the files are not |
| **Runs logged from elsewhere** (the exported script, or `brickdnn.tracking`, trained on the user's own machine with an API token): what the script sends, i.e. the run's name, its settings (for a classical model also its hyperparameters), the name of the CSV file or built-in dataset, the task, the loss and metrics of every epoch with the seconds since the start, the final validation or test results and the seconds a fit took, and the client's name; never the data, the weights or a fitted model | database; `BRICKDNN_DATA_DIR/training/runs/<id>/points.jsonl` | as training runs; with the run or the account |
| **Tags, notes and stars of runs; shared comparisons:** the words, note and star given to a run (by its starter or the editors of its network); for a comparison shared with a link its name, token, runs, columns and chart settings. The link shows the runs' names, datasets, settings, results and curves, not who started them or their networks, and tags and notes only if the owner chose so | database | with the run (tags, notes) / deleted by the owner, which turns the link off (comparisons); with the account |
| **API tokens and connected apps:** name, start of the token, SHA-256 hash, dates, the app's name, their monthly budget | database | revoked by the user, or with the account |
| **Agent activity log:** every MCP tool call and API request made with a token or app: token or app name, start of the token, user agent, tool or route, outcome and error message, duration, ids and names of what it touched, summarised arguments (sizes and counts, never file contents, prediction inputs or secrets) | database | `BRICKDNN_AGENT_LOG_DAYS` (90) days, at most 20,000 entries per account; with the account. Kept when the token is revoked |
| **Approval requests and rules:** what each token and app may do without asking; actions of agents that waited for the user's approval, with the arguments of the call (e.g. a training's network and settings; never file contents), the decision, the user's message to the agent and the result | database | 90 days (`purge_old_data`; not while they wait); with the account |
| **Usage records:** the CPU time of each training run and prediction per calendar month, the part beyond the plan's allowance, which token or app caused it (with its name), the run's name; the account's plan, budgets and limits | database | with the account (they stay when a run, token or app is deleted: the month's total and later billing need them) |
| **Training queue** (only with a [training worker](training.md#the-training-queue)): for every start of a training by a worker when the run was queued, started and ended, how it ended, the plan and priority of its account and the worker; no user name. Workers: name, host name, start, last heartbeat | database | 90 days after the training ended (the link to the run goes when the run is deleted) |
| **Paid plans** (only with [billing](billing.md)): the account's customer and subscription ids at Paddle, plan, status and dates; for every notification from Paddle its type, time and subscription id (not its content); overage charges (month, CPU hours, amount) | database | the account is deleted. Paddle keeps payment data and invoices itself |
| **Rate-limit counters:** IP address (anonymous requests) or user id | file cache in `BRICKDNN_DATA_DIR/cache` | at most an hour |
| **Live editing:** who is in a network, what they select or drag | Redis, in memory only | 30 seconds; never written to disk |
| **Access log** (nginx): shortened IP address, time, path without query string, status, size, duration, user agent | Docker's container logs | at most 3 × 10 MB per container |

The browser keeps the login (`brickdnn:tokens`), the builder's draft (`brickdnn:draft`), the
last training settings and data preparation, the colour scheme and the step of the
first-steps tutorial (`brickdnn:tutorial:<user id>`, until it ends) in `localStorage`, and
until an account is created the `?src=` of a sign-up link in `sessionStorage`
(`brickdnn:signup-source`, that tab only). The landing pages (`/`, `/de/`) read and store
nothing. The app
sets no cookies (the Django admin at `/admin/` does, for the operator), loads nothing from
other servers and has no analytics. It sends e-mails only if the operator sets up an
e-mail provider ([email.md](email.md)), and only about the account: links to confirm the
address or reset the password, short security notices, the warning before an inactive
account is deleted; with `BRICKDNN_ADMIN_EMAIL`, reports of server errors (with the
request's path and username) go to the operator. The provider receives the address, the
username and the text: name it in the privacy policy and sign a data processing agreement. AI assistants a user connects (MCP,
OAuth or an API token) fetch data on the user's behalf; their provider is responsible for it.
The one exception to "nothing from other servers" is Paddle's checkout on a server that sells
plans, see [Paid plans](#paid-plans-paddle).

### Hugging Face

The server talks to the Hugging Face Hub (Hugging Face, Inc., USA) only when a user starts
it ([huggingface.md](huggingface.md)): **publishing a run** uploads the files the dialog
lists (the trained model, the generated script, the network, the preprocessing and a model
card with settings and results) into a repository of the user's Hugging Face account,
private or public as the user chose; **importing a dataset file** asks the Hub for the
dataset's files and downloads the chosen one. Hugging Face sees the server's IP address,
not the user's. The user's Hugging Face access token is used for that one request, sent to
the Hub's own host only, and neither stored nor logged; nothing else from Hugging Face is
stored besides the imported file and its link (as for every import from a link). Hugging
Face is responsible for what it stores, under its own privacy policy; what was published
is deleted in the Hugging Face account, not by deleting the run or the Brick DNN account.
Name it in the privacy policy (the template has a paragraph; legal basis Art. 6(1)(b)
GDPR, the function the user asked for) or switch it off with `BRICKDNN_HUGGINGFACE=false`.

## Legal pages

Put Markdown files into `BRICKDNN_LEGAL_DIR`:

| File | Page | Notes |
| ---- | ---- | ----- |
| `imprint.md` | `/imprint` | Impressum (§ 5 DDG in Germany) |
| `privacy.md` | `/privacy` | privacy policy |
| `terms.md`   | `/terms`   | terms of use; sign-up then asks to accept them |
| `refund.md`  | `/refund`  | refund policy for paid plans (payment providers such as Paddle look for it by name) |
| `accessibility.md` | `/accessibility` | accessibility statement (Erklärung zur Barrierefreiheit, see [accessibility.md](accessibility.md)) |

| Setup | `BRICKDNN_LEGAL_DIR` | How to put the files there |
| ----- | -------------------- | -------------------------- |
| Server (`deploy/server/`) | `/srv/brick-dnn/legal` on the server, then `deploy/sites/<domain>/legal` of the deployed checkout, both read-only | commit them to `deploy/sites/<domain>/legal/` (online with the next deploy), or `scp *.md root@SERVER:/srv/brick-dnn/legal/` (online at once, takes precedence) |
| Docker Compose | `/data/legal` in the data volume | `docker compose exec backend mkdir -p /data/legal`, then `docker compose cp privacy.md backend:/data/legal/` |
| Without Docker | `backend/data/legal` (`legal/` in `BRICKDNN_DATA_DIR`) | copy them there |

The files are read on every request: changes are online at once. A missing or empty file
(or one over 512 KB) means the page is not offered: the app links only the pages that exist
(header menu, phone menu, login, sign-up and settings pages). The public API is
`GET /api/legal/` and `GET /api/legal/<page>/` ([api.md](api.md#legal-pages-public)).

### Legal pages in several languages

The app can be switched between English and German ([translations.md](translations.md)). A
page in a second language goes next to the page itself as `<page>.<language>.md`, e.g.
`privacy.en.md` next to a German `privacy.md` or `privacy.de.md` next to an English one: the
app shows the file of its language and otherwise the page itself. A page written in both
languages with the sections `## English` and `## Deutsch` (like `refund.md` of brickdnn.com)
shows the section of the app's language, with a link to show both. The version that sign-up
stores as accepted is always the one of `<page>.md`. The fully rendered page (below) takes
the file of the request's `Accept-Language` the same way, so readers without the app
(crawlers, which send none, are English) get it too. brickdnn.com has English translations of
its German terms and privacy policy (`terms.en.md`, `privacy.en.md`, each saying that the
German text is binding); its English imprint, like the German one, is a file on the server
(template: `deploy/legal/imprint.en.example.md`).

The app renders a safe subset of Markdown into React elements: headings, paragraphs (a single
line break stays a line break, for addresses: write a paragraph on one line, as the templates
do), lists, quotes, rules, bold, italic, code, links
to `https://`, `mailto:`, `tel:` and paths like `/privacy`, and plain web and e-mail
addresses. HTML is shown as text, never run; other link targets (e.g. `javascript:`) become
plain text. There are no tables or images.

**Fully rendered pages.** `/imprint`, `/privacy`, `/terms`, `/refund` and `/accessibility`
come with their text in the first response, readable without JavaScript (search engines,
and the website review of a payment provider such as Paddle, which may not run the app's
script): the frontend's nginx sends the build's frame of the page (app.html with the site's
header and footer, `frontend/landing/appPages.ts`) and puts the text in with SSI from
`GET /api/legal/<page>/html/`, the same file as HTML (the same Markdown subset,
`brick_dnn_core/legal_html.py`); the app takes over in the browser as before. So the files
on the server, the imprint included, are online at once there too. Without a file (or
without the backend) nothing is put in and the app shows the page as before.
`BRICKDNN_LEGAL_LANGUAGE` names the language the files are written in (brickdnn.com: `de`,
in `deploy/sites/brickdnn.com/settings.env`), for the page's `lang`; a translation
`<page>.<language>.md` has its own, and the sections `## English` and `## Deutsch` are
marked with theirs. Only nginx of `frontend/` does this; behind another web server the pages
are the app as before.

**Terms of use.** With `terms.md`, sign-up shows a required checkbox ("I agree to the terms
of use and have read the privacy policy"), and the API requires `accept_terms: true`. The
account's profile stores when, and the versions of `terms.md` and `privacy.md` (the start of
the SHA-256 hash of each file: every edit is a new version). Existing accounts are not asked
again when the terms change. Without `terms.md` there is no checkbox (a local installation
stays as simple as before).

## What users can do themselves

The settings (`/settings`, in the account menu; the old address `/account` leads there) offer, after a website login (API tokens
cannot), rate limited with `BRICKDNN_ACCOUNT_RATE` (30/hour):

- **Change the e-mail address**, e.g. for accounts from before e-mail addresses were
  required. It must be unused, like at sign-up. With e-mail set up, the new address gets a
  link to confirm it and the old one a notice; the settings show whether the address is
  confirmed and sends the link again.
- **Turn two-factor authentication on or off** (authenticator app, recovery codes; see
  [email.md](email.md#two-factor-authentication)).
- **Change the password** (with the current one). All other logins end (their refresh tokens
  are blacklisted; their access tokens expire within 30 minutes); this one goes on.
- **Download my data:** a ZIP file with `README.txt` and JSON files for the account (with
  when the address was confirmed and whether two-factor authentication is on, never its
  secret), own
  networks with their history, memberships, own comments, API tokens (no secrets), connected
  apps, the agent activity log, approval rules and requests, data sources, preparations, datasets, label sets with every label (`label_sets.json`), training runs
  (settings, metrics, tags, notes and stars, and every point a script logged from elsewhere; not
  the weights), the comparisons shared with a
  link (`run_comparisons.json`), the usage records with the plan and budgets
  (`usage.json`) and, for accounts that bought a plan, `billing.json` (below), plus the
  uploaded files themselves up to `BRICKDNN_EXPORT_MAX_FILES_MB` (200 MB)
  in total. Files beyond that are listed in `files.json` with a note. Nothing of other users
  is included (e.g. their comments on the user's networks).
- **Delete the account**, with the password and the username typed again. Running trainings
  are stopped, then everything the account owns is deleted, files included: its networks
  (members lose access, people editing them live see that the network is gone), data
  sources, preparations, datasets, label sets (images, masks and labels), training runs, API
  tokens, connected apps, the agent activity log, usage records, two-factor authentication, memberships and its comments. Comments are deleted, not anonymised: a comment's text can itself be
  personal data. Replies of others to a thread the user started go with the thread, as when
  the user deletes the thread. Networks of others the user worked on stay; their history
  keeps the versions without saying who saved them. All refresh tokens are blacklisted.
  A subscription to a paid plan is cancelled at Paddle first, at once; if Paddle cannot be
  reached, nothing is deleted and the user is asked to try again.

## Automatic deletion (optional)

Off by default. In `.env` (Docker Compose passes them on):

| Variable | Deletes |
| -------- | ------- |
| `BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS` | data sources (with the preparations built on them), datasets, label sets and finished training runs nobody has used for this many days |
| `BRICKDNN_DELETE_INACTIVE_ACCOUNTS_DAYS` | accounts nobody has logged in to or used for this many days, with everything they own (as above) |

"Used" means: a data source was opened or its table read (preview, export, join) or a
preparation using it was opened or changed; a dataset was opened or trained on; a run was
opened, predicted with or its weights downloaded, or it finished. An account is used when
someone logs in, a login is refreshed (the app does so at least every half hour while it is
used), or one
of its API tokens or connected apps is used. Staff accounts are never deleted automatically,
and nothing an active training uses is. Times are tracked from the update that added them:
existing data and accounts count as used at the time of the migration. Name the periods in
your privacy policy and terms of use; the upload dialogs and the settings mention them,
too.

**Warnings before an account is deleted.** With [e-mail set up](email.md), owners of inactive
accounts are warned `BRICKDNN_INACTIVE_ACCOUNT_WARNING_DAYS` (14 and 3) days before, with
a link to log in, and an account with an address is only deleted once a warning went out
at least 3 days before: nobody is deleted without notice (accounts that are overdue when
e-mail is switched on are warned first). Without e-mail, or without an address, nobody is
warned.

**Warnings before labels are deleted.** Labeling is manual work. With e-mail set up, the
owner of an unused label set with at least 100 confirmed labels gets an e-mail 14 days before
it is deleted, with a link to it (opening it keeps it; the labels can be downloaded as CSV
there). Such a set is only deleted once that e-mail went out at least 14 days before; if it
cannot be sent, the set is kept. A label set is used when it is opened, labeled, exported, read
by the step *Apply labels* of its preparation or read for suggestions; one a training dataset
uses is kept as long as that dataset.

Docker Compose runs a small `cleanup` service (the backend image, sleeping in between) that
calls `python manage.py purge_old_data` ten minutes after it starts and then once a day. It
logs every deletion with ids, never names: `docker compose logs cleanup`. By hand:

```bash
python manage.py purge_old_data --dry-run                 # what would be deleted
python manage.py purge_old_data --unused-uploads-days 90  # override the setting once
```

Expired logins (refresh tokens, unused OAuth codes) and expired admin sessions are cleaned up
on every run, whatever the settings. So are entries of the **agent activity log** older than
`BRICKDNN_AGENT_LOG_DAYS` (default 90; it is on by default, as users see it on the page *Agent
activity*; `0` turns the log off and the next run deletes it) and the oldest entries of an
account beyond 20,000. `--agent-log-days N` overrides the setting once. Approval requests of
agents are deleted after 90 days (not while they wait).

## Logs and security headers

- **Log size:** Docker keeps at most 3 × 10 MB of logs per container (`logging` in both
  compose files), so IP addresses in logs do not pile up.
- **nginx** logs IP addresses shortened (IPv4: the last block is 0; IPv6: only the first two
  blocks), behind Caddy also the client address from `X-Forwarded-For`, the path without
  query string (signed download links stay out of the log) and no referrer.
- **Caddy** writes no access log; its error log (e.g. failed TLS handshakes) contains full IP
  addresses and is limited like the others.
- gunicorn and Daphne only see nginx's internal address; gunicorn's access log keeps the
  time, method, path without query string, status, size and duration (signed download and
  upload links stay out of it, too).
- The app's pages and assets are sent with `Referrer-Policy: strict-origin-when-cross-origin`,
  `X-Content-Type-Options: nosniff` and `Permissions-Policy: camera=(), microphone=(),
  geolocation=(), payment=(…), usb=()`, next to `Content-Security-Policy: frame-ancestors
  'none'` (`frontend/security-headers.conf`). The payment sheet of the browser (Apple Pay,
  Google Pay) is allowed for the frames of Paddle's checkout only, not for the app. Caddy
  adds HSTS.

The server itself logs, too (SSH logins with IP addresses in the systemd journal); limit the
journal if you like (`SystemMaxUse=` in `/etc/systemd/journald.conf`).

## Paid plans (Paddle)

Only on a server that sells plans ([billing.md](billing.md)); without the Paddle settings none
of this happens. Paddle (Paddle.com Market Ltd, United Kingdom) is the seller of the plans, the
*merchant of record*: the contract of sale, the payment, the invoice and the tax are between
the buyer and Paddle, which is a controller of its own for that, not a processor of the
operator.

- **What the server sends to Paddle:** when a user opens the checkout for the first time, the
  account's e-mail address and its numeric id, to create a customer there. A changed e-mail
  address is passed on. Nothing else about the account goes there.
- **What the user gives Paddle directly:** payment data, country and postcode or billing
  address, a tax number if any. None of it reaches this server; the operator sees the
  purchase (e-mail address, country, amounts, status) in the Paddle dashboard.
- **Third-party content:** Paddle.js (`cdn.paddle.com`) and the checkout frame are loaded
  only when a user opens the checkout, or follows a payment link from Paddle to `/pricing`.
  Looking at the pricing page or the settings loads nothing from Paddle. Paddle then
  sees the IP address and browser and may set cookies of its own. The customer portal
  ("Payment method and invoices") is a page at Paddle, opened in a new tab.
- **What the server stores:** see the table above. `billing.json` in the data export holds
  it; deleting the account deletes it and cancels the subscription. Paddle keeps its own
  records (invoices, payments) for as long as it must.
- **E-mails:** receipts, invoices and payment reminders are sent by Paddle, not by the app.
- **Notifications:** Paddle calls `/api/billing/paddle/webhook/`; the access log shows these
  requests like any other.

The privacy policy has to say this (the template has a section), and the terms of use need a
part on paid plans; see the checklist in [billing.md](billing.md#privacy-and-legal-texts).

## Left for the operator

- Write the imprint, privacy policy and terms of use (generator or lawyer; templates and
  checklist in [`deploy/legal/`](../deploy/legal/README.md)) and put them on the server.
- Sign the data processing agreements (AV-Vertrag, Art. 28 GDPR) with Hetzner (in the Hetzner
  console) and, if you use it, Supabase (their DPA); check where Supabase keeps the data and
  on what basis it may leave the EU.
- With e-mail: sign the data processing agreement of the e-mail provider and name it in the
  privacy policy (the templates have a placeholder), see [email.md](email.md).
- Decide on the deletion periods (or none) and state them in the texts. Mention backups
  (Hetzner backups keep seven, Supabase its own, `manage.py backup` up to 7 daily and 4 weekly
  ones, and with `BRICKDNN_BACKUP_KEEP_HOURLY` hourly ones of the database: deleted data stays
  in them for up to five weeks), offsite copies of them, and how long they keep deleted data.
- Keep a short record of processing activities (Art. 30) and of the technical and
  organisational measures; this page is a starting point.
- Have a plan for data breaches: report to the supervisory authority within 72 hours
  (Art. 33), inform the people affected if the risk is high (Art. 34).
- Answer requests of data subjects within a month; access, portability, correction of the
  e-mail address and erasure are self-service in the settings (`/settings`). Usernames cannot be changed by
  users: rename an account in the Django admin if someone asks.
