# Changelog

## Unreleased

### Added
- **AI assistants can do a whole table project in one call.** The new MCP tool `train_table`
  returns one shell command. It uploads the table, cleans and encodes it, trains neural networks
  and boosting models on the same split, tunes, combines and compares them and writes
  `predictions.csv` and a finished `report.md`. Before, the same work took about twenty calls,
  and the assistant read all their answers again with every step, which cost many times more
  tokens. Budgets, rate limits and approvals hold for every training, and everything is in the
  web app afterwards. `docs/mcp.md` has a short section for the `CLAUDE.md` of your project.
- **Questions after the first answer no longer need another training.** `train_table` also writes
  `validation.csv`, the rows no model learned from with their prediction: what the errors cost,
  where the model is wrong and how far off it can be are answered from it. `model` applies a
  finished model to a new file without training, and `folder` keeps the files of an experiment
  apart. The report also says in plain numbers how good the model is: how many are found, how many
  alarms are false, how far off a typical prediction is. A cross-check with up to five folds says how
  good the best boosting model is on all training rows, not only on the few validation rows that
  chose it. Long answers of `list_training_runs` say once what all runs have in common.
- **The MCP server costs fewer tokens in every conversation.** Its instructions, which are part of
  every request, are now a few lines. The details are in the new tool `get_guide`, by topic; some
  assistants cut the long version off and never saw most of it. With `/api/mcp/?tools=tables` the
  server lists only the two tools that a project on a table needs.
  The settings and the page for AI agents show the command for it.
- **Preparation step *Nearby rows*** for data with coordinates: the mean target of the nearest
  training rows, e.g. the price of the 5, 10 and 30 nearest houses. A training row never counts
  as its own neighbour, so no answers leak.
- **Predicting a file can write probability and label side by side** (`probability_column`, API
  and `train_table`).

### Changed
- **Labeling works with one thumb on phones.** The classes, the suggestion, *Undo*, *Skip* and
  *Next* stay at the bottom of the screen; the image fills the rest, and swiping goes on. Rows of
  a table are labeled on the full screen, one at a time; before, their classes were below the
  visible part of the page. Numbers have a *Set* button, since number keyboards have no Enter.
  Filter, order, the grid and the switches for labeling together are there on phones, too.

### Fixed
- **Suggested masks can be accepted.** *Accept the suggested mask* did nothing, without a message.
- **Masks have buttons for the next and the previous image.** Only the arrow keys went on, so
  touch screens stayed at the first image. Strokes that are not saved are no longer lost on the
  way: the page asks first. *K* in the mask editor only chooses the click tool; it also went to
  the previous image.
- **The labeling page has its name.** The window title and screen readers said „Page not found“;
  now it is the name of the label set.
- **The note on a stratified split with very small classes is entirely German in German.**
- **The rules for uploaded images are the same everywhere.** Terms, privacy policy and the upload
  dialogs now say: no images in which people are recognisable and no health data that can be
  linked to a person; anonymised images are allowed. The privacy policy also says who sees the
  images of a shared label set, which assistants can read them, and that backups contain them.
- **"Train with this data" keeps your data when no network is open yet.** On a first visit, the
  first example came onto the canvas and MNIST was selected instead. Now your dataset stays
  selected and the canvas gets a small network that fits it.
- **The script of a segmentation network trains now.** The exported code had a model but no
  training loop, without saying so. It now trains on a folder of images and masks, keeps groups
  of images together, prints the IoU and Dice without the background, keeps the best epoch and
  writes the mask of a new image (`--predict`). For networks without a training loop (e.g. image
  classifiers) the script says so and where to train them.
- **The estimated CPU time of networks with convolutions is closer to the truth.** It was up to
  three times too high for a U-Net. It also learns from the trainings of the server: the
  median of measured to estimated time corrects the next estimates.
- **The first change to a step no longer slides in an empty page.** The change waits up to 0.4 s
  for the page it leads to, and a loaded page shows at once.
- **The focus stays in the tour *How data flows*:** *Next* is one tab stop away instead of 15 to
  19, Escape closes the tour, and the focus returns to its button.
- **The website's pictures show the app as it looks now:** the training panel in three steps, the
  explanation, the code dialog, the data preparation, and the agent activity in German.
- **More German in the data preparation:** removed rows with missing values, lists of columns
  („'a' und 'b'“) and the note that a table is gone or not shared.
- **An app page that was open during an update no longer shows an error when it opens another
  step.** It reloads instead, as intended, rather than failing for a moment with „Cannot read
  properties of undefined“.
- **Approvals can no longer be skipped by writing an id differently.** An AI agent whose token
  or app needs approval for deleting could call e.g. `delete_dataset` with the id written with
  leading zeros (`"000000000000000005"`): the approval check did not recognise it and the
  dataset was deleted right away. Approval checks and tools now read ids with the same parser
  (the digits 0–9 only, at most 19 of them, a positive 64-bit number; „²“ or „٥“ are not
  ids), and a call whose approval check cannot tell what it is about is refused instead of
  running without approval. The checks of weights links and Hugging Face uploads look at the
  run as up to date as the tool does.
- **Members of a project read only the data sources shared with them.** In a preview of a
  shared data preparation, a viewer or editor could add a join or append step with the id of
  another data source of its owner and see its rows, although that source was not shared with
  them. Join and append steps now read, for members, only sources they can open themselves
  (their own and those of preparations shared with them): in previews, row analyses,
  downloads and exports. Editors can no longer save such a step or make such a source the one
  the preparation reads; a step the owner saved stays as it is, but stops at that step for
  members if its source is not shared with them.
- **The first requests to the data page no longer fail on a threaded server.** Two at once
  could import the data preparation steps from two threads and end in a `_DeadlockError` (500)
  in `manage.py runserver` and Daphne; the web server's entry points now import them before the
  first request.
