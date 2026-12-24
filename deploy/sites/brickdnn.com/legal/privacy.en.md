# Privacy policy

Last updated: 24 December 2026

> This is a translation; the German version is legally binding.

## 1. Controller

Alexander Kühling
E-mail: alexander.kuehling@brickdnn.com

Address: see the [imprint](/imprint).

No data protection officer has been appointed (not required by law).

## 2. Overview

Brick DNN is a tool with which you can put together neural networks from building blocks, generate PyTorch code, prepare data and train networks on this server. The basic functions are free of charge. For networks, data and trainings you need an account.

- There is **no tracking**, no analytics or advertising services, no cookies for the app and no embedded content of other providers (fonts, scripts etc. come from this server). The only exception: the checkout of the payment provider Paddle when you take out a paid subscription (section 10). Technical error reports go to the service Sentry without information about your person (section 4).
- The app only sends e-mails about your account (e.g. to confirm your address or to reset your password), no advertising and no newsletters (section 5).
- Your data is **not sold** and is only passed on to the service providers named below, who operate the server with the database, the e-mail mailbox, the e-mail delivery or the error monitoring for me, and to Paddle when you take out a paid subscription (section 10), and to Hugging Face when you publish a training there yourself or import a dataset from there (section 6).
- Links to other sites (e.g. GitHub or “Buy me a coffee”) are only loaded when you click them; the privacy policy of the respective provider applies there.

## 3. Hosting

**Server:** The app runs on a server of Infomaniak Network SA, Rue Eugène-Marziano 25, 1227 Les Acacias (Geneva), Switzerland, in a data centre in Switzerland. All uploaded files and training results are also stored there. A data processing agreement under Art. 28 GDPR is in place with Infomaniak. For Switzerland, the EU Commission has decided that it ensures an adequate level of data protection (adequacy decision, Art. 45 GDPR).

**Database:** Accounts, networks, comments and the information about data and trainings (not the files themselves) are stored in a PostgreSQL database that runs on the same server at Infomaniak in Switzerland; no further provider is involved. The same data processing agreement under Art. 28 GDPR and the same adequacy decision for Switzerland (Art. 45 GDPR) apply as for the server.

Legal basis: Art. 6(1)(b) GDPR (providing the service) and (f) (legitimate interest in secure, reliable operation).

**E-mail mailbox:** If you write to me at an address under brickdnn.com (e.g. alexander.kuehling@brickdnn.com), your message with your e-mail address, your name and the content is stored in a mailbox of Infomaniak Network SA in Switzerland (address and data processing agreement as for the server above). I only use it to answer your request and delete it when it has been dealt with and no statutory retention obligations (e.g. for business correspondence) prevent this. Legal basis: Art. 6(1)(b) GDPR if it concerns your account or a contract, otherwise (f) (legitimate interest in answering requests).

## 4. Visiting the website and server log files

When you visit the site, the server processes your IP address, as is technically necessary. The following is stored in the log files of the web server: the **shortened** IP address (for IPv4 the last block is 0, for IPv6 only the first two blocks remain), date and time, the page requested without parameters, HTTP status, amount of data transferred, response time and the browser identification (user agent). Error logs may contain complete IP addresses. If an error occurs in the server during a request, I receive a technical error report by e-mail (address requested, user name, program trace; no passwords or tokens) in order to fix the error; at most one e-mail per type of error and hour.

**Error monitoring (Sentry).** So that I can find and fix errors, the server and the app in your browser report technical errors and measurements to the service **Sentry** of Functional Software, Inc. (Sentry), 45 Fremont Street, 8th Floor, San Francisco, CA 94105, USA. The following is transmitted: the error message with the program trace, the page or interface requested without parameters, version of the app, browser and operating system (from the browser identification), the country (derived from the IP address), loading times for some of the page views (about every tenth) and log messages of the server. **Not** transmitted are your user name, your e-mail address or an identifier of your account, cookies, form contents, uploaded files and passwords or tokens; the IP address is not stored by Sentry. Your session is not recorded. The data is stored in Sentry’s EU region (Frankfurt am Main, Germany) and deleted there according to Sentry’s periods (usually after 90 days). A data processing agreement under Art. 28 GDPR is in place with Sentry; insofar as Sentry as a US company or its subprocessors transfer data to the USA, this is done on the basis of the EU standard contractual clauses (Art. 46(2)(c) GDPR) or the EU-US Data Privacy Framework (Art. 45 GDPR). Legal basis: Art. 6(1)(f) GDPR (legitimate interest in error-free, secure operation).

