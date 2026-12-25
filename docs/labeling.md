# Labeling data

Brick DNN has a lean view for labeling data (in German „Daten kennzeichnen (Labeling)“) in the
step **① Data**: target values of table rows, classes of images, and masks for segmentation.
It reads and writes the formats of the big labeling tools (CSV, a ZIP of class folders, Label
Studio JSON, COCO) instead of running one of them. The concept, with the reasons, is
[`design/labeling-concept.md`](design/labeling-concept.md); this page describes what is built.

## Label sets

A **label set** is data that is being labeled. It belongs to one account; other accounts never
see it (every endpoint, image and link answers 404 for them).

| Kind | What is labeled | An item is |
|---|---|---|
| `table` | rows of the source table of a data preparation whose target is missing | the value of the key column, or the row number in the table |
| `images` | uploaded images without classes | the path of the image in the set |
| `segmentation` | images that get a mask (a class for every pixel) | the path of the image |

The data itself is never changed: a table stays as it was imported, images stay as they were
uploaded (without their metadata, see below). The **labels** live next to it, one per item that
has one: a table with 2 million rows and 300 labels has 300 labels.

Every label has a **value** (class or number), a **state** and a **source**:

| State | Meaning |
|---|---|
| open (no label) | nothing yet |
| `suggested` | a suggestion: a value from a model, a rule, an import, a group or an assistant that no person has confirmed |
| `confirmed` | set or accepted by a person |
| `skipped` | put back; it stays open and moves to the end of the list |

| Source | |
|---|---|
| `human` | a person set it |
| `model` | a finished training suggested it (with its confidence and the training) |
| `rule` | a rule for table rows |
| `import` | an imported file (CSV, Label Studio JSON, COCO) |
| `group` | a group of similar items labeled together |
| `agent` | an AI assistant proposed it (MCP) |

A suggestion that a person confirms keeps its source and becomes `confirmed`; a person who sets
another value makes it `human` and the suggestion is kept as `suggested_value`. So it can be
measured how often suggestions were right.

Tables also count `given` rows: rows whose target already has a value in the data and no
label. They are not open. A confirmed label on such a row replaces the value of the data.

## Labeling table rows