- **The agent activity and approval requests in German.** What an assistant did („Netz „X“
  (#3) gespeichert, jetzt Version 4“), why a request needs approval, what it exposes and what
  came of it are shown in the language of the app. The server stores them in English and
  translates them when the page asks, so older entries are German too; assistants keep
  getting English.
- **The lines under the steps of a preparation in German** („Grenzen 1,2 … 3,4 · 16
  Ausreißer“, „vorher …“, „3 von 8 Kategorien behalten“), with German numbers; feature selection
  says whole sentences („12 Merkmale geprüft, 2 davon mit einer Varianz von höchstens 0,01
  entfernt“) and balancing „5 Kopien von Zeilen aus 2 Klassen hinzugefügt“.
- **German without English bits.** The inspector says „8×8 Pixel“ and „Eingabepixel“ instead
  of „8×8 pixels“ and „Eingabe-pixels“; the importance of the features „Validierungsgenauigkeit
  74,8 %“ instead of „Validierung accuracy 74.8 %“ (with the numbers in German); the result of
  *Handle outliers* „16 Ausreißer (1,8 %) … (IQR-Regel, k = 1,5)“ (the other rules too:
  modified z-score, percentiles, and a share after any count); the check in the training panel
  „Klassifikation: 18 Merkmale → 2 Klassen (900 Zeilen)“ instead of „aus 18 Merkmale“ (the same
  for regression and with a classical model); the connection where a hybrid network hands its
  features on says „Merkmale“; the settings a search tried show „keine“ for none and their
  numbers in German („0,0604“), as do the presets of the decision threshold and F1. A shared
  landing text says „Trainings“ instead of „Trainingsläufe“.
- **Where to raise a limit is named as the app names it.** Limit messages for scripts and AI
  assistants point to *Settings → Plan & usage* (own budget, compute beyond the allowance,
  higher plans), *Settings → Profile* (confirming the e-mail address) and *Settings → API &
  agents* (budgets of tokens and apps) instead of the account page and the API tokens page; so
  do the security e-mail (two-factor authentication: *Settings → Security*), the warning before
  an inactive account is deleted (*Settings → Your data*), the MCP server's login hint and the
  refund policy (cancelling: *Settings → Plan & usage*). German e-mails accordingly.
- **The layer list of the panel keeps its numbers by the right line.** With long names (an
  ensemble), the numbers of the *Layers* list and of the models of an ensemble stood next to
  the last line of the entry before; now each number stands by the first line of its entry.
- **The shared comparison fits on phones.** On a phone the runs are stacked rows (name,
  status, dataset and start, the main result) instead of a table that scrolled sideways, and
  the three views of the comparison stand one under the other; ⋯ only appears with something
  in it.
- **The English header of the website fits in one row on phones.** At 390 px the brand, the
  language switch and *Open the editor* share the first row again (they took three rows).
- **Years in the data table are years.** Whole numbers are grouped from five digits on, so a
  year column shows 2021 instead of 2,021.
- **The step counter of the editor's guide for visitors is readable**: it had 3.4:1 on white
  and has the dimmed text colour now (4.5:1 or more).
- **A click on the highlighted canvas no longer closes the tutorial opened with "?".** In a
  replay, any click beside the card closed it, also on the part a step points at; now only the
  close button and Escape close it.
- **Picking an image of a segmentation run works.** On a run trained on Shapes or Cells,
  *Pick an image* in the Explain dialog failed with "Cells is not downloaded on this server":
  the explanations opened every built-in dataset with torchvision, but Shapes and Cells are
  generated. The server now repeats the training's split and generates only the held-out images
  it shows, with their masks (resized like in the training); uploaded segmentation datasets are
  read again from their folder, which also failed before. The list shows the IoU of each image
  (the lowest last), and the picked image appears like the run's previews: image, true mask,
  predicted mask and overlay with IoU and pixel accuracy, above the output of every brick. The
  run view says why saliency, Grad-CAM and occlusion are not offered for a class per pixel.
  "Not downloaded on this server" now only appears when MNIST, Fashion-MNIST or CIFAR-10 is
  missing; other failures say what went wrong, and explanation messages no longer start with
  "The prediction failed: PredictionError:".

### Added
- **Training images can change at random** (*Change the training images*, `augment`): flips, small
  rotations, shifts, zoom and brightness, different for every image in every epoch. The masks of a
  segmentation move with their images; validation and test images stay as they are. It helps
  with few images and is off by default.
- **The learning rate can change during a training** (*Learning rate schedule*, `lr_schedule`):
  cosine, one cycle or step decay. *Values per epoch* shows it, and a search can try them.
- **Two more losses for segmentations:** the focal loss, and the Dice loss alone. The check warns that
  the latter gets stuck easily and suggests cross-entropy + Dice.
- **AI agents start a training without sending the network again:** `like_run` repeats a run
  with other settings, `project_id` trains a saved network, and `get_weights_download` leaves out
  the code with `include_code: false`. An approval shows and keeps what will run.
- **The Data step lists your training datasets** (*Your datasets*, below the imported tables):
  made from a preparation, uploaded, sent by an AI agent, or shared with you. Train with one or
  delete it there. Agents are told to use `import_data` for data you want to see and prepare.
- **More German in the training:** wrong settings, class weights, losses that do not fit, and the
  split by groups in the log.
- **Images of one patient or video stay together.** File names like `patient01__frame001.png` name
  a group, and the split into training, validation and test data keeps every group in one part
  (*Keep groups together*, on by default; `split_by`). Without such names, the check warns when
  neighbouring images look alike, because a random split then makes the result look better than
  it is.
- **You choose what makes an epoch the best one** (*Best epoch by*, `select_by`): the validation
  loss as before, the accuracy, balanced accuracy or macro F1 of a classification, RMSE or R² of a
  regression, IoU or Dice of a segmentation. The kept weights and early stopping follow it. A search
  can rank segmentations by IoU and Dice too.
- **The canvas moves with the hand.** A dragged layer hangs a little in the hand and settles
  when let go, as does a layer added from the palette. While a connection is drawn, the ports it
  fits light up and the others step back (their tooltip says why); a new connection draws
  itself from source to target and the target's shape fades in. In the tour *How data flows*
  and while a training of the network runs, dots travel along the connections; they stand
  still while the canvas is moved. With *reduce motion* in the system nothing moves: the same
  connections are drawn in the accent instead.
- **An editor made for phones.** Below tablet width the layers stand one below the other in the
  order data flows through them, each as wide as the screen with its output shape on the right
  of its name; a connection to the next layer is a short line, and skip connections (U-Net,
  residual blocks) and branches run as brackets on the right. The list scrolls up and down at
  full size. An action bar under the canvas has *Add a layer* and *Show properties*, which open
  as sheets from below, and *Train*. The network keeps its layout for wider screens, which is
  what is saved.
- **Labeling together (phase E).** A label set can be shared in a project: members see it,
  editors label it. The owner gives open items to people (*Given to me* filters them), members
  give blind second opinions on others' labels, and the dialog shows the agreement (share and
  Cohen's κ, per pair of people) and where people disagree. Migration 0036.
- **Click to mask (phase E).** The mask editor's *Click* tool marks a whole object with a
  click inside and, where needed, a Shift-click outside: a watershed on the image's colour
  edges (SciPy) finds the region, painted with the chosen class. No model, no larger worker.
- **A pretrained model for photo groups (phase E).** Where the operator downloaded it once
  (`manage.py fetch_embedding_model`, checked against `BRICKDNN_EMBEDDING_MODEL_SHA256`),
  DINOv2 ViT-S/14 (Apache 2.0) describes photos for the groups, the search for wrong labels and
  spreading labels; the vectors are computed once per image. Pixels and own trainings stay the
  fallback.
- **The mask editor (L12).** Masks are painted in the image view of a segmentation label
  set: brush, eraser, fill, polygon and undo, with the classes as colours and keys for every
  tool; unpainted pixels stay open, so a few strokes are already a mask. A U-Net of the user
  suggests masks to accept or correct, and *Train with this data* makes a segmentation
  dataset of the confirmed masks. Phones show masks and accept suggestions.
- **Masks in and out (L13).** Masks of a segmentation label set come from COCO files
  (polygons) and Label Studio exports (polygons and brushes), as suggestions or confirmed, and
  go out as Label Studio JSON (brushes) and as a ZIP of `images/` and `masks/` with
  `classes.txt`. Unlabeled pixels stay open (255).
- **Spread labels (L11).** The confirmed labels become suggestions for the open items with
  `LabelSpreading` (k nearest neighbours) or a `SelfTrainingClassifier`, with their
  probability, to check and accept like a training's suggestions.
- **Wrong labels? (L10).** A model learns from the other confirmed labels in five folds and
  lists the labels it clearly disagrees with; for tables also rows that are the same but
  labeled differently. *Show … doubtful items* filters the view to them.
- **Rules for table rows (L9).** "If these conditions hold, the target is this value": rules
  in order, with the comparisons of *Filter rows*. Each says how many rows it matches and how
  often it agrees with the known values; the editor counts the rows that would get a
  suggestion and those on which rules disagree. Applying writes suggestions with the source
  *rule*, never over confirmed labels, values of the table or skipped rows. No compute.
- **Groups of similar items (L8).** *Make groups* puts similar images (by their pixels, or by
  the outputs of a training on them) or table rows (by their columns) together with k-means;
  each group is a filter of the grid, the most typical items first, where a selection gets one
  class at once. The order *Groups in turn* takes the groups in turn. Runs as a label job at
  the lowest priority of the queue.
- **Assistants label, people confirm (L7).** MCP tools list label sets and items (table rows,
  thumbnails of images), propose labels (never over confirmed ones), get suggestions of a
  training, export a dataset of labeled images and delete a label set. Confirming labels always
  waits for the user's approval in the new category *Confirming labels* („Kennzeichnen“), also
  for tokens without an approval rule. Label Studio JSON (choices) can be exported and imported.
- **Use suggestions in bulk (L6).** Accept every suggestion from a confidence on, per class or
  all; let a dataset take suggestions into its training rows only (off by default, with a
  threshold). Datasets count their confirmed labels and suggestions, and the results page of a
  training shows them.
- **Suggestions from a training (L5).** A finished training of the user predicts the items
  without a confirmed label; the most likely class becomes a suggestion with its confidence and
  its training. It runs in the training queue at the lowest priority (only when no training
  waits) and counts as predictions; a plan limits the items per run (`label_suggest_items`:
  2,000 / 20,000 / 100,000 / 200,000). *Uncertain first* orders by the gap between the two most
  likely classes, the classes taking turns. The results page of a training offers *Suggest open
  data* for the data it learned from.
- **Labels in and out, and a practice set (L4).** Every label set downloads its labels as CSV
  (item, value, source, state, confidence; formulas are written as text) and image classes as a
  ZIP of class folders. A CSV file can be imported as suggestions (they never replace confirmed
  labels) or as confirmed labels. A practice set of 300 shapes without classes, generated by the
  server, shows the labeling loop (at most two per account; they count as storage).
  docs/labeling.md has a guide.
- **Label images (L3).** The step Data has a group *Images*: upload a ZIP of images, sorted
  into class folders or not, and label them at `/data/labels/:id`, one at a time or as a grid of
  thumbnails with multiple selection, by number keys or class chips; add, rename, merge and
  remove classes, write notes on them. Uploads are checked against unsafe paths, links, zip and
  pixel bombs and file types, and every image is stored without its metadata (EXIF). Images and
  thumbnails are served through short-lived signed links of their owner. *Train with this data*
  makes an image dataset from the labels without copying the images (a `labels.csv` the
  training reads, with a stored split), and selects it in the training panel. The storage shown
  in the settings names the images of label sets.
- **Label rows without a target value (L2).** In a data preparation, *Data → Without target
  value* lists the rows of the table that have none and shows the chosen row as a form: classes
  as chips with number keys (a new value makes a new class) or a number field, the suggestion
  with its source, undo and redo, keyboard shortcuts that can be switched off. A new target
  column can be labeled from scratch. The step *Apply labels* writes the labels into the target
  before the split; suggestions (optional, above a threshold) only go into training rows. New
  labels give the export a new fingerprint. The readiness check offers *Label rows* next to
  *Drop rows* for missing target values.
- **Labeling data (step L1 of the labeling concept).** Label sets keep the labels of table rows,
  images and masks next to the data, which stays unchanged: one label per labeled item with
  its value, state (suggested, confirmed, skipped) and source (a person, a model, a rule, an
  import, a group, an assistant). API under `/api/labeling/` (create a label set for the rows of
  a preparation, list items with their labels, set up to 500 labels at once, rename and merge
  classes). Only the owner sees a label set; API tokens cannot confirm labels. Label sets count
  as storage, are part of the data export and of the account deletion, and are deleted when
  unused like other uploads, after an e-mail 14 days before if they hold 100 confirmed labels
  or more. See docs/labeling.md.
  Limits: images at most 16 megapixels (larger JPEG photos are stored smaller; images for masks
  at most 4,096 px a side), two minutes of work per upload request (the same file again adds
  the rest), uploads 500 MB and imports 50 MB (nginx 512 MB and 52 MB), ZIP downloads 2 GB,
  mask imports 500,000 polygon points and brushes of 1,000,000 runs, one label job per account
  within the plan's CPU per run and budget, and two practice sets per account.

- **A demo for visitors without an account.** Opening the app without signing in no longer
  shows an editor with nothing behind it: visitors get the same step bar (on phones the
  navigation at the bottom) with the server's examples. *Data* opens the example table of field
  trials with its preparation to look at (steps, table, analysis, readiness); *Training* shows
  the setup with the sample datasets and the curves of a finished example, with *Sign in to
  train*; *Results* lists three finished trainings (a small CNN on MNIST, a U-Net on Shapes,
  gradient boosting on the table) with their results pages: curves, evaluation, explanations
  computed in advance and the code. A note says what an account is for: uploading own data,
  training, keeping results. Predicting, downloading weights and everything else that costs
  compute or storage asks to sign in; the network on the canvas stays while signing in. The
  editor opens the small CNN on a first visit. The examples are real trainings of the server,
  made once by `manage.py seed_example_runs` (the backend runs it when it starts on servers
  with `BRICKDNN_EXAMPLE_RUNS=true`, as brickdnn.com); anonymous visitors read them through a
  read-only API (`/api/examples/…`) that answers nothing else of anyone (docs/training.md,
  "Examples for visitors"; wireframe 1.5).
- **Every run has a results page of its own** (`/runs/<id>`), which can be reloaded,
  bookmarked and shared with the members of its network. It shows the run's name, state and
  facts, one main figure in large type (test accuracy, mean IoU, R² …, else the validation
  result) with the name of its metric under it and a sentence on how it was measured ("2,958 of 3,000 test samples classified
  correctly.") and up to four further figures, the actions *Predict* (in a panel on the right),
  the weights, and in ⋯ the script, *Load into editor* and *Delete*. Below, a register:
  *Curves* (charts next to a card of figures; the trials of a search), *Evaluation*,
  *Explanation*, *Files* (each download with a sentence, publishing to Hugging Face, how to use
  the weights) and *Log*; the section is part of the address. A run that is still training
  shows its progress and is followed live; a failed one shows its error and *Start again*,
  which starts the same training again (network, data, settings, search). On phones the actions
  float at the bottom and the register scrolls sideways. A run that does not exist or is not
  shared with the user shows an empty state. The training panel leads there with *View
  results* (the main action while a run trains), and so do the notification of a finished run
  and the rows of *Runs*. *Explain the model* is now an ordinary secondary button.
- **Design target for the app** in `docs/design/`: a unified wireframe (app shell, page
  templates, one primary action per view, component rules, tokens, EN/DE glossary and a
  migration plan), an HTML view of it and the UX audit it answers. `CLAUDE.md` points UI work
  to it. On top of it the design concept „Atelier“ (`docs/design/design-concept.md`): warm
  paper and ink colours, a serif face for titles, softer radii, depth instead of borders,
  typographic status, notes and tabs, motion, with an HTML view, its pictures and a plan in
  PR-sized steps.
- **First steps after signing up.** A new account gets a short tour after its first login
  (about two minutes, ten steps in three sections: *Data*, *Build model*, *Train*). It points
  at the real editor: where datasets come from, loading a small CNN and the green shape check,
  code and export, then the training panel, where the built-in MNIST dataset is picked and a
  **demo run** plays back a recorded training of that CNN (curves, metrics, cores and CPU
  time, the finished result). The demo run is labelled as such, computes nothing, uses no CPU
  minutes and is not saved as a run. Usage and plans (the numbers come from the account's
  plan), AI agents via MCP and API tokens close it. Escape and clicks beside it do not close
  it; *Skip section* goes to the start of the next section (after the last one it ends), and
  *I only want to connect Claude* ends it and opens the API tokens page. A reload goes on at
  the same step. The end is saved on the account (`tutorial_completed_at`, POST
  `/api/auth/account/tutorial/`), so it does not start again on another device; accounts that
  existed before, and staff members, never get it. The editor's *?* button opens the tour again
  for every signed-in account, staff included: from the first step, closable (close button,
  Escape, a click beside it), and nothing is saved. Visitors without an account keep the short
  guide to the editor (on their first visit and behind *?*). The plans in the API now include
  `cpu_minutes_unconfirmed` on servers that send e-mail.

### Fixed
- **A click on the highlighted canvas no longer closes the tutorial opened with "?".** In a
  replay, any click beside the card closed it, also on the part a step points at; now only the
  close button and Escape close it.
- **Claude's protocol probe no longer shows up as a failed agent action.** Clients of MCP
  2026-07-28 send their first request in that version and fall back to `initialize` when the
  server answers 400 without a modern error, which is how they learn that Brick DNN speaks
  2025-11-25. The agent activity logged each probe as "Could not send a request to the MCP
  server"; it leaves them out now. Support for 2026-07-28 itself is still to come.
- **The backend starts again with Sentry configured.** The dependency update allowed
  sentry-sdk 3, which no longer accepts `send_default_pii` and stopped the backend at start-up
  on servers with a DSN. sentry-sdk stays below 3 until the options are moved to the new SDK, and
  a test now builds a Sentry client from the options, so an SDK that drops one fails in CI.
- **Connecting an MCP client no longer shows up as a failed agent action.** Claude and other
  clients open the optional event stream with GET and end their session with DELETE; the
  server answers both with 405, as the protocol allows, and the agent activity no longer logs
  them as "Could not send a request to the MCP server".
- **A full refund ends the plan at once, as the refund policy says.** When Paddle reports a
  refund of the whole payment for a plan as approved (`adjustment.created` or
  `adjustment.updated`, action `refund`, type `full`), the server reads the refunded
  transaction and cancels its subscription immediately at Paddle, which ends the plan; a
  refunded semester pass ends now (or loses its months if a second pass follows it). Partial
  refunds, credits, chargebacks and refunds of overage charges change nothing and are only
  recorded in *Billing events*. The notification destination at Paddle needs the two
  adjustment events, and the API key needs to read transactions (docs/billing.md).
- **Links to `/` with a query show the home page.** `/?utm_source=…`, `/?fbclid=…`, `/?ref=…`
  and other queries used to send visitors to the editor; only a link with the editor's own
  parameter (`/?example=…`) still goes on to `/app` (nginx, the landing page's inline script
  and the development server alike).
- **Paddle's checkout speaks the app's language** (`settings.locale`), not the browser's.
- **The coffee hint after the first training is no longer shown to paying accounts**: not on a
  paid plan, with a semester pass or on an unlimited or staff account. The footer link
  *Support this project* stays.
- **The readiness note names its warnings and suggestions in correct German and English**:
  „Sehen Sie sich den Vorschlag unten an.“, „… die 2 Warnungen und die 3 Vorschläge …“
  instead of „die 1 Vorschlag“, and "the warning and the 2 suggestions" (the "and" was English
  in German too).
- **The toolbar of a data preparation no longer covers the name on phones.** Where the name,
  the save state and the actions do not fit in one row (German at 390 px), the actions move to
  a second row; a name that is too long ends in "…". The training datasets made from a
  preparation put their *Train with this dataset* button under the name on phones instead of
  squeezing the name to a few letters.
- **German legal and pricing texts name the app's pages as the app does**: „Konto“ and
  „Preise“ instead of „Account“ and „Pricing“ (terms of use, privacy policy, refund policy,
  `/de/preise/`). The wording changed, not the meaning.

### Changed
- **The result of a segmentation is the IoU without the background.** Nearly every network finds the
  background, so the mean over all classes looked good even for poor masks. The headline, curves,
  tiles and comparisons now show IoU and Dice without it; the table of the classes and the API have
  both (`val_fg_iou` next to `val_iou`). Older runs keep their mean over all classes.
- **The way moves.** Changing the step in the step bar (or the steps at the bottom of phones)
  lets the old page fade out a little against the way and the new one come in from the
  direction of the way, while the marker glides to the new step; going back mirrors it
  (a view transition; browsers without them only fade the new page in). The steps of the
  training setup slide in from the side you go to, and the stepper's lines fill as you go on.
  A training that finishes closes its ring and draws its check; the main figure of a results
  page counts up from 0 when it comes into view; network cards and rows of trainings come in
  one after the other once they have loaded. Nothing takes longer than 520 ms, and with
  *reduce motion* set in the system everything stands at once and shows the same.
- **Setting up a training takes three steps.** The training panel asks *What should the
  network learn from?* (sample datasets, your datasets or random test data as three cards; the
  sample datasets as a quiet list that says which ones fit the network), then *How long and how
  fast?* (epochs, learning rate and batch size; *Advanced settings* and *Search* fold out and
  show the current choice next to them), then *Review & start* with a summary, the name and the
  estimated compute. A stepper with the signs of the step bar shows where you are, and a footer
  that stays at the bottom of the panel keeps the estimate, *Back* and the one main action in
  view; *Start now* starts from the first step. Settings that do not apply are left out and
  said in a sentence (the split a dataset brings, the official test images of a sample dataset,
  the training settings of frozen features) instead of standing there disabled. The panel's
  title is the network's name under „Training“. Visitors see the same steps with *Sign in to
  train*. German: „Mitgelieferte Datensätze“ and „Ihre Datensätze“ instead of „Eingebaut“ and
  „Ihre Daten“.
- **The app starts faster.** It loaded 2.6 MB of JavaScript for every page, both languages
  included; now each page is a part of its own that loads with the app (the editor 1.7 MB
  instead of 2.6, the trainings and the data page 1.6 MB), and the German texts load only in
  German. On a throttled phone connection the editor shows its first content after 4.7 s
  instead of 6 s.
- **"Sign up" in the header is outlined for visitors.** Without an account, *Sign up* next to
  *Log in* (and alone on phones) is a secondary button, so that every view has one filled
  button: its main action (*Train* in the editor, *Log in to train* in the guest demo).
- **The hero picture of the website shows "Train" at 1280 px.** The editor is photographed in a
  window of 1280 px and the picture is at most 50rem wide beside the headline: it still runs
  out over the right edge, but no longer cuts off the editor's *Train* button on laptops.
- **Buttons in two sizes less.** No button is extra small (`xs`, `compact-xs`) any more: they
  are `sm` in cards, forms and dialogs, and `compact-sm` where a small button stands in a line
  of text (*Try again* in error notes, *Show all*, the rows of the data analysis, the fields of
  a preparation step). They are a little larger and easier to hit.
- **Plans from one source.** The website and the app describe a plan's card with the same
  words in English and German (`src/billing/planCard.ts`, the app's texts), and the plans of
  brickdnn.com are kept in one place (`src/billing/planData.ts`). Each card now says how many
  trainings like the small CNN on MNIST its compute holds per month (≈ 40 on Free). Prices
  and limits are unchanged.
- **The words of the glossary everywhere.** The training panel offers „Mitgeliefert“ / *Samples*
  and „Ihre Datensätze“ / *Your datasets*; texts say sample datasets instead of built-in
  ones; the inspector's title is *Network* („Netz“) instead of *Model*.
- **One look everywhere before the launch.** The last leftovers of the old look are gone: no
  more `light` buttons for actions (they are secondary buttons now, errors' *Try again*
  included; the drop and remove actions of the data analysis are red text buttons), no tinted
  tiles and discs behind icons (the steps of a preparation, datasets, versions, empty and error
  states show the plain sign), the ticks of the plans and of the OAuth consent are the „done“
  sign, the „always free“ box on the pricing page is a note, and the card *Why the model
  decides* has no purple edge. Each request waiting for approval has a secondary *Approve* with
  a green tick instead of its own green filled button (one primary action per view), and *Use
  this threshold for predictions* on the results page is secondary next to *Predict*. Fixed
  greys in the stylesheets are the roles of the theme (sunk, hover, hairline, contour,
  surface, soft accent), also for the grid, axes and tracks of the charts, so they follow
  paper and ink in light and dark. A queued training shows the „waiting“ sign.
- **The README and documentation images show the app as it looks now**: the editor with the
  inspector, a residual network in dark mode, the code dialog, the results page of the MNIST
  CNN, the training panel in dark mode and the evaluation of a U-Net.
- **The landing pages show the app as it looks now.** All 15 screenshots of the start page and
  the guides are taken again, in English and German: the editor with the steps Data · Network ·
  Training · Results above it, floating panels and *Train* as its one filled button; the
  results of a run from its results page (the curves, the confusion matrix with its switches,
  the trials of a search under the figures of the kept model, the importance of the features,
  the predicted masks, and the files with their downloads); the data page; the agent activity
  in the settings; working together with *Live*, avatars and the comments beside the canvas.
  The small pictures are taken in the 8 : 5 the page shows them in, and their alt texts say
  what they show now. The preview image of links (Open Graph image, the link preview of the
  app and the repository's social preview) is drawn in the new look: the headline in
  Fraunces on paper, beside it a small CNN drawn like the editor's layers on the dotted
  canvas, with the app's own fonts embedded. The screenshot setup ends the first-steps
  tutorial of its two accounts, which would otherwise cover the editor.
- **The way is in the header: Data · Network · Training · Results.** Signed in, the header
  shows the open network and a step bar instead of a list of pages: each step says where it
  stands (data chosen, the network valid or „1 problem“, a training running with its epoch on
  every page, the number of the network's trainings and „1 new“ after one finished), and a light
  marker glides to the step of the page (with less motion it jumps). *Network* leads to the
  editor, *Training* opens the training panel there, *Results* the latest results of the
  network. Below 1100 px the other steps show only their sign; on phones the four steps are the
  navigation at the bottom of the screen, and the menu of pages is gone. The network's name
  moved from the editor's toolbar into the header: in the editor it is still a field to rename
  the network, and ▾ next to it opens the networks changed last, all networks, a new one, one
  from an example or from a JSON file (before in the File menu). The toolbar says „Saved“ or
  „Unsaved“ with *Save* next to it instead of showing a save button, its other actions are in
  ⋯, and with the room of the name it keeps *Share* and *Export .py* in the bar at 1280 px with
  both side panels. A help menu „?“ has the guide to the editor, the guides and examples on the
  website, the website, the source code, the legal pages and, for visitors, the prices; it
  replaces the GitHub and legal buttons. Visitors see „Log in“ and „Sign up“ (phones: „Sign
  up“, „Log in“ in the help menu) and their network's name in the editor, no steps. English
  says „Editor“ instead of „Builder“ throughout. Mantine's and the app's base stylesheets now
  load before those of the components in every build, so a component's style never loses to
  Mantine's by the order of the files.
- **One settings page instead of Account, API tokens and Agent activity.** `/settings` has a
  section for each part, each with an address of its own: *Profile* (e-mail address, language
  and theme), *Security* (password, two-factor authentication), *Plan & usage*, *API & agents*,
  *Activity*, *Your data* and *Delete account*. On wider screens a navigation on the left leads
  between them; on phones `/settings` lists them, and each opens as a page of its own with the
  way back. *Plan & usage* brings the plan and the usage together: this month's compute and
  storage as figures with a meter, how many more runs like the last one fit into the month, the
  own monthly budget, *Compare plans* where the server sells plans, billing with Paddle's
  customer portal, compute beyond the allowance and this month's runs with the compute each
  used. *API & agents* is the former API tokens page (connected apps and tokens first, *Create
  token* as its main action), *Activity* the former agent activity log. `/account`, `/tokens`
  and `/activity` lead to the new addresses with their query and fragment, so bookmarks, links
  in e-mails and the return from the payment provider keep working; new security e-mails link
  to *Security* directly. Texts that spoke of the "account page" or the "API tokens page" name
  the section now.
- **A slimmer account menu.** Name and plan, this month's compute with a thin meter (to *Plan
  & usage*), *Compare plans* where plans are sold, *Settings*, *API & agents*, *Agent
  activity* (with the requests waiting for approval), the language and the theme (light, dark
  or as the system) and *Log out*; every page in it is a real link. *My networks* and *Data
  preparation* are no longer repeated there.
- Page titles that were second-level headings (pricing, a shared network or comparison,
  logging in and signing up, the page for a missing address) are first-level headings now, and
  second-level headings elsewhere (e.g. sections of the legal pages) are 22 px instead of 30 px.
- **A new look: warm paper, ink and self-hosted fonts.** The first step of the design concept
  „Atelier“ (`docs/design/`): pages are warm paper (`#faf8f4`) with white cards on it, text is
  ink (`#1c1b2e`), and the dark theme is blue-black (`#111119` / `#191923`) instead of neutral
  gray; Mantine's gray and dark scales are replaced by matching ones, so every component follows.
  The app now ships its fonts instead of relying on what a computer has installed: Inter for the
  interface, Fraunces for page titles and JetBrains Mono for shapes and code (`src/fonts/`,
  107 KB, SIL Open Font License; listed in `NOTICE`), with fallbacks of the same size so that
  nothing moves while they load. Corners are softer (buttons and fields 10 px, cards 16 px,
  dialogs and drawers 24 px), cards and secondary buttons lift off the page with a faint shadow
  instead of a heavier border, the primary button has a shadow in its colour, and dialogs and the
  training panel dim the page with a light ink scrim instead of 60 % black. Fields, checkboxes
  and radio buttons have a border with 3:1 contrast (before 1.5:1), placeholders are readable
  (4.5:1), and focused fields get a soft halo. The landing pages' Content Security Policy allows
  fonts from the site itself (`font-src 'self'`), ready for their new look; their styles are
  unchanged for now.
- **Status, tabs, hints and toasts in type instead of coloured boxes.** The second visible step of
  „Atelier“: a state is a fine ring sign and a word (`StatusLabel`): waiting is a dotted clock,
  running an arc that grows with the epochs (and turns while a run starts or a model is fitted),
  completed a check, failed an exclamation mark in red, stopped a square. The shapes differ, so
  the states read without colour too; trainings in the panel, on *Trainings* and in a result,
  the editor's „Valid · 421.6k parameters“, the steps of a preparation, live editing, the
  account and the agent activity use it, and *Train* carries the progress ring. Tabs are a
  register: quiet text hanging from a line, the active one marked with a short ink stroke, counts
  as small superscripts, no icons; views inside a panel or section (history and comments, the
  comparison's charts, the MCP clients) are a segmented control. Alerts are notes: an aside
  between two hairlines with a sign and a lead word in the serif face, no tinted box; only real
  errors are red. The readiness of a preparation lists its problems, warnings and suggestions
  the same way. Toasts are a small sheet with the sign of their state instead of a coloured bar,
  their action an underlined link. Badges are a fine outline tag for roles, plans and labels;
  facts like „3 layers · shared“ are a line of text; Train/Val/Test in the data table are type
  without a fill, and the table has no vertical lines. A few notes got a lead word („Ready.“,
  „Not ready yet.“, „Done.“, „Stopped.“; German „Bereit.“, „Noch nicht bereit.“, „Fertig.“,
  „Gestoppt.“).
- **The editor's canvas in the new look.** The second step of „Atelier“: the canvas is a sunk
  surface with a fine dot grid, and the layer palette, the toolbar and the properties float on it
  as cards instead of being fenced off by lines (shared networks and earlier versions look the
  same). Layers are raised cards with a small "brick" in their category's colour instead of a
  tinted header, their shape sits in a chip, and their ports are rings that grow under the
  pointer and while a connection is drawn; a selected layer, one with an error and one someone
  else has selected each have a ring of their own. Connections bend with round corners, are
  1.75 px in a colour with 3:1 on the canvas and turn indigo when hovered or selected; a
  connection being drawn is dashed. The palette is a list without frames, the properties show
  output shape and parameters as a quiet row instead of boxes, and zoom, minimap, *How data
  flows*, *Versions* and *Comments* sit on small islands. The toolbar keeps one row where it
  can: its actions have no frames, *Train* stays the only filled button, and where name, status
  and icons do not fit next to each other (e.g. at 1280 px with both panels open), *Share*,
  *Save* and *Export .py* move into the *File* menu. Networks with more than 150 layers draw them
  with a lighter shadow.
- **Dialog titles in the serif face, and the building blocks of the coming pages.** Every dialog
  and confirmation has its title in Fraunces (22 px), like the page titles. In the dark theme,
  the red button that confirms deleting is a darker red with readable white text (it had 2.8:1).
  For the pages that follow, the app has shared layout blocks (`src/components/layout/`):
  `PageShell` (the width and margins of a page template), `PageHeader` (the one h1 in the
  serif face, a sentence, facts, state, a way back and the page's primary action), `SectionCard`
  (a titled card with one action and an optional foot, also as a danger zone), `EmptyState` (a
  fine line drawing of two bricks, a serif title, one sentence and the action that leads on; or
  the sign of a failure with *Try again*) and `ActionBar` (the primary action first, the others
  next to it and the rest in ⋯; on phones one line that can float above the bottom edge, with
  room kept for it below the page). `npm run dev` shows them all at `/__layout`; no page uses
  them yet.
- **The landing pages in the new look.** Every page of brickdnn.com that is not the app (the
  start page, examples, guides, the page for AI agents, teaching, about, security, pricing and
  the price sheet of the offers) takes the app's colours, fonts, corners and depth: warm paper
  and white cards, ink in the dark, headlines in Fraunces, the same Inter and JetBrains Mono
  files as the app (preloaded, with fallbacks of the same size), buttons that lift and press
  like the app's. The start page shows the product beside the headline from 1088 px instead of
  below the fold, its lead is two sentences (the rest is in *At a glance*), and the facts under
  the buttons are quiet lines after a ring with a check. Sections change between paper and
  white instead of being divided by lines; tables, code and cards are white cards, the
  discount note is an aside between two lines, the recommended plan has the ring of a
  selection and prices are in the display face. The diagram of an example is drawn like the
  editor's canvas: cards with the brick of their category, shapes in chips, connections at
  right angles with round corners on a dotted surface. Example and guide cards are one link
  each and lift under the pointer; the header stays at the top on wide screens. The pages speak
  the app's typographic language too: what a plan includes and the facts under the start page's
  buttons stand after the ring sign of "done"; the discount for teaching and research, the note
  on where the example pages come from, the printing tip of the price sheet and the note on the
  translated legal texts are notes between two hairlines with a lead word („Discount.“, „Good to
  know.“, „Tip.“; German „Rabatt.“, „Gut zu wissen.“, „Tipp.“); the topic of a guide and
  „Recommended“ are outline tags, and the line above a page title is quiet meta data instead of
  a coloured label. The content (apart from the hero's lead and the new lead words), the
  prerendered HTML and the strict Content Security Policy are unchanged; the product
  screenshots follow once the app has its new look everywhere.
- **Calm, quick motion, the same everywhere.** The motion basics of „Atelier“: four durations
  (120, 200, 320, 520 ms) and three curves, as CSS variables and for Mantine's transitions
  (`src/motion.ts`). Menus and popovers grow 2 % out of the corner of their trigger and fade in
  (200 ms), tooltips likewise (120 ms), dialogs from their centre (200 ms); the training panel and
  other drawers come 24 px from their side instead of crossing the whole screen (320 ms), over a
  fading scrim; everything leaves a little faster than it came. The training panel, the code
  dialog and the dialogs that only exist while open (sharing, plans, two-factor, versions) now
  come in on their first opening too. Toasts appear at the bottom right, clear of the editor's toolbar
  and its Train button (on phones at the bottom), rise 8 px and fade in, and fade out where they are instead of springing in from the side and
  folding away. The primary button rises 1 px under the pointer, primary and secondary buttons
  give way to 98 % when pressed; the examples in the empty editor lift when hovered; rows of menus
  and tables take their hover colour in 120 ms. In a register the stroke glides to the new
  section and the section fades in; the progress ring of a running training grows from epoch to
  epoch. Only transform and opacity move (plus colours and shadows of buttons). With „reduce
  motion“ set in the system, panels, dialogs, menus and toasts appear at once, buttons change
  only their colour, the stroke and the progress ring jump, and the loading ring stands still.
- **My networks, Runs and Agent activity on one list template.** The three lists start at the
  same left edge with a title in the serif face, a sentence and one primary action (on phones in
  a bar floating at the bottom); while they load they show grey shapes of what is coming, and
  when they are empty they say what to do next, with the page's primary action. *My networks*
  moves to `/networks` (`/projects` still leads there): every network is a card with a small
  picture of its layers, its facts and its **best run** as a number (the best finished run of
  the network, by test accuracy, IoU or R² where it has them); the whole card opens it and lifts
  under the pointer. Next to *Mine* and *Shared with me* are a search (press `/`) and the order
  (last changed, last created, name); ⋯ can show the network's runs; the dashed last card and
  the empty page open the examples in a dialog, each with its picture. *Runs*: *Start training*
  opens the training panel in the editor; the filters sit in one row above the table, which is a
  card with fine lines and the selected runs marked at their left edge, and *Compare* is a card
  below. On phones the runs are stacked rows with their status and result instead of a table that
  scrolls sideways, and the filters and the order are in a sheet. Every run in the list, and
  every link to a training in the agent activity, opens its results page. *Agent activity*: the
  requests waiting for approval are a white card instead of a yellow box, every day is a card of
  rows, and the actions show plain icons instead of tinted discs; *Connect an assistant* is the
  primary action.
- **Results as plain figures with their metric.** The result of a run is set in Inter (semibold,
  with figures of equal width) instead of the serif face of the titles: the main figure of a
  results page, the figures next to it, the best run on a network's card and the result in the
  lists of runs. Under every result stands the name of its metric, in English and German („Test
  accuracy“, „Mean IoU (test)“, „R² (validation)“, „Validation loss“; „Testgenauigkeit“,
  „Mittlere IoU (Test)“, „R² (Validierung)“, „Validierungsverlust“), the same names in the
  training panel's list of runs. The serif face stays for titles and the lead word of a note,
  and for the prices.
- **Train is the main action of the editor.** It is a filled button with a play icon at the
  end of the toolbar, set apart from the other actions by a divider; *Export .py* is an
  outlined button like *Code* and *Share* (which show only their icons where the toolbar is
  narrow, so that *Train* keeps its place). On phones it is a full-width button under the canvas instead of an
  icon. The button says what stands in the way or comes next: it is disabled with *Add layers
  first* on an empty canvas and *Fix 2 problems first* while the network has problems,
  shows *Then choose the data* while the random test data is selected, and *Training… 45%* with the
  epoch while a training runs or *Queued #3* while it waits (a click opens that run).
- **The data area leads on to training.** The *Readiness* view of a preparation that is ready
  says what comes next and has *Train with this data* (it creates the training dataset and
  opens the editor's training panel with it selected, like the button in the toolbar); the
  training datasets made from the preparation before are listed there with *Train with this
  dataset*, which selects one without making it again. Without any data yet, the data page
  points to the editor's built-in datasets.
- **The editor's side panel calls a valid network ready to train**, not "ready to export":
  *The network is valid and ready to train. It can also be exported as code.* Problems need
  fixing "before training or export" („bereit zum Training“, „vor Training und Export“).
- **The training panel chooses the built-in dataset that fits the network.** Whenever no data
  was chosen for the open network, the panel preselects the built-in dataset its Input fits
  (MNIST for the MNIST examples, CIFAR-10 for 3×32×32 images, the network's name decides
  between several), not only after signing up from *Train*. The choice is remembered per
  network in the browser (saved networks by their id, others by their name) and comes back
  with it; a network without a choice of its own and without a fitting dataset keeps the last
  choice. A preselection does not change the network. *Demo data* is now **Random test data**
  („Zufällige Testdaten“), the last of the three choices, with the line "Only shows whether
  the network can learn at all: the model learns nothing meaningful from random inputs."; the
  server's check, the runs, the tutorial, the docs and the landing pages use the new name
  (the dataset's name in the API stays "Demo data").
- **Phones show "Sign up" in the header.** Logged-out visitors below 576 px saw only *Log in*;
  now they see *Sign up* („Registrieren“) as the header's main button, and *Log in* is the
  first entry of the page menu (☰). Wider screens keep both buttons.
- **A run shown in the training panel stays with its network.** The panel's title names the
  run (*Run “U-Net (Shapes)”*) instead of *Train this network*. A run that trained another
  network than the one on the canvas, e.g. opened from the runs page or the agent activity,
  says so (*Not the network on the canvas*, or *The network has changed since this run* for an
  older version of the open network) with *Load this run's network*. Right under the run's
  summary an action bar has **Predict** (it opens the prediction form there, instead of a
  collapsed section at the end), the weights download and a ⋯ menu with *Load into editor*
  and *Delete* (still with its confirmation); *Stop* of a running training moved there too.
  The other files (script, preprocessing, explanations, Hugging Face) stay under *Model and
  files*.
- **The editor's toolbar fits its buttons to the room it has**, not to the window: it is a
  container query now, so the side panels and the comments or history panel count. Where the
  labels do not fit, *Share* and *Code* become icons first, then the guide's *?* gives way (it
  is in the *File* menu too), then *Export .py* becomes an icon; each keeps its tooltip and
  name for screen readers, and *Train* always keeps its label. The toolbar takes at most two
  rows (it took three in German at some widths) and no label is cut off, in English and
  German, with or without the comments.
- **German: „Training“ instead of „Lauf“.** The app, the server's messages and the German
  website call a run „das Training“ (plural „die Trainings“): the page and the panel's tab
  „Trainings“, „Alle Trainings“, „Trainings vergleichen“, „Dieses Training kann nicht
  vorhersagen.“ Sentences that would have said „ein Training trainieren“ were reworded. With
  it, a few more terms of the glossary (docs/translations.md, *German terms*): „Versionen“
  for the history of a network (not „Verlauf“, which is the course of a training), „Schicht“
  instead of „Baustein“ in the explanations, „Aufbereitung“ instead of „Pipeline“ for the
  data preparation, and „Free-Tarif“ instead of „Tarif Free“. A test keeps „Lauf“, „Läufe“
  and „Demodaten“ out of the German texts. The buttons above the list of trainings in the
  panel (*Trainings vergleichen*, *Trainings kombinieren*) keep their labels whole; the
  sentence beside them wraps.
- **German results of the fill and date steps without English parts.** „81 fehlende Werte in
  2 columns with the median gefüllt.“ is now „81 fehlende Werte in 2 Spalten mit dem Median
  gefüllt.“, and *Date parts* says „2 Spalten (Jahr, Tag im Jahr) aus 1 Datumsspalte
  (sowing_date) hinzugefügt und das Original entfernt.“ instead of staying English. The steps
  write one whole sentence per way of filling and per case (the English text is unchanged,
  except that added indicator columns are a sentence of their own: "… with the median. Added
  2 indicator columns."), and the names of the date parts are translated as a list.
- **Unchanged data is not exported twice.** Every click on *Train with this data* or *Create
  training dataset* used to store a new training dataset, even when neither the preparation
  nor its tables had changed. A dataset made from a preparation now stores a fingerprint of
  everything that decides its files (the steps and their settings, target, task and split
  settings, the tables read with their import, name and stored files, the version of Brick
  DNN). If the owner of the preparation has a dataset made from it with the same fingerprint
  and its files, that one is used: *Using the dataset from Dec 10, 2026, 9:30 AM — nothing
  changed since*, with **Export again** for a new one all the same. It takes no storage and
  does not count as an upload, and members of a project the preparation is shared in get the
  owner's dataset. `POST /api/data/preps/<id>/export/` answers `200` with `reused: true` then
  (`201`, `reused: false` for a new one) and takes `force`; the MCP tool
  `export_training_dataset` says `reused` with a `note` and takes `force` as well. Datasets
  made before (they have no fingerprint), deleted ones and those whose files are missing are
  never reused. Migration `0029_dataset_fingerprint` adds the nullable column.
- **10 CPU minutes before the e-mail address is confirmed** (brickdnn.com's free plan,
  `cpu_minutes_unconfirmed`), up from 5: enough for a first real training.
- brickdnn.com's site settings switch on two-factor authentication for staff
  (`BRICKDNN_REQUIRE_2FA_FOR_STAFF=true`), as the server has it already.
- **The cores of a training are shown, so its CPU time adds up.** CPU time counts every
  processor core a training uses: on 4 cores, a minute of training is up to 4 CPU minutes. The
  run view now says so beside the time ("4 cores · 2 min 30 s elapsed · 9.8 CPU min", with an
  explanation behind the (i)), the estimate before a start says "Uses 4 cores: 1 minute of
  training = 4 CPU minutes", the usage on the account page has one line about it and the
  pricing pages explain the CPU hour with it. The runner reports its cores (`OMP_NUM_THREADS`,
  else the CPUs it may use) and the run keeps them (`usage.cores` of the API and of the MCP
  tool `get_training_run`); the check (`estimate.cores`),
  `GET /api/training/` and `get_training_options` (`cores_per_training`) and the usage
  (`compute.cores_per_training`) say how many a training gets before it starts. A run without
  a report of its CPU time counts its wall time × its own cores.
- **A calmer pricing page, above all on phones.** The cards of `/pricing` lead with the price
  and the button and keep to the four key allowances (compute, storage, longest training,
  trainings at a time); everything else the plans include (extra compute, limits, sharing
  comparisons, agents, queue, help) is in one table, *Compare all features*, open on wide
  screens and one tap away on a phone, where it scrolls sideways inside itself with the first
  column kept in view. The paid plan in the middle is marked as recommended until a plan is
  chosen, the *Monthly | Yearly* switch says how much less a year costs at most, and the notes
  on VAT, Paddle, extra compute and the offers on request are grouped under *Good to know*.
  The prerendered `/pricing` and `/de/preise/` show the plans as cards too, with the table
  folded away below them; the table of what else the plans differ in no longer widens the page
  on a phone, and without JavaScript `/pricing` has a few styles of its own.
- Frontend development tools upgraded to jsdom 31, stylelint 18 and
  stylelint-config-standard-scss 18.

### Removed
- **brickdnn.com no longer offers support for running one's own server.** The offer was a
  service, not software, and is gone from the pricing page, the price sheet of the offers on
  request and `BRICKDNN_PLANS_ON_REQUEST`. What is offered on request is the team plan and
  course licences. Brick DNN stays open source and can still be run on one's own server.

## 1.2.0 (2026-12-03)

### Added
- **Price sheet of the offers on request** at `/pricing/offers/` and `/de/preise/angebote/`:
  the team plan, course licences and support for a server of one's own, each with what it
  includes, its price (the team plan from `BRICKDNN_PLANS_ON_REQUEST`, the others quoted) and
  how it is invoiced, made to be printed or saved as a PDF (the site's header and footer are
  left out in print). A static content page like the others (hreflang pair, JSON-LD,
  sitemap, `llms.txt`, nginx with the strict CSP); linked from the line about these offers
  on both pricing pages and in the app.
- **What each paid plan gives, as a list.** The pricing pages (`/pricing`, `/de/preise/`)
  list per paid plan its compute, storage, longest training, trainings at a time, queue,
  extra compute, limits, sharing comparisons, agents and help; the cards of the app's pricing
  page add sharing comparisons, what agents may do and the help to their lines.
- **English terms of use and privacy policy on brickdnn.com.** `terms.en.md` and
  `privacy.en.md` in `deploy/sites/brickdnn.com/legal/` are faithful translations of the German
  texts (same sections and date, "This is a translation; the German version is legally
  binding" at the top). The app in English and the fully rendered `/terms` and `/privacy` for
  English readers (and crawlers, which send no language) show them; German readers and the
  German app keep the German text, and sign-up still stores the version of the German file.
  The English imprint stays a file on the server like the German one; the template is
  `deploy/legal/imprint.en.example.md`.
- **Landing pages for AI answer engines.** `robots.txt` names the crawlers of ChatGPT, Claude,
  Perplexity, Google and Apple (GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User,
  Claude-SearchBot, PerplexityBot, Perplexity-User, Google-Extended, Applebot-Extended) and
  CCBot and allows them the public pages, with the same disallowed app and API paths as every
  crawler. The organisation and the application in every page's JSON-LD share the site's
  one-liner as description and the GitHub repository as `sameAs`. A guide can end with
  questions and answers, which its FAQPage JSON-LD repeats. New guide in English and German:
  *Common PyTorch shape errors and how to fix them* (`mat1 and mat2 shapes cannot be
  multiplied`, batch size, conv2d channels, CrossEntropyLoss targets, `view size is not
  compatible`), each with its cause, the fix and the message Brick DNN shows before anything
  runs. The segmentation and imbalanced-classes guides open with a direct answer, and
  `llms.txt` also links the examples and guides overviews, pricing and every legal page.
- **A page for AI agents** at `/agents/` and `/de/agents/`: Brick DNN as a deep-learning
  environment for Claude and other MCP clients. How an agent works with it (connect, design a
  network, `analyze_network` for shape errors, `check_training` for data mismatches, training
  within a budget, comparing runs, code export and Hugging Face), the guard rails (approvals,
  budgets per token and app, read-only access, the activity log, hosting in Switzerland), the
  connection steps for Claude, Claude Code and other clients with brickdnn.com's MCP address,
  three example requests and what the plans allow agents to do. Static like the other content
  pages (hreflang pair, canonical, JSON-LD, sitemap, llms.txt, served by nginx with their
  strict CSP); linked from the footer of every page and from the home page's FAQ.
- **Sign-ups by source in the business report.** The sign-up links of the website carry
  `?src=` (`home`, `agents`, `guide`, `example`). The app keeps a known value for the tab in
  `sessionStorage` and sends it once with the sign-up (`source` of `POST
  /api/auth/register/`); the server stores it on the profile (`UserProfile.signup_source`,
  migration 0026) and drops anything else. `manage.py business_report` and its admin page
  show, for the accounts of the shown periods, sign-ups, activated accounts, paying accounts
  and MRR per source. No visits are counted and nothing else is recorded: no cookies, no
  tracking, no third parties.
- **Positioning, logo and trust pages.** brickdnn.com describes Brick DNN in one line, the
  same on the landing pages (English and German), the app's page, the README and shared pages:
  "The deep-learning lab for courses: build neural networks from bricks, see every tensor
  shape and keep the readable PyTorch code", with the tagline "See every shape. Keep the
  code." / "Jede Form im Blick. Der Code gehört Ihnen." Swiss hosting, no tracking and
  self-hosting stay as facts further down. A flat logo without studs (two connected layers;
  favicon, app header, landing pages, preview images, README), drawn with the preview images
  by `frontend/scripts/brand-images.mjs`. New pages in English and German: for lecturers
  (`/teaching/`, `/de/lehre/`, with the citation of the new `CITATION.cff`), a fact sheet for
  data-protection officers on what a course without student accounts leaves on the server
  (`/teaching/data-protection/`, `/de/lehre/datenschutz/`), who builds and runs Brick DNN and
  what happens if the service ends (`/about/`, `/de/ueber/`: 90 days' notice, exports until
  the last day, a pro-rata refund of prepaid time, the code stays under Apache 2.0; also on
  both pricing pages) and security (`/security/`, `/de/sicherheit/`), with
  `/.well-known/security.txt`. All in the sitemap, the footer and llms.txt.
- **Link previews and the badge.** Shared networks (`/share/…`) and comparisons (`/compare/…`)
  unfold in chats with their name, what they are and a preview image served by the site
  (`/brand/link-preview.png`): nginx includes the tags from the backend
  (`GET /api/link-preview/<share|compare>/<token>/`, internal only), never the owner, and
  keeps `noindex` for them; robots.txt no longer blocks `/share/` so that previews can be read.
  Both pages end with a short "Made with Brick DNN" line and one way into the editor. The
  share dialog offers an "Open in Brick DNN" badge (`/badge/open-in-brick-dnn.svg`, German
  `….de.svg`) as Markdown and HTML; `docs/badge.md` describes it.
- **XGBoost, LightGBM and CatBoost bricks.** The gradient boosting libraries of tabular
  competitions are classical model bricks, each for regression and classification
  (`XGBRegressor`, `XGBClassifier`, `LGBMRegressor`, `LGBMClassifier`, `CatBoostRegressor`,
  `CatBoostClassifier`), with a short list of settings: max. trees, learning rate, the size of
  the trees, row and column samples, L1/L2 regularisation, early stopping rounds and random
  state, and for rare classes XGBoost's positive class weight, LightGBM's class weights or
  CatBoost's auto class weights. Early stopping (50 rounds by default) watches the validation
  rows of the run and keeps the best round; the run reports the trees kept. They work
  wherever scikit-learn's gradient boosting does: training, hyperparameter search (with
  default search spaces), soft voting and stacking ensembles (their models fit all their
  trees there), the classical head of a hybrid network, single and file predictions,
  explanations, the joblib download and the generated script, which builds the estimator of
  the library and passes it the validation rows for early stopping. Their fits use one thread
  on small data and `OMP_NUM_THREADS` otherwise (CatBoost's `thread_count` is set from it).
  The libraries are server dependencies (`xgboost-cpu`, `lightgbm`, `catboost`; the image
  gains `libgomp1` and about 420 MB, most of it CatBoost); the `brickdnn` package does not
  need them, and without one the check says that it is not installed. Two new examples:
  *LightGBM classifier* and *XGBoost, LightGBM and CatBoost stacked*. Text columns are still
  one-hot encoded in the Data tab; the native categorical handling of CatBoost and LightGBM is
  not used yet.
- **`/pricing` and the legal pages with their text in the first response.** `/terms`,
  `/refund`, `/privacy`, `/imprint`, `/accessibility` and `/pricing` were an empty app.html
  whose text the browser loaded, so readers without JavaScript (search engines, the website
  review of the payment provider) saw nothing. They are now app.html with the page in it
  (the site's header and footer, title, description, canonical link, JSON-LD), which the
  app replaces when it starts (`frontend/landing/appPages.ts`; `.prerendered` in
  `src/global.css` hides it until then). `/pricing` is the English pricing page from the
  build, the counterpart of `/de/preise/` with the same plans (site.ts) and an hreflang
  pair and language switch between the two (also in sitemap.xml). A legal page's text is
  the server's: nginx includes it with SSI from the new `GET /api/legal/<page>/html/`
  (`brick_dnn_core/legal_html.py` renders the same Markdown subset as the app), so files
  on the server, the imprint included, are covered and change without a build; without a
  file or the backend nothing is included and the app shows the page as before.
  `BRICKDNN_LEGAL_LANGUAGE` (brickdnn.com: `de`) gives the text its `lang`; bilingual
  pages mark their `## English` and `## Deutsch` sections. nginx serves these files only
  at the pages' addresses, with the app's headers.
- **Plans gate features, and a semester pass.** A plan can say what only some plans include
  (`"features"`) and how much of something it allows (`"limits"` in `BRICKDNN_PLANS`): trials
  of a hyperparameter search, rows of a file prediction, runs logged from scripts per month,
  people a network is shared with, sharing comparisons of runs, and full access for API tokens
  and AI assistants (without it they read, check, predict and log runs). Enforced on the
  server for the web app, the REST API and MCP, with the limit message and the next plan like
  every other limit, and **only where plans are sold**: a server of your own has no gates.
  What an account or a network already has stays. The free plan's compute can be smaller
  until the e-mail address is confirmed (`cpu_minutes_unconfirmed`). A plan can be bought for
  some months with one payment (`pass_price`, `pass_months`, `BRICKDNN_PADDLE_PRICES_PASS`):
  no subscription, it ends by itself. The pricing page shows a table of what else the plans
  differ in (queue and help included), the pass on its plan's card and offers on request
  (`BRICKDNN_PLANS_ON_REQUEST`) with a contact line
  ([docs/billing.md](docs/billing.md#what-plans-gate)).
- **Limits lead somewhere.** Wherever a limit of the plan stops a user (the compute of the
  month, the most one training may use, the storage, trainings at a time or waiting in the
  queue), the message names the limit in the language of the app and, on a server that sells
  plans, the next plan that lifts it with its price and what it includes, and one button to
  the pricing page with that plan preselected. A paid plan that ran out offers the switch for
  compute beyond it right there (off until the user saves it, with a limit of their own).
  Budgets the user set lead to the account page, limits of the server to nothing to buy. The
  check before a training says the same up front when the estimate is above what the run may
  use, and a run that a limit stopped names the plan too. The API answers carry `code`,
  `limit`, `plan` and `upgrade` ([docs/api.md](docs/api.md#limits-in-answers)); the message
  for scripts and AI assistants names the plan, and MCP errors have the JSON as
  `structuredContent`. Views that let a budget error through now answer with its whole body
  (the Data tab's import lost the code before).
- **Usage before it runs out.** The training panel shows the compute and the storage of the
  month in one line; from 80 % of a limit it says so and links to the plans (the account page
  where none are sold), at 100 % likewise. The estimate says how many trainings like the
  planned one fit into what is left, and the account menu shows the plan and this month's
  compute.
- **Pricing page.** The own plan is marked and every other plan says what changes against it
  ("now 0.5"); plans that start before cheaper ones when the server is busy say so; overage
  is one sentence; teaching and research are pointed to the operator. With yearly prices
  (`BRICKDNN_PADDLE_PRICES_YEARLY` and `price_per_year` of a plan, both optional) a switch
  *Monthly | Yearly* appears; a subscription keeps its interval when its plan changes. The
  page no longer shows "Page not found": a server that sells no plans says so in a sentence
  without prices, and a server that did not answer offers to try again. The plan lines and
  limit messages are German in the German app.
- **A free account first.** Where an account is needed (Train, Save, the Data tab, choosing a
  plan), "Create free account" is the main button and "Log in" the second. After signing up
  from *Train* the panel opens again, with the built-in dataset the network was made for
  (MNIST for the MNIST example) instead of demo data.
- **Business report.** `manage.py business_report` (text or `--json`, by day, week or month)
  and *Business report* in the Django admin, for staff only: sign-ups, activated accounts
  (first training within 7 days), accounts that trained, new and ended subscriptions, paying
  accounts by plan, estimated MRR, free to paid conversion, CPU hours against the capacity of
  the training workers, storage against the disk, runs logged from scripts, links shared.
  Aggregates from the database; nothing is tracked and no account is named
  ([docs/operations.md](docs/operations.md)).
- **Features of plans.** A plan can list features (`"features"` in `BRICKDNN_PLANS`);
  `budgets.require_feature` refuses with the plan that includes it. Nothing is gated until a
  plan lists a feature.
- **Every exported script logs its training to Brick DNN, not only the neural CSV loop.** With
  `BRICKDNN_TOKEN` set, the scikit-learn script of a classical model or an ensemble logs one
  run (no epochs): the model, its hyperparameters as scikit-learn has them (`params`), seed and
  validation split, the CSV file's name and, at the end, the validation accuracy, balanced
  accuracy, macro and weighted F1 and (two classes, not with hard voting) ROC AUC, or RMSE,
  MAE and R², with the seconds of the fit (`fit_seconds`). A hybrid network's script logs the
  losses of every epoch of its feature training with the temporary head's validation accuracy
  or RMSE (none with `--frozen`; `feature_training` and the number of learned features in the
  settings), then the classical model's validation numbers as the run's result. The training
  on a built-in text dataset logs its curves and the test loss and accuracy, with the
  dataset's name. The numbers are named like the columns of the runs table; the final
  validation loss, accuracy, RMSE and R² now also become the run's metrics (they win over the
  last point, so a hybrid run shows its classical model, not the head). Without the token the
  scripts send nothing and give the same output, weights and fitted models as without
  logging; the client is embedded once per script (`codegen.tracking_code`), the token is
  never written into it, and network errors never stop the training. *Log to Brick DNN* is
  now shown in the code view for classical models and hybrid networks too; MCP
  `generate_pytorch_code` takes `log_to_brickdnn` and `tracking_project` and writes this
  server into the script, as does the script in the ZIP download of a trained hybrid network;
  the scripts' docstrings say what they send. See docs/experiments.md.
- **Hugging Face Hub: publish a run, import a dataset file.** Both only when a user starts
  them, with the user's own Hugging Face access token, which is used for that one request,
  sent to the Hub's own host only (not to the storage servers of uploads and downloads) and
  never stored or logged (`hub_client.HubToken` hides its value in every log line,
  traceback and error report and cannot be pickled; the activity log stores `[redacted]`).
  *Publish to Hugging Face* on a finished run (neural, classical, hybrid, segmentation,
  text) asks for the token, the repository name (default: from the network's name),
  private or public and the licence, shows the files and the model card first, then
  creates or (if allowed) updates a model repository in one commit: `model.safetensors`
  (written by `brickdnn.training.safetensors_file` without the `safetensors` package, in a
  process of its own; `model.pt` if the weights cannot be converted), `model.joblib` for a
  classical model, both `model.joblib` and `model.features.pt` for a hybrid network, the
  generated script, `network.json`, `preprocessing.json` and `README.md`: YAML metadata
  (`library_name`, `license`, `tags` with `brickdnn`, `pipeline_tag`, `datasets`,
  `metrics`, a `model-index` with the results of every split) and the architecture,
  training settings, results, files and code that downloads the repository, loads the
  model with the included script and predicts. New `GET` (preview, sends nothing) and
  `POST /api/training/runs/<id>/huggingface/`, `huggingface` in `GET /api/training/`. At
  most `BRICKDNN_HUGGINGFACE_MAX_UPLOAD_MB` (250) MB per publish, checked before anything
  is sent, `BRICKDNN_HUGGINGFACE_RATE` (`30/hour`), 240 seconds; errors of the Hub come
  with a `code` (`token_invalid` as `400`, not `401`; `token_read_only`, `forbidden`,
  `name_taken` `409`, `too_large` `413`, `busy`, `unreachable`, `timeout`) that the app
  translates. The import dialog has a tab *Hugging Face*: `hf://datasets/<owner>/<name>`,
  `<owner>/<name>` or the dataset's page lists its CSV, TSV, JSON, JSON Lines and Parquet
  files with config and split (from the card's `configs` or the usual file names; datasets
  with a loading script from the Parquet files the Hub converted them to), and the chosen
  one is imported like a link import with the same limits and address checks
  (`POST /api/data/huggingface/files/`, then `POST /api/data/sources/` with the file's
  `hf://` reference); an optional token reads gated and private datasets. MCP:
  `publish_to_huggingface`, a publishing action of the approval rules (approving allows
  the assistant to publish exactly what it asked for, once, within 24 hours, since the
  token is never stored), and `import_data` takes `hf://` references (`hf_token`) and
  answers a bare dataset with its files. The Hub's HTTP API is called directly with the
  standard library (no `huggingface_hub` on the server); the tests run against a local
  fake Hub. `BRICKDNN_HUGGINGFACE=false` switches all of it off; nginx gives the publish
  request and MCP calls 300 seconds. [docs/huggingface.md](docs/huggingface.md); the
  privacy policy of brickdnn.com, its template and `docs/privacy.md` name Hugging Face,
  Inc. (USA).
- **Runs page: select all.** The runs table has a checkbox in its header that selects all runs
  of the page, or none of them (indeterminate, `aria-checked="mixed"`, while some are
  selected); runs selected on other pages stay. The line above the table counts them
  (*12 selected*) with *Clear* next to it. The selection is no longer limited to ten runs:
  the scatter plot and the parallel coordinates take all selected runs, the curve charts
  show the first ten (in the order they were selected) and say so in one line, and a shared
  comparison keeps its limit and takes the same first ten, which its dialog says.
- **Predict a file.** The prediction panel of a run trained on a table (neural networks,
  classical models, hybrid networks, ensembles of runs) has **Predict a file**: choose or drop
  a CSV file, the browser uploads it as it is, the server predicts every row and gives a
  result file back, e.g. the submission for a competition. The options appear once a file is
  chosen: all columns of the file or only chosen ones (typically an id) plus the prediction,
  the name of the prediction column, and for classifiers the class (by the run's decision
  threshold), the probability of one class or the probabilities of all classes; regressions
  write the value in the units of the target. Columns are matched by name, other columns are
  ignored by the model but can be kept, a run on a dataset from the Data tab takes the columns
  of the source table and applies its data preparation, delimiter and encoding are detected.
  The rows keep their order; a row that cannot be predicted keeps its place with an empty
  prediction and is counted and listed with the reason. The panel shows the first 20 rows of
  the result, the rows per class or the range of the values, and the metrics if the file has
  the target column. `POST /api/training/runs/<id>/predict-file/` (multipart) and `GET
  …/predict-file/<result id>/` in [docs/api.md](docs/api.md#predicting-a-file); a process of
  its own (`brickdnn.training.predict_file`) loads the model once and reads the file in chunks.
  Limits `BRICKDNN_PREDICT_FILE_MAX_MB` (200), `BRICKDNN_PREDICT_FILE_MAX_ROWS` (1,000,000) and
  `BRICKDNN_PREDICT_FILE_TIMEOUT` (270 s); the CPU time counts as a prediction. Both files are
  temporary: the upload is deleted when the prediction ends, the result with its download and
  at the latest after `BRICKDNN_PREDICT_FILE_KEEP_MINUTES` (60); backups leave them out.
  nginx gets a location for the upload. The text field for pasted CSV rows now takes 300 rows
  (it was 500, also from a file read into the field, which made the page slow) and points to
  **Predict a file**.
- **PostgreSQL on the server itself, and moving the database onto it.** `docker-compose.yml`
  has a `db` service (PostgreSQL 17, `postgres:17.12-trixie`), off unless `.env` sets
  `COMPOSE_PROFILES=postgres` (Compose reads it there, so the deploy script stays as it is):
  data in the volume `brickdnn-db` with checksums, no port on the host, reachable only from
  backend, worker, realtime and cleanup over a new internal network `database`, a healthcheck
  the four services wait for (`required: false`, so SQLite and Supabase setups start as
  before), and on the server one CPU, 1.5 GB and `shared_buffers` 512 MB
  (`BRICKDNN_DB_MEMORY`, `BRICKDNN_DB_SHARED_BUFFERS`, `BRICKDNN_DB_CPUS`). Its first start
  (`deploy/postgres/init.sh`) creates the role `brickdnn`, owner of the database `brickdnn` but
  no superuser, with `BRICKDNN_POSTGRES_PASSWORD` from `.env`, and leaves the superuser without
  a password. New `manage.py move_database --to URL [--from URL] [--dry-run]` copies Django's
  tables (`django_tables()`) from one PostgreSQL database into an empty one with
  `pg_dump`/`pg_restore`, without owners or privileges (nothing of Supabase's roles, schemas or
  grants), moves the sequences past the highest id, runs `ANALYZE` and `migrate --check`, and
  verifies row counts and a checksum of every row per table and the sequences against the
  snapshot the dump used, so a `--dry-run` while the site runs compares like with like; a real
  move also fails when the source changed meanwhile. It prints a line per table and
  `RESULT: PASS` or `FAIL`, only reads the source, refuses a target that is not empty (unless
  `--replace`) or is the source, and takes URLs as `env:NAME` to keep passwords off command
  lines. The backend image is now based on `python:3.12-slim-trixie` with `postgresql-client-17`,
  so backups of the `db` service and of Supabase (up to 17) are native `pg_dump` files.
  `deploy/server/README.md` has the PostgreSQL service and a step-by-step runbook for moving
  from Supabase (rehearsal, window, verification, switch, smoke checks, going back, deleting
  the Supabase project); `docs/database.md` both in short. CI runs the PostgreSQL tests with
  `pg_dump` 17 and switches the Docker Compose smoke test over to the `db` service (native
  backup, restore and a `move_database` rehearsal).
- **Hourly backups of the database.** With `BRICKDNN_BACKUP_KEEP_HOURLY` above 0, the cleanup
  service runs `manage.py backup --hourly` in the 23 hours between two daily backups: the
  database alone, in `brickdnn-<time>-hourly` in the same backup folder (so offsite copies take
  them and can keep them for a shorter time), and keeps the newest of each of the last N hours
  in addition to the daily and weekly backups, which are never replaced by an hourly one.
  `/api/health/` also reports a failed last hourly backup or a newest backup older than three
  hours; the daily and hourly runs keep separate status files. The server README has an
  hourly `rclone` line that keeps hourly backups offsite for three days and leaves unfinished
  backups out, and a restore drill for `pg_dump` backups on the `db` service.
- **Built-in text datasets: Sentiment, Key lookup and Topics.** Generated on the server
  like Shapes and Cells (nothing to upload or download, the same on every machine), as
  token ids for networks with an Input of data type `long` and an Embedding layer, which
  so far could only train on demo data. *Sentiment*: 6,000 + 1,000 short reviews (151
  words, 24 tokens, positive/negative) where negations flip a word and after "but" the
  second half decides. *Key lookup*: 12,000 + 2,000 sequences of eight key-value pairs
  and a question (289 tokens, 10 per text, 10 classes). *Topics*: 3,000 + 1,000 texts
  about science, sports, cooking or travel (161 words, 64 tokens, 4 classes). After ten
  CPU epochs the Transformer example reaches about 98 %, 99 % and 98 % test accuracy;
  an average of the word embeddings stays at 52 % on Sentiment and 33 % on Key lookup,
  the LSTM example at 38 % on Key lookup. The check of the training explains the sequence
  length, the vocabulary size of the Embedding and the classes and fixes them (the
  Transformer example fits Topics as it is). Predictions take typed texts (or token
  ids), tokenised with the vocabulary of the training, and show the words the network
  read; the data picker shows test texts. The generated script of a network that fits a
  dataset embeds its generator (`brickdnn/training/textsets.py`, standard library only)
  and trains on it (`--train`, `--predict TEXT`). In the REST API, MCP
  (`get_training_options`, `check_training`, `predict`, `generate_pytorch_code` with
  `dataset`), the MCP instructions and on the command line (`brickdnn train --example
  transformer_classifier --data topics`). See docs/training.md.
- **Runs that ran elsewhere: logging from the exported script back into Brick DNN.** A
  training of the exported PyTorch script on the user's own machine or GPU logs its curves
  into a run of the new kind `external` (badge *ran elsewhere* in the runs table, the
  history, the run view and comparisons; filter *Ran elsewhere*; live-updating while it
  runs). API `/api/tracking/runs/` (create, `log/` points in batches, `PATCH` config and
  summary, `finish/` as completed, failed or stopped) for personal API tokens, including the
  new token scope `runs:log` (*Only log training runs* on the tokens page: such a token can do
  nothing else); strict validation, limits per account (500 runs, 10 logging at a time), per
  run (20,000 points) and per request (1,000 points, 512 KB), rate limit
  `BRICKDNN_TRACKING_RATE`; the points count toward the storage quota, never toward CPU time,
  and the runs are never in the training queue. A run that reports nothing for a day ends
  as failed; *Stop* in the app refuses further reports. New stdlib-only client
  `brickdnn/tracking.py` (`BrickDNNRun`): off without `BRICKDNN_TOKEN`, batches points, warns
  once on an error, keeps up to 1,000 points, retries and gives up quietly, never raises. The
  code generator embeds it (option `log_to_brickdnn`, default on, *Log to Brick DNN* in the
  code view; `tracking_url` and `tracking_project` from the server and the saved network):
  the CSV loop logs loss and accuracy or RMSE per epoch, the settings and the test results
  of the new `--test-split`; without the variable the script runs offline with identical
  results, and the token is never written into it. The script's README section says how.
  The tokens page explains it with copyable commands. MCP `list_training_runs` and
  `get_training_run` show `ran_elsewhere` and the reported numbers. The data export has every
  logged point; the privacy pages say what is stored (a dated sentence in the policy of
  brickdnn.com). Migration 0023. See docs/experiments.md.
- **An experiment tracker: the runs page.** `/runs` (*Runs* in the header, *Compare runs* in
  the training panel's history) lists every run the user can see (own runs and those of
  shared networks) in one table: status, start, duration, dataset, model, the main settings
  and the headline results per split (loss, accuracy, balanced accuracy, F1, ROC and PR AUC,
  RMSE, MAE, R², IoU, Dice …), filtered by network, dataset, type, status, tag, star and text,
  sorted and paged on the server (`GET /api/training/runs/table/`). The results of finished
  runs are read from their state once and kept in the new `TrainingRun.summary`. The columns
  are chosen per user and kept on the account (`UserProfile.preferences`,
  `/api/training/runs/preferences/`); a search's row expands to its trials. Up to ten runs
  are compared below the table: their loss and a metric in one chart each (`OverlayChart`:
  a colour per run, dashed after the eighth, legend, smoothing, epochs or time on the x axis,
  hover and arrow keys, a table view; `GET /api/training/runs/curves/`) with a warning when
  their losses differ in kind or their tasks differ, a scatter plot of any setting against
  any result (log axis for the learning rate) and parallel coordinates (`ParallelCoordinates`,
  plain SVG). Runs get **tags, a note and a star** (`PATCH
  /api/training/runs/<id>/annotations/`, who started the run and the network's owner and
  editors), shown in the table and filterable. **Shared comparisons**: a read-only link
  `/compare/<token>` with the chosen runs' table, curves and scatter plot, without who started
  them, their networks or (unless chosen) their tags and notes; only own runs and runs of own
  networks; revoked by deleting it (`/api/training/comparisons/`, public
  `/api/shared/runs/<token>/`, model `RunComparison`). The data export has the tags, notes and
  stars and `run_comparisons.json`. Migration 0022. English and German. See
  docs/experiments.md.
- **A second built-in segmentation dataset, Cells.** 400 training and 100 test images of
  96×96 pixels, generated on the server like Shapes (nothing to upload or download), that
  look like fluorescence microscopy: two to seven pink to magenta cells, each with a blue to
  violet nucleus a little off its centre, on a dark tinted background with noise, vignetting
  and a light blur; some cells touch each other or the border, and brightness, contrast and
  colours vary from image to image. Classes *background*, *cell* and *nucleus*; the nucleus
  covers only 3 % of the pixels, which shows what *Cross-entropy + Dice* and the weighted
  cross-entropy are for (the U-Net example reaches about 88 % test mean IoU in ten CPU
  epochs with the cross-entropy, 91 % with the Dice term; nucleus 75 % and 84 %). Pure NumPy
  (`brickdnn/training/cells.py`, all 500 images in about a second), every image from its own
  seed. Generated datasets are now picked by id from `brickdnn/training/generators.py`. The
  U-Net example (four channels for Shapes) gets the fix *Output channels of the last layer
  4 → 3*, applied when Cells is chosen in the training panel; the warning about surplus
  channels now says how many the last layer should output. In the training options of the
  REST API and MCP (`get_training_options`), the MCP instructions, and on the command line
  (`brickdnn train --example unet --data cells`). See docs/training.md.
- **Example, guide and German pricing pages on brickdnn.com.** The landing page generator
  (`frontend/landing/`) makes static pages in English and German: an example gallery
  (`/examples/`, `/de/beispiele/`) with one page per built-in example (what it does, when to
  use it, a diagram drawn at build time, every layer with settings, output shape and parameter
  count, the generated PyTorch or scikit-learn code, related examples), four guides
  (`/guides/`, `/de/anleitungen/`: a network without code, gradient boosting vs. MLP, U-Net
  segmentation, imbalanced classes) and `/de/preise/` with the plans, limits and billing FAQ.
  All have canonical and hreflang links, JSON-LD (`TechArticle`, `Article`/`HowTo`,
  `BreadcrumbList`, `FAQPage`), breadcrumbs, no script and no external requests; they are in
  `sitemap.xml` and `llms.txt`, and the header and footer of every page link to them. The
  example data and code come from the backend: `python -m brickdnn.examples.export` writes
  `frontend/landing/examples/examples.json` from the examples, the shape inference and the
  code generator, and tests in both backend and frontend fail when the committed file is out
  of date. nginx serves the new folders with the landing pages' strict Content-Security-Policy
  and redirects their addresses without a trailing slash. The build check now covers every
  static page (title, description, canonical, reciprocal hreflang, JSON-LD, images, sitemap).
- **`/app?example=<id>` opens a built-in example in the editor** (after asking if another
  network is on the canvas); the parameter is then removed from the address.
- **Accessibility (WCAG 2.2 AA as the aim) and an accessibility statement.** Networks can be
  built with the keyboard alone: the palette is one Tab stop with arrow keys (Enter adds a
  layer, Enter in the search the first match); layers and connections on the canvas have
  names and descriptions in the app's language and are selected with Enter, moved with the
  arrow keys and removed with Delete, the focus staying on the canvas; the properties panel
  has a *Connections* section to add and remove inputs and outputs without dragging, and the
  model summary lists all layers with their inputs. A polite live region says what an action
  changed. Every page has a skip link, a `nav` landmark, its own window title (announced
  after a navigation) and a visible focus ring in both themes. New page `/accessibility`
  (`accessibility.md` in the legal folder, backend page `accessibility`), linked with the
  other legal pages; brickdnn.com's statement says *teilweise barrierefrei* with the known
  limits and assumes the BFSG's micro-enterprise exemption. Tests run axe-core on the main
  pages and components in both languages (`test-utils/axe.ts`) and the editor with the
  keyboard; `frontend/scripts/axe-smoke.mjs` checks a running app in Chromium (not in CI).
  See docs/accessibility.md.
- **The app in German.** The language comes from the browser (German for `de*`, otherwise
  English) and can be switched with *EN | DE* in the header, the phone menu and on the login
  and sign-up pages; the choice is kept in the browser and, when logged in, on the account
  (new field `UserProfile.language`, `language` in `GET /api/auth/me/`,
  `PATCH /api/auth/account/language/`, optional `language` at sign-up), so it follows the user
  to other devices. `<html lang>` follows it. The frontend uses i18next with typed keys,
  plurals and interpolation (`frontend/src/i18n`); numbers and dates are written with `Intl`
  (decimal comma in German, number fields included), while values sent to the API and the
  generated code keep their point. Requests carry the app's language as `Accept-Language`:
  the backend translates with gettext (`backend/locale/de`, compiled `.mo` committed,
  `manage.py update_translations` keeps it up to date without GNU gettext) the descriptions
  of layers, parameters, preparation steps, examples and training options, account and
  sign-up messages (and Django's own), and the e-mails, which go out in the account's
  language (else the request's, else English). The REST API without the header and the MCP
  server stay English. Legal pages can have a translation `<page>.<language>.md`, and a page
  with the sections `## English` and `## Deutsch` shows the one of the app's language. Tests
  fail on a key missing in one language or a string without German translation. Every
  page of the app is translated (builder, Data tab and its analyses, training panel, run
  view, metrics and charts, explanations, account, two-factor, usage, tokens, agent
  activity, approvals, sharing, comments, history, pricing and billing). Messages the
  `brickdnn` package builds from data (network analysis, training checks and the run
  summary, readiness checks, preparation steps) are translated by the API from templates read
  out of the package's source (`brick_dnn_core/messages.py`), so the package stays free of
  Django and the MCP server keeps English. See docs/translations.md, also for what is still
  English.
- **Landing pages in English and German.** `/` and `/de/` now describe Brick DNN for
  teaching, research and practice: what it is, use cases, how it works, features, where data
  is stored, the plans with their prices, an offer for teaching and research and an FAQ. They
  are static HTML made at build time (`frontend/landing/`), readable without JavaScript, with
  canonical and `hreflang` links, Open Graph and Twitter meta with a static image, JSON-LD
  (`SoftwareApplication` with the plans as offers, `FAQPage`, `Organization`), no web fonts,
  no cookies, nothing loaded from elsewhere and a strict Content-Security-Policy. Every use
  case, step and main feature has a screenshot of the app with real results (data
  preparation, training curves, a confusion matrix, a hyperparameter search, permutation
  importance, segmentation masks, live editing, the agent activity of an MCP client), as WebP
  in several widths and loaded lazily below the fold. `frontend/landing/screenshots/` takes
  them again with Playwright from a local Brick DNN: it creates the data and trainings
  through the API and MCP, then shoots and encodes every picture (README there). The build
  also writes `robots.txt`, `sitemap.xml` and `llms.txt`, and fails if a landing page lacks
  its language links, structured data or a file it refers to.
  **The editor moved to `/app`**; every other page of the app keeps its address. Old links
  keep working: `/?…` is redirected to `/app?…`, a `#…` that is not a section of the page
  goes on to `/app#…`, and links to `/` inside the app open the editor. The landing page
  is shown to logged-in users too; its header leads to the editor.
- **Selectable losses of neural networks.** The training settings take a `loss` per task:
  for classification `cross_entropy` (the default), `weighted_cross_entropy` with
  `class_weights` (`"balanced"`, `n / (k · count)` from the class counts of the training
  rows, or a weight per class or `{class: weight}`, checked against the classes) and `focal`
  (`focal_gamma`, default 2, and optional class weights as alpha), with `label_smoothing`
  (0 to 0.3) for both cross-entropies; for regression `mse` (the default, of the
  standardised target as before), `mae` and `huber` (`huber_delta`, default 1, in standard
  deviations of the target); for a segmentation also `weighted_cross_entropy` with balanced
  weights from the pixel counts. `auto` (or no loss) is the default of the task, so older
  runs and settings train as before; a loss of another task and values out of range are
  refused with the possible ones, and a run stores the loss it trains with. The curves,
  early stopping, the kept epoch and the search objective `loss` use the chosen loss (the run
  view and `state.loss` say which one, with the class weights it computed), while the final
  evaluation keeps its metrics and log loss; a regression's RMSE now comes from the squared
  errors when the loss is not the MSE. A network's search (and a hybrid network's
  `neural_space`) can try `loss` and its settings; a network's search over losses must be
  ranked by another metric than the loss. Phase 1 of a hybrid network learns its features
  with the chosen loss. The generated script builds the same loss (`loss`, `class_weights`
  … in the options of `/api/generate/` and `generate_pytorch_code`), balanced weights
  computed from its CSV and the focal loss as a small function. The training panel has a
  *Loss* field with the losses of the data's task, the fields of the chosen loss and search
  rows for them; `get_training_options` lists the losses per task, `get_training_run` the
  run's loss, and `brickdnn train` takes `--loss`, `--class-weights`, `--focal-gamma`,
  `--label-smoothing`, `--huber-delta` and `--tune-loss`. See docs/training.md (*Losses*,
  with class weights against oversampling and the decision threshold).
- **Hybrid networks: a search of the neural training settings.** The hyperparameter search
  of a hybrid network can vary the learning rate, batch size, optimizer and weight decay of
  its neural layers (`tuning.neural_space`, the space of a network), alone or together with
  the parameters of its classical model (`space`). Every trial learns the features again
  with its settings, fits the classical model on them and is ranked by that model's
  objective metric on the validation rows, so such a search needs validation rows and has no
  cross-validation (the check, the REST API and the MCP tools explain why). The trial table
  shows the neural settings with the prefix `neural.`, the best trial's neural layers and
  model are kept, tested and evaluated, the estimate counts both phases per trial, and a
  stop keeps the best trial. The search of a hybrid network in the training panel has
  *Search the training settings of the neural layers*; the command line takes `--tune-lr`
  and the other options of a network's search for it. Stopping a hybrid network while its
  features are learned now keeps the features learned so far and fits the classical model
  on them (measured, not tested), when that fit is estimated to take at most 10 CPU
  seconds; before, nothing was saved. With frozen features the training panel switches off
  every training setting of the neural layers and says why; the progress in the toolbar and
  the run list says *Trial x/y* once the trials of a hybrid search run (not while its
  features are learned once), and a server without scikit-learn names it for hybrid
  networks. See docs/training.md.
- **Readable browser stack traces in Sentry.** When the frontend image is built with a Sentry
  token (`SENTRY_AUTH_TOKEN`, organization token with the scope `org:ci`), the build uploads
  its source maps to Sentry (`@sentry/vite-plugin`) under the release the app reports
  (`brick-dnn@<commit>`), so browser errors show the original files and lines. The maps are
  hidden and removed from the build after the upload, so the site never serves them, and a
  failed upload only warns. The token is a Docker build secret (not a build argument), so it
  is in no image layer; it can be kept in the server's `.env` or as the repository secret
  `SENTRY_AUTH_TOKEN` for the *Deploy server* workflow. Without it the build is unchanged
  (local builds and CI need no token). The workflow now asks the server's deploy script which
  settings it takes (`ssh deploy@SERVER settings-names`) and leaves out newer names with a
  warning, instead of a deploy that an older script refuses. See docs/monitoring.md.
- **Text functions in the *Formula* step.** `left`, `right`, `mid`, `upper`, `lower`,
  `strip`, `len`, `contains` / `startswith` / `endswith` (plain text, optionally ignoring
  case; true/false), `replace` (plain text), `extract` (the first group of a regular
  expression, else the whole match), `split_part` (1-based, -1 the last part), `concat`,
  `to_number`, `to_text`, `map(x, {"A": 1, …}, default)` (numbers if every value is a number;
  unmapped values become missing without a default) and `coalesce`; text compares with `==`
  and `!=`, and `where` takes text branches. A missing input gives a missing result. E.g. the
  Titanic deck as a number: `map(upper(left(Cabin, 1)), {"A": 1, …, "T": 8})`. The formula
  text is never run as Python: it is checked against an allowlist, and attribute access,
  indexing, lambdas, comprehensions, f-strings, starred arguments and other functions are
  refused while compiling, with a message naming what is allowed; lengths, texts to find, separators,
  patterns, flags and `map` dictionaries (at most 500 entries) must be written in the
  formula. A formula has at most 2,000 characters (`map` dictionaries not counted, at most
  20,000 with them), limited nesting and size. Regular expressions with nested repetition
  like `(a+)+` are refused, here and in *Extract from text*. The helper functions are copied
  into the pandas script, and predictions from raw rows run the same code, so both give
  exactly the training values. `list_prep_steps` describes the functions and shows the deck
  as the formula example. See docs/data-preparation.md.
- **Data preparation step *Extract from text*** (`extract_text`, group *Columns*): takes a
  part of a text or category column into a new column: the first or last characters, the
  first group (or the whole match) of a regular expression, or the n-th word (-1 the last).
  Spaces are trimmed first and the part is upper case by default. An optional mapping like
  *Replace values* turns the parts into new values, numbers if every new value is a number;
  parts not in the mapping become missing, and the report says how many and which. E.g. the
  Titanic cabin `D32` gives deck 4 with the mapping A → 1 … G → 7, T → 8; a missing cabin
  stays missing. The pandas script and predictions from raw rows run the same code, so they
  give exactly the training values. `list_prep_steps` describes it with that example (step
  types can now carry an example for agents). See docs/data-preparation.md.
- **Hybrid networks: neural layers as the feature extractor of a classical model.** Connect
  neural layers between the Input and a classical model (or an ensemble brick), e.g. Input →
  Linear → ReLU → Linear(32) → gradient boosting, or a CNN ending in Flatten/Linear → SVC.
  The analysis reports `family` `hybrid` with the boundary (the last neural layer, whose
  output must be a flat vector) and explains a boundary that is not flat, neural branches
  that do not lead to the model and layers after it at the brick concerned. Training has two
  phases in one run: the neural layers learn the features with a temporary linear head on
  the target (classification or regression, from the classical model; the usual epochs,
  optimizer and early stopping), or keep their random weights (*Features: frozen*,
  `feature_training: "frozen"`, `--frozen-features`); then the classical model is fitted on
  the features of the training rows and evaluated like a classical model (metrics, threshold
  analysis, a search over its parameters). Runs keep both parts (`weights.pt` with the
  preprocessing and `model.joblib`) and download as a ZIP file with the generated script,
  which trains both phases on a CSV file and predicts with both files. Predictions (also raw
  rows), ensembles of runs, the compute estimate (both phases), the queue, MCP and
  explanations (permutation importance and Shapley values on the whole pipeline, activations
  and weights of the neural layers) handle them. The canvas draws the boundary teal with a
  *features* label; the training panel shows the network settings, *Features* and the search
  of the classical model; the run view the curves of the features and the classical results.
  New example *MLP features for gradient boosting (hybrid)*. See docs/training.md.
- **Hyperparameter search for classical models.** Gradient boosting, SVMs and Gaussian
  processes search over the parameters of their brick: e.g. learning rate, iterations, leaves,
  depth, rows per leaf, L2 regularisation and class weights of gradient boosting; C, gamma,
  kernel, epsilon and class weights of an SVM; alpha, target normalisation and optimizer
  restarts of a Gaussian process (whose fit optimises its kernel itself). Random search over
  ranges (log or linear scale, whole numbers where the parameter is one) and lists, or a grid
  of at most 100 combinations. The trials are compared on the validation rows or by k-fold
  cross-validation on the training rows (`cv_folds`, stratified for classifiers; always, with
  5 folds, without validation rows). The best trial is kept (with cross-validation fitted once
  more on all training rows) and measured, evaluated, saved and used like a single fit;
  failed trials do not end the search, stopping keeps the best trial so far, and the compute
  estimate counts trials × folds. In the training settings of a classical model,
  *Hyperparameter search* ticks the parameters with a range or a list (defaults per model);
  the run view shows the trial table. Also `--tune-param NAME=VALUES` and `--cv-folds K` in
  `brickdnn train`. See docs/training.md.
- **Objective metric of a hyperparameter search** (networks and classical models): rank the
  trials by the loss (default), accuracy, balanced accuracy, macro F1, ROC AUC or PR AUC (two
  classes), RMSE, MAE or R²; the direction follows from the metric, and the check refuses a
  metric the task does not have. Every trial stores its value as `score`; the run view, the
  MCP summaries and `brickdnn train --metric` name the metric and show it per trial. The
  options are in `GET /api/training/` and `get_training_options`.
- **Ensembles of classical models in the graph**: the bricks `VotingClassifier` (soft or hard
  voting, optional weights), `VotingRegressor` (optional weights), `StackingClassifier` and
  `StackingRegressor` (a logistic or ridge regression on the cross-validated predictions;
  *Cross-validation folds* 5, *Pass the features through*) combine two or more classical
  models of the same task. The Input feeds every model and every model is connected to the
  ensemble; those connections carry the model (a new `output_kind` `estimator`, dotted on
  the canvas), not its prediction. The analysis explains what is wrong (fewer than two
  models, mixed tasks, different Inputs, weights that do not fit, neural layers, nesting).
  Ensembles train like the other classical models (metrics, evaluation, threshold analysis,
  predictions also from raw rows, explanations, `.joblib` download), under the strictest row
  limit of their models and with a compute estimate that adds up the models (times folds + 1
  for stacking); the run shows every model's own score next to the ensemble's. Hard voting
  uses the share of the votes as probabilities. The generated scikit-learn script builds the
  ensemble with the models named after their bricks. New examples *Voting ensemble
  classifier* and *Stacking ensemble regression*; the MCP tools describe the bricks. See
  docs/training.md and docs/graph-format.md.
- **Ensembles of finished runs.** 2 to 10 finished runs of one dataset made in the Data tab
  (the same task and classes; neural networks and classical models mixed) combine into one
  model: the **weighted average** of their class probabilities or values (equal weights by
  default, changeable later without predicting again) or **stacking** (a logistic or ridge
  regression fitted on the members' predictions of the validation rows and measured on the
  test rows; labelled optimistic without test rows). An ensemble is a run of its own
  (`kind: "ensemble"`, migration 0020 with a member table): it measures its members like a
  short training (queue, budgets, CPU time), and has the evaluation of a run with the threshold
  analysis, its own decision threshold, a comparison of every member with the ensemble per
  split, and predictions that prepare raw rows once and can return what each member
  predicted. A run cannot be deleted while an ensemble uses it; a member deleted another way
  (with its owner's account) leaves the ensemble's results but stops its predictions. Web app:
  *Combine runs* in the list of runs and an ensemble view with links to the members. API:
  `POST /api/training/ensembles/`, `PATCH /api/training/runs/<id>/ensemble/` and `members` for
  `predict`; MCP: `create_ensemble`, and ensembles in `list_training_runs`,
  `get_training_run` and `predict`. The account export lists the members. See
  docs/training.md.
- **Gradient boosting** as classical model bricks: `HistGradientBoostingRegressor` and
  `HistGradientBoostingClassifier` (scikit-learn, no extra dependency), the usual strong
  baseline for tabular data and fast on large tables. Settings: learning rate, iterations,
  leaves per tree, depth, rows per leaf, L2 regularisation, early stopping (`auto`: above
  10,000 training rows) and random state; the classifier also has *Class weights*
  (`balanced` for rare classes such as a few percent of fraud cases). They train like the
  other classical models (metrics, evaluation, predictions also from raw rows, explanations,
  download, compute estimate), report the boosting iterations the fit took, and export as a
  scikit-learn script. Fitted on at most 1,000,000 training rows (`BRICKDNN_GB_MAX_ROWS`);
  small fits use one thread. New example *Gradient boosting classifier*.
- **Decision threshold for binary classification.** The final evaluation of a run with two
  classes (neural networks with two outputs, classical classifiers) adds ROC AUC, PR AUC
  (average precision) and a threshold curve per split: precision, recall, false-positive rate
  and confusion counts at up to 199 thresholds, the same for validation and test, chosen from
  the validation rows (without them from the test, else the training rows). Two thresholds are
  suggested: the best F1 and the highest one with 80 % recall. Under *Metrics* the run view
  shows the precision-recall and ROC curves and a threshold slider with the results of every
  split; *Use this threshold for predictions* saves it on the run (only who started it), and
  predictions in the web app, the REST API and over MCP then predict the second class when
  its probability is at least the threshold, and return that probability
  (`positive_probability`). New: `decision_threshold` on runs (default 0.5, the previous
  behaviour), `POST /api/training/runs/<id>/decision-threshold/`, the MCP tool
  `set_decision_threshold`, and the suggestions and the metrics at the threshold in
  `get_training_run`. `brickdnn train` prints ROC AUC and PR AUC. See docs/training.md.
- **Error monitoring with Sentry** (off unless `BRICKDNN_SENTRY_DSN` /
  `BRICKDNN_SENTRY_FRONTEND_DSN` are set): errors of the web backend, the realtime server, the
  training worker, the clean-up and the browser app, with a sample of traces (10 % in
  production) and the server's log messages. Nothing personal is sent: no user, IP address,
  cookies or request bodies, no Session Replay; health checks are not traced. Deploys pass the
  settings from GitHub variables and set the release to the deployed commit. See
  docs/monitoring.md.
- **Refund policy page.** `refund.md` in the legal folder is shown at `/refund` and linked
  with the other legal pages (header menu, page footers). The links now also offer *Contact*
  (the imprint), and the empty builder canvas says in one sentence what Brick DNN is and links
  the legal pages, so visitors and payment reviewers find them from the start page.
- **Server settings from GitHub.** The *Deploy server* workflow sends the Paddle and e-mail
  settings that are set as repository variables and secrets (API key, webhook secret, SMTP
  login and password, admin address) to the server, which writes them into `.env` before it
  starts the containers. Unset ones leave `.env` as it is; the server only accepts these names
  and refuses values with `'` or line breaks. Servers set up earlier need the new
  `brickdnn-deploy` copied once (deploy/server/README.md, "Settings from GitHub").
- **Data tab: feature engineering steps** in a new step group *Feature engineering*, also in
  the pandas script, for predictions from raw rows and over MCP (`list_prep_steps`):
  - *Combine columns (row-wise)*: sum, mean, minimum, maximum, standard deviation, product,
    count of values or of non-zero values (e.g. the number of risk flags set) of several
    number or yes/no columns per row; missing values left out or making the result missing.
  - *Pairwise interactions*: a × b, a / b, a − b and a + b for every pair of chosen columns (or
    of two lists), optionally in both directions; division by 0 gives a missing value; a limit
    on the new columns (200 by default) stops the step with an error instead of flooding the
    table.
  - *Group statistics*: mean, median, standard deviation, minimum, maximum, count and rows per
    group of one or more category columns, plus the difference and ratio to the group mean
    (e.g. the amount relative to the usual amount of the merchant category), learned from the
    training rows only; unseen groups get the overall training value or a missing value, and
    small groups can be treated as unseen. The target is refused as an input of all three
    steps (target leakage).
- **Copy and paste bricks.** Ctrl+C / Ctrl+X / Ctrl+V (Cmd on a Mac) copy, cut and paste the
  selected bricks in the builder with the connections between them; each paste lands a bit
  further down and is selected. Text fields and selected text keep their usual behaviour.
- **Metrics of the finished model.** A completed classification or regression run (neural
  networks and classical models; in a search the best trial) measures its kept weights once
  more on the validation and test rows. The run view shows a *Metrics* section: tiles with
  validation and test side by side; for classification a confusion matrix (counts or % of the
  true class, scrolls for many classes; above 50 classes the most confused pairs), a sortable
  table of precision, recall, F1 and support per class, balanced accuracy, macro and weighted
  F1, log loss and top-3/5 accuracy; for regression MAE, RMSE, R², MAPE (only without targets
  near 0), median and max error, residual quantiles and a predicted-vs-actual scatter plot; and
  the train, validation and test loss of the kept epoch. Stored as `evaluation` in the run
  state, summarised by the MCP tool `get_training_run` and printed at the end of
  `brickdnn train`. Runs of older versions show nothing new.
- **Data tab: Relationships view for wide tables.** For every number column its strongest
  partner (Spearman ρ and Pearson r), its number of partners and its group of related columns,
  computed for all columns on the training rows. A histogram of the strongest |ρ| with a
  draggable threshold and the chance level, an overview of all columns ordered by
  hierarchical clustering, a sortable and filterable table with selection (*Drop selected*,
  *Keep only selected*), the partners of a column with a scatter plot, and a heatmap of chosen
  columns (strongest pairs, selection, filter, group) with a note how many it shows. Replaces
  the Correlations view, which showed the 40 most complete columns only.
- *Select features* method **no strong partner**: drops number features whose strongest
  correlation with any other feature stays below a threshold (Spearman or Pearson), learned
  on the training rows; also in the pandas script.
- Readiness check **features without a strong partner**: many number features unrelated to
  all others in a table whose other features are clearly related – the signature of noise
  columns – with the selection step as fix. Ordinary tables stay quiet.
- Step editor: column lists have *Select all matching* the search, *Paste a list* and *Clear*.
- MCP: `preview_data_prep` and `get_data_source` add a short `column_relations` summary
  (counts, a coarse histogram, the weakest columns, how to drop them).

- **Why the model decides** in the run view: finished runs with weights preview their
  explanations without opening the Explain dialog – the permutation importance (top 10, all on
  request) for CSV data, the decision boundary for two input features, and Grad-CAM or
  saliency over three validation images for image classifiers. Computed on request (it counts
  as a prediction), at once for runs explained before in this browser; each opens the dialog
  on the matching tab, an image with that sample. Unavailable methods say why.
- **Full-width training panel**: a button in the panel header widens it to the whole window
  and back (remembered per browser); at full width the run view puts the explanations beside
  the charts and metrics.

### Changed
- **AI agents on the Free plan may do what the web app may.** brickdnn.com no longer lists
  the plan feature `agent_write`: API tokens and connected apps (MCP) of every account, Free
  included, may save networks, upload data, start trainings and predict, within the same
  compute, storage, per-training cap, named limits, approvals and budgets as the web app.
  What is paid in the web app stays paid for agents (sharing comparisons, more trials per
  search, more people per network). A server can still make agents read-only on some plans
  by listing the feature. The pricing pages, the page for AI agents (whose "Create a free
  account" now opens the sign-up form with `?src=agents`), the token dialog and docs say so.
- **The team offer without "plus VAT".** The operator of brickdnn.com is a small business
  under § 19 UStG and invoices the offers on request directly: the team plan is "€149 per
  month for 5 seats, invoiced directly (small business under § 19 UStG, no VAT shown)" on the
  pricing pages, the landing pages and in the app. The plans sold through Paddle stay
  "incl. VAT".
- **The English pages no longer call the terms and privacy policy German-only**: they are
  translated, and the footer note says the German versions are binding.
- **Legal pages are links in the app's header.** The menu behind the info button (and the
  page menu on phones) opens imprint, privacy policy, terms, refund policy and accessibility
  statement as real links, so they can be opened in a new tab and are found as links on every
  page of the app.
- **Landing pages: new screenshots** of the current app in English and German (new logo, Runs tab,
  language switch); the data preparation shot starts at the date parts again.
- **brickdnn.com legal texts aligned with the plans and sign-up sources** (as of 3 December
  2026). Terms: prices per month or per year and one-time passes for a fixed number of months;
  subscriptions renew by the period chosen, passes do not renew; cancellation, plan changes
  and account deletion refer to the end of the period paid for. Shutting the whole service
  down (section 6) is announced at least 90 days ahead by e-mail and on the website, with
  export of all content until then, pro-rata refunds of prepaid periods beyond the end and
  the source code remaining available under the Apache License 2.0; section 2 and the refund
  policy (German and English) refer to it. Privacy policy: the website page a sign-up link
  came from, kept only in the tab's session storage until registration and used solely to
  count accounts per page (no visit tracking, cookies or third parties).
- **brickdnn.com: new plans.** Free (1 CPU hour per month, 5 CPU minutes until the e-mail
  address is confirmed), Starter €9 per month or €90 per year (12 CPU hours; or €39 once for
  6 months), Plus €24 / €240 (40 CPU hours), Pro €69 / €690 (120 CPU hours, 25 GB, 6 CPU hours
  per training); compute beyond the allowance at €0.80, €0.70 and €0.50 per CPU hour; Plus
  starts before Starter and Free in the queue, Pro first. The landing pages, the German
  pricing page and its questions follow. Tests of limits and billing use plans of their own
  (`backend/tests/plan_fixtures.py`), so that they do not change with the prices.
- The link to the project's donation page moved from the header (next to *Pricing*) into the
  footer row with the legal pages.
- **brickdnn.com: the guides' overview as cards, calmer guide pages, the facts under the hero
  as pills, and German screenshots on the German pages.** `/guides/` and `/de/anleitungen/` were
  a heading, a long paragraph and a list of long titles. They now open with one sentence and
  show a card per guide: a small drawing of the topic (inline SVG without text,
  `frontend/landing/guideArt.ts`), the topic, a short title (`short` and `topic` in
  `guides.<lang>.ts`), the one-sentence summary and the reading time worked out from the
  guide's text. One column on a phone, two on a tablet, three on a desktop, where the first
  cards take half a row whenever three do not divide the number, so every row is full. The
  title is the card's only link and covers the whole card, so a card is one link named by its
  title, with the focus ring around the card; the drawings and “Read guide →” are hidden from
  screen readers. The cards follow the list of guides: a new guide needs nothing but its entry
  (without `short` its h1 is shown, and a guide no drawing was made for gets one by a word of
  its id or a general one). Titles, descriptions, canonical and hreflang links and the JSON-LD
  are unchanged. A guide's page sets its text in a column of about 75 characters at 17 px,
  separates its sections by space instead of rules, shows the contents beside the text on wide
  screens (they stay in view while reading), and has quieter tables (smaller, a tinted head,
  the caption below) and code blocks. On `/` and `/de/` the facts under the buttons (free plan,
  no account needed, open source, hosted in Switzerland) are larger and semibold with a check
  mark each, as pills in a row from tablet width and one under the other on a phone. The
  German pages (`/de/` and the German guides) now show screenshots of the German app
  (`<id>.de-<width>.webp`, 15 screenshots): `shoot.mjs --lang de` sets the language on the
  accounts too (it wins over the browser's once somebody is logged in), `shots.mjs` has the
  German texts the shots look for, and the German alt texts and the one quoted button name say
  what the German pictures show. The English pages keep their screenshots.
- **A calmer Data tab and training panel.** Less on screen at once, clearer groups, fewer
  standing hints. Data tab: *Target & split* folds to a one-line summary (target · task ·
  split) once a target is chosen and opens by itself while none is set; seed, stratification
  and groups are folded inside it; a step shows its column details and hints only when it is
  open; the toolbar is one row with a single *Export* menu (create training dataset and the
  three downloads) next to *Train with this data*, the table name as quiet text; *Import data*
  is a light button, step status *OK* is grey (only failures are coloured), and the tab bar
  no longer repeats the table size. Training panel: the settings are grouped under headings
  (*Model and optimizer*, *Epochs and early stopping* with early stopping now always visible,
  *Validation and test data*, *Search*) with device, weight decay, max. samples and seed under
  the folded *Advanced settings*; *Start training* stays at the bottom of the panel while the
  settings scroll. The run view reads top-down: status, metric tiles (quiet panels instead of
  frames), *Training curves*, metrics, then *Model and files* with *Explain the model* among
  the downloads. Explanations that are not always needed (the target column, keeping groups
  together, the loss, early stopping, focal gamma, label smoothing, Huber's delta, the
  two-phase training of hybrid networks, classical fits, the test set, the curves' loss, the
  per-class metrics and the decision threshold) moved into small (i) popovers
  (`components/InfoHint.tsx`, keyboard accessible); hints that restated a label were removed
  and the rest shortened, and "based on all rows" notes appear only when a sample is used.
  The decision threshold's slider now gives its value text on the slider thumb (axe flagged
  `aria-valuetext` on an element without a role).
- **brickdnn.com's pages put deep learning and data in Europe first.** Titles, meta
  descriptions, hero, section headings and FAQ of `/` and `/de/` now say what Brick DNN is for
  in the words people search with: deep learning, hosted in Switzerland, GDPR-compliant
  (*DSGVO-konform*), a PyTorch code generator without code to write first, for universities,
  researchers and companies in Europe. The section *Privacy and data location* becomes *Data
  in Europe* / *Daten in Europa* (same anchor `#privacy`): where the server is, what is stored
  where, export and deletion, and that the exported code runs anywhere, with links to the
  privacy policy and to a new guide, *GDPR-compliant deep learning* /
  *Deep Learning DSGVO-konform* (`/guides/gdpr-compliant-deep-learning/`,
  `/de/anleitungen/deep-learning-dsgvo-konform/`): personal, pseudonymised and anonymised
  data, where brickdnn.com keeps what, and three ways to work with data that has to stay
  personal (train the exported code at home, a stand-in dataset, an own instance). The pages
  only say *Europe* and *Switzerland*, never *EU*, for the server, and a test checks that.
  JSON-LD: `SoftwareApplication` and `Organization` have `areaServed` Europe, the application
  is `inLanguage` English and German, and the German pricing page shares the same application
  (`softwareApplication()` in `jsonld.ts`). The descriptions of the guides, the gallery and
  some example pages mention deep learning.
- **brickdnn.com: the database is on its own server in Switzerland.** After the move from
  Supabase (London) to the PostgreSQL service on the Infomaniak server, the privacy policy says
  so: the database runs on the same server, under the same data processing agreement and the
  adequacy decision for Switzerland; Supabase and the sentence on transfers to the USA under
  standard contractual clauses are gone, and section 11 names the hourly backups (24 hours) and
  the offsite copies at Swiss Backup (35 days). The site settings switch on hourly backups
  (`BRICKDNN_BACKUP_KEEP_HOURLY=24`). The template policy and the checklist in `deploy/legal/`
  name the PostgreSQL service as a database on the server.
- **brickdnn.com: smaller storage quotas, fewer local backups.** The plans now include 0.5 GB
  (Free), 3 GB (Starter), 10 GB (Plus) and 50 GB (Pro) instead of 1 / 5 / 20 / 100 GB, so that
  the storage the plans promise fits the server's disk; compute and prices are unchanged. The
  server keeps 3 daily and 2 weekly backups instead of 7 and 4, as they are copied offsite to
  Swiss Backup every six hours. The landing pages and docs/training.md show the new quotas.
- **Contrast and focus for WCAG AA.** Dimmed text, coloured text, outline buttons, light
  badges and red buttons use darker shades in the light theme (and dimmed text and links
  lighter ones in the dark theme) so that they reach 4.5:1; filled badges choose black or
  white text; links in text are underlined; the focus ring has 3:1 in both themes. Notifications
  are read out politely (`role="status"`). Sign-up errors are shown at their field and focus
  it. Dialogs return the focus to the button that opened them. With "reduce motion" in the
  system, transitions and animations are off. The editor's status badge is a button.
  Accessible names that did not contain the visible text (legal links, account menu, budget
  buttons, readiness tab) were fixed, and the training panel's close button got a name.
- **Validation and test data are optional.** In the Data tab (*Target & split*) the validation
  and the test share may each be 0 % (both 0: every row is a training row); the split bar shows
  an empty part as *none*, a note explains the consequences, and the readiness check no longer
  refuses a split without validation rows (a note, or a warning when nothing is held out or a
  step removed the validation rows that were asked for). The training settings accept a
  validation split of 0 (`val_split` 0–0.5, also over the API, MCP and `--val-split 0`).
  Without validation data a training keeps the weights of its last epoch (*Keep the best
  weights* has no effect), its history has only training values (validation values are null),
  and early stopping and hyperparameter searches are refused with a clear message, in the
  settings form and by `check_training` / `start_training`. The final evaluation uses the test
  rows; with neither validation nor test rows it measures the training rows, stored as
  `evaluation.training` (MCP: `training_optimistic`) and labelled optimistic in the run view.
  Classical models, segmentation previews, explanations and the sample rows of the prediction
  form fall back to test or training data. Run metrics include `train_accuracy`.
- The *Explain* button of a run is now **Explain the model** and sits under the run's name.
- Analysis overview: warnings of one kind about many columns are grouped into one entry with
  one fix for all of them (1,062 warnings of a table with 833 columns become 4 entries).
- **Logging in with two-factor authentication** answers `{two_factor_required, challenge}`
  instead of tokens for accounts that turned it on; clients of `POST /api/auth/token/` that
  log in such an account need the second step. Accounts without it log in as before.
- **Compact MCP answers.** `get_training_options` lists datasets without their columns (new
  `get_dataset` pages through them), `get_training_run` is a summary (`include` adds the
  history, at most 50 epochs, the graph, plan, log, trials and preprocessing),
  `list_training_runs` shows the newest 20 runs one line each (`limit`, `status`,
  `project_id`), `list_layer_types` one line per parameter (`types` for full specs),
  `list_examples` names and descriptions (`id` for a graph), and `check_training` and the
  data tools cap long lists with their totals. A run with 200 epochs went from 71 KB to 1 KB.
- The MCP tool `predict` answers without the class indices (the class names say the same) and
  with at most 10 warnings; the REST API is unchanged.
- gunicorn's access log leaves out query strings, so signed download and upload links are not
  logged.
- **With Docker Compose, trainings are queued and trained by a worker container** (see
  *Added*). `docker compose up` now starts a `worker` service next to the backend, and a
  start no longer answers `409` because another training is running: the run is `queued`.
  `BRICKDNN_TRAINING_WORKER=false` brings the old behaviour back; without Docker
  (`runserver`, `make backend`) nothing changes. `BRICKDNN_TRAINING_MAX_RUNS` becomes the
  default of the worker's slots. Clients that only know the old run statuses should treat
  `queued` like `starting`.
- **Server deployment** (`deploy/server`): the trainings moved out of the web backend into
  the worker, each with its own limits within the same three quarters of the server (on 2
  CPUs and 4 GB: worker 1.5 CPUs and 1.8 GB, backend 1 CPU and 1 GB, and the backend gets the
  CPU first). Servers that were set up earlier need no new copy of `brickdnn-deploy`; with
  one, the memory limits follow the size of the server. A deploy no longer fails the running
  trainings: they go back into the queue and start again.

### Added
- **Rows analysis in the Data tab.** *Analysis → Rows* compares every row with all others:
  how typical its values are (median |robust z|), how close its nearest row is (NN ratio:
  nearest distance / typical pair distance) and groups of near twins, on the columns with a
  strong partner in wide tables. Histograms with draggable thresholds (random pairs as a
  baseline), close vs random pairs with their target differences, a PCA projection, a
  sortable, filterable row table with selection and a *Similar rows* panel. Brute force for
  up to 20,000 rows (fewer for many columns, e.g. 9,000 with 230), a seeded sample above.
- **Row steps**: *Remove atypical rows* and *Find near-duplicate groups* (both run before the
  split, on all rows) and *Drop rows* (hand-picked rows by ID or row number); the recipe and
  the pandas script include them.
- **Split by group**: *Target & split → Keep rows of a group together* puts all rows with the
  same value of a column into one part (shares as close as the group sizes allow, stratified
  by each group's main class). The exported `split.bin` carries it into training. MCP: the
  split settings take `group_by`.
- **Readiness**: unusually typical rows, near twins with the share of validation/test rows
  that have a twin in training (fix: find the groups and split by them), a group column left
  as a feature. `preview_data_prep` includes a compact row analysis.
- **Predictions in the web app.** The run view of a finished or stopped run has *Try the
  model: predict*: for tables a form with one field per column (number fields, the known
  categories, date pickers) that *Use a sample* fills with a validation row and its actual
  value, plus pasted or uploaded CSV rows (up to 500, results downloadable as CSV); for images
  an upload or drop field, and a drawing pad for MNIST-like grayscale sets. Classification
  shows the top classes with their probabilities, regression the value (± the standard
  deviation of a Gaussian process). Viewers of shared projects can use it too.
  `GET /api/training/runs/<id>/predict-form/` describes a run's inputs for it.
- **Predictions from raw rows.** Runs trained on a dataset exported from the Data tab predict
  rows in the columns of the imported table (`input_format: "raw"` in the REST API and the MCP
  tool `predict`, the default in the web app): the server prepares them exactly like the
  training rows with the values the preparation learned (stored with the dataset at the export,
  joined tables included), so a new date or store name can be sent as it is. Steps that only
  change rows are skipped, filters warn, and problems are reported per row and column. Datasets
  exported earlier need to be exported again for this.
- **Training for image segmentation.** Networks whose output is as high and wide as their
  Input can be trained on data with a class for every pixel
  ([docs/training.md](docs/training.md#image-segmentation)):
  - *Datasets:* a ZIP file with the folders `images` and `masks` (same file names; `train`,
    `val` and `test` folders are the split) becomes a dataset of the new kind `segmentation`,
    in the web app and through upload links. Masks are PNG files with the class index of
    every pixel (255 is ignored), black and white, a few grey levels or one colour per class;
    JPEG masks, smoothed edges and more than 32 classes are refused with the reason.
    `classes.txt` or `classes.json` name the classes. The built-in dataset **Shapes**
    (squares, circles and triangles, 400 training and 100 test images of 64×64 pixels) is
    generated on the server: nothing to upload or download.
  - *Checks:* the output must have one channel per class (or one channel for two classes) at
    the size of the Input; the errors say what shrinks it, the fixes set the Input shape and
    the output channels of the last convolution, and a batch that would not fit into memory
    (`BRICKDNN_SEGMENTATION_MEMORY_MB`, 900 MB) is refused with the batch size that fits.
  - *Training:* the cross-entropy of every pixel, optionally with a Dice term (setting
    `loss`); `val_iou`, `val_dice` and `val_pixel_accuracy` per epoch, the same on the test
    set, and the IoU of every class. The kept epoch stays the one with the lowest validation
    loss. The training panel has a batch size of its own for segmentation (8).
  - *Predictions:* a finished run shows eight validation images with their mask, the
    predicted mask and the prediction over the image
    (`GET /api/training/runs/<id>/previews/`). `predict` (REST and MCP) takes image files as
    base64 (`image`, also for classifiers) and answers a segmentation with the class map as a
    small PNG or run-lengths and the share of every class.
  - `brickdnn train` reads the new datasets and has `--loss` and `--previews`; the MCP tools
    and the activity log know the new datasets and metrics.
- **Explanations of trained models and views inside them** (*Explain* in a finished run, see
  [docs/explain.md](docs/explain.md)): saliency maps (SmoothGrad), Grad-CAM (any brick with
  feature maps) and occlusion over the image for image classifiers, for a validation image,
  a drawing or an uploaded file; Shapley values against the mean training row (exact up to
  10 features), integrated gradients and permutation importance for models trained on CSV
  files, also classical ones; decision boundaries with the training points for models with
  two input features (with the predictive std of Gaussian processes); the output of every
  brick for one sample, the learned filters of the first convolution and weight histograms.
  They run like predictions (same process, limits and rate limit, counted as predictions),
  are cached per run, and are available as `GET/POST /api/training/runs/<id>/explain/` and
  the MCP tools `explain_prediction` and `get_layer_activations` (compact: coarse grids
  instead of pictures).
- **Learning aids in the builder** (also in the online demo): *How data flows* steps one
  sample through the network brick by brick with the shapes before and after and what each
  brick computes; the inspector shows how a brick's parameters add up (`3×3×32×64 + 64 =
  18,496`) and the receptive field of bricks in a convolution stack.
- **Example *U-Net classifier (Fashion-MNIST)*.** The U-Net example with a classification
  head: instead of the 1×1 mask convolution, `AdaptiveAvgPool2d` → `Flatten` → `Linear(10)`.
  Its Input is `[1, 32, 32]` (Fashion-MNIST's 28×28 images are resized, so that three
  halvings fit) and its filters are halved (16/32/64, bottleneck 128, 482k parameters), so
  that it trains on a CPU server. It follows the U-Net in the examples; for this task a plain
  CNN is smaller and faster.
- **A guide for new users.** On the first visit, the builder walks through five short steps
  (the palette, connecting layers, the analysis badge and the properties, code and export,
  training with a built-in dataset) with Mantine's `Tour`: keyboard and screen reader
  friendly, at phone width it points at the phone's buttons, *Skip* or Escape end it. It is
  remembered per browser and opens again with the *?* button of the toolbar or *File* →
  *Guide to the builder*; the online demo shows it too. An empty canvas offers cards to start
  from an example (MLP on MNIST, CNN, U-Net, Gaussian process).
- **Kernel hyperparameters at a bound.** After a Gaussian process fit, Brick DNN finds the
  optimised kernel hyperparameters that ended at one of their bounds (scikit-learn only logs a
  `ConvergenceWarning`) and stores them in `state.classical.at_bounds` with the brick, the
  side and a suggested change. The run's results say what it may mean ("Noise level of
  white_1 ended at its lower bound 1e-05: the model may be overfitting; set custom bounds,
  e.g. ≥ 0.001"), and a button sets the suggested custom bounds on the brick in the builder,
  with *Undo*. The MCP tool `get_training_run` includes the messages in its summary.
- **Backups: `manage.py backup` and `manage.py restore`.** A backup is a folder with the
  database as of one moment (Django's `dumpdata` in one transaction, which loads into any
  PostgreSQL or SQLite; `pg_dump` where installed; SQLite's online backup), the files of the
  data directory as a tarball (only listed above `BRICKDNN_BACKUP_MAX_FILES_MB`) and a
  manifest. Old backups are rotated (7 daily, 4 weekly). Docker Compose's cleanup service runs
  it daily after the clean-up when `BRICKDNN_BACKUP_DIR` is set, `/api/health/` reports a
  failed or old backup, and `restore` puts a backup back (`--database-only`, `--files-only`).
  brickdnn.com backs up to `/data/backups`. `deploy/server/README.md` has a new section
  *Backups*: Hetzner's server backups as offsite copy, Supabase's backups, the restore drill.
- **Uptime monitoring without another service.** A scheduled GitHub Actions workflow
  (`uptime.yml`, every 15 minutes) checks `DEPLOY_URL/api/health/` and the front page, and
  when the site is down opens one issue labelled `outage` (GitHub notifies the owner), comments
  on it while the problem lasts or changes, and closes it when the site is back.
  `/api/health/` now checks the database (`503` without it), the training worker's heartbeat
  and the free disk space (`BRICKDNN_HEALTH_MIN_FREE_MB`), and answers `degraded` when one of
  the latter fails. It names the checks only; the details are for staff accounts and requests
  with the `X-Health-Token` header (`BRICKDNN_HEALTH_TOKEN`). See
  [deploy/server/README.md](deploy/server/README.md#monitoring).
- **Approvals for agents.** Per API token and connected app you decide what an agent may do
  on its own: start trainings up to N estimated CPU minutes (above that, or always with 0, it
  asks), publish (a weights link that works without logging in, sharing a dataset or data
  preparation in a project) and, optionally, delete. Such a call does nothing yet: the agent
  gets the id of an approval request (not an error) and follows it with the new MCP tools
  `get_approval` and `list_approvals`. Waiting requests show at the top of *Agent activity*
  (with the estimate, the agent, network and dataset, and what would become visible) and as a
  count in the account menu; *Approve* does it right away on the server as that agent, with
  its budgets checked again, and stores the result (e.g. the run) for `get_approval`; *Deny*
  takes a message for the agent. Requests expire after 24 hours. New tokens and apps get the
  account's default (unless changed: trainings above 15 CPU minutes and publishing ask);
  existing ones ask for nothing until you set a rule. The REST API refuses what a token's rule
  covers. See docs/mcp.md (*Approvals*) and `/api/approvals/` in docs/api.md.
- **E-mail, password reset and confirmed addresses.** With an SMTP provider configured
  (`BRICKDNN_EMAIL_HOST`, `_PORT`, `_USER`, `_PASSWORD` (secret, `.env` only), `_FROM`,
  `_REPLY_TO`; off without them) the app sends e-mail in one plain-text + HTML layout, in a
  background thread so that no request waits. "Forgot password?" on the login page sends a
  one-hour, one-time link (the same answer for every login, limited per IP address and per
  account); the new password ends every login of the account. New and changed addresses get a
  link that confirms them for the logged-in account it was sent to; reset links only go to a
  confirmed address or the unchanged address of an account from before this release. Short
  security notices: password or e-mail address changed (to the old address), two-factor
  authentication on or off, API token created, app connected. Without e-mail the reset page
  says that the server cannot send links. `manage.py send_test_email <address>` checks the
  settings; [docs/email.md](docs/email.md) explains providers, DNS records and which values
  are secret.
- **Warnings before inactive accounts are deleted.** With e-mail, owners of inactive accounts
  are warned 14 and 3 days before (`BRICKDNN_INACTIVE_ACCOUNT_WARNING_DAYS`), and an account
  with an address is only deleted once it was warned: accounts that are overdue when e-mail is
  switched on are warned first and deleted 3 days later.
- **Server errors by e-mail.** Unhandled errors (HTTP 500) are mailed to
  `BRICKDNN_ADMIN_EMAIL`, at most one e-mail per kind of error an hour.
- **Two-factor authentication.** Every account can turn on codes from an authenticator app
  (TOTP) on the account page: a QR code, ten recovery codes shown once. Logging in then
  answers a short-lived challenge (`two_factor_required`) instead of tokens, and
  `POST /api/auth/token/two-factor/` with a code completes it; the OAuth consent page and the
  Django admin ask for the code too. Codes work once, with one time step of drift; five wrong
  codes lock the account for 15 minutes. `BRICKDNN_REQUIRE_2FA_FOR_STAFF=true` keeps staff
  accounts without it out of the Django admin. `manage.py reset_two_factor <username>` turns it
  off for someone who lost phone and codes.
- **Administrators from the settings.** `BRICKDNN_ADMIN_USERS` lists usernames whose accounts
  become staff and superusers when the backend starts (Django admin, no limits by default).
  Nobody can register a listed name; removing a name takes no rights away. A public
  server can set it in `deploy/sites/<domain>/settings.env`, so no shell on the server is
  needed. brickdnn.com names its owner's account.
- **U-Net example and `ConvTranspose2d`.** A new brick for transposed 2-D convolutions
  (learned upsampling: kernel 2 with stride 2 doubles the size; padding and output padding
  as in PyTorch), and the example *U-Net (image segmentation)*: three levels down with
  `MaxPool2d`, three up with `ConvTranspose2d`, skip connections with `Concat`, one score per
  class for every pixel as output (3 × 64 × 64 in, 4 × 64 × 64 out). It trains on the
  built-in dataset Shapes as it is.
- **A training queue with a separate worker.** With `BRICKDNN_TRAINING_WORKER` the web server
  only stores a new run as `queued`; `manage.py training_worker` (its own process or
  container, `--slots N`, `--once` for one run) takes the runs from the database and trains
  them with the usual runner, so trainings wait instead of being refused and cannot slow the
  site down. Plans with a higher `priority` start first (accounts without limits before
  all), accounts of the same priority take turns, and within a turn the oldest run goes
  first. A plan's `concurrent_trainings` limits what trains at the same time (the next run
  keeps its place), the new `queued_trainings` / `BRICKDNN_QUEUE_MAX_WAITING` what may wait
  (`409` beyond it). Waiting runs reserve their budget, and the budgets are checked again when
  a run starts. Claiming is safe with several workers (`SELECT … FOR UPDATE SKIP LOCKED` and
  an advisory lock per account on PostgreSQL, a file lock on SQLite). Stop requests go
  through the `STOP` file and the database, and the worker kills what does not react, also
  for budget stops and deleted runs. Workers send a heartbeat: the runs of a worker that
  restarted (a deploy) or died go back into the queue and start again (once after a dead
  worker, at most `BRICKDNN_WORKER_MAX_RESTARTS` times in all, then they fail with a message),
  and their usage is counted once. See [docs/training.md](docs/training.md#the-training-queue)
  and [docs/scaling.md](docs/scaling.md) (what a later move to Kubernetes would change).
- **The wait is visible.** Queued runs show "Queued — position 3, starts in about 4 minutes"
  in the training panel, the run list and on the toolbar button, can be cancelled, and say in
  one line what the plan means ("Paid plans start first") where plans differ in priority; the
  panel also says before a start that the run will wait, and when no training worker is
  running at all. REST: `queue` on runs (`position`, `waiting`, `estimated_wait_seconds`,
  `estimated_start_at`, `worker_online`, `blocked_by`, `hint`), on `GET /api/training/`
  (`online`, `slots`, `running`, `waiting`, `message`) and on the training check. MCP:
  `get_training_options`, `check_training`, `start_training`, `list_training_runs` and
  `get_training_run` report the same in a few fields; `stop_training` cancels a queued run.
- **Queue overview for the operator.** *Training workers* in the Django admin and
  `manage.py training_queue` show the waiting and running trainings (account, plan, priority,
  waiting time), the workers (heartbeat, slots, memory limit, current runs) and, for the last
  seven days, the median and 95th percentile of the wait for a slot and the utilisation of
  the worker.
- **Data preparation over MCP.** AI assistants can go from a file to a trained network
  without the web app: `import_data` (CSV/JSON as text, Excel, Parquet … as base64, or a public
  link with the same checks against private addresses), `list_data_sources`,
  `get_data_source`, `create_data_prep`, `update_data_prep` (replace the steps or add, edit,
  move and remove single steps; target, task and split), `list_prep_steps` (the step catalogue,
  one line per parameter), `preview_data_prep` (step reports, column profiles, sample rows and
  the readiness check, also of unsaved changes), `apply_readiness_fix` (the suggested step by
  its `fix_id`, or `all`), `export_training_dataset` (returns the dataset reference for
  training and the feature columns `predict` takes), `get_data_prep_script` (pandas script,
  recipe or prepared rows), `list_data_preps`, `get_data_prep`, `delete_data_prep` and
  `delete_data_source`. Same service functions, roles of shared projects, limits, rate limits
  and messages as the Data tab; the server instructions describe the flow.
- **Upload links for assistants with a shell.** `create_upload_link` returns a one-time link,
  valid for 15 minutes, that takes a file with `curl -T` (or `-F file=@…`) without logging in
  (`PUT`/`POST /api/uploads/?sig=…`) and imports it as a data source or stores it as a
  training dataset, with the limits of the web app instead of the small MCP text limit. nginx
  lets large bodies through on `/api/uploads/`.
- **Plans, budgets and cost limits per account.** Trainings and predictions are measured in
  CPU time: the runner reports its own (`usage` in `state.json`, also counted when another
  server process reaped the run), predictions report theirs, and both go into a ledger
  (`UsageRecord`) per account, calendar month (UTC) and the API token or connected app that
  caused them. An account's limits come from its plan (`BRICKDNN_PLANS`, JSON:
  compute per month, storage, compute per training, trainings at a time, a priority for the
  training queue, optional prices and an overage price; `BRICKDNN_DEFAULT_PLAN`); without plans a
  server has no limits unless `BRICKDNN_BUDGET_*` are set. brickdnn.com has the plans Free
  (0.5 CPU hours, 1 GB, 15 CPU min per training), Starter, Plus and Pro. Operators change
  plans and mark accounts as unlimited in the Django admin (filters, bulk actions) or with
  `manage.py set_plan <user> --plan plus | --unlimited | --limited`; staff and superusers are
  unlimited by default (`BRICKDNN_STAFF_UNLIMITED`); unlimited accounts are still measured.
  Users can set a monthly budget for their account and for every API token and connected app
  (the budgets of agents; website login only, so an agent cannot raise its own), and with a
  paid plan switch on compute beyond the allowance with an own cap (marked in the ledger for
  billing later). Trainings (web, REST, MCP) are refused when a budget is used up, the storage
  is full or the plan allows no further training at a time; a run gets what is left as a CPU
  limit its runner enforces itself (stopping like a user stop, keeping the best weights), and
  every look at an active run stops it once a budget is used up. Active runs reserve their
  limits, so concurrent starts cannot spend the same rest. `POST /api/training/check/` and the
  MCP tool `check_training` return a rough estimate of the planned run's CPU time and whether
  the budgets allow it (a run clearly beyond its limit is refused); predictions need compute
  left, uploads and imports room in the storage quota. New: `GET`/`PATCH
  /api/account/usage/`, `PATCH` on API tokens and connections, the MCP tool `get_usage`,
  optional prices (`BRICKDNN_PRICE_PER_CPU_HOUR`, `_PER_GB_MONTH`). In the web app: *Usage &
  budget* on the account page (plan, compute and storage bars, reset date, own budget,
  overage), usage and budgets of tokens and apps on the API tokens page, the estimated
  compute and what is left in the training panel, and why a run was stopped. Usage records
  are part of the data export and are deleted with the account.
- **Agent activity: a log of everything AI agents do.** Every MCP tool call and every API
  request made with an API token or a connected app is recorded for its user: the token or
  app, the client, the tool or route, whether it worked (with the error the agent got), how
  long it took, the networks, trainings and datasets it touched and a sentence such as
  *Started training “GP 1” on dataset “houses.csv” (#3)*. Arguments are summarised and
  redacted (sizes and counts instead of CSV text and prediction inputs; never tokens or
  passwords). The new page *Agent activity* (account menu, and next to each token and app on
  the API tokens page) shows it live: new entries slide in while the page is open, repeated
  checks of a training count up in one row, failed actions are marked, details show the
  arguments, and names link to the network, training or dataset; filters for the token or app
  and for errors. Website use is not logged; each user sees only their own agents. Entries are
  kept for `BRICKDNN_AGENT_LOG_DAYS` (90) days and at most 20,000 per account, deleted by
  `purge_old_data`, exported with the account and deleted with it; revoking a token keeps its
  entries until then. API: `GET /api/agent-activity/` (filters, pages, `?after=` for polling)
  and `/api/agent-activity/summary/`. Logging happens after the response and never breaks a
  call.
- **Paid plans with Paddle** (off unless configured; [docs/billing.md](docs/billing.md)). A
  server can sell its plans as monthly subscriptions through Paddle Billing, which is the
  seller (merchant of record) and handles payment, invoice and tax. With
  `BRICKDNN_PADDLE_ENV`, `BRICKDNN_PADDLE_CLIENT_TOKEN`, `BRICKDNN_PADDLE_PRICES` and the
  secrets `BRICKDNN_PADDLE_API_KEY` and `BRICKDNN_PADDLE_WEBHOOK_SECRET` (only from the
  server's `.env`), the header links to a pricing page (`/pricing`: the plans, what they
  include, prices incl. VAT, the overage price), and the account page gets "Plan & billing":
  the plan and when it renews or ends, changing the plan (with the amount Paddle charges or
  credits), cancelling to the end of the paid month, taking that back, and Paddle's customer
  portal for payment method and invoices. Paddle's checkout opens in an overlay; Paddle.js is
  only loaded then. A paid subscription sets the account's plan: Paddle's signed
  notifications (`/api/billing/paddle/webhook/`) are processed once and in order, a
  subscription only counts for the account whose Paddle customer it belongs to, a failed
  payment keeps the plan for `BRICKDNN_PADDLE_GRACE_DAYS` (7), and a cancelled or paused
  subscription means the free plan again, without deleting anything. Unlimited accounts need
  no plan and are never changed. Compute beyond the allowance (overage) is billed to the
  subscription as a one-time charge after each month, up to the account's cap, recorded
  before Paddle is asked so that nothing is billed twice. `manage.py billing_sync` (daily in
  the cleanup service) re-reads all subscriptions, ends grace periods and bills overage;
  `--check` verifies the settings and the prices at Paddle. Deleting an account cancels its
  subscription first, the data export holds `billing.json`, and the Django admin lists
  customers, notifications and overage charges read-only. New endpoints: `GET /api/billing/`
  and `/api/billing/{subscription,checkout,change-plan,cancel,reactivate,portal,refresh}/`.
  The German templates for the privacy policy and the terms of use have sections on Paddle
  and paid plans.
- **Classical models: Gaussian processes and support vector machines.** New bricks next to
  the neural layers: kernels (`RBF`, `Matern`, `RationalQuadratic`, `ExpSineSquared`,
  `DotProduct`, `WhiteKernel`, `ConstantKernel`, combined with `KernelSum` and
  `KernelProduct`) and classical models (`GaussianProcessRegressor`,
  `GaussianProcessClassifier`, `SVR`, `SVC`). Connections carry a tensor or a kernel; the
  analysis checks the rules (a model takes its features straight from the Input, one model per
  network, no mixing with neural layers yet) and reports kernel expressions and the
  hyperparameters the fit optimises. The export is a scikit-learn script (`make_model()`
  returns `Pipeline(StandardScaler(), model)`; CSV fitting with metrics, `--save model.joblib`,
  `--predict`). They train on CSV files, prepared datasets and demo data with scikit-learn,
  fitted once instead of epoch by epoch, on at most `BRICKDNN_GP_MAX_ROWS` (5,000) training
  rows for Gaussian process regression, `BRICKDNN_GPC_MAX_ROWS` (2,000) for Gaussian process
  classification and `BRICKDNN_SVM_MAX_ROWS` (50,000) for SVMs; runs report the fitted
  kernel and log marginal likelihood or the support vectors, save the fitted pipeline as a
  `.joblib` file, and predict class probabilities or values with the Gaussian process's
  uncertainty (REST, MCP and `brickdnn train`). Examples: Gaussian process regression, SVM
  classifier, periodic Gaussian process. The catalogue (`GET /api/layers/`) tells each brick's
  `family`, `output_kind` and `input_slots`; the analysis adds `output_kind`, `kernel` and
  `task` per node and `family` and `classical` for the network; `GET /api/training/` adds
  `classical`, runs `family`, and the run metrics `val_r2` and `test_r2`.
  In the editor, the palette groups the bricks under *Neural network · PyTorch* and
  *Classical · scikit-learn*, with own colours for kernels and classical models. Kernel
  connections are dashed and end at the kernel input of a Gaussian process (one labelled input
  per slot); a kernel into a data input, or data into a kernel input, is refused while
  connecting, and clicking a kernel in the palette plugs it into the selected Gaussian process
  or kernel sum. Nodes show their kernel (`RBF(ℓ=1.0)`, `Constant × RBF + White`, *default
  kernel*) or SVM kernel and `C`; the inspector shows the kernel as scikit-learn code and
  labels the options (*Optimise*, *Custom bounds*, *Fixed*), with the bounds only for custom
  bounds. The toolbar counts the hyperparameters of a Gaussian process instead of parameters,
  and the code view and export say scikit-learn. The training panel trains classical models
  without PyTorch, shows only the splits, *Max. samples* (with the row limit) and the seed,
  and shows a fitted run with its fit time, rows, fitted and starting kernel, log marginal
  likelihood or support vectors and the scores (accuracy, or RMSE and R²) instead of loss
  curves; the model downloads as `<run>.joblib` with a joblib snippet.
- **R² for regressions of neural networks**, like for classical models: the coefficient of
  determination on the validation data (per epoch) and the test data, measured against the
  mean of those rows themselves (the same number as scikit-learn's `r2_score`; with several
  outputs their mean; null when all targets of a split are equal). It is reported wherever the
  RMSE is: `val_r2` in the history, the trials and the best trial of a search, `r2` in the
  test result, the run metrics `val_r2` and `test_r2` (REST and MCP), the final message and
  `brickdnn train` (epochs, trials, the table of trials, the test line). The run view shows
  the R² next to the validation and test RMSE, a *Validation R²* curve and R² columns in the
  tables of the epochs and the trials; the list of runs shows the test R² of neural
  regressions too.
- After the first training of a user that completes, a notification asks once (per browser)
  for a coffee: Brick DNN is free, *Buy me a coffee* links to the support page.
- **Privacy basics for public servers** ([docs/privacy.md](docs/privacy.md)).
  - *Legal pages:* an imprint, privacy policy and terms of use are Markdown files the
    operator puts into `BRICKDNN_LEGAL_DIR` (on the server `/srv/brick-dnn/legal`, or in the
    repository as `deploy/sites/<domain>/legal/`, deployed with the code; settings of the
    domain such as the deletion periods in `deploy/sites/<domain>/settings.env`), shown at
    `/imprint`, `/privacy` and `/terms` with a safe Markdown subset (no HTML) and linked from
    the header, the phone menu and the login and sign-up pages when they exist. German
    templates and a checklist of what the privacy policy must cover are in `deploy/legal/`.
  - *Terms at sign-up:* with terms of use, sign-up asks to accept them; the acceptance is
    stored with the versions of the terms and the privacy policy.
  - *Account page* (`/account`): change the e-mail address and the password, download
    everything stored about the account as a ZIP file (JSON and the uploaded files), delete
    the account with everything it owns (password and username to confirm; running trainings
    are stopped, files removed, logins ended, live editors told).
  - *Automatic deletion (off by default):* `BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS` deletes data
    sources, datasets and finished runs nobody has used for that long,
    `BRICKDNN_DELETE_INACTIVE_ACCOUNTS_DAYS` inactive accounts. `manage.py purge_old_data
    [--dry-run]` does it; a small `cleanup` service in Docker Compose runs it daily and also
    removes expired logins.
  - Uploads in the Data tab and for training ask not to upload personal or confidential data.
  - Docker keeps at most 3 × 10 MB of logs per container; nginx logs shortened IP addresses
    and paths without query strings; the app is sent with `Referrer-Policy`,
    `X-Content-Type-Options` and `Permissions-Policy` headers.
- The Input layer follows the training data: choosing a dataset (also with *Train with this
  data* in the Data tab) sets the Input shape and the number of outputs when only those keep
  the network from fitting, with a notification and *Undo*; an empty canvas gets a small
  network for the data. Otherwise *Adapt network to “…”* in the training panel and *Set from
  dataset* in the Input layer's properties do it with one click. `POST /api/training/check/`
  (and the MCP tool `check_training`) return these changes as `fixes`. Image folders also fit
  a flat Input (`3·S·S` or `S·S` values) now, like the built-in datasets.
- **Sanity checks in the Data tab's Readiness view.** Besides what blocks the export, the
  view now finds what makes a network poor or its scores misleading, each with the affected
  columns and, where a step solves it, a one-click fix: possible target leakage (a feature
  that is a copy of the target, correlates almost perfectly with it, determines the class by
  its values or by one threshold, or is named like `<target>_label`), validation/test rows
  that are copies of training rows, duplicate rows, rows with the same features but
  different classes, ID columns, near-constant and redundant features, strongly skewed
  features and targets, very different scales, rare classes and classes missing from the
  validation or test rows, and too few training rows for the number of features. Category
  columns get a more precise error: numbers or dates stored as text (convert them),
  spellings that differ only in case or spaces (unify them), a value per row (drop) or many
  categories (frequency or target mean encoding instead of one-hot). The checks learn from
  the training rows (a sample on large tables) and are grouped into problems, warnings and
  suggestions.
- Data tab: *Change type* to numbers can ignore units, currency signs and thousands
  separators (`$1,200`, `12 kg`, `45 %`).
- Data tab: the target column setting points out how to get a target from another table and
  adds a *Join another table* step in one click (with a single other table, it is chosen and a
  key column both tables share, such as `id`, is set).
- **Sharing networks.** Owners invite other users by username or e-mail as editors or
  viewers, or share a view link (`/share/<token>`) that works without an account; members
  see shared networks next to their own and can leave, anyone can make a copy. Saving checks
  the version, so nobody overwrites someone else's changes unnoticed (`409` with the current
  state). The MCP tools list shared networks and respect the roles.
- **Live editing.** Everyone with access works on a network at the same time over a WebSocket
  (`/api/ws/projects/<id>/`, Django Channels): changes are applied on the server in order and
  reach everyone at once, and you see who else is here and what they select. In the builder a
  saved network saves itself as you edit (a status replaces the save button; changes made
  while offline are sent when the connection is back), and the avatars, selection outlines
  and layers being dragged show who does what. Docker Compose runs a small realtime service
  and Redis for it; `manage.py runserver` needs neither.
- **Version history and comments.** Every change is kept (merged per person and session);
  name versions, preview any of them on a read-only canvas and restore it. Comment on a
  network or a layer, reply and resolve threads, viewers too. In the builder, *History* and
  *Comments* open a side panel that follows the live connection, and layers show how many
  open comments they have.
- **Shared runs and data.** Trainings started from a shared network are visible to all its
  members; datasets and data preparations can be shared in a network, so members train on
  them and editors improve the preparation.
- **Predictions with trained networks.** `POST /api/training/runs/<id>/predict/` and the MCP
  tool `predict` run a finished run's network on up to 64 samples on the server and return
  the most likely classes with their probabilities, or the predicted values in the units of
  the target. Inputs are prepared like the training data (CSV rows by column name or in
  column order; images as arrays with pixels 0–255, 0–1 or already normalised). The network
  runs in a separate process with a timeout, one prediction at a time by default
  (`BRICKDNN_MAX_PREDICTIONS`), with its own rate limit (`BRICKDNN_PREDICT_RATE`).
- **More MCP tools.** `get_weights_download` gives assistants a download link for the trained
  weights, valid for 15 minutes without login (signed for the run and the user, and refused
  once the user loses access), together with the model code, the preprocessing and a snippet
  that loads the weights. `upload_dataset` stores a small CSV file sent as text as a training
  dataset (up to `BRICKDNN_MCP_UPLOAD_MB`, default 5 MB), optionally shared in a project.
  `delete_project` (owner), `delete_training_run` (who started it, the project's owner) and
  `delete_dataset` (own datasets not in use) are marked destructive; read-only access never
  sees them. The REST API and MCP use the same delete code, so live editors are told when a
  project is deleted either way.
- **The preprocessing is saved with the weights.** A run's weights come with
  `weights.preprocessing.json` (normalisation statistics of the training data, image size or
  CSV columns, class names), the run view offers it as *Preprocessing (.json)* next to the
  weights, and `brickdnn train` writes `<name>.preprocessing.json` next to `<name>.pt`.
- **Predictions with the generated CSV script**: `python model.py --predict new.csv` loads the
  saved model and prints a prediction for every row, prepared like the training data.
- **Early stopping**: `patience` (in the editor under *Advanced settings*, `--patience` on the
  command line) ends a training when the validation loss has not improved for that many
  epochs. Off by default.
- **Upload progress.** Importing a CSV file in the Data tab and uploading a training dataset
  show a progress bar with the percentage and the megabytes sent, then a striped bar while the
  server reads and checks the file. A training upload can be cancelled while it is sent.
- **More import formats in the Data tab.** Besides CSV, the Data tab imports Excel workbooks
  (`.xlsx`, `.xls`; the dialog asks which sheet when there are several), OpenDocument
  spreadsheets (`.ods`), JSON (records, objects of columns, records inside `{"data": [...]}`;
  nested objects become `a.b` columns), JSON Lines, Parquet and Feather / Arrow files, also
  packed as `.gz`, `.bz2`, `.xz` or a `.zip` file with one data file. Every format ends in the
  same typed table as a CSV file, and the downloadable pandas script reads it the same way.
  Size, row, column and cell limits apply to every format, also after unpacking (ZIP and gzip
  bombs are refused). New dependencies: openpyxl, xlrd, pyarrow, defusedxml (pyarrow adds
  about 170 MB to the backend image).
- **Import from a link.** The Data tab and `POST /api/data/sources/` with `{"url": ...}`
  import a file from a public link; share links of Google Sheets (the tab as CSV), Google
  Drive, GitHub, Hugging Face and Dropbox are turned into download links. The server refuses
  links to private, loopback, link-local and other non-public addresses (also after
  redirects; the connection goes to the checked address), limits redirects, time and size,
  and sends no credentials. `BRICKDNN_DATA_URL_IMPORT=false` switches link imports off,
  `BRICKDNN_DATA_URL_ALLOW_PRIVATE=true` allows private addresses for local installations.
  Database connections are not supported yet.

### Changed
- The backend requires **scikit-learn** (for classical models; it brings SciPy and joblib),
  which makes the Docker image about 190 MB larger. `brickdnn[train]` includes it, and the new
  extra `brickdnn[classic]` installs only it.
- Generated scripts start with a comment line that links to Brick DNN
  (`# Built with Brick DNN: https://brickdnn.com, https://github.com/alexanderKuehling/brick-dnn`):
  the PyTorch code (also from the MCP tool and with the trained weights) and the pandas script
  of the Data tab.
- **Built-in datasets validate on their training images.** Without a test set, MNIST,
  Fashion-MNIST and CIFAR-10 used to validate on their official test images and ignore
  `val_split`, so the images that chose the best epoch were also the reported result. Now
  `val_split` of the training images is always the validation data, and the official test
  images are always the test set, measured once after training; `test_split` is not used for
  them. `GET /api/training/` names the number of official test images `test_size` (was
  `val_size`).
- **Training keeps the weights of the best epoch.** The weights with the lowest validation
  loss are now tested and saved (`weights.pt`) instead of those of the last epoch, also when a
  run is stopped; `restore_best: false` (`--no-restore-best`) keeps the last epoch as before.
  The run state names the epoch (`weights_epoch`) and whether the run `stopped_early`, the
  run's `metrics` are those of that epoch once it has ended, and the result message says so,
  e.g. *"Stopped early after epoch 12: no improvement for 5 epochs; kept the weights of epoch
  7."* A hyperparameter search does the same per trial and ranks the trials by the validation
  loss of their kept weights instead of their last epoch.
- **Generated CSV training scripts** standardise the features with the mean and standard
  deviation of the training rows (they used all rows, including the validation rows), split
  the rows with a seed (`--seed`, default 0, also for the initial weights) and save a
  checkpoint with the weights and the preprocessing: `torch.load("model.pt")` now returns
  `{"state_dict": ..., "preprocessing": ...}` instead of the bare `state_dict`.
- An e-mail address is required to create an account, and each address can be used by one
  account only (people are invited to shared networks by e-mail, too). Existing accounts
  without one keep working.

### Fixed
- **German message of a run that a limit stopped.** "Stopped: the compute budget ran out (…;
  … were left when the run started)" and "Stopped: this run used …, the most one training may
  use with the … plan" stayed English in the German app. They are translation templates now
  (`messages.EXTRA_TEMPLATES`), with the budget's name (the plan's allowance, the own budget,
  the budget of a token or app) and the CPU minutes in them translated too.
- **Before the launch: what a walk through the site as a new user turned up.**
  - *The free allowance before the e-mail address is confirmed.* When the 5 CPU minutes of an
    unconfirmed account were used up, the training panel only said that this month's compute
    is used up and comes back next month. The check before a training
    (`POST /api/training/check/`) and the hint of a run a budget stopped now carry
    `confirm_email` like the refusal of a start does, so the app says that confirming the
    address gives the plan's whole allowance and links to the account page.
  - *Accessibility (axe, WCAG 2.2 AA).* The close button of every dialog and side panel has
    a name (it was an unnamed icon in 17 dialogs); the table that compares the plans on
    `/pricing` can be scrolled with the keyboard on a phone (the scrolling element is the
    one that takes the focus); the link *Usage & budget* in a message about a limit has the
    colour of its text (too faint on a stopped run in the dark scheme), and the grey outline
    badges of the agent activity page are readable in the light scheme.
  - *Without JavaScript*, `/pricing` and the legal pages showed an empty page although their
    text is in the HTML: the app's stylesheet hides it until the app starts. A `<noscript>`
    style in `index.html` shows it.
  - *Texts.* "1 CPU hours per month" on `/teaching/` and `/de/lehre/`; missing spaces
    between sentences on the German account page; the security page said the uptime check
    asks every 15 minutes, while its public runs show that GitHub starts it a few times a
    day.
- **English left in the German app.** Many texts did not go through the translations and
  stayed English in German: the undo notification after the training check adapts a network
  ("10 tokens … from 'Key lookup'"), the tiles and notes of the metrics of a run, counts and
  units ("3 trials", "2 networks", "bytes", "500 validation rows"), table heads and facts of
  the data analysis (*Column*, *Missing*, *Standard deviation*, percentiles, weekdays and
  months), what an import detected, messages of the preparation steps' fields, labels in the
  comments, the version preview, approvals, the agent activity and the API token page, and
  several validation messages of the training settings. They come from the locale files now;
  texts kept in constants are read when they are shown, so they follow a change of the
  language. The API translates more of what the server writes: the final message of a run
  with its metrics ("Abgeschlossen: Validierungsgenauigkeit 97,1 %; Testgenauigkeit 96,8 %"),
  early stopping, searches, hybrid runs and ensembles, what a fix of the training check
  changes ("Form der Eingabe 64 → 10"), the labels of the steps a readiness check offers
  ("id entfernen"), readiness and step messages that are built from parts (duplicates,
  missing values, skewed columns, near twins, scaling), the names of layers and steps inside
  a message, counts and numbers in German notation, and what the training queue stores with
  a waiting run. `brick_dnn_core/messages.py` lists the short and composed messages it cannot
  find in the package's source (`EXTRA_TEMPLATES`), and a test fails when one of them no
  longer matches the source. Still English: the summaries of the agent activity, the plan
  and limit lines of the account page, and step results built from several clauses
  ([docs/translations.md](docs/translations.md#known-gaps)).
- **Accessibility statement.** It names the postal address and the website of the market
  surveillance authority (MLBF) in Magdeburg.
- **"Why the model decides" on text runs.** For a run trained on a built-in text dataset
  (Sentiment, Key lookup, Topics) the side panel said "For models trained on a CSV file only",
  although the full explanation offers the weights the network learned. It now says that
  there is no preview for texts and that the full explanation shows the weights, and its
  button opens the dialog on *Inside the network*.
- **Hybrid networks without validation data.** A hybrid training (neural layers before a
  classical model or ensemble) with a validation share of 0 failed after phase 1 with
  "cannot reshape tensor of 0 elements": an empty set of rows still gave one empty batch.
  Empty sets now give no batches.
- **Dataset list loading forever.** Opening the training panel from the Data tab ("Train with
  this data") could leave the list of datasets on a spinner: the request of the panel was
  dropped when training became available in the same moment, and no new one was made. The
  list is now loaded whenever training becomes available.
- **"Object.hasOwn is not a function" in older browsers** (reported by Sentry): Mantine calls
  `Object.hasOwn`, which Safari before 15.4 and Chrome before 93 lack, so the app failed while
  rendering. A small polyfill (`frontend/src/polyfills.ts`) now runs first, before Sentry and
  the app. The build targets the supported browsers explicitly (Chrome and Edge 105+, Firefox
  121+, Safari 15.4+; README, "Supported browsers") instead of Vite's default (Safari 16.4+):
  media queries such as Mantine's breakpoints were written in a range syntax that Safari only
  knows from 16.4, so layouts for small screens did not apply on Safari 15.4 to 16.3.
- **Live badge flickering "Offline".** A live connection that drops is reconnected at once and
  is only shown as offline once it has stayed down for 8 seconds; changes made meanwhile show
  as *Saving…* and are sent after the reconnect. The agent activity page says *Reconnecting…*
  only after two failed polls in a row.
- **Fewer and better explained live-editing drops.** Every closed live connection is logged by
  the `realtime` service with its close code, the reason and how long it was open
  (`Live connection closed: …`; deploy/server/README.md, *Troubleshooting: live editing
  drops*), and the browser console shows the client's side (`[live] …`, *Verbose* level). An
  error in the server (e.g. the database) now closes the connection cleanly with 1011, so the
  others see that person leave instead of keeping a ghost; text that is not JSON is ignored
  instead of closing the connection. The 10 seconds for the login only count until the auth
  message arrives, so a slow database (every client logging in again after a deploy) no
  longer closes connections with 4401. When a page comes back from the background, a waiting
  reconnect starts at once and a live connection is checked with a ping (reconnected if it
  does not answer within 10 seconds). Daphne pings only connections that were quiet for 30
  seconds (clients ping every 25) and drops them 30 seconds later if they do not answer; nginx
  looks up the `realtime` container again after it restarted; Caddy keeps WebSockets open for
  5 minutes when its config is reloaded (`stream_close_delay`); and `realtime` gets the CPU
  before the trainings, like the backend.
- **Numbers to dates no longer fail at random.** *Change type* to date from seconds since 1970
  (and its pandas script) could raise `FloatingPointError: overflow encountered in multiply`
  when the column had missing or out-of-range values: pandas 2.x rounds the fractions of
  missing values from uninitialised memory under its own `np.errstate(over="raise")`. Missing
  and out-of-range values are now converted as 0 and set to missing afterwards, so they always
  become missing dates, whatever numpy's error settings are.
- **Worker errors during a deploy.** The training worker started with the new code while the
  web server was still migrating the database and failed on columns that did not exist yet
  (e.g. `column ... does not exist`, reported to Sentry). It now waits until the database has
  every migration (at most 10 minutes) before it takes trainings.
- **Plan upgrades below Paddle's minimum charge.** When a credit (e.g. from an earlier
  downgrade) left less than about 70 US cents to charge for an upgrade, Paddle refused it
  (`subscription_update_transaction_balance_less_than_charge_limit`) and the plan stayed. The
  upgrade now starts at once and the small rest is added to the next invoice.
- **Large imports no longer take the web server down.** Files from 20 MB on
  (`BRICKDNN_DATA_IMPORT_PROCESS_MB`) are read in a process of their own. Reading needs several
  times the file's size in memory for a moment; when that is more than the server has, that
  process is stopped and the import fails with a message, instead of the web server's worker
  being killed (HTTP 502).
- The cap for compute beyond the allowance cannot be set below what an account has already
  used and not been billed for: lowering it afterwards would have shrunk the bill.
- The analysis (`POST /api/analyze/`, MCP `analyze_network`) leaves out parameters that have
  no effect with the other settings, such as `padding_size` when `padding` is `same` or
  `valid`, and lists the resolved `inputs` and `outputs` also for graphs with errors.

### Removed
- **The online demo is gone.** The static demo build on Hugging Face (code generator in the
  browser with Pyodide, no accounts) is no longer needed now that brickdnn.com is live: the
  *Deploy demo* workflow, `deploy/huggingface/`, `npm run build:demo` / `dev:demo`, the
  in-browser engine and every demo branch in the app are removed.

## 1.1.0 (2026-11-09)

Highlights: connect AI assistants such as Claude to Brick DNN (MCP server with OAuth sign-in
and API tokens), a *Data* tab for preparing and analysing CSV data, training with test sets
and hyperparameter search, PostgreSQL/Supabase, one-command server deployment, an online
demo without a server, and an editor that works on phones.

### Added
- **API tokens and an MCP server.** Create personal API tokens (full access or read only,
  optional expiry, revocable, shown once and stored only as a hash) on the new *API tokens*
  page, and use them for scripts or to connect AI assistants: `/api/mcp/` is a remote MCP
  server whose tools list layers and examples, analyse networks, generate PyTorch code,
  save networks and start, follow and stop trainings as the token's owner. See `docs/mcp.md`.
- **OAuth sign-in for the MCP server**, so it can be added as a custom connector in the
  Claude apps: protected resource and authorization server metadata, dynamic client
  registration, a consent page in the web app (full or read-only access), PKCE, short-lived
  access tokens only valid for MCP, rotating refresh tokens and revocation. Connected apps
  are listed on the *API tokens* page and can be disconnected there.
- **Phones and tablets.** Every page works on phones down to 320px: a page menu in the header,
  finger-sized buttons and handles, a full-screen code view, Data tab and training views that
  fit, and safe areas for the iPhone notch and home indicator. Pinching zooms the network,
  not the page, and the page no longer zooms in by itself when a field gets focus or on a
  double tap (iOS).
- Layers can be dragged out of the palette onto the canvas with the mouse and on touch
  screens (pull sideways or long-press; the palette drawer closes on phones).
- **PostgreSQL and Supabase.** Set `DATABASE_URL=postgresql://…` to keep accounts, networks,
  datasets and runs in PostgreSQL instead of the SQLite file (default). Supabase connection
  strings work as copied from the dashboard: encrypted connections, transaction pooler
  support, and after every `migrate` the tables are hidden from Supabase's Data API (row
  level security, no privileges for `anon`/`authenticated`). Guide, including moving existing
  data, in `docs/database.md`. CI also runs the backend tests on PostgreSQL.
- **Server deployment.** `deploy/server/`: one-time setup script for a small Linux server
  (Docker, firewall, HTTPS with Caddy and Let's Encrypt, a deploy user that can only deploy
  commits of `main`); the *Deploy server* workflow deploys backend and frontend there after
  every successful CI run on `main`. The backend with all its trainings gets at most three
  quarters of the server's CPUs and memory (computed on every deploy), so that Caddy and nginx
  always answer.
- Training processes run with a lower CPU priority than the web server and are the first to
  be killed when memory runs out.
- `manage.py` (`make backend`) and the backend server read settings from `.env` in the
  repository root, like Docker Compose; variables set in the shell win.
- **Data tab: data preparation, integration and analysis.** Import CSV files (separator,
  decimal comma, header, encoding, missing-value placeholders and column types are detected),
  combine tables (join, append) and build a pipeline of steps: missing values (drop, fill
  with mean/median/most frequent/constant/KNN/interpolation), outliers (IQR, z-score, MAD,
  quantiles; clip, remove, set missing, flag), clipping, scaling, log/power/quantile
  transforms, binning, one-hot/ordinal/frequency/target encoding, rare categories, date
  parts, filters, duplicates, formulas, class balancing and feature selection. Every step
  reports what it did; a live preview shows the data, charts (histograms, box plots, missing
  values, correlation heatmaps, scatter plots, target analysis, before/after) and a training
  readiness check with one-click fixes. Values are learned from the training rows only.
  Results become training datasets with a fixed split, cleaned CSV files, JSON recipes or
  standalone pandas scripts. REST endpoints under `/api/data/`, guide in
  `docs/data-preparation.md`.
- Training uses the split of prepared datasets (`DatasetInfo.predefined_split`).
- **Online demo without a server.** `npm run build:demo` builds the editor as static files: the
  code generator runs in the browser with Pyodide, accounts and training are switched off.
  `deploy/huggingface/deploy.sh` publishes it as a free static Hugging Face Space; the
  *Deploy demo* workflow does this after every successful CI run on `main`.
- `brickdnn.service`: the public endpoints (layers, examples, analyze, generate) as plain
  functions, shared by the Django API and the online demo.
- **Local training.** A *Train* button in the editor trains the current network on the machine
  that runs the backend (CUDA, Apple GPU or CPU) and shows loss and accuracy live. Runs can be
  stopped, are kept in a history together with the trained network, and the weights can be
  downloaded with the matching script.
- Data sources: demo data with a learnable hidden rule (works for every network), MNIST,
  Fashion-MNIST and CIFAR-10 (downloaded on first use), CSV uploads (classification or
  regression, `,`/`;` separators, text labels) and ZIP uploads with one folder of images per class.
- Compatibility check before training that explains what to change, e.g. the number of outputs
  or the Input shape. Images are converted and resized to the Input layer automatically.
- **Test set.** Optionally hold out a share of the data as a test set (`test_split`). It is
  never used for training or for choosing settings; the final model is measured on it once
  after training. MNIST, Fashion-MNIST and CIFAR-10 use their official test images for it and
  validate on part of their training images.
- **Hyperparameter search.** Random or grid search over learning rate, batch size, optimizer
  and weight decay. All trials train on the same data split from the same initial weights; the
  trial with the lowest validation loss wins and its weights are kept. Trials whose loss
  explodes or that run out of memory are skipped. Available in the editor, on the command line
  (`--tune`, `--trials`, `--tune-lr 1e-4:1e-2`, …) and via the API (`tuning`).
- `brickdnn train` command and the optional `brickdnn[train]` extra.
- REST endpoints under `/api/training/` (see `docs/api.md`) and a training guide
  (`docs/training.md`).
- Docker: optional PyTorch in the backend image (`BRICKDNN_INSTALL_TORCH=true`).

### Changed
- The backend depends on pandas and numpy (data preparation); the `brickdnn` code generator
  itself still has no dependencies (`brickdnn[data]` adds them).
- **License changed from MIT to Apache-2.0.** Version 1.0.0 remains available under MIT.
- Frontend upgraded to React 19, Mantine 9, Vite 8 and Vitest 5. Node.js 22.22.2+ (or 24.15+)
  is now required for development.
- Updated backend dependencies (Django 5.2.18, Django REST framework 3.18) and CI actions.
- Dependabot groups updates per ecosystem.
- CI tests the backend on Python 3.12 and 3.13 (3.10 is no longer tested).
- GitHub releases are created from this changelog when a version tag is pushed.

## 1.0.0 (2026-10-27)

First public release. The former `brick_dnn_api` (Django) and `brick_dnn_app` (React)
repositories are merged into one project and completed.

### Added
- Graph-based code generation: connections are respected, including skip connections,
  multiple inputs/outputs and merge layers (`Add`, `Concat`).
- Shape inference and parameter counts for every layer, with automatic `in_features`,
  `in_channels`, `num_features`, `d_model` …
- 24 layer types (previously 4), including `Conv1d`, pooling, normalisation, `Embedding`,
  `LSTM`/`GRU`/`RNN`, `TransformerEncoder` and `PositionalEmbedding`.
- Generated scripts with sanity check and optional CSV training loop.
- Live validation with clear error messages in the editor.
- Examples, JSON import/export, automatic layout, dark mode, mobile layout.
- Optional accounts with saved networks (JWT with refresh-token rotation).
- Standalone `brickdnn` Python package with CLI.
- Test suites (backend runs generated models in PyTorch), CI, Docker Compose setup, docs.

### Changed
- Configuration via environment variables; no secrets in the repository.
- Building and exporting no longer require logging in.