The logs are overwritten automatically by size (at most about 30 MB per service); with little traffic they can be a few weeks old.

To protect against abuse, the server counts requests per IP address or per account (rate limiting). These counters are kept in the cache for at most one hour.

Purpose: operation, security, troubleshooting, prevention of abuse. Legal basis: Art. 6(1)(f) GDPR.

## 5. Account

When you create an account, I store:

- user name, e-mail address (and whether and when you confirmed it) and your password (only as a secure hash, never in plain text),
- the time of registration, of the last login and of the last use,
- whether and when you accepted the terms of use (with their version).

The e-mail address allows others to invite you to their networks; it is not shown to other users. Your user name is visible to people you work with.

At registration I store from which page of my website the sign-up link came (e.g. the page for AI agents), if the link contains this information; for this the app keeps this information until registration only in the session storage of the browser tab. I use it exclusively to count how many accounts were created via which page; visits are not recorded, there are no cookies, no tracking and no third parties.

**E-mails.** The app only sends e-mails about your account: a link to confirm your e-mail address (at registration and after a change), at your request a link to reset your password, short security notices (password changed, e-mail address changed – this notice goes to the previous address –, two-factor authentication switched on or off, new API token, newly connected app), a reminder before an inactive account is deleted and a reminder before an unused label set with many labels is deleted (section 11). No advertising, no newsletters. What is stored is whether and when your address was confirmed and when you were last reminded of the deletion; the e-mails themselves are not stored on the server. For sending them I use the e-mail delivery service **Brevo** (Sendinblue SAS, 106 boulevard Haussmann, 75008 Paris, France). It receives your e-mail address, your user name and the content of the e-mail and logs delivery and delivery errors; a data processing agreement under Art. 28 GDPR is in place with it. The data is processed in the EU; insofar as subprocessors of Brevo transfer data to third countries, this is done on the basis of the EU standard contractual clauses (Art. 46(2)(c) GDPR). Legal basis: Art. 6(1)(b) GDPR, for security notices and reminders also (f) (protection of your account).

**Two-factor authentication.** If you switch it on under “Account”, I store the secret key for your authenticator app (encrypted), when you set it up, which code was used last (so that every code is only valid once) and your recovery codes (only as a hash). The codes are generated by the app on your device itself; no data is transferred to me in the process. The information is deleted when you switch off two-factor authentication or delete the account. Legal basis: Art. 6(1)(b) GDPR.

Purpose: providing the account and the functions. Legal basis: Art. 6(1)(b) GDPR.

## 6. Your content

The content you create is stored:

- **networks** with name, description, structure and version history; **comments**;
- **sharing:** people you invite see the network, its history and the comments. With a share link, anyone with the link can view the network;
- **uploaded data:** files of the Data tab (CSV, Excel, JSON, Parquet etc.) and training data (CSV or ZIP with images) as files on the server, together with preparation steps and settings. When importing via a link, the server fetches the file from the provider the link points to (e.g. GitHub, Google Drive, Dropbox); this provider sees the IP address of the server, not yours. The link is stored without its query part (everything from “?”);
- **trainings:** network, settings, history of the metrics, log and trained weights. Trainings run on this server; the data does not leave it for this.
- **Trainings on your own computer and shared comparisons** (added on 17 November 2026): If you train an exported script with your API token on your own computer, the server stores what the script sends (name, settings, the name of the data file, the metrics of every epoch and the test results, not the data or weights) with the training; it is deleted with the training or your account and is included in the data export. A comparison of trainings that you share by link is seen by anyone with the link only with what you selected for it (names, datasets, settings, metrics and curves, tags and notes only if you wish), without showing who started the trainings; you can switch the link off at any time.
- **Hugging Face** (added on 19 November 2026): Only if you trigger it yourself does the server transfer data to the Hugging Face Hub of Hugging Face, Inc., 20 Jay Street, Suite 620, Brooklyn, NY 11201, USA. When **publishing** a training (button “Publish to Hugging Face” or a connected AI assistant with your approval) it uploads the files shown (trained model, generated script, structure of the network, information about the preprocessing and a model card with settings and results) to a repository of your Hugging Face account, private or public as you choose. When **importing a dataset** it asks Hugging Face for the list of files and downloads the file you chose. Hugging Face sees the IP address of the server, not yours. Your Hugging Face access token is only sent to Hugging Face for this one request and is neither stored nor logged; nothing else from Hugging Face is stored either, apart from the imported file (with its link, as with every import via a link). Hugging Face itself is responsible for the processing at Hugging Face, also in the USA; the privacy policy of Hugging Face applies (https://huggingface.co/privacy). You delete what you published there in your Hugging Face account. Legal basis: Art. 6(1)(b) GDPR (the function you requested).
- **Labeling data** (added on 23 December 2026): When you label data (rows of a table, images or masks), I store the labels next to your data: for every labeled item the value (class, target value or mask), the state (suggestion, confirmed, skipped), the source (you, a training, a rule, an import, an AI assistant), where applicable the confidence of a suggestion and the training it comes from, and who set it and when; also the name, the classes and your notes on the classes. **Images** you upload for this are stored as files on the server; their **metadata is removed** (EXIF, e.g. place, device and time of the photo), and a small thumbnail (longest side 256 pixels) is made. The images are only shown to you and to the members of projects in which you share the label set, through short-lived links that expire after 30 minutes. **Suggestions** from one of your trainings are computed on this server; the data does not leave it for this, and the compute counts like a prediction. To group similar photos, a pretrained model (DINOv2 by Meta, Apache License 2.0) can be used for this, which also runs on this server; it computes a series of numbers from each image once, which is stored with the label set and deleted with it. **Labeling together:** If you share a label set in a project, its members see the images and labels and who set them; editors of the project can label. Items assigned to you and your second opinions on labels of others (the class you chose) are stored with your user name with the label set, are visible to the members, are included in the data export and are deleted with your account. Only upload images you may use: **no images in which people are recognisable, and no health data that can be linked to a person**, not through the file name either (e.g. names or patient numbers). Anonymised images are allowed. The app points this out when you upload.
- **Usage:** the compute (CPU time) of every training and every prediction per calendar month, the part above the allowance of your plan, which API token or app triggered it (with its name) and the name of the training; in addition your plan, your budgets and limits. This is used to enforce the limits of your plan and your budgets and to show you your usage.

**Please do not upload personal or confidential data.** The app points this out when you upload.

Legal basis: Art. 6(1)(b) GDPR.

## 7. Editing together in real time

When you have opened a shared network, your browser keeps a WebSocket connection to the server. Through it, the other people in the network see your user name and what you are currently selecting or moving. These messages are only passed on in memory (Redis on the same server) and are not stored; changes to the network are saved as usual. Legal basis: Art. 6(1)(b) GDPR.

## 8. Storage in the browser (no cookies)

The app sets no cookies. It stores in the local storage of your browser (localStorage):

- your login (access and refresh tokens; a login is valid for at most 7 days without use),
- the draft of a network you are currently editing, the most recently chosen training and data settings and the colour scheme (light/dark).

These entries are strictly necessary for the functions you requested (§ 25(2) no. 2 TDDDG). When you log out, the login is deleted; you can delete the other entries in the browser settings.

Only the administration area `/admin/`, which only the operator uses, uses a session cookie and a CSRF cookie.

## 9. API tokens and connected apps (AI assistants)

You can create API tokens or connect apps (e.g. AI assistants via MCP) to your account. What is stored is the name, the beginning of the token, the times of creation and last use, the name of the app and a monthly budget if you set one – of the token itself only a hash.

If you connect an app, it retrieves data of your account at your instigation and processes it at its provider (e.g. Anthropic for Claude). The privacy policy of this provider applies to this. You can disconnect it at any time under “API tokens”.

**Labeling with AI assistants** (added on 23 December 2026): A connected assistant can read your label sets and **propose** labels; it can only confirm them if you approve that under “Agent activity”. When it fetches items, the rows of the table and, if it asks for them, thumbnails of your images go to the provider of the assistant; its privacy policy applies. If you share a label set in a project, an assistant connected by a member of the project can read it, too. Without a connected assistant no AI provider receives your images; they are stored on the server and in the backups (section 11).

**Log of agent actions:** What a token or a connected app does in your account (every call via MCP or the API) is logged and shown to you under “Agent activity”: name of the token or app, beginning of the token, identifier of the program (user agent), action, result with error message, duration, affected networks, trainings and datasets, and the arguments in summarised form (sizes and counts instead of file contents and input data, never passwords or tokens). Only you see your log. It is deleted automatically after 90 days (at most 20,000 entries per account), deleted with the account and included in the data export. Purpose: traceability and control of what assistants do on your behalf. Legal basis: Art. 6(1)(b) GDPR.

## 10. Paid plans: payment via Paddle

The basic functions of Brick DNN are free of charge. This section only concerns you if you take out a paid subscription (insofar as plans are offered on the “Pricing” page).

The seller of the plans is not the operator of this site but **Paddle.com Market Ltd**, based in London, United Kingdom (“Paddle”). Paddle sells the plans as reseller (merchant of record), handles the payment, issues the invoice and pays the VAT. Paddle itself is responsible for this processing; the privacy policy of Paddle applies (https://www.paddle.com/legal).

- **What is transmitted to Paddle:** When you open the checkout, the server creates a customer record for your account at Paddle and transmits your e-mail address and the internal number of your account for this, so that the purchase can be assigned to your account. If you later change your e-mail address, it is also changed at Paddle.
- **What you enter at Paddle:** You enter payment details (e.g. card, PayPal), country and postcode or billing address and, if applicable, a VAT ID directly at Paddle. Payment details such as card numbers do not reach this server. The details of your purchase can be viewed in the merchant account at Paddle (e.g. e-mail address, country, plan, amounts, payment status).
- **Content from Paddle in the browser:** Only when you open the checkout (or follow a payment link from Paddle) does your browser load a script and the payment form from Paddle’s servers. Paddle receives your IP address and information about your browser and can set its own cookies, for example for fraud prevention. Nothing is loaded from Paddle before, not even on the pricing page. The customer portal for means of payment and invoices is a page of Paddle.
- **What this server stores:** your customer and subscription number at Paddle, plan, status and period of the subscription, for every notification from Paddle about your subscription its type, time and subscription number (not its content), and extra compute billed. This information is in the data export and is deleted with the account.
- **E-mails:** Paddle sends confirmations, invoices and payment notices to your e-mail address; the app itself sends no e-mails about this.
- **Retention at Paddle:** Paddle keeps invoices and payment data according to the statutory periods applicable to Paddle, also after your account here has been deleted. If you delete your account, a running subscription ends immediately.
- **Third country:** There is an adequacy decision of the EU Commission for the United Kingdom (Art. 45 GDPR). Which further service providers Paddle uses, also outside the EU, is stated in Paddle’s privacy policy.

Purpose: conclusion and performance of the subscription, assignment of the plan to your account. Legal basis: Art. 6(1)(b) GDPR.

## 11. Retention period and deletion

- **Account and content:** until you delete them. Under “Account” you can delete your account yourself at any time; this deletes all your networks, comments, uploaded files, label sets with their images and labels, preparations, trainings, API tokens, connected apps, the log of agent actions, usage data, the information on two-factor authentication and on a subscription (section 10). Networks of others that you worked on are kept (without reference to you as an editor).
- **Unused uploads and trainings** (uploaded files, prepared datasets, label sets and finished trainings) are deleted automatically after 180 days without use. A label set with at least 100 confirmed labels is only deleted after you were reminded by e-mail 14 days before (with a link to open the label set, which keeps it, or to download the labels as a CSV file); if the e-mail cannot be sent, it is kept. A label set used by a training dataset is kept as long as that dataset.
- **Inactive accounts** are deleted automatically with all content after two years (730 days) without login and without use. The app reminds you 14 and 3 days before at your e-mail address; a login is enough to keep the account. An account with an e-mail address is only deleted after you have been reminded.
- **Usage data** is kept as long as your account exists, also when a training, token or app is deleted (it belongs to the usage of the month).
- **Logins** (refresh tokens) expire after 7 days without use and are deleted afterwards.
- **Log of agent actions** (section 9): after 90 days.
- **Server logs:** see section 4.
- **Backups:** Deleted data may still be contained in backup copies of the database and the files until these are deleted in rotation: the hourly backups of the database on the server after 24 hours, the daily ones after 7 days, the weekly ones after 5 weeks at the latest; the copies of these backups in Infomaniak’s Swiss Backup service in Switzerland after 35 days at the latest; backups of the hosting provider according to its periods (usually 7 days).

## 12. Your rights

You have the right of access (Art. 15 GDPR), rectification (Art. 16), erasure (Art. 17), restriction of processing (Art. 18), data portability (Art. 20) and to object to processing based on legitimate interests (Art. 21).

You can do much of this yourself under **Account**: change your e-mail address, **download all your data as a ZIP file** (machine-readable, JSON and your files, including your labels and the images of your label sets) and **delete the account**. For everything else, write to alexander.kuehling@brickdnn.com.

You also have the right to lodge a complaint with a data protection supervisory authority (Art. 77 GDPR), in particular in the member state of your residence, your place of work or the place of the alleged infringement.

## 13. Obligation to provide data, automated decisions

User name, e-mail address and password are required for an account; without them no account can be created. Building networks and generating code also work without an account. There are no automated decisions or profiling within the meaning of Art. 22 GDPR.

## 14. Changes

I adapt this policy when the app or the legal situation changes. The version published here applies.
