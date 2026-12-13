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

The step reads labels of the preparation's owner only. Its label set's version is part of the
export's fingerprint: new labels make a new dataset, unchanged ones reuse the last.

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
| PUT | `sets/<id>/labels/` | `{labels: [{item, action, value?}]}`, up to 500: `set` (confirmed), `confirm` (accept the suggestion), `skip`, `clear`, `restore` (undo: `{label}` as it was). Answers with the new counts. People only |

Errors are `{"detail"}` with 400 (invalid), 404 (not yours or gone) or 409 (in use).
