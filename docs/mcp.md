# MCP server, OAuth and API tokens

Brick DNN has a built-in [MCP](https://modelcontextprotocol.io) server, so AI assistants such
as Claude can build networks (and classical models: Gaussian processes, SVMs, gradient
boosting), check them,
generate PyTorch or scikit-learn code, save them in your account, prepare data files for
training (the Data tab), train them on your server, predict with the trained networks and hand
you their weights. The
server is at `https://<your domain>/api/mcp/`
(Streamable HTTP). Assistants sign in with **OAuth**, like "Sign in with …" on other sites;
scripts and clients without OAuth use personal **API tokens**.

## For people who want to use it

[brickdnn.com/agents/](https://brickdnn.com/agents/) ([German](https://brickdnn.com/de/agents/))
is the short version of this page for users of brickdnn.com: what an agent does with Brick DNN
from network to export, the guard rails (approvals, budgets, read-only access, the activity
log), the connection steps for Claude and Claude Code with the server's address, three
example requests and what the plans allow. It is made with the other static pages
(`frontend/landing/content/agents.<lang>.ts`); keep it in step with the tools and defaults
described here.

## Connect with OAuth (Claude app, Claude Code and other MCP clients)

Claude (web, desktop, mobile): *Settings → Connectors → Add custom connector*, and paste
`https://<your domain>/api/mcp/`. Claude Code:

```bash
claude mcp add --transport http brick-dnn https://example.com/api/mcp/
```

then `/mcp` in Claude Code to sign in. The client opens Brick DNN in the browser: log in if
needed, check which app asks and where you will be sent back, choose whether it may also
change things (save and delete networks, upload datasets, start, stop and delete trainings)
or only look, and allow it.

Connected apps are listed in the settings under **API & agents** (`/settings/agents`, in the
account menu), where you can disconnect them at any time; their access ends immediately.

How it works (OAuth 2.1 as in the MCP authorization spec):

- Without a valid token, `/api/mcp/` answers `401` with
  `WWW-Authenticate: Bearer resource_metadata="…/.well-known/oauth-protected-resource/api/mcp/"`
  (RFC 9728). That document names this site as authorization server; its metadata is at
  `/.well-known/oauth-authorization-server` (RFC 8414).
- Apps register themselves at `/api/oauth/register/` (dynamic client registration,
  RFC 7591). Redirect URIs must use HTTPS, or HTTP on `localhost`.
- `/oauth/authorize` is a page of the web app: the consent screen. Authorization codes need
  PKCE (S256) and are valid for 5 minutes, once.
- `/api/oauth/token/` issues access tokens (1 hour, only valid for the MCP server) and refresh
  tokens (rotated on every use, valid for 60 days after the last refresh). Apps can revoke
  their tokens at `/api/oauth/revoke/`.
- Scopes: `read` and `write` (write includes read). Without a scope, an app asks for both;
  the user can still allow read-only access.
- The issuer and all URLs are taken from the request (Host header and `X-Forwarded-Proto`
  behind a proxy). Set `BRICKDNN_PUBLIC_URL` (e.g. `https://brickdnn.com`) if that does not
  give the public address. With the bundled nginx, `/.well-known/oauth-*` is passed to Django.

## Connect with an API token

Log in, open the account menu → **API & agents** (`/settings/agents`) and create a token:

- **Full access** can also save and delete networks, upload and delete datasets, import and
  prepare data and start, stop or delete trainings. **Read only** can look at everything
  (layers, examples, your networks, data and training runs), analyse networks, generate code,
  predict with trained networks and download their weights, but change nothing.
  **Only log training runs** may do nothing but log trainings that run on your own machine
  into Brick DNN ([experiments.md](experiments.md#runs-that-ran-elsewhere)): not for MCP.
- Full access works on every plan, the free one included: a token or app may do what the
  account may do in the web app, within the same limits of the plan (compute per month, the
  most per training, storage, trials per search, …), approvals and budgets. A server can make
  agents read-only on some plans with the plan feature `agent_write`
  ([billing.md](billing.md#what-plans-gate)); brickdnn.com does not.
- Choose an expiry (7, 30, 90 days, 1 year or never). You can revoke a token at any time;
  apps using it stop working immediately.
- The token (`bdnn_…`) is shown **once**. Treat it like a password.

Only a login on the website can create, list or revoke tokens, not a token itself. Send the
token as `Authorization: Bearer <token>`.

Claude Code:

```bash
claude mcp add --transport http brick-dnn https://example.com/api/mcp/ \
  --header "Authorization: Bearer bdnn_..."
```

Other clients that support remote MCP servers with headers:

```json
{
  "mcpServers": {
    "brick-dnn": {
      "type": "http",
      "url": "https://example.com/api/mcp/",
      "headers": { "Authorization": "Bearer bdnn_..." }
    }
  }
}
```

Locally the URL is `http://localhost:8000/api/mcp/` (`make backend`) or
`http://localhost:8080/api/mcp/` (Docker Compose).

## Tools

| Tool                    | Access | Destructive | What it does                                                    |
| ----------------------- | ------ | ----------- | --------------------------------------------------------------- |
| `get_guide`             | read   |             | How the tools for a topic work together (`networks`, `classical_models`, `hybrid_networks`, `segmentation`, `text`, `tables`, `ensembles`, `limits_and_approvals`, `hugging_face`); the instructions of the server only say what there is, because every step of a conversation carries them |
| `list_layer_types`      | read   |             | All layer types with one line per parameter (`types`: full specs), kernel bricks and classical models |
| `list_examples`         | read   |             | Example networks: names and descriptions (`id`: one with its graph) |
| `analyze_network`       | read   |             | Validate a graph, infer shapes and parameter counts, explain errors |
| `generate_pytorch_code` | read   |             | PyTorch script for a valid graph (scikit-learn for a classical model) |
| `list_projects`         | read   |             | Your saved networks and the ones shared with you                |
| `get_project`           | read   |             | One saved network with its graph                                |
| `save_project`          | full   | yes         | Create a network or update one (owner, editors)                 |
| `delete_project`        | full   | yes         | Delete a network (owner only)                                   |
| `get_training_options`  | read   |             | Whether training is available, the training queue (worker online, slots, running, waiting), datasets (summaries), default settings, losses per task, search, upload limit |
| `get_dataset`           | read   |             | One dataset: rows, task, classes and its columns, a page at a time |
| `upload_dataset`        | full   |             | Store a small CSV file (sent as text) as a training dataset, ready to train |
| `create_upload_link`    | full   |             | One-time link to upload a local file with curl (data source or training dataset) |
| `delete_dataset`        | full   | yes         | Delete one of your own datasets                                 |
| `get_approval`          | read   |             | The state of a request that waits for the user's approval, and its result ([Approvals](#approvals)) |
| `list_approvals`        | read   |             | The approval requests of this token or app                      |
| `list_data_sources`     | read   |             | Your imported data files, and what `import_data` accepts        |
| `get_data_source`       | read   |             | One imported file: columns with types, import report, first rows |
| `import_data`           | full   |             | Import a file (CSV/JSON text, base64 for Excel/Parquet …, a public link, or a file of a dataset on the Hugging Face Hub: `hf://datasets/<owner>/<name>/<path>`) |
| `delete_data_source`    | full   | yes         | Delete an imported file (owner; not while a preparation uses it) |
| `list_data_preps`       | read   |             | Your data preparations and the ones shared with you             |
| `get_data_prep`         | read   |             | One preparation: source, settings, steps, exported datasets     |
| `list_prep_steps`       | read   |             | The step catalogue with one line per parameter (`type`: help texts) |
| `preview_data_prep`     | read   |             | Run a preparation (also unsaved changes): step reports, profiles, sample rows, readiness with fixes |
| `get_data_prep_script`  | read   |             | The pandas script (or the recipe, or prepared rows as CSV)      |
| `create_data_prep`      | full   |             | Start a preparation: target, task, split, first steps            |
| `update_data_prep`      | full   | yes         | Change steps (replace, add, edit, move, remove) and settings (owner, editors) |
| `apply_readiness_fix`   | full   |             | Add the step that fixes a readiness issue (`fix_id`, or `all`)  |
| `export_training_dataset` | full |             | Turn a ready preparation into a training dataset (owner, editors); unchanged since the last one: that one (`reused`, `force` for a new one) |
| `delete_data_prep`      | full   | yes         | Delete a preparation (owner only)                               |
| `check_training`        | read   |             | Does a network fit a dataset (optionally with the settings)? With `fixes` for the Input and last layer, the estimated CPU time, whether the budgets allow it and how long the run would wait in the queue |
| `get_usage`             | read   |             | This month's usage, the plan and its limits, what is left (also of your token's or app's budget), when it resets |
| `train_table`           | full   |             | A whole project on a local table in one call: returns one shell command that uploads, cleans, trains, tunes, compares and writes `predictions.csv` and `validation.csv`, or applies a finished model to another file ([One call for a table](#one-call-for-a-table)) |
| `start_training`        | full   |             | Train in the background (on a server with a training queue the run is `queued` first) |
| `list_training_runs`    | read   |             | Your training runs, one line each with status and metrics, for regressions RMSE and R², queued ones with their position (`limit`, `status`, `project_id`); runs logged from elsewhere say `ran_elsewhere` |
| `get_training_run`      | read   |             | One run as a summary (`include`: history, graph, plan, log, trials, preprocessing); a run logged from elsewhere adds `ran_elsewhere` and `reported` (the numbers its script sent) |
| `stop_training`         | full   |             | Stop a run after the current batch, or cancel a queued one (starter, project editors) |
| `delete_training_run`   | full   | yes         | Delete a run with its weights (starter, project owner)          |
| `get_weights_download`  | read   |             | Short-lived download link for the trained weights, with model code and preprocessing (`include_code: false` leaves out the code) |
| `publish_to_huggingface` | full  |             | Publish a finished run as a model repository on the Hugging Face Hub, with the user's access token for this call only ([huggingface.md](huggingface.md#mcp)) |
| `predict`               | read   |             | Run a trained network on up to 64 samples, or on image files (base64) |
| `set_decision_threshold` | full  |             | Binary classification: the threshold `predict` uses (0–1; who started the run) |
| `create_ensemble`       | full   |             | Combine 2–10 finished runs of one dataset into an ensemble: weighted average or stacking ([Ensembles](#ensembles)) |
| `explain_prediction`    | read   |             | Explain a trained model: saliency/Grad-CAM/occlusion, Shapley values, permutation importance, decision boundary |
| `get_layer_activations` | read   |             | The output of every brick of a trained network for one sample (shape, statistics, values) |

Read-only tokens and apps allowed read-only access only see the read tools. Networks use the [graph format](graph-format.md).

**Compact answers.** Tool results go into the assistant's context, so they are summaries by
default, and every capped list says how long it is and how to see more:

- `get_training_options` lists each dataset with what it takes to choose one (rows, features,
  target, task, number of classes, size, `reference`), no column lists; `get_dataset {id,
  columns_limit?, columns_offset?}` pages through the columns (50 at a time) and shows the
  class names (at most 50).
- `get_training_run` is a summary: status, settings, epochs done, the best epoch, final and
  test metrics, rows per split, tuning (method, the objective `metric` and its `direction`,
  `cv_folds`, trials done and the best trial with its `score`), the classical fit (with
  `at_bounds`: the kernel hyperparameters that ended at a bound, as messages), `evaluation`
  (completed classification and regression runs: the overall metrics of the kept weights on
  the validation and test rows with 4 significant digits, or on the training rows as
  `training_optimistic` for a run that held nothing out; up to 10 classes also the confusion
  matrix and precision/recall/F1/support per class, with more classes the 5 most confused
  pairs and the 5 classes with the lowest F1; two classes also `roc_auc` and `pr_auc` per
  split and `binary`: the suggested thresholds and the precision, recall, F1, false-positive
  rate and counts at the run's `decision_threshold`, not the curves; regressions without the
  sample of points), and the end of the log of a failed run. `include: ["history", "graph", "plan", "log", "trials",
  "preprocessing"]` adds those parts; `history` has at most 50 evenly spaced epochs plus the
  best and the last, `log` the last `log_lines` lines (default 20, at most 200).
  `list_training_runs {limit?, status?, project_id?}` shows the newest 20 runs, one line each,
  with the total.
- `list_layer_types` gives one line per parameter (`types` gives the full specs with help
  texts), `list_examples` names and descriptions (`id` gives one example with its graph),
  `check_training` at most 50 class names.
- Data tools show wide tables in pages: 50 columns (`columns_offset` for more), profiles and
  sample rows of 20 of them (`columns` chooses which), and readiness issues name at most 10
  columns ("… and 812 more").

A dataset with 800 columns took 17 KB in `get_training_options` before and 3.4 KB now (most of
it the training settings); a run with 200 epochs took 71 KB in `get_training_run` and now
takes 1 KB. The REST API and the web app keep their full answers.

**Segmentation.** Networks that give every pixel a class
([training.md](training.md#image-segmentation)) use the same tools. The instructions explain
what such a network and dataset look like; `get_training_options` lists the generated datasets
`shapes` and `cells` (`task` `segmentation`, nothing to upload) and the limits under
`segmentation`;
`create_upload_link {purpose: "training_dataset", filename: "scans.zip", kind:
"segmentation"}` takes a ZIP file with the folders `images` and `masks`; `get_dataset` shows
how the masks are read and the share of the pixels of every class; `check_training` explains
what does not fit (an output smaller than the Input, too few output channels, a batch that
needs too much memory, with the batch size that fits) and suggests `fixes` for the Input and
the output channels of the last convolution; `get_training_run` reports `val_fg_iou` and
`val_fg_dice` (without the background: the results to report), `val_iou`, `val_dice`,
`val_pixel_accuracy` (and the test values) in `metrics` and the IoU per class by
name in `segmentation`; `predict {run_id, image}` returns the class map. The example graph is
`list_examples {id: "unet"}`: it fits `shapes` (4 classes) as it is; for `cells` (3 classes:
background, cell, nucleus) `check_training` warns that the last layer has a channel too many
and its fix sets it to 3 output channels.

**Images of one patient or video** stay in one part of the split when their names start with the
group and two underscores (`patient01__frame001.png`; config `split_by`,
[training.md](training.md#images-that-belong-together)); `check_training` says so and warns when
neighbouring images look alike without such names. `select_by` in the config chooses what
decides which epoch is the best (`get_training_options` lists the values per task), e.g. `iou`
for a segmentation.

```text
check_training {graph: <unet>, dataset: {"kind": "builtin", "id": "shapes"}, config: {batch_size: 8}} → ok
start_training {…, config: {epochs: 10, batch_size: 8}} · get_training_run {id} → val_iou 0.77, test_iou 0.81
predict {run_id, image: "<base64 of a PNG file>"} → classes with shares, mask_png
check_training {graph: <unet>, dataset: {"kind": "builtin", "id": "cells"}} → ok, a warning, fixes [{node: "mask", params: {out_channels: 3}}]
```

**Text classification.** Networks of token ids (Input data type `long`, an Embedding,
e.g. the examples `transformer_classifier` and `lstm_sentiment`) train on the generated
datasets `sentiment`, `lookup` and `topics` ([training.md](training.md#text-classification)).
`get_training_options` lists them with `input_kind` `tokens`, `vocab_size` and
`sequence_length`; `check_training` explains a wrong Input length, a too small (or too
large) Embedding and the number of outputs, and its `fixes` set them; `predict` takes
texts as strings (or token ids) and answers with the `tokens` the network read.
`generate_pytorch_code` embeds the generator of the dataset the network fits (`dataset`
chooses one).

```text
check_training {graph: <transformer_classifier>, dataset: {"kind": "builtin", "id": "lookup"}} → errors, fixes [Input shape 64 → 10, Vocabulary size of the Embedding 10000 → 289, Outputs of the last layer 4 → 10]
predict {run_id, inputs: ["c7 x2 m4 f9 a1 q5 z0 k3 ? x"]} → class "2", tokens
```

**Classical models.** The same tools work for Gaussian processes, support vector machines and
gradient boosting (scikit-learn's, XGBoost, LightGBM and CatBoost)
([graph-format.md](graph-format.md#classical-models)): the instructions and
`list_layer_types` explain the kernel bricks (`RBF`, `WhiteKernel`, … combined with
`KernelSum` and `KernelProduct`) and the models; `analyze_network` reports the kernel
expression; `generate_pytorch_code` returns a scikit-learn script; `get_training_options`
says under `classical` whether they can be trained, on how many rows at most and which of
XGBoost, LightGBM and CatBoost are installed (`libraries`);
`start_training` fits them once (only `val_split`, `test_split`, `max_samples` and `seed`
apply; without validation rows the fit is measured on the test rows, or on its training rows);
`get_training_run` shows the fitted kernel, the support vectors or the boosting iterations in
`state.classical` (see [training.md](training.md#classical-models)).

**Hyperparameter search.** `tuning` of `check_training` and `start_training` turns a training
into a search ([training.md](training.md#hyperparameter-search)). A neural network searches
its training settings, a classical model the parameters of its brick; both take a `metric`
that ranks the trials (`loss` by default; `accuracy`, `balanced_accuracy`, `macro_f1`,
`roc_auc` and `pr_auc` for classification, the AUCs with two classes only; `rmse`, `mae` and
`r2` for regression), and a classical model `cv_folds` (2–10) to compare its trials by
cross-validation on the training rows (always, with 5 folds, without validation rows).
`get_training_options` lists the metrics in one line under `tuning.metrics` and, under
`classical.tuning`, what each model can tune (`models`: its parameters, those searched by
default marked with `*`; `params`: one line per parameter with its kind, scale and an
example). For example:

```text
check_training {graph, dataset, tuning: {trials: 20, metric: "pr_auc", cv_folds: 5,
  space: {learning_rate: {min: 0.01, max: 0.3}, class_weight: ["none", "balanced"]}}}
  → ok, estimate (20 trials × 5 folds + the final fit)
start_training {…same…} · get_training_run {id, include: ["trials"]}
  → tuning {metric: "pr_auc", direction: "maximize", cv_folds: 5, best_trial: {score, params}}
```

**Again with other settings.** `start_training` and `check_training` do not need the graph a second
time, which saves the assistant's tokens:

- `like_run`: the id of a run. Its network, dataset, `config` and `tuning` are taken; what the call
  gives replaces them, the `config` key by key (`null`: the default; `tuning: null`: no search).
  Name and project are those of the run, the project only if the user may edit it. It works for
  the trainings the user can see, not for ensembles and runs that ran elsewhere.
- `project_id` without `graph`: the saved network is trained as it is now.

Both are looked up before anything else: an [approval](#approvals) shows and stores the network,
data and settings that will run, and later changes to the network do not change it.

```text
start_training {like_run: "<id>", config: {epochs: 40, lr_schedule: "cosine", augment: ["flip_horizontal", "rotate"]}}
start_training {project_id: 7, dataset: {"kind": "upload", "id": 12}, config: {epochs: 20}}
```

**Schedules and changed images.** `lr_schedule` in the config lowers the learning rate during a
training, and `augment` changes the training images at random (masks move with them); see
[training.md](training.md#learning-rate-schedule). `get_training_options` lists the values.

**Losses.** The `config` of `check_training` and `start_training` takes `loss` (`auto` by
default) and its settings `class_weights`, `focal_gamma`, `label_smoothing` and
`huber_delta` ([training.md](training.md#losses)). `get_training_options` lists them
compactly under `losses`: one line per task with its losses (the default marked with `*`)
and one with the settings and their limits; `config_defaults` leaves those settings out.
A loss of another task is an error of `check_training` (`ok: false`, with the losses that are
possible). A network's search may try `loss` (a list) and the settings of the losses, a
hybrid network's in `neural_space`; a network's search over several losses needs a `metric`
other than `loss`. `get_training_run` shows `loss`: the loss the network trains with and the
settings it uses, with the class weights it computed for `"balanced"` (before the run
reports it, from its `config`, whose other loss settings are left out). The losses in the
history and the trials are that loss. `generate_pytorch_code` takes `loss` and its settings
for the training loop of the script (a CSV file, or for a segmentation a folder of images and
masks); for other networks its docstring says that there is no training loop.

**Logging from the script.** Every training in a script of `generate_pytorch_code` (the CSV
loop, images with masks, a built-in text dataset, a classical fit, both phases of a hybrid network) logs to this
Brick DNN as a run that ran elsewhere, but only with `BRICKDNN_TOKEN` set where it runs
([experiments.md](experiments.md#runs-that-ran-elsewhere)); `log_to_brickdnn: false` leaves
the client out, `tracking_project` names the saved network the runs belong to.

An unknown parameter, a bad range, a grid of more than 100 combinations or a metric the data
does not have are tool errors (`check_training`: `ok: false` for the metric) with a message
that names the problem and what is possible. The activity log summarises a started search
as "…, hyperparameter search with 20 trials by PR AUC".

**Ensembles of classical models.** `VotingClassifier`, `VotingRegressor`,
`StackingClassifier` and `StackingRegressor` combine two or more classical models of the
same task: connect the Input to every model and every model to the ensemble (those edges
carry an `estimator`, see [graph-format.md](graph-format.md#ensembles)). `list_layer_types`
describes them (`output_kind` `estimator`), `list_examples` has `voting_ensemble_classifier`
(gradient boosting, SVC and a Gaussian process with soft voting) and
`stacking_ensemble_regression`, `analyze_network` lists the models in `classical.members`
(in the order of the edges, which is that of `weights`) and explains what is wrong, e.g.
*"Voting classifier combines classifiers, but Support vector regression is a regression
model."* `get_training_run` shows every model's own metrics in `state.classical.members`.

```text
list_examples {id: "voting_ensemble_classifier"} → graph · analyze_network {graph} → valid, classical.members
start_training {graph, dataset, config: {test_split: 0.2}} · get_training_run {id} → val_accuracy, members with their own accuracy
```

**Hybrid networks.** Neural layers before a classical model learn its features (see
[graph-format.md](graph-format.md#hybrid-networks)): `analyze_network` reports `family`
`hybrid` and `hybrid` (`boundary`, `features`, `neural_params`) and explains a boundary that
is not flat (*"… needs a flat feature vector, but Conv2d outputs (32, 8, 8). Add Flatten (or
a Linear layer) before …"*). `list_examples` has `hybrid_mlp_gradient_boosting` for tables.
`check_training` and `start_training` take the settings of a network for the features,
`config.feature_training` (`pretrain` or `frozen`) and a `tuning` of the classical model's
parameters (`space`) and/or of the training settings of the neural layers (`neural_space`,
like a network's `space`: every trial learns the features again and is ranked by the
classical model on the validation rows, so `cv_folds` is refused with it); the estimate adds
both phases (per trial for `neural_space`). The trials name the neural settings
`neural.learning_rate` and so on. `get_training_run` shows the curves of the
features in `history` and the classical model in `classical` (with `hybrid` and
`validation`); its `metrics` are those of the classical model. `predict` (also raw rows),
`get_weights_download` (a ZIP file), `create_ensemble` and `explain_prediction` (permutation
importance, Shapley values, activations of the neural layers) work as for other runs.

```text
list_examples {id: "hybrid_mlp_gradient_boosting"} → graph · analyze_network {graph} → family hybrid
start_training {graph, dataset, config: {epochs: 20}} · get_training_run {id} → history (features), classical.validation
start_training {graph, dataset, tuning: {trials: 6, neural_space: {learning_rate: {min: 0.0001, max: 0.01}}, space: {max_leaf_nodes: [15, 63]}}} → trials with neural.learning_rate
```
Everything happens as the token's owner: an assistant sees and changes only that user's
networks, datasets and runs and the ones shared with them, with the same roles, limits and
validation as the web app (see "Sharing" in [api.md](api.md#saved-networks-login-required)).
Destructive tools are marked as such for the client (`destructiveHint`), so it can ask you
before it uses them.

### One call for a table

An assistant reads the whole conversation again with every step, so many small calls with long
answers cost far more tokens than the code they save. `train_table` does a project on a table
(CSV or Excel for training, CSV for the rows to predict) with one call and one shell command.
Only the names of the files go through the conversation, never their rows.

```json
{
  "target": "Churn", "train_file": "train.csv", "predict_file": "test.csv",
  "ignore": ["customerID"], "features": {"per_month": "TotalCharges / tenure"},
  "neural_networks": 2, "boosting_models": 4, "tune_trials": 10, "ensemble": true,
  "threshold": "best_f1", "keep_columns": ["customerID"],
  "probability_column": "probability", "prediction_column": "churn"
}
```

The answer has one `command`. It uploads the files with a one-time link, waits without printing
anything, writes `predictions.csv` and a finished `report.md` and prints the report and the first
predictions. The report says which cells were empty and what was cleaned, all models with settings
and metrics on the same validation rows, the choice and why, the threshold, the most important
columns, and what was left out and why. One paragraph says it in plain numbers: how many are found,
how many alarms are false, what "always No" would reach, or how far off a typical prediction is.
The validation rows are few and chose the model, which makes their metrics a little too good. So
the best boosting model is trained five more times with its settings fixed, each time without a
fifth of the training rows (**cross-check**): the safer figure to state. A slow model gets three
folds instead of five, so the check takes about 2.5 CPU minutes at most. It is left out for even
slower models, when a neural network is the best single model, and with 5,000 or more validation
rows.

Most projects do not end there: the user asks what the errors cost, where the model is wrong, how
far off it can be, and comes back with new rows. Two things keep that cheap:

- **`validation.csv`** has the rows no model learned from, with every column of the file, the
  prediction (`predicted`) and, for two classes, the probability of the second one
  (`predicted_probability`). A short script answers the question; no split by hand, no further
  training. Every call with the same file and target has the same validation rows, so two models
  can be compared row by row. `folder` puts the files of an experiment next to those of the
  call before instead of replacing them.
- **`model`** applies a finished model: the report ends with the call for it, and the command
  writes `predictions_<file>.csv`. Nothing is trained, and settings and columns stay. Without `threshold` the one of the model holds.

```json
{"model": "5b0c0c5e-…", "predict_file": "new.csv", "keep_columns": ["customerID"]}
```

- **Preparation**: the fixes of the readiness check (numbers stored as text, missing values,
  categories, ids, constant columns; a number that is empty exactly where another one is 0
  becomes 0, not the median), then `features`
  ([formulas](data-preparation.md)), and for a number to predict in a table with latitude and
  longitude the step *Nearby rows*. 80 % of the rows train, 20 % validate.
- **Models**: up to 6 neural networks and 12 boosting models (CatBoost, LightGBM, XGBoost,
  scikit-learn) from a fixed list, then a search around the best one (`tune_trials`) and an
  average of the best of each kind (`ensemble`). The best on the validation rows predicts.
- **Limits**: every training counts like one of `start_training`: budgets, rate limits, the
  training queue and [approvals](#approvals). A token that needs approval for every training
  asks once for the whole call; single trainings above the limit are left out, and the report
  says so.
- **The link** belongs to the token or app that asked, takes the files within 30 minutes and
  once. The report and the files with predictions stay for an hour (`BRICKDNN_PREDICT_FILE_KEEP_MINUTES`);
  a project that is never finished is deleted after 24 hours. The file to predict is deleted
  right after predicting. Only a hash of the key is stored. It ends with its token.
- Data, preparation, dataset and runs stay in the account, visible in the web app.

**Only tables?** Connect to `https://example.com/api/mcp/?tools=tables`. The server then lists
`train_table` and `get_approval` only. The names of all tools are part of every request of a
conversation (about 1,500 tokens each time), used or not.

```bash
claude mcp add --transport http brick-dnn "https://example.com/api/mcp/?tools=tables"
```

#### A section for your CLAUDE.md

The description of the tool already tells the assistant not to do work twice: no search through
the rows, no metrics computed again, no finished report rewritten. For a project that is mostly
about tables, you can also put it into the `CLAUDE.md` of the project (`AGENTS.md` for other
assistants), which is part of every conversation:

```md
## Models on tables

Use the Brick DNN tool `train_table` instead of writing training code.

- Everything in one call: models, tuning, ensemble, threshold, predictions. `head -2` is enough to know the columns; do not print rows or profiles.
- Run its command once. `report.md` and `predictions.csv` are finished: the report names every empty or unreadable value and what became of it, and there is one prediction per row, in the same order. Do not look through the rows, recompute or rewrite; add what the task also asks for with one edit.
- Questions about costs, errors, groups or ranges: a short script on `validation.csv` (held-out rows with their prediction), no split by hand and no new training.
- Another experiment is another call with other arguments and its own `folder`. The same model on a new file: `model`, as the last line of `report.md` says.
```

Keep it this short: every line is read again with every step. Written as a skill for Claude Code,
such guidance did not help in our tests, because the assistant never opened it.

### The training queue

On a server with a training worker ([training.md](training.md#the-training-queue)) a training
does not start at once: `start_training` returns the run as `queued`, and it trains when a
worker has a free slot, runs of plans with a higher priority first. The tools say where it
stands, in small answers:

- `get_training_options`: `queue` with `online` (false, with a `message`, when no worker is
  running: trainings then wait until one is back), `slots`, `running`, `waiting` and a
  `priority_hint` for the user's plan; `null` on a server that trains one run at a time and
  refuses a start while it is busy.
- `check_training`: `queue` with the `position` a run started now would get and
  `estimated_wait_seconds`, a rough estimate (null if it cannot be told).
- `start_training`, `list_training_runs` and `get_training_run`: a queued run has `queue`
  with `position`, `waiting` (how many wait in all) and `estimated_wait_minutes`;
  `get_training_run` adds `estimated_start_at` and a `note` (the wait is an estimate; the run
  waits for the account's running training; no worker is running).
- `stop_training` cancels a queued run (it ends as `stopped` and uses no compute);
  `delete_training_run` removes it. A run whose budget is gone when its turn comes ends as
  `failed` with "Not started: …". Starting more runs than the plan lets wait is a tool error
  that says so.

### Budgets

Trainings and predictions use compute (CPU time), which the account's plan and the budgets of
the account and of each token and app limit per month (see
[training.md](training.md#usage-and-budgets)). `get_usage` shows what is left, under `caller`
also the budget of the token or app the assistant uses; `check_training` (with `config` and
`tuning`) returns `estimate`, a rough estimate of the CPU time (with `cores`, the processor
cores the training may use at once: CPU time counts every core, so a training on 4 cores uses
up to 4 CPU minutes per minute; `get_training_options` has the same as `cores_per_training`,
`get_training_run` as `usage.cores`), and `budget`: whether a start
would be allowed (`allowed`, `reason`), a `warning` if the run will probably be stopped by its
limit, and `run_limit_cpu_minutes`, the most it may use. A refused start or prediction is a
tool error that names the budget, how much is used, when it resets and who can raise it (on a
server that sells plans also the next plan that lifts the limit, with its price and address;
the same as JSON in the error's `structuredContent`: `code`, `limit`, `plan`, `upgrade`); a
training that runs out stops by itself and keeps its weights (`get_training_run`:
`usage.stop_reason` `budget` or `run_limit`). Only the user can change budgets, in the web app
(settings: Plan & usage, API & agents): a token cannot raise its own. Checks, analyses and listings
never count.

### Deleting

- `delete_project`: only the owner deletes a network; editors and viewers get an error that
  tells them to leave it in the web app instead (*My networks* → ⋯ → *Leave*). People
  editing it live are disconnected, as when it is deleted in the web app. Training runs
  started in it are kept for who started them.
- `delete_training_run`: who started the run and the owner of its project. An active run is
  killed first (`killed_running_training`; false for a run that only waited in the queue). A
  run that an ensemble uses is kept: the error names the ensemble to delete first.
- `delete_dataset`: your own datasets only (not the ones others shared with you), and not
  while a training uses them.

### Uploading a dataset

Which way to send a file:

| File | Tool |
| ---- | ---- |
| Small (up to `BRICKDNN_MCP_UPLOAD_MB`, 5 MB) | as text: `upload_dataset` (a CSV file ready for training) or `import_data` (any file to prepare first; binary files as base64) |
| Larger, on a computer where the assistant can run a shell command | `create_upload_link`, then `curl` |
| Public on the internet | `import_data {url}` |
| Anything else | ask the user to upload it in the web app |

`upload_dataset {name, csv, project_id?}` takes the content of a CSV file as text: features in
all columns but the last, the target in the last one (see [training.md](training.md)). It is
stored and checked exactly like an upload in the web app and returned like
`get_training_options` lists datasets, plus `reference` (`{"kind": "upload", "id": …}`) to
train on it. With `project_id` (a project you own or edit) it is shared there right away.
The web app lists it under *Your datasets*, in the Data tab and in the training panel. Such a
dataset is finished: to view, analyse or prepare its rows in the Data tab, the assistant takes
`import_data` instead, which stores the file as an imported table.
CSV text can have up to `BRICKDNN_MCP_UPLOAD_MB` (default 5 MB, at most
`BRICKDNN_MAX_UPLOAD_MB`); the MCP endpoint accepts requests of about twice that size, while
other JSON requests stay limited to 1 MB. The bundled nginx lets requests to `/api/mcp` through
up to 12 MB.

**Upload links.** Assistants cannot put megabytes into a tool call, but those with a shell
(Claude Code and others) can run curl. `create_upload_link {purpose, filename, name?,
project_id?, …import options}` returns a one-time link, valid for 15 minutes, and the commands
to use it:

```bash
curl --fail-with-body -T "sales.csv" "https://example.com/api/uploads/?sig=…"   # the file as the body
curl --fail-with-body -F "file=@sales.csv" "https://example.com/api/uploads/?sig=…"  # or multipart
```

`purpose` `data_source` imports the file into the Data tab like `import_data` (every format it
reads, with its options: `delimiter`, `decimal`, `header`, `encoding`, `missing_values`,
`sheet`); `training_dataset` stores a CSV or ZIP file like `upload_dataset` (optionally shared
in `project_id`): a ZIP file with one folder of images per class, or for segmentation with the
folders `images` and `masks` (`kind: "segmentation"` says so explicitly; without `kind` the
folders decide). The answer of curl is the JSON the inline tool returns: the new source with
its columns, or the dataset with its `reference`. The upload goes through the same functions,
limits (`BRICKDNN_DATA_MAX_UPLOAD_MB` and `BRICKDNN_MAX_UPLOAD_MB`, not the MCP text limit),
checks and rate limit (`BRICKDNN_UPLOAD_RATE`) as in the web app. The file is read under the
`filename` of the link, whose ending decides the format.

The link works **without logging in**. Its signature binds it to the user who asked for it,
the purpose, the file name, the options and a random id; it works once (a failed upload, e.g.
an unreadable file, can be sent again), the user must still be active, and sharing in a
project needs editing rights in it at upload time. Only tokens and apps with write access get
the tool. The signature is in the query string, which neither nginx nor gunicorn writes to
its access log. Treat the link like a password while it is valid.

## Preparing data

Real tables need work before a network can learn from them: missing values, categories as
text, dates, outliers, several files. The Data tab ([data-preparation.md](data-preparation.md))
does that step by step, and the same is available over MCP, with the same roles (viewers of a
shared preparation look, editors change and export, only the owner deletes), limits, rate
limits and validation as the web app; changes show up in the web app right away.

1. **Import:** `import_data` takes the text of a CSV, TSV, JSON or JSON Lines file
   (`content`), a binary file as base64 (`content_base64` with `filename`: Excel, OpenDocument,
   Parquet, Feather, packed files), or a public link (`url`, downloaded with the checks of
   [link imports](data-preparation.md#security-of-link-imports); off with
   `BRICKDNN_DATA_URL_IMPORT=false`). Separator, decimal mark, header, encoding and
   missing-value markers are detected. Larger local files go through `create_upload_link`.
2. **Prepare:** `create_data_prep {source_id, target, task?, split?, steps?}` answers with the
   report of every step and the **readiness**: errors that block the export, warnings (target
   leakage, duplicates, rare classes …) and suggestions, each with a `fix_id` where a step
   fixes it. `preview_data_prep` adds column profiles, the target and sample rows, also for
   unsaved `steps`/`settings`.
3. **Fix:** `apply_readiness_fix {id, fix_id}` adds the suggested step (`"all"`: the fixes of
   all errors, like *Fix all*). `update_data_prep` changes the steps: the whole list
   (`steps`), or `add_steps` (`{type, params?, after?}`), `edit_steps` (`{id, params?,
   enabled?}`, params are merged, `null` resets one), `move_steps` (`{id, after}`) and
   `remove_steps`; and the settings (`target`, `task`, `split`, or `settings`). New steps get
   the ids `s1`, `s2` … and the defaults of their type, as in the web app. A step with wrong
   settings fails in the report with the reason and the columns it saw; `list_prep_steps`
   explains every step type.
4. **Export:** `export_training_dataset` turns the ready preparation into a training dataset
   and returns its `reference`, the task, the target and the feature columns in order. If
   neither the steps and settings nor the data changed since a dataset was made from the
   preparation, that one is returned with `reused: true` and a `note` (no copy is stored, and
   it does not count as an upload); `force: true` makes a new one anyway. The name of a reused
   dataset stays as it was.
5. **Train and predict:** `check_training` and `start_training` with the `reference`; `predict`
   with `input_format: "raw"` takes rows in the columns of the imported table (a new date, a
   store name …) and prepares them on the server with the values the preparation learned from
   the training rows; do not compute one-hot or date columns yourself. Without it, `predict`
   takes the prepared feature columns. `get_data_prep_script` returns the pandas script whose
   `prepare(df)` prepares new raw data the same way offline.

```text
import_data {content: "<sales.csv>", filename: "sales.csv"}         → source 7: date (datetime), store (categorical), temperature (numeric, 6 missing), sales …
create_data_prep {source_id: 7, target: "sales"}                    → prep 3, readiness: 3 errors with fix_ids (one-hot store, date parts, impute temperature)
apply_readiness_fix {id: 3, fix_id: "all"}                          → steps s1–s3 added, ready: regression, 8 features, split 84/18/18
preview_data_prep {id: 3}                                           → profiles, sample rows with their split
export_training_dataset {id: 3}                                     → reference {"kind": "upload", "id": 12}, features date_year … temperature
check_training {graph: Input [8] → Linear 16 → ReLU → Linear 1, dataset: {"kind": "upload", "id": 12}} → ok
start_training {…, config: {epochs: 30}} · get_training_run {id}     → completed, val_rmse …
predict {run_id, input_format: "raw", inputs: [{"date": "2024-12-24", "store": "Köln", "temperature": 3.5}]} → values in the units of sales
```

### Downloading the weights

Binary files cannot go through MCP, so `get_weights_download {id}` returns a link,
`/api/training/runs/<id>/weights/?sig=…`, that downloads the weights (`.pt`, a PyTorch
`state_dict`) **without logging in** for 15 minutes. The signature binds it to the run and to
the user who asked for it; on download, that user must still be active and allowed to see the
run (someone removed from a project can no longer use their links). Treat the link like a
password while it is valid. Along with it come `model_code` (the `NeuralNetwork` class the
weights belong to), `preprocessing` as recorded by the training (feature order and
standardisation, or image size, channels and normalisation, and the class names), `inputs`
(the same in words) and `how_to_use`, a Python snippet that loads the weights and predicts.
For a hybrid network (neural layers that learn the features of a classical model) the
file is a ZIP file with both parts (`<name>.features.pt`, `<name>.joblib`), the
preprocessing and the script, whose `--predict` uses both; `how_to_use` loads them in
Python.

For a classical model the file is the fitted scikit-learn pipeline (`.joblib`, see
[training.md](training.md#classical-models)), `model_code` is its `make_model()` and the
snippet loads the file with joblib.

### Predictions

`predict {run_id, inputs, input_format?, input_scale?, top_k?}` runs the trained network of a
finished or stopped run on the server and answers one prediction per sample: for
classification the `class` with its `probability` and the `top` classes (`top_k`, default 3,
at most 10); for regression the `value` in the units of the target column. Classical models
take the same rows; a Gaussian process regressor adds `std`, the uncertainty of each value.
(The REST API also returns the class indices; the MCP answer leaves them out.)

A **binary classification** (two classes) predicts the second class when its probability is at
least the run's decision threshold (default 0.5), else the first; each prediction adds
`positive_probability` and the answer `decision_threshold`, `positive_class` and a
`threshold_note`. On imbalanced data (2 % fraud, say) a lower threshold finds more of the rare
class at the cost of more false alarms. `get_training_run` shows the suggestions of the final
evaluation (`evaluation.binary`: the best F1, and the highest threshold with 80 % recall,
measured on the validation rows, else the test or the training rows: `suggestions_from`) and
the metrics at the current threshold; `set_decision_threshold {id, threshold}` (only who
started the run, not with read-only access) saves another one and answers with the metrics at
it, measured at the closest threshold of the evaluation's curve:

```text
get_training_run {id}                       → evaluation.binary.recall_80: {threshold: 0.083, precision: 0.41, recall: 0.81, …}
set_decision_threshold {id, threshold: 0.083} → at_decision_threshold: {validation: {…}, test: {…}}
predict {run_id, inputs: [...]}             → class "fraud" from positive_probability 0.083
```

| Trained on | `inputs` (at most 64 samples)                                       | `input_scale` |
| ---------- | ------------------------------------------------------------------- | ------------- |
| A dataset from the Data tab, `input_format: "raw"` | One row per sample in the columns of the imported source table: `{"column": value, …}` as in the file (dates `2024-05-31`, the target left out) | – |
| CSV file (also the prepared columns of a Data tab dataset) | One row per sample: `{"column": value, …}` or a list of the feature values in column order, as in the CSV file (standardised like in training) | `raw` (default) or `normalized` (already standardised) |
| Images     | One image per sample as a nested array of channels × height × width, e.g. `1×28×28` (grayscale also `28×28`), or in the shape of the Input layer (e.g. `784` values) | required: `raw` (pixels 0–255), `unit` (0–1) or `normalized` (already normalised like in training) |
| Demo data  | One nested array per sample in the shape of the Input layer, used as it is | – |

**Raw rows** (`input_format: "raw"`, only for runs trained on a dataset exported from a data
preparation) are prepared by the server with the steps of the preparation and the values they
learned from the training rows (frozen at the export; a joined table is the copy stored then),
so a new date or store name can be sent as it is. Steps that only change rows (duplicates,
sorting, class balancing) are skipped and filters only warn: every row is predicted. The answer
lists `warnings` (unknown categories, columns not given, rows unlike the training rows, at most
10); rows that cannot be prepared are refused with one line per row and column, e.g. `Row 2,
'temperature': 'warm' is not a number.` `get_weights_download` (`inputs`) names the raw
columns. Details: [training.md](training.md#raw-rows-for-datasets-from-the-data-tab).

Inputs are checked first and errors say what the network expects; at most 250,000 numbers per
request. The network then runs in a separate
process, like a training (CPU, lower priority, 30 seconds at most, one prediction at a time on
the server by default: `BRICKDNN_MAX_PREDICTIONS`). Everyone who can see the run may predict,
also with read-only access. The same is available as
[`POST /api/training/runs/<id>/predict/`](api.md#training-login-required).

Image networks also take **image files**: `predict {run_id, image}` with the base64 text of a
PNG or JPEG file (or a list of at most 8, together at most 900 kB of text) instead of
`inputs`. The server converts and resizes them like the training images. A **segmentation**
answers per image with `classes` (the classes that occur and the share of their pixels) and
`mask_png`, the predicted class of every pixel as a small palette PNG (a data URL; about 1 KB
for 64×64) whose pixel values are the class indices. `mask: "rle"` returns run-lengths
(`mask_rle`: class, pixels, class, pixels … row by row) instead, `mask: "none"` only the
shares, which keeps the answer below 1 KB.

### Ensembles

`create_ensemble {members, method?, weights?, name?, project_id?}` combines 2 to 10 finished
runs into one model, e.g. a neural network and a gradient boosting model trained on the same
fraud dataset ([training.md](training.md#ensembles)). The members must solve the same task
(classifications with the same classes, or regressions) and be trained on the same dataset
made in the Data tab (`export_training_dataset`), so that their validation and test rows line
up; runs of the user's shared networks may be members. Otherwise the error says which run does
not fit and why.

- `method: "average"` (default): the weighted average of the members' class probabilities or
  values; `weights` (one per member, default equal) are scaled to add up to 1.
- `method: "stacking"`: a logistic regression (classification) or ridge regression
  (regression) fitted on the members' predictions of the validation rows and measured on the
  test rows. It needs validation rows; without test rows its metrics are optimistic.

The ensemble is a run (`family: "ensemble"`): it measures its members like a short training
(queued like one, its CPU time counts like a training's), then `list_training_runs` lists it
with `ensemble: "average of 2 runs: MLP, Boosting"` and `get_training_run` shows its
`evaluation` (with the threshold analysis of two classes) and `ensemble`: the members with
their weights and models, `comparison` (every member next to the ensemble per split, on the
same rows), the stacking model and a `note` about optimistic numbers. `predict` and
`set_decision_threshold` work on it like on a run; `predict` with `members: true` also returns
what each member predicted. Weights cannot be downloaded (the members have them), and a member
cannot be deleted while the ensemble exists.

```text
create_ensemble {members: ["<mlp>", "<boosting>"], method: "stacking"} → {id, status: "starting", family: "ensemble"}
get_training_run {id}  → ensemble.comparison: [{name: "MLP", test: {accuracy: 0.95, roc_auc: 0.93}}, …, {name: "Ensemble", …}]
predict {run_id: id, inputs: [...], input_format: "raw", members: true}
```

### Explanations

`explain_prediction {run_id, method, sample?, input?, input_scale?, target?, layer?, images?}`
explains what a trained model does, computed on the server like a prediction (it uses compute
and counts against the rate limit of predictions; asking the same again is answered from a
cache). See [explain.md](explain.md) for what each method shows and its limits.

| `method`      | For                       | Answer (compact)                                            |
| ------------- | ------------------------- | ----------------------------------------------------------- |
| `samples`     | all with a dataset        | Validation samples with the model's prediction, right or wrong (segmentation: the IoU and pixel accuracy of each image); pick one by its `index` |
| `image`       | image classifiers         | The predicted classes and three maps as coarse grids (at most 14×14, 0–1): `saliency` (SmoothGrad), `gradcam` (at `layer`, default the last Conv2d) and `occlusion` (drop of the probability) |
| `tabular`     | models trained on a CSV   | Per feature its value and Shapley value against the mean training row (they add up to `value − base_value`); networks also `integrated_gradients`; Gaussian processes the `std` |
| `permutation` | models trained on a CSV   | Drop of accuracy or R² on validation rows per shuffled feature, mean and std |
| `boundary`    | exactly 2 input features  | The predicted class or value on a 16×16 grid (row 0: the largest value of the second feature), the ranges and up to 40 training points |

The sample is `sample` (the `index` of a validation sample from `samples`) or `input` (one
sample like an entry of `predict`'s `inputs`, with `input_scale` for images). `target` picks
the class to explain (default: the predicted one). Pictures are left out unless `images` is
true, and then only while all of them together stay below 60,000 characters.

`get_layer_activations {run_id, sample?, input?, input_scale?, node?, images?}` shows the
output of every brick (or of one, `node`) of a neural network for one sample: its shape, mean,
std, min, max and share of zeros, for vectors the first 32 values, for feature maps the mean
of each of the first 16 channels. A run on demo data takes a random input. A segmentation
network also answers with `segmentation`: the share of each predicted class and, for a
validation sample, the IoU, pixel accuracy and classes against its true mask.

## Labeling

Label sets are data the user labels in the step Data ([labeling.md](labeling.md)): rows of a
table without a target value, images without classes, images for masks. **An assistant
proposes, a person confirms.**

| Tool | Access | Approval | What it does |
|---|---|---|---|
| `list_label_sets` | read | – | The user's label sets and those shared with the user in a project, with their counts, the user's `role` and the `owner` |
| `get_label_set` | read | – | Classes, the notes on the classes (`guidelines`: read them first), counts |
| `get_label_items` | read | – | A page of items: table rows with their cells (at most 50), or images; `images: true` adds at most 8 thumbnails (256 px, base64 JPEG). The rows and images go to the assistant's provider |
| `propose_labels` | full | no | Up to 500 suggestions `[{item, value, confidence?, note?}]` with the source *assistant*; never over a confirmed label; values must be classes of the set |
| `suggest_labels` | full | above the training limit | Suggestions of a finished training (a job in the queue, lowest priority; counts as predictions; at most `label_suggest_items`) |
| `confirm_labels` | full | **always** (category *labeling*) | Confirm suggestions (`items`, or from `min_confidence` 0.5–1, optionally of one `class`; at most 5,000), rename (`rename: {from, to}`) or merge (`merge: {from, into}`) classes |
| `export_labeled_dataset` | full | – | A training dataset of labeled images (`include_suggestions`, `min_confidence`); tables go through `export_training_dataset` |
| `delete_label_set` | full | category *deleting* | Delete a label set (not while a dataset uses it) |

`confirm_labels` waits for the user's approval whatever the token's rule says, and also for
tokens and apps that have no rule: the call returns `approval_required` and the request shows
under **Agent activity** as *Confirming labels*. Its arguments are checked first, and the
request lists what it confirms (*confirm 12 suggestions (good 7, scratch 5) in “Parts”*); once
approved it confirms exactly those suggestions that are still unchanged (`changed_meanwhile`
counts the others). A call that would confirm nothing is refused without asking.

**Shared label sets.** The tools find the user's own label sets and those shared with the user
in a project, with what the user's role there allows: viewers read; editors also propose and
confirm; renaming and merging classes, `suggest_labels`, `export_labeled_dataset` and
`delete_label_set` are for the owner. A gate that cannot find the set, or finds a role that
does not allow the call, refuses it instead of letting it through. Every call is in the activity log, with counts
instead of contents (e.g. *Proposed labels for label set “Parts” (#4) (3 labels)*).

## Activity log

Everything an assistant or script does with your tokens and connected apps is listed on the
page **Agent activity** (account menu, `/settings/activity`; under API & agents next to each
token and app), as
it happens: the page asks for new entries every few seconds while it is open.

- **What is logged:** every MCP tool call, and every other API request made with an API token
  (or an app's token), also when it is refused (read-only token, app token outside the MCP
  server). Using the website is not logged.
- **Each entry:** the token (name and start, `bdnn_Ab3dEf9h…`) or app, the client's user agent,
  the tool or REST route, whether it worked (with the error message the assistant got), how
  long it took, the networks, training runs, datasets, data files and preparations it touched
  (with id and name, linked) and a sentence such as *Started training “GP 1” on dataset
  “houses.csv” (#3)*.
- **Arguments are summarised and redacted:** CSV text becomes its size, lines and columns
  (`48 KB, 801 lines, 9 columns`), prediction inputs their number (`3 samples with 8
  values`), graphs their layers (`5 layers (Input, Linear ×2, …), 4 connections`), long texts
  and descriptions their length, links lose their query. Keys such as `password`, `token`,
  `secret`, `sig` and anything that looks like a token (`bdnn_…`, a JWT) are stored as
  `[redacted]`. Names are capped at 120 characters.
- **Who sees it:** each user sees what their own tokens and apps did, nothing else; the
  owner of a shared network does not see other members' agents (their changes are in the
  network's history as usual). Only a website login can read the log, not an API token.
- **How long:** `BRICKDNN_AGENT_LOG_DAYS` days (default 90), at most 20,000 entries per account;
  `purge_old_data` deletes older ones daily. `0` turns the log off. Entries outlive a revoked
  token or a disconnected app (with its name) until they expire; they are part of the data
  export and deleted with the account ([privacy.md](privacy.md)).
- Entries are written after the answer has been sent: logging never delays or breaks a tool
  call. The API is [`GET /api/agent-activity/`](api.md#agent-activity).

## Approvals

You can let an agent do some things only after you said yes. Per API token and per connected
app (API & agents, next to its budget):

- **Trainings:** it starts trainings freely up to N estimated CPU minutes; above that it asks.
  `0` asks before every training, empty never asks. The estimate is the one `check_training`
  returns (`estimate.cpu_minutes`, the middle of the range `low_cpu_minutes` to
  `high_cpu_minutes`): the number the web app shows as the estimated CPU time, so the limit
  means what you see there. A training whose CPU time cannot be estimated asks. What a
  training really uses is still limited by the budgets.
- **Publishing:** it asks before something becomes visible to other people or downloadable
  without logging in. Over MCP these are the tools that can do that today:
  - `get_weights_download`: a link to the trained weights that works without logging in;
  - `upload_dataset` and `create_data_prep` with `project_id`: sharing the dataset or the
    preparation (with its data file) in a project. The upload or the new preparation is done
    right away for you alone; only the sharing waits;
  - `create_upload_link` for a training dataset with `project_id`: the link is made once
    approved (and is valid for 15 minutes from then);
  - `publish_to_huggingface`: uploading a run to the Hugging Face Hub. The assistant has
    the access token and Brick DNN never stores it, so approving does not upload: it
    allows the assistant to publish exactly what it asked for (run, repository, public or
    private, licence) once within 24 hours, by calling the tool again with `approval_id`.

  MCP has no tools for share links of networks or for inviting people; with an API token the
  REST API has (see below).
- **Deleting** (optional): `delete_project`, `delete_training_run`, `delete_dataset`,
  `delete_data_source`, `delete_data_prep` and `delete_label_set` ask first.
- **Labeling** (always on): `confirm_labels` asks every time; `suggest_labels` asks like a
  training when its estimate is above the training limit.

New tokens and apps get a copy of your account's default (under API & agents: *Approvals
for new tokens and apps*). Without one of your own it is: trainings above 15 estimated CPU
minutes and publishing ask, deleting does not. Tokens and apps that existed before approvals
were added ask for nothing until you set their rule.

**What the agent sees.** A call that needs approval does nothing yet. It is not an error: the
answer is

```json
{
  "approval_required": true,
  "approval": {"id": 12, "status": "pending", "tool": "start_training", "category": "training",
               "summary": "Start training “GP 1” on dataset “houses.csv” (#3)",
               "reason": "The estimated CPU time (42 CPU min, roughly 14 to 126 CPU min) is above the 15 CPU min that trainings may use without approval.",
               "estimate": {"cpu_minutes": 42.1, "low_cpu_minutes": 14.0, "high_cpu_minutes": 126.3, "cost": null, "currency": null},
               "expires_at": "2026-11-11T14:03:00+00:00", "next": "…"},
  "message": "Waiting for the user's approval (request #12, expires 2026-11-11 14:03 UTC). Nothing has been done yet. … Call get_approval with id 12 …"
}
```

(For an upload or a preparation shared in a project, the tool's normal answer with `approval`
and `approval_note` added.) The same call again returns the same request; at most 20 requests
of a token or app wait at a time. The agent follows the request with **`get_approval {id}`**:
`status` is `pending`, `approved` (being done), `executed` (`result` is what the tool
returned, e.g. the run with its id), `failed` (`error`: e.g. the budget was used up in the
meantime), `denied` (`message`: your reason) or `expired` (requests expire after 24 hours).
**`list_approvals {status?, limit?}`** lists its requests. An agent sees only its own
requests and cannot decide them: there is no tool for it, and the approval endpoints need a
website login.

**Deciding.** Waiting requests appear at the top of **Agent activity** (`/settings/activity`;
as a count in the header's account menu and next to Activity in the settings) with the agent, the network and dataset with links, the
estimate in CPU minutes (and money, if the server has prices), and what publishing would make
visible. *Approve* does it right away on the server as that agent: with its token or app (its
budgets, its rate limits, its name on the run), with the same checks as the tool and the
budgets checked at that moment. If the token was revoked, the app disconnected or a budget is
used up, the request ends as `failed` and nothing is done. *Deny* takes an optional message
for the agent. Approving twice does nothing twice; a denied or expired request cannot be
approved. The activity log shows each step: the call as *pending*, then *approved* (with what
was done), *failed* or *denied*.

**REST API.** It cannot ask: a request with a personal API token whose rule covers it is
refused with `403` and a message that points to MCP or the web app. Covered are the trainings
above the limit (`POST /api/training/runs/`), publishing (`POST /api/projects/<id>/link/`,
`…/members/`, `…/data/`, sharing runs with `POST /api/training/comparisons/` and sharing a label
set with `POST /api/labeling/sets/<id>/share/`) and deleting (`DELETE` of networks, runs,
datasets, data files, preparations and label sets). Suggestions and other jobs of a label set
(`POST …/suggest/`, `…/jobs/`) are refused above the token's training limit, by their
estimate.

Requests keep the validated arguments of the call (e.g. the graph and settings of a
training), never the content of files. Decided and expired requests are deleted 90 days
after they were made (`purge_old_data`); they are part of the data export. The endpoints are under
[`/api/approvals/`](api.md#approvals).

## Details

- JSON-RPC 2.0 over HTTP `POST`, answered with `application/json`. There are no sessions and
  no event streams (`GET` answers `405`); notifications get `202`. Protocol versions
  `2025-11-25`, `2025-06-18`, `2025-03-26` and `2024-11-05`.
- Requests from browsers must come from this site or a `CORS_ALLOWED_ORIGINS` origin.
- Rate limits: 600 MCP requests per hour per user (`BRICKDNN_MCP_RATE`), plus the usual limits
  for starting trainings (`BRICKDNN_TRAINING_RATE`), uploads (`BRICKDNN_UPLOAD_RATE`) and
  predictions (`BRICKDNN_PREDICT_RATE`, 120 per hour; only calls that reach the network count);
  app registration, token and revocation requests: 120 per minute per IP address
  (`BRICKDNN_OAUTH_RATE`).
- Only SHA-256 hashes of tokens, refresh tokens, codes and client secrets are stored. Admins
  can see and revoke tokens, apps and connections in the Django admin but never see a token.
- The web app may not be shown in frames of other sites (`frame-ancestors 'none'`), so the
  consent screen cannot be overlaid.