In a data preparation, **Data → Without target value** lists the rows of the imported table
without a target value and shows the chosen one as a form ([data-preparation.md](data-preparation.md#labeling-rows-without-a-target-value)).
The label set is made the first time: the target column (or a new one, with classes or
numbers) and an optional key column. The readiness check offers **Label rows** next to *Drop
rows* for missing target values.

The step **Apply labels** (`apply_labels`, group *Target & balance*, before the split) writes
the labels into the target column. Settings: `label_set` (the id), `use` (`confirmed` or
`suggestions`) and `min_confidence` (0.5–1, default 0.95). Protection rules, built in:

1. Validation and test rows only hold confirmed labels: rows set from suggestions become
   training rows.
2. Suggestions are off by default; their threshold is a setting of the step.
3. A suggestion never replaces a confirmed label (new suggestions only replace old ones).

The step reads only the label set of its own preparation's rows (of the preparation's owner):
not another set's id, also not in a preview by a member of a project the preparation is shared
in. Its label set's version is part of the export's fingerprint: new labels make a new
dataset, unchanged ones reuse the last.

## Labeling images

**Data → Images → upload** (the „+“ of the group *Images* in the left column) takes a ZIP file
of images (PNG, JPEG, WebP, GIF, BMP; up to 20,000), sorted into one folder per class or not:
the folders become classes and their images confirmed labels with the source *import*; loose
images are open. A training dataset of class folders can be opened as a label set too (API:
`{dataset_id}`). The upload dialog says to upload only images one may use.

Every upload is checked before anything is kept: no absolute paths or `..`, no links, only
image files, at most 20,000 images, a limit on the unpacked size and on how much an entry may
grow when it is unpacked (zip bombs), and a limit of pixels per image (decompression bombs):
**16 megapixels**. JPEG photos up to 64 megapixels are read at a half or a quarter of their
size, which costs little memory, and stored within 16 megapixels; other formats above 16
megapixels are refused. Images for masks are stored at most 4,096 pixels a side. Each image is
turned upright and written anew **without its metadata** (EXIF: place, device, time): JPEG as
JPEG (quality 92), every other format as PNG. A thumbnail with a longest side of 256 px is made
at the same time.

**Large uploads.** The ZIP file is opened once. One request works on the images for at most
`BRICKDNN_LABEL_UPLOAD_SECONDS` (120; the web server stops a request after 300): what is left
is reported (`added.remaining`), the app says so in a notice, and uploading the same file again
adds the rest (images already in the set are skipped). What was stored is counted also when an
image fails. The upload itself may be `BRICKDNN_MAX_UPLOAD_MB` (500). The daily clean-up
(`purge_old_data`) removes work folders of interrupted uploads and label sets whose upload never
finished (after six hours).

The view `/data/labels/:id` uses the editor template: on the left the name, the counts per
state as filters, the order (*uncertain first* or *file name*) and *Single | Grid*; in the
middle the image as large as possible with its file name as text alternative, the classes as
chips with their number keys, *Previous · Skip · Next* and the main keys; on the right the
classes with their counts (add, rename, merge, remove an unused one), the suggestion with its
source, and the notes on the classes (folded; assistants read them too). The grid shows
thumbnails as a multi-select list: click, Shift+click, or the arrow keys with Space select; a
number key or a class chip labels the selection. Below `lg` the right panel is a drawer; phones
have a view of their own (below). The main action is **Train with this
data**; while there are fewer than two classes it is **Add classes**, and it stays disabled
with its reason („Label 3 more per class“) until every labeled class has 5 confirmed images.

**On phones** the view does not scroll: the classes, the suggestion with *Accept*, *Previous*,
*Undo*, *Skip* and *Next* are in a dock at the bottom of the screen, the image fills the rest, and
swiping over it goes to the next or the previous one. The line at the top says what a training
still needs, and has *Train* once nothing is missing. *Open ▾* opens the filters, the order and
the switches for labeling together; the button next to it shows the grid. Rows of a table are
labeled on the full screen, one at a time (*Label rows* over the table), with *Set* for numbers
and new values.

Images, thumbnails and masks are only served through short-lived signed links
(`/api/labeling/sets/<id>/file/?item=&size=thumb|image|mask&sig=`, valid 30 minutes) bound to
the label set, the user who listed them and the one image: a link opens that image, its
thumbnail and its mask, nothing else, and stops working when that user can no longer see the
set. They come from the app's own address, so nothing changes in its security headers.

**The training dataset.** *Train with this data* makes a `Dataset` of kind `images` whose
folder holds `labels.csv` (`path, class, source, state, split`) over the images of the set,
which are not copied, and selects it in the training panel. Only classes with confirmed
labels are in it. Its split is stored with it (stratified, 70/15/15, seeded): validation and
test images only hold confirmed labels. Unchanged labels give the dataset made before. While
a dataset uses its images, the label set cannot be deleted.

## Labels in and out

Brick DNN does not run a labeling tool of its own next to it; it reads and writes their
formats. Every label set has **Export ▾**. The ZIP downloads (class folders, images and masks)
are made once per version of the labels and kept for a day (`labelsets/.downloads/`), images
stored without compressing them again; one download holds at most
`BRICKDNN_LABEL_DOWNLOAD_MAX_MB` (2,048).

| Format | What | Direction |
|---|---|---|
| **CSV** `item, value, source, state, confidence` | every label of a table or of image classes, readable in any spreadsheet (UTF-8 with BOM; a value a spreadsheet would run as a formula is written as text) | in and out |
| **ZIP of class folders** | the confirmed images in one folder per class plus `classes.txt`: the format Brick DNN and most training scripts read | out |

**Importing a CSV file** (*⋯ → Import labels …*, or *Export & import → Import labels …* over the
table rows)
needs the columns `item` and `value` (`path`, `file` or `key` and `label` or `class` are
understood too; `confidence` if there is one; comma, semicolon or tab). Labels come in with
the source *import*: **as suggestions** by default, which never replace a confirmed label, or
**as confirmed** labels, which replace the labels of the same items (e.g. a download of the
same set). Values that are no class yet become classes (for the owner; editors of a shared set
import values of its classes only); rows naming no item of the set, or without a value, are
counted and skipped. API tokens can import suggestions only. A file may have 50 MB.

## Practice set

*Data → Images → + → Create a practice set* makes 300 images of the built-in Shapes with one
shape each (square, circle or triangle) and those three classes, without labels. The server
generates them; they count as the account's storage like any images (about 3 MB), and an
account has at most two practice sets. Labeling 40 of them, training a small
CNN, getting suggestions (phase B) and confirming them shows the whole loop in ten minutes.

## Guide: labeling data (Labeling)

„Daten kennzeichnen (Labeling)“ in the German app; there, the words are *kennzeichnen*, *offen*,
*Vorschlag* and *bestätigt*.

1. **A table with missing target values.** Import it in the step Data, open its preparation and
   choose the target. In *Data*, switch to *Without target value* (or use *Label rows* in the
   readiness check), name the column that identifies a row if there is one, and press *Start
   labeling*. Label with the number keys; `Enter` accepts a suggestion. The step *Apply labels*
   is added for you; *Train with this data* makes the dataset.
2. **Images without classes.** *Data → Images → + → Upload images …* takes a ZIP file; class
   folders in it come in as labels. Add two classes on the right, label with `1`, `2` …, switch
   to the grid (`G`) to label many at once. *Train with this data* is available once every
   labeled class has five images.
3. **Keep your work.** *Export → Labels as CSV* downloads every label; the same file can be
   imported again as confirmed labels.

## Suggestions from a training (phase B)

**Get suggestions** (in the bar of the image view, under *Suggestions* over the table rows) lets a finished
training of the user predict every item without a confirmed label. The most likely class
becomes a suggestion with its probability (*confidence*) and the gap to the second class
(*margin*); regression suggests the number. The dialog lists the trainings that fit, says how
many items have no confirmed label, how many the plan allows per run and about how many CPU
minutes it costs. On the results page of a training, **Suggest open data** opens the data the
training learned from with that training chosen (only when there are open items).

- **Which trainings.** Only the user's own finished runs with weights. Tables: a run trained on
  a dataset exported from the same preparation (it prepares the raw rows of the table like its
  training data, through the file prediction). Images: a run on images that knows at least two
  of the set's classes; its probabilities are restricted to the classes of the set.
- **The queue.** Suggestions run as a *label job*. With a training worker the job waits until
  a worker has a free slot **and no training waits**: the lowest priority of the queue. Without
  a worker the web server starts `manage.py run_label_job <id>` in a process of its own at the
  lowest CPU priority (`nice 19`), at most `BRICKDNN_LABEL_JOB_PROCESSES` (2) at a time.
  One job per account at a time (`BRICKDNN_LABEL_JOBS_PER_ACCOUNT`, 1). The job's process is
  the first the kernel stops when memory runs out (`oom_score_adj` 1000, like trainings) and has
  an address-space limit (`BRICKDNN_LABEL_JOB_MEMORY_MB`, 6,144; PyTorch alone maps about 4 GB).
- **CPU time.** A job may use `BRICKDNN_LABEL_JOB_CPU_MINUTES` (30), never more than one
  training of the plan may use, nor more than is left of a budget after what active trainings
  and jobs reserve; it reserves its own limit in turn, like a training. Its CPU time counts as a
  prediction of whoever started it (web app, token or app), also when the limit stops it (the
  job ends as failed and is billed; a process that is killed anyway is billed by the worker with
  what the kernel measured). Only the owner of the set sees which trainings can suggest.
- **Limits.** At most `label_suggest_items` items per run (Free 2,000, Starter 20,000, Plus
  100,000, Pro 200,000 on brickdnn.com); the dialog asks for that many by default; spreading
  labels (phase C) follows the same limit. Nothing starts while a compute budget is used up.
  Started with an API token over REST, suggestions and jobs are refused above the token's
  approval limit for trainings (the REST API cannot ask; MCP's `suggest_labels` asks).
- **Rules.** Suggestions never replace a confirmed label; a new run replaces old suggestions.
  Each suggestion names its training, and whether that training learned from suggestions
  itself (rule 4 of the concept).

**Uncertain first** orders suggestions by their margin, the classes taking turns, so that the
same class does not come fifty times in a row; *Most certain first* is the opposite, for a
quick check before accepting many at once.

## Using suggestions in bulk

**Accept suggestions** (right panel of the image view, *Suggestions ▾* in the table bar)
confirms every suggestion from a confidence on (default 95 %), of one class or all, after
saying how many. They keep their source. People only.

**Suggestions into training** (off by default) lets a dataset take suggestions from a
confidence on: for images an option of *Train with this data*, for tables the setting of the
step *Apply labels*. They only go into training rows; validation and test rows hold confirmed
labels only. The dataset records how many confirmed labels and suggestions it holds
(`info.labels`), and the results page of a training says so: *Trained with 1,200 confirmed
labels and 3,400 suggestions*.

## Assistants (MCP)

An AI assistant connected over MCP can read label sets and items, **propose** labels and get
suggestions from a training; **confirming always needs the user's approval** (category
*Labeling* / „Kennzeichnen“), also for tokens and apps without an approval rule. See
[mcp.md](mcp.md#labeling). The approval lists the suggestions it confirms with their classes,
and once approved confirms only those that are still unchanged. The tools find the user's own
label sets and those shared with the user, with what the role allows (see *Labeling together*).
Table rows, and thumbnails of images when the assistant asks for them, go to the assistant's
provider.

## Label Studio

*Export → Label Studio (JSON)* writes every item as a task: confirmed labels as annotations,
suggestions as predictions with their score (`choices`, `from_name` "label"). Importing a
Label Studio export (the same dialog as CSV) takes the first annotation's choice of a task, or
the best prediction with its score; images are matched by their path, or by their file name
after Label Studio's upload prefix (`/data/upload/1/ab12cd-photo.jpg`).

## More from few labels (phase C)

Work that helps to label many items with few decisions. It runs as a label job like the
suggestions (the lowest priority of the queue, CPU time counted as predictions) and only uses
scikit-learn and the user's own data and trainings (`backend/brick_dnn_core/labeling_ml.py`).

### Groups (L8)

**Make groups** (left panel of the image view; *Label faster ▾* above the table rows) puts
similar items together with k-means: as many groups as asked (2–50), or about √(n / 2).
"Similar" means, for images, the outputs of a chosen training on them (its class scores) or,
without one, the images made small (16 × 16 pixels) and reduced with PCA; for table rows the
number columns (standardised) and the frequent categories (0/1), reduced with PCA (text
columns are left out). Each group is listed with its size and the class most of its confirmed
labels have; choosing one shows only its items in the grid, the most typical first, where a
selection of them gets one class at once. The order *Groups in turn* takes the groups in turn,
so that a few labels cover all kinds of items. The newest groups stay until new groups are
made.

### Rules for table rows (L9)

*Label faster ▾ → Rules …* above the table rows: "if these conditions hold, the target is this
value", e.g. `plan` *is* `free` and `days_since_login` *greater than* `90` → `churned`. The
comparisons are those of the step *Filter rows* (is, is not, greater/less than, at least/most,
contains, is empty, is not empty). While editing, each rule says how many rows it matches and
how often it agrees with the values known so far (confirmed labels and the target values the
table has), and the editor counts the rows that would get a suggestion and the rows on which
enabled rules disagree. *Suggest … labels* writes the suggestions: the first matching rule
decides (the order is the user's; no model learns to weigh rules as Snorkel's label model
would), with the source *rule* and the rule's name. Rows with a confirmed label, a value of
their own or skipped stay as they are; applying again replaces the rules' old suggestions.
Rules are kept with the label set (`rules`, migration 0035) and are in the account's export.
They cost no compute.

### Wrong labels (L10)

**Wrong labels? → Search** (left panel of the image view; *Label faster ▾* above the table
rows) checks the confirmed labels, a simple form of "confident learning" (the idea of
cleanlab, without the library): a logistic regression learns from the confirmed labels in five
folds, on the same features as the groups, and an item is flagged when the class it was given
gets less than 20 % out of fold while another class gets more than 60 %. For tables the rows
with the same features and different labels are listed too (the readiness check reports them
as conflicting target values). *Show … doubtful items* shows only those, the most doubtful
first, to confirm or correct them. It needs at least two confirmed labels of each of two
classes, and works with classes, not numbers. A job like the groups.

### Spreading labels (L11)

**Spread labels** turns the confirmed labels into suggestions for every open item, with
scikit-learn's semi-supervised models on the same features as the groups: *Neighbours*
(`LabelSpreading` with a k-nearest-neighbour kernel, sparse, at most 50,000 items; source
*group*) or *Self-training* (`SelfTrainingClassifier` around a logistic regression that adds
its own guesses from 90 % on; source *model*, named "Self-training"). Each suggestion has its
probability, so *Uncertain first* and *Accept suggestions* work as for a training's. Classes
only. A job like the groups.

**Decision (departure from the concept).** The concept had both as bricks of classical
networks, trained on datasets that keep their open rows. Here they make suggestions inside
the label set instead: the user checks them like any other suggestion, nothing new reaches
training without that, and datasets keep holding labeled rows only.

## Labeling together (phase E)

A label set can be shared in a **project** (*⋯ → Label together …*; for table rows under
*Label faster ▾*), like data preparations and datasets: the owner adds it to a project where
they are owner or editor. Members of the project see it, with its images, labels and who set
them; **editors label** it (labels, masks, imports, accepting suggestions, rules, second
opinions); **viewers** only look. What costs storage or compute or changes the set as a whole
stays with the owner: adding images, classes and the name, suggestions and the other jobs,
training datasets, sharing, assigning and deleting. Editors label with the classes there are: a
new value, an import or rules with values that are no class, or masks of unknown classes are
refused for them. Others find nothing (404). The number of people follows the plan's
collaborators of projects, as for networks. MCP tools find shared sets too and follow the same
roles. The owner takes a set out of any project it is in, the project's owner too (the
network's *Shared data* lists it); when a member leaves a project or becomes a viewer there,
their own sets leave it and items given to people who can no longer label a set go back. On
phones the team panel is in ⋯ and its switches are with the filters.

- **Assigning.** The owner gives open items (no confirmed label, not skipped, not given yet)
  to the owner or an editor, in the set's order (*Give open items to*, how many). The dialog
  lists per person what was given and how much of it is done; *Given to me* filters the view.
  Taking a set out of a project takes the items back from people who are no longer in one.
- **Second opinion.** In the image view, and for table rows under *Label faster ▾*, *Second
  opinion* shows the items with a confirmed
  label that someone else set and the user has not judged, without their label: the class
  chosen is stored as a second opinion (`LabelReview`), the label stays as it is. Nobody gives
  a second opinion on their own labels.
- **Agreement.** The dialog shows how many labels have a second opinion, the share that agree
  and Cohen's κ, per pair of people (who labeled, who judged) and in all, and lists where they
  disagree; an editor settles that by labeling the item again.
- **Privacy.** Assignments and second opinions are part of the account's export
  (`label_reviews.json`) and go with the account. See the privacy policy, section on labeling.

### A pretrained model for photo groups (phase E)

Small pixels make good groups for simple images (shapes, cells), less so for photos. A server
can add **DINOv2 ViT-S/14** (Meta AI, Apache License 2.0, 21 million parameters): its class
token, 384 numbers per image, describes what a photo shows, so similar photos get similar
vectors. Groups, the search for wrong labels and spreading labels then compare images by it
(*Compare by: Pretrained model (photos)* in the groups panel; without a training chosen it is
the default), and the groups say so (*Similar by a pretrained model for photos*). Own
trainings and the pixels stay as they were, and are used wherever the model is not set up.

- **Setup (operator).** `manage.py fetch_embedding_model` downloads the official checkpoint
  (`BRICKDNN_EMBEDDING_MODEL_URL`, by default
  `https://dl.fbaipublicfiles.com/dinov2/dinov2_vits14/dinov2_vits14_pretrain.pth`, about
  85 MB) into `BRICKDNN_DATA_DIR/models/` and keeps it only if its SHA-256 is
  `BRICKDNN_EMBEDDING_MODEL_SHA256`; without a pinned checksum it prints the one it found and
  keeps nothing. The model is used only while the file matches the pinned checksum. It is not
  in the Docker images and CI never downloads it; the tests use random weights.
- **Cost.** It runs in the label job's process at the lowest priority of the queue, on the CPU
  with at most two threads, 16 images of 224 × 224 at a time: about 300 MB of memory with the
  weights, well within the worker's 1.8 GB. Each image's vector is computed once and kept with
  the label set (`embeddings.npz`, 1.5 KB per image; deleted with the set). The CPU time
  counts like the other label jobs.
- **Architecture.** Plain PyTorch in `embedding_model.py` (no new library), reading the
  checkpoint's state dict as published; the third-party notice is in `NOTICE`.

## Masks (phase D)

A label set of kind `segmentation` holds images and one mask per image: a palette PNG with a
class id per pixel (the classes' ids, below 32) and 255 where nothing is labeled, the format
`segmentation.py` reads; the training ignores pixels of 255, so a few strokes per class are
already a mask to train on.

### Masks in and out (L13)

- **Import** (the same dialog as labels, *as suggestions* or *confirmed*): a **COCO** file
  (instances with polygons; RLE masks are counted and skipped), or a **Label Studio** export
  with `polygonlabels` (points in percent) or `brushlabels` (Label Studio's bit-packed RLE).
  Images are matched by their path, or by their file name after a folder or Label Studio's
  upload prefix. Classes that are new to the set are added (by the owner). Later shapes paint
  over earlier ones; what no shape covers stays open. Suggested masks never replace confirmed
  ones. A brush always has the size of the image in the set (whatever the file says) and at
  most 1,000,000 runs; a polygon at most 10,000 points, a file 500,000 points and the masks of
  4 gigapixels of images; a file with more is refused before anything is written.
- **Merging two classes** rewrites the masks for at most two minutes per request; with more
  masks the class stays and the answer says to merge again, which goes on where it stopped.
- **Export → Label Studio (JSON)**: every image as a task, each class of a mask as a brush
  (confirmed masks as annotations, suggestions as predictions); at most 32 MB of brushes per
  file, otherwise the ZIP below.
- **Export → Images and masks (ZIP)**: `images/`, `masks/` and `classes.txt` of the images
  with a confirmed mask, numbered (`files.csv` lists which image is which): the folder layout
  of a segmentation dataset, for other tools or to train elsewhere.

Masks count as the account's storage like the images, and are checked against it before they
are written. The classes panel counts, per class, the masks that hold it.

### The mask editor (L12)

For a label set of masks the single view is the editor: the image with its mask over it
(opacity adjustable), the classes as colours to paint with (keys 1–9), and the tools
**Brush** (B; size with `[` and `]`), **Eraser** (E: back to open), **Fill** (F: the connected
area of one value) and **Polygon** (P: click the corners, double-click or Enter closes it,
Escape drops it), **Undo** (Ctrl+Z, 30 steps) and **Save mask** (Ctrl+S). Pixels nobody
painted stay open (255), so a few strokes per class are already a mask to train on. No zoom
and no layers, on purpose (concept 5.5). The masks are sent as class ids, one byte per pixel
(`GET`/`PUT sets/<id>/mask/`), and stored as palette PNGs; a saved mask is confirmed.

- **Click to mask (phase E).** The tool **Click** (K) marks a whole object with a few clicks:
  a click inside it, Shift-click or a right click outside where too much was taken; every
  click recomputes the region, which is painted with the chosen class (one undo step per
  object; Enter starts the next). The server finds the region with a watershed from the clicks
  on the colour gradient of the image (SciPy's `watershed_ift`, the image border counting as
  outside; `POST sets/<id>/click-mask/`), on the image made at most 1,024 pixels a side, in
  well under a second and without any model; the region comes back at that size and the editor
  scales it to the mask.

  **Decision.** No larger worker is coming, so no segmentation model: SAM 2 "tiny" (39 million
  parameters) needs too much memory and CPU time next to a training, and smaller interactive
  models are not clearly good enough to justify their weights. GrabCut would need OpenCV,
  which is not installed; a watershed from markers is classic interactive segmentation, comes
  with SciPy (already a dependency) and works well on objects with visible edges. Low-contrast
  edges need a few more clicks, or the brush.
- **Suggestions from a U-Net.** *Get suggestions* with a finished segmentation training of the
  user: its class map, scaled to each image, becomes a suggested mask (classes by name, the
  others stay open); *Accept the suggested mask* confirms it, or paint over it and save.
  *Previous*, *Skip* and *Next* ask first when the mask has strokes that are not saved.
- **Training.** *Train with this data* makes a segmentation dataset of the confirmed masks
  (`images/`, `masks/`, `classes.txt`; files are linked, not copied, where the file system
  allows): at least two masks, at most 32 classes. Unchanged masks give the dataset made
  before.
- **Phones** show the image with its mask and accept suggestions; painting needs a larger
  screen.
- **Keyboard.** Choosing tools, classes, sizes, undo and save work by keyboard, and suggested
  and imported masks can be accepted by keyboard; painting itself needs a pointer (mouse, pen
  or touch).

## Storage, plans and privacy

Images, their thumbnails and masks count as the account's storage, like datasets; the labels
in the database do not. A training dataset made from labeled images is a list of images and
classes over the same files: the images are not copied.

Labeling by hand is free on all plans. Suggestions cost compute like predictions, and a plan
limits how many items one suggestion run may predict (`label_suggest_items`).

**Retention.** Label sets follow `BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS` like other uploads.
"Used" means opened, labeled, exported, read by the preparation step *Apply labels* or read
for suggestions. Labels are manual work: with [e-mail set up](email.md), a label set with at
least 100 confirmed labels is only deleted once its owner was warned 14 days before (the
e-mail links to the set, where the labels can be downloaded as CSV); if the e-mail cannot be
sent, it is kept. A label set that a training dataset still uses is kept as long as that
dataset. The examples account of the guest demo is never purged.

**Deleting.** A label set can be deleted with its images, thumbnails, masks and labels, but not
while a training dataset uses its images, and a data preparation cannot be deleted while its
rows are labeled. Deleting the account deletes all of its label sets. Who set a label is kept
(`updated_by`); it goes when that account is deleted.

**Export of the account.** `label_sets.json` lists every label set with its classes, notes and
every label (value, state, source, confidence, training, who set it and when); the images and
masks are in `files/label_sets/<id>/` within `BRICKDNN_EXPORT_MAX_FILES_MB`.

## API

All under `/api/labeling/` (login required; API tokens may read and propose labels, never
confirm them). Shapes: `frontend/src/api/types.ts`, section "Labeling".

| Method | Path | Description |
|---|---|---|
| GET | `sets/` | Your label sets (`?prep=` filters by preparation) |
| POST | `sets/` | Label the rows of a table: `{prep_id, name?, key_column?, target?, task?}`. Without `target` the preparation's target is labeled; a new name makes a new target column, which becomes the preparation's target |
| GET / PATCH / DELETE | `sets/<id>/` | One set with counts per state and class / change `name`, `guidelines`, `classes` (`{name, color?, renamed_from?}`), `merge` (`{from, into}`) / delete it |
| GET | `sets/<id>/items/` | A page of items with their labels: `?state=all\|open\|given\|suggested\|confirmed\|skipped&order=name\|uncertain\|confidence&class=&cursor=&limit=` (at most 200); table rows come with their cells |
| POST | `sets/` (multipart) | Images to label: `file` (a ZIP file or one image), `name`, `kind` (`images` or `segmentation`); or JSON `{dataset_id, name?}` to open a dataset of class folders |
| POST | `sets/<id>/files/` | More images: one or more `file` (ZIP files or images) |
| POST | `sets/<id>/export/` | The training dataset of the labeled images (`reused` when nothing changed) |
| GET | `sets/<id>/download/?format=csv\|folders\|label-studio\|masks` | The labels as CSV, or the confirmed images in class folders (ZIP) |
| POST | `sets/<id>/import/` | A CSV file of labels, a Label Studio export, or for masks a COCO or Label Studio file (multipart `file`, `state` `suggested` or `confirmed`): counts of what was imported and skipped |
| POST | `sets/` `{practice: true}` | The practice set (300 shapes; at most two per account) |
| GET / POST | `sets/<id>/suggest/` | Owner only. GET: the trainings that can suggest, the estimate (items, plan limit, CPU minutes) and the latest jobs; POST `{run_id, limit?}`: queue suggestions (202 with the job) |
| POST | `sets/<id>/jobs/` | `{kind: "groups" | "errors" | "semi", count?, run_id?, method?, embedding?}` (`embedding`: `auto`, `pixels` or `pretrained`): queue work of phase C (202 with the job) |
| GET / PUT | `sets/<id>/rules/` | Tables: the rules and what they would do; PUT `{rules, apply?}` checks and keeps them, with `apply` also writes their suggestions |
| GET | `sets/<id>/insights/` | What the newest groups and search for wrong labels found: `{groups: {job, embedding, summary: [{group, size, confirmed, majority, majority_share}]}, errors: {checked, flagged: [{item, label, model, probability, own}], conflicts, count}}` |
| GET | `sets/<id>/items/?group=<n>` | The items of one group (also `order=diversity`: the groups in turn; `flagged=1`: what the search for wrong labels found) |
| POST | `sets/<id>/share/` | `{project_id, shared}`: show the set to a project's members (owner) |
| GET | `sets/<id>/team/` | Who labels, items given and done, open items given to nobody, the agreement |
| POST | `sets/<id>/assign/` | `{username, count}` or `{username, items}`; `{username: null, items}` takes them back (owner) |
| POST | `sets/<id>/review/` | `{item, value}`: a second opinion on a confirmed label of someone else (editors; people only) |
| GET | `sets/<id>/items/?assigned=me` | Only the items given to me; `review=pending`: those waiting for my second opinion |
| POST | `sets/<id>/click-mask/` | `{item, points: [{x, y, positive}]}`: the region a few clicks mean, `{width, height, data}` (one byte per pixel, 1 inside) at most 1,024 pixels a side; nothing is saved |
| GET / PUT | `sets/<id>/mask/` | Masks: GET `?item=` the mask as `{width, height, data}` (class ids, one byte per pixel, base64; `data` null without one); PUT `{item, width, height, data}` saves it as confirmed (people only) |
| GET | `jobs/<id>/` | A job of the user's label sets: `queued`, `running`, `completed` (with `result`) or `failed` (with `message`) |
| POST | `sets/<id>/accept/` | `{min_confidence, value?, dry_run?}`: confirm the suggestions from a confidence on (people only) |
| GET | `sets/?run=<id>` | The label sets a training learned from |
| GET | `sets/<id>/file/?item=&size=&sig=` | An image, thumbnail or mask behind a signed link (no login; the listing hands them out) |
| PUT | `sets/<id>/labels/` | `{labels: [{item, action, value?}]}`, up to 500: `set` (confirmed), `confirm` (accept the suggestion), `skip`, `clear`, `restore` (undo: `{label}` as it was). Answers with the new counts. People only |

Errors are `{"detail"}` with 400 (invalid), 403 (your role does not allow it), 404 (not yours or
gone) or 409 (in use), in the language of the request (`Accept-Language`: English or German).
Uploads of images and imports go through nginx with 512 MB and 52 MB (`frontend/nginx.conf`):
raise those together with `BRICKDNN_MAX_UPLOAD_MB`.
