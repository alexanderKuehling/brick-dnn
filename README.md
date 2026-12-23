<p align="center">
  <img src="frontend/public/favicon.svg" width="88" alt="Brick DNN logo" />
</p>

<h1 align="center">Brick DNN</h1>

<p align="center">
  <b>See every shape. Keep the code.</b><br />
  The deep-learning lab for courses: build neural networks from bricks, see every tensor shape and keep the readable PyTorch code.
</p>

<p align="center">
  <a href="https://brickdnn.com/app?example=unet"><img src="https://brickdnn.com/badge/open-in-brick-dnn.svg" alt="Open in Brick DNN" height="28" /></a>
</p>

<p align="center">
  <a href="https://github.com/alexanderKuehling/brick-dnn/actions/workflows/ci.yml"><img src="https://github.com/alexanderKuehling/brick-dnn/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache%202.0-blue.svg" alt="Apache 2.0 license" /></a>
  <img src="https://img.shields.io/badge/python-3.12%2B-blue" alt="Python 3.12+" />
  <a href="https://buymeacoffee.com/alexanderkzw"><img src="https://img.shields.io/badge/Buy%20me%20a%20coffee-support-FFDD00?logo=buymeacoffee&logoColor=black" alt="Buy me a coffee" /></a>
</p>

<p align="center">
  <a href="https://brickdnn.com">brickdnn.com</a>
  &nbsp;·&nbsp;
  <a href="https://brickdnn.com/teaching/">For lecturers</a>
  &nbsp;·&nbsp;
  <a href="#quick-start">Run it yourself</a>
  &nbsp;·&nbsp;
  <a href="CHANGELOG.md">Changelog</a>
</p>

![The Brick DNN editor: a convolutional network for MNIST on the canvas, every brick with its output shape and number of parameters](docs/images/builder.png)

Sketching a network architecture is easy; getting every tensor shape right is not.
Brick DNN lets you snap layers together on a canvas, **shows the shape of every tensor while you
build**, points at mistakes before you run anything, **trains the network on the server** (your
own machine, or brickdnn.com in Switzerland) with live loss and accuracy curves, and exports a
self-contained PyTorch script that you can read, run, train and modify.

It is made for students learning how architectures fit together, lecturers who want to
demonstrate them in a course, and practitioners who want a correct starting point in seconds.

Link to a network from a README, a notebook or course material with the badge
([docs/badge.md](docs/badge.md)):

```markdown
[![Open in Brick DNN](https://brickdnn.com/badge/open-in-brick-dnn.svg)](https://brickdnn.com/app?example=unet)
```

Using Brick DNN in teaching or research? [CITATION.cff](CITATION.cff) says how to cite it.

## Features

- **Drag-and-drop editor** for 24 layer types: MLPs, CNNs, RNN/LSTM/GRU and Transformers.
- **Live shape inference**: every layer shows its output shape and parameter count. Fields
  such as `in_features` or `in_channels` are filled in automatically, so you never compute a
  flatten size by hand again.
- **Instant validation** with clear messages (*"Kernel size 7 is larger than the padded input
  size 4"*, *"Model dimension 30 must be divisible by the number of attention heads (4)"*).
- **Real graphs, not just stacks**: skip connections (`Add`), multiple inputs and outputs and
  branch merging (`Concat`).
- **Local training from the editor**: press *Train*, pick demo data, MNIST, Fashion-MNIST,
  CIFAR-10, a CSV file, a folder of images or images with masks, and watch loss and accuracy
  live. Training runs
  in PyTorch on the backend machine (CUDA, Apple GPU or CPU), never in the browser. Brick DNN
  checks beforehand whether network and data fit and says what to change. Choose the
  **loss** of the task: cross-entropy, weighted cross-entropy with balanced or given class
  weights and focal loss for imbalanced classes (with label smoothing), mean squared error,
  mean absolute error or Huber loss for regressions, and Dice for segmentations. Let the learning
  rate fall during the training (cosine, one cycle, step decay), and flip, turn, shift or zoom
  the training images at random when there are few of them. Hold out a test set,
  stop early when the validation loss no longer improves (the weights of the best epoch are
  kept), let a **hyperparameter search** find a good learning rate, batch size, optimizer or
  loss (or, for a classical model, the parameters of its brick, with cross-validation on the
  training rows), ranked by the loss or a metric such as balanced accuracy, ROC AUC, PR AUC,
  MAE or R², and download the trained weights together with the matching script. With Docker, trainings
  wait in a **queue** and a separate worker container trains them, so the site stays
  responsive and nothing is refused because the server is busy. See
  [docs/training.md](docs/training.md).
- **Text classification**: train the Transformer or LSTM example on generated built-in
  text datasets: *Sentiment* (negations and "but": word order matters), *Key lookup*
  (key-value pairs and a question, where attention beats an average of the words) and
  *Topics*. Predictions take typed texts and show the words the network read. See
  [docs/training.md](docs/training.md#text-classification).
- **Image segmentation**: train a U-Net (or any network that keeps the image size) on images
  with one mask each, a ZIP file with the folders `images` and `masks`, or on the built-in
  generated datasets *Shapes* (squares, circles and triangles) and *Cells* (cells and their
  nuclei, like fluorescence microscopy) without uploading anything. The run reports IoU and Dice
  without the background and pixel accuracy per epoch and the IoU of every class, and shows what the network predicts
  for a few validation images next to their true masks. See
  [docs/training.md](docs/training.md#image-segmentation).
- **Data preparation and analysis** in the *Data* tab: import messy CSV files, Excel and
  OpenDocument workbooks (choose the sheet), JSON / JSON Lines, Parquet and Feather files, also
  zipped or gzipped, or straight from a link (Google Sheets, GitHub, Hugging Face …), join and
  append tables, fill missing values (median, KNN …), detect and clip outliers (IQR, z-score,
  quantiles), scale, transform, bin and encode columns, split dates, combine columns into
  new features (row-wise sums and counts, pairwise ratios, group statistics), balance classes,
  and see every step's effect in charts: distributions, box plots, missing values, correlation
  heatmaps, scatter plots and target analysis. Values are learned from the training rows only,
  and the result becomes a training dataset with a fixed train/validation/test split, a
  cleaned CSV file or a standalone pandas script. See [docs/data-preparation.md](docs/data-preparation.md).
- **Hugging Face Hub**: publish a finished run as a model repository of your Hugging
  Face account (weights as `model.safetensors` or the scikit-learn model, the generated
  script, the network, the preprocessing and a model card with the results and code to
  load it), and import a CSV, JSON or Parquet file of a dataset on the Hub
  (`hf://datasets/<owner>/<name>`). Both only when you start them, with your own access
  token, which is used for that request and never stored. See
  [docs/huggingface.md](docs/huggingface.md).
- **MCP server for AI assistants**: add Brick DNN as a connector in Claude (or another MCP
  client), sign in with OAuth, and let it build, check, save and train networks in your
  account, upload small CSV datasets, predict with trained networks and hand you their
  weights; you decide whether it may change things or only look. Personal API tokens work
  for clients without OAuth and for scripts against the REST API. See
  [docs/mcp.md](docs/mcp.md).
- **Classical models** next to the neural networks: **Gaussian process** regression and
  classification with kernels you compose from bricks (RBF, Matérn, rational quadratic,
  periodic, dot product, white noise and constant kernels, added and multiplied), and
  **support vector machines** (SVR, SVC) and **gradient boosting** (histogram-based
  decision trees, with balanced class weights for rare classes: a strong baseline for large
  tables), also with **XGBoost, LightGBM and CatBoost** (early stopping on the validation
  rows). They train on CSV files and prepared datasets with scikit-learn (no PyTorch
  needed), report the fitted kernel and its log marginal likelihood, the support vectors or
  the boosting iterations, predict with uncertainty (Gaussian processes) or class
  probabilities, and export as a scikit-learn script. **Ensembles** combine several of them
  in the graph: voting (soft or hard, optionally weighted) and stacking, with each model's
  own score next to the ensemble's. See
  [docs/training.md](docs/training.md#classical-models).
- **Hybrid networks**: neural layers learn the features of a classical model, e.g. an MLP
  before gradient boosting or a small CNN before an SVM. The layers train first with a
  temporary head on the target (or stay random, for a baseline), then the model is fitted
  on their features; curves, metrics, predictions, ensembles of runs and the download (a ZIP
  file with both parts and the script) work as for the other runs. See
  [docs/training.md](docs/training.md#hybrid-networks).
- **Ensembles of finished runs**: combine, say, an MLP and a gradient boosting model trained
  on the same prepared dataset into one model, by a weighted average of their predictions or
  by stacking (a logistic or ridge regression fitted on the validation rows). The ensemble is
  measured like a run, next to each of its members on the same rows, has its own decision
  threshold and predicts raw rows in the web app, over the REST API and over MCP. See
  [docs/training.md](docs/training.md#ensembles).
- **Experiment tracker**: the runs page lists every run of your networks in one table
  (status, duration, dataset, model, settings such as optimizer, learning rate and batch
  size, and results such as validation loss, F1, PR AUC, RMSE or IoU), sorted and filtered on
  the server, with the columns you choose kept on your account. Tag, note and star runs,
  overlay the curves of up to ten runs (per-run colours, smoothing, epochs or time, a warning
  when their losses differ in kind), plot a setting against a result or draw parallel
  coordinates, and share a comparison read-only with a link. **Train the exported script on
  your own machine or GPU** with `BRICKDNN_TOKEN` set, and its curves appear there too, marked
  *ran elsewhere*: a neural network's CSV loop or text dataset, a classical model's fit (its
  settings and validation numbers) and both phases of a hybrid network (without the variable
  the script runs offline as before). See
  [docs/experiments.md](docs/experiments.md).
- **Explainable AI and learning aids**: explain a trained model's predictions with saliency
  maps, Grad-CAM and occlusion (images), Shapley values, integrated gradients and permutation
  importance (tables), compare decision boundaries of an MLP, an SVM and a Gaussian process,
  and look inside a network: the output of every layer for one sample, learned filters and
  weight histograms. In the builder, **How data flows** steps a sample through the network,
  and the inspector shows how a layer's parameters add up and its receptive field. See
  [docs/explain.md](docs/explain.md).
- **Readable PyTorch output**: an `nn.Module` with named layers, a sanity check with a random
  batch and a ready-to-use **training loop** for tables (CSV) and for segmentation (images and
  masks).
- **Examples** to start from: MLP, CNN, residual block, U-Net (segmentation) and a U-Net
  classifier for Fashion-MNIST, LSTM and Transformer text classifiers,
  tabular regression, multi-input model, Gaussian process regression, SVM classifier, a
  periodic Gaussian process, a gradient boosting classifier, a LightGBM classifier, and
  voting and stacking ensembles of classical models (one of XGBoost, LightGBM and CatBoost).
- **Accounts and saved networks** (optional): building and exporting work without logging in.
  Networks can also be saved and opened as JSON files. Users download all their data or delete
  their account themselves; servers can show an imprint, privacy policy and terms of use and
  delete unused data automatically ([docs/privacy.md](docs/privacy.md)). Optional two-factor
  login with an authenticator app, and with an e-mail provider password reset, confirmed
  addresses and security notices ([docs/email.md](docs/email.md)).
- **English and German**: the app starts in the browser's language and has a switch *EN | DE*
  in the header and on the login pages; the choice is kept in the browser and on the account,
  and decides the language of the e-mails too. Numbers and dates are written the German way
  in German (generated code and API values keep their point); layer types, parameter names
  and the code stay as they are. See [docs/translations.md](docs/translations.md), also for
  adding a translation.
- **Accessible**: aims at WCAG 2.2 AA in both languages and themes. Networks can be built with
  the keyboard alone (palette with arrow keys, layers selected, moved and deleted on the
  canvas, connections made in the properties panel), changes are announced to screen readers,
  and charts have a text summary and a table. Checked with axe-core in the tests; see
  [docs/accessibility.md](docs/accessibility.md) and the statement at `/accessibility`.
- **Standalone generator**: the `brickdnn` Python package has no dependencies and comes with a
  CLI, so you can generate models from JSON in scripts or CI.
- **First steps after signing up**: a two-minute tour of data, building and training that
  ends with a demo run of a recorded training (no compute used), skippable section by section
  and again any time with the *?* button. Without an account, **a short guide** on the first visit (palette, connections, the analysis,
  code and export, training; skippable, and again with the *?* button), and an empty canvas
  offers examples to start from.
- Dark mode, keyboard shortcuts (copy and paste bricks with Ctrl+C / Ctrl+V), works on tablets
  and phones.

<table>
  <tr>
    <td><img src="docs/images/code.png" alt="Generated PyTorch code" /></td>
    <td><img src="docs/images/builder-dark.png" alt="A residual network for CIFAR-10 in the editor in dark mode" /></td>
  </tr>
</table>

**Train the network right in the editor**: a small CNN reaches about 98.6 % test accuracy on
MNIST in a few epochs on a laptop CPU, with loss and accuracy shown live, and every run has a
results page of its own.

<table>
  <tr>
    <td><img src="docs/images/training.png" alt="The results page of a small CNN trained on MNIST: test accuracy, further figures and the training curves" /></td>
    <td><img src="docs/images/training-setup-dark.png" alt="The training panel in dark mode: MNIST checked against the network, and the training settings" /></td>
  </tr>
</table>

## Quick start

### With Docker (recommended)

```bash
git clone https://github.com/alexanderKuehling/brick-dnn.git
cd brick-dnn
docker compose up -d
```

Open <http://localhost:8080/app> for the editor (<http://localhost:8080> is the landing
page). Data (accounts, saved networks, training runs) lives in the
`brickdnn-data` volume. To enable training of neural networks, build the image with PyTorch
(CPU, about 1 GB more): `BRICKDNN_INSTALL_TORCH=true docker compose up -d --build`. Classical
models (Gaussian processes, SVMs, gradient boosting) train in the default image. To create an admin account for the Django admin at `/admin/`:

```bash
docker compose exec backend python manage.py createsuperuser
```

Trainings are queued in the database and trained by the `worker` service, one at a time by
default (`BRICKDNN_WORKER_SLOTS`); `docker compose logs worker` shows what it does, and
[docs/training.md](docs/training.md#the-training-queue) how the queue works.

On a public server (HTTPS with Caddy, automatic deploys from GitHub Actions after every
push to `main`, the web backend and the training worker with their own limits within three
quarters of the server): [deploy/server/README.md](deploy/server/README.md).

### For development

You need Python 3.12+ and Node.js 22.22.2+ (or 24.15+).

```bash
# 1. API on http://127.0.0.1:8000
cd backend
python -m venv .venv
source .venv/bin/activate              # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
pip install torch torchvision          # optional: enables training (GPU is used if available)
python manage.py migrate
DJANGO_DEBUG=true python manage.py runserver

# 2. In a second terminal: UI on http://localhost:5173
cd frontend
npm install
npm run dev
```

The editor is at <http://localhost:5173/app>; `/` and `/de/` are the landing pages. The Vite
dev server proxies `/api` to the backend, so no CORS setup is needed. If the API runs
elsewhere, start the UI with `BACKEND_URL=http://host:port npm run dev`.

A `Makefile` wraps these steps (`make install`, `make install-training`, `make backend`,
`make frontend`, `make test`). In development the API trains itself, one training at a time.
To try the training queue, start the API and, in another terminal, the worker
(`python manage.py training_worker`), both with `BRICKDNN_TRAINING_WORKER=true`.

### Supported browsers

Chrome and Edge 105+, Firefox 121+ and Safari 15.4+ (macOS and iOS), all from 2022 or 2023:
the first versions with what the app needs, such as `structuredClone` and CSS `:has()` (a few
tints and layouts need newer ones and are plainer before). The production build is made for
exactly these (`build.target` in `frontend/vite.config.mjs`): newer JavaScript and CSS syntax
is rewritten for them, but missing built-in functions are not added, apart from the few in
`frontend/src/polyfills.ts` that libraries call (`Object.hasOwn`).

## How to use it

1. Drag an **Input** layer onto the canvas and set its shape **without the batch dimension**,
   e.g. `784` for flattened MNIST, `3, 32, 32` for CIFAR images, or `64` with data type
   `long` for 64 token ids.
2. **Click** a layer in the palette to append it after the selected layer (it is connected
   automatically), or **drag** it onto the canvas and connect it yourself by dragging from the
   right dot of one layer to the left dot of another.
3. Select a layer to edit its settings in the panel on the right. Fields marked *auto* are
   inferred from the incoming tensor.
4. Fix anything marked red, then press **Export .py** (or <kbd>Ctrl</kbd>+<kbd>E</kbd>).
5. Or press **Train**: choose the data and settings and train the network right away. When it is
   done, download the weights (`.pt`) and the script that loads them.

For a **classical model**, connect the Input straight to a model from the *Classical ·
scikit-learn* part of the palette (Gaussian process, SVR, SVC). Kernels flow along dashed
connections into a *Kernel sum*, a *Kernel product* or the kernel input of a Gaussian
process; select the Gaussian process or a kernel sum and click a kernel to plug it in. The
inspector shows the resulting kernel as scikit-learn code. Training fits the model once and
gives you the fitted model as a `.joblib` file. Put neural layers between the Input and the
model (ending in a flat vector, e.g. `Linear` or `Flatten`) and they learn its features: the
connection into the model is drawn teal and labelled *features*.

The exported file runs as is:

```bash
python small_cnn_mnist.py                       # prints the model, runs a random batch
python tabular_model.py --csv data.csv --epochs 20   # tabular models: train on a CSV file
python tabular_model.py --predict new.csv             # … and predict new rows with model.pt
```

<details>
<summary>Example output (model part)</summary>

```python
class NeuralNetwork(nn.Module):
    def __init__(self) -> None:
        super().__init__()
        self.conv2d_1 = nn.Conv2d(1, 32, kernel_size=3, padding='same')
        self.relu_1 = nn.ReLU()
        self.maxpool2d_1 = nn.MaxPool2d(kernel_size=2)
        self.conv2d_2 = nn.Conv2d(32, 64, kernel_size=3, padding='same')
        self.relu_2 = nn.ReLU()
        self.maxpool2d_2 = nn.MaxPool2d(kernel_size=2)
        self.flatten_1 = nn.Flatten()
        self.linear_1 = nn.Linear(3136, 128)
        self.relu_3 = nn.ReLU()
        self.dropout_1 = nn.Dropout(p=0.25)
        self.linear_2 = nn.Linear(128, 10)

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        x = self.conv2d_1(x)
        x = self.relu_1(x)
        x = self.maxpool2d_1(x)
        x = self.conv2d_2(x)
        x = self.relu_2(x)
        x = self.maxpool2d_2(x)
        x = self.flatten_1(x)
        x = self.linear_1(x)
        x = self.relu_3(x)
        x = self.dropout_1(x)
        x = self.linear_2(x)
        return x
```

For graphs with branches, every layer gets its own variable (`added_1 = batchnorm2d_3 + relu_1`).
</details>

## Available layers

| Category      | Layers                                                                                  |
| ------------- | --------------------------------------------------------------------------------------- |
| Input         | `Input` (any shape, `float` or `long` token ids)                                          |
| Basic         | `Linear`, `Flatten`, `Reshape`, `Dropout`, `Activation` (ReLU, LeakyReLU, GELU, ELU, SELU, SiLU, Mish, Sigmoid, Tanh, Softplus, Softmax, LogSoftmax) |
| Convolution   | `Conv1d`, `Conv2d`, `ConvTranspose2d`, `MaxPool1d`, `MaxPool2d`, `AvgPool2d`, `AdaptiveAvgPool2d` |
| Normalization | `BatchNorm1d`, `BatchNorm2d`, `LayerNorm`                                                |
| Sequence      | `Embedding`, `PositionalEmbedding`, `RNN`, `LSTM`, `GRU`, `TransformerEncoder`, `SequencePool` |
| Merge         | `Add` (residual connections), `Concat`                                                   |
| Kernels       | `RBF`, `Matern`, `RationalQuadratic`, `ExpSineSquared`, `DotProduct`, `WhiteKernel`, `ConstantKernel`, `KernelSum`, `KernelProduct` (for Gaussian processes) |
| Classical models | `GaussianProcessRegressor`, `GaussianProcessClassifier`, `SVR`, `SVC` (scikit-learn) |

Missing a layer? Adding one takes about 30 lines of Python, see
[docs/adding-a-layer.md](docs/adding-a-layer.md). The UI picks it up automatically.

## Use the generator without the UI

The code generator is a separate, dependency-free Python package:

```bash
pip install "git+https://github.com/alexanderKuehling/brick-dnn#subdirectory=backend"

brickdnn --example resnet_block -o model.py   # bundled examples
brickdnn my_network.json --check              # validate, print shapes and parameter counts
brickdnn my_network.json -o model.py --class-name MyNet

pip install "brickdnn[train] @ git+https://github.com/alexanderKuehling/brick-dnn#subdirectory=backend"
brickdnn train my_network.json --data mnist --epochs 5 --save weights.pt
brickdnn train my_network.json --data houses.csv --test-split 0.2 --tune --trials 20
brickdnn train --example gp_regression --data houses.csv   # classical: only needs "brickdnn[classic]"
```

```python
from brickdnn import analyze, generate_code

result = analyze(graph)          # shapes, parameter counts, errors, warnings
code = generate_code(graph)      # raises GraphValidationError for invalid graphs
```

The graph format is plain JSON (the editor's *File → Save as JSON file* produces it), see
[docs/graph-format.md](docs/graph-format.md).

## Architecture

```
frontend/  React + Mantine + React Flow (TypeScript)
   │  palette & forms are generated from GET /api/layers/
   │  every edit → POST /api/analyze/ (debounced) → shapes and errors on the canvas
   │  export     → POST /api/generate/
   │  training   → POST /api/training/runs/, then polls the run once per second
   │  live editing of shared networks → WebSocket /api/ws/projects/<id>/
   ▼
backend/   Django REST API: accounts (JWT), saved and shared networks, datasets, training runs
   │          queues training runs in the database; a worker (manage.py training_worker, its
   │          own container) starts one process per run; the API reads the progress from
   │          state.json (without the worker, e.g. in development, the API starts them itself)
   │          live editing: Django Channels (served by Daphne), Redis between the processes
   ├── brickdnn/            pure Python: layer catalogue, graph validation, shape inference,
   │                        code generation (no dependencies)
   ├── brickdnn/training/   PyTorch training engine (optional) and scikit-learn engine for
   │                        classical models, used by the runner and the CLI
   └── brickdnn/data/       data preparation with pandas: imports, steps, profiles, export
```

**Addresses.** `/` (English) and `/de/` (German) are static landing pages without the app:
plain HTML that `frontend/landing/` turns into files at build time (with `robots.txt`,
`sitemap.xml` and `llms.txt`), readable without JavaScript, with no cookies and nothing loaded
from elsewhere. The editor is at `/app`; every other page of the app (`/data`, `/projects`,
`/pricing`, `/share/…`, `/login`, …) is where it was. Links into the editor still work on `/`:
`/?example=…` is redirected to `/app?example=…` (nginx), a `#…` that is not a section of the
landing page goes on to `/app#…` (a small inline script); any other query on `/`
(`?utm_source=…`, `?fbclid=…`) shows the landing page. Inside the app, a link to `/` opens the
editor.
Visitors who are logged in see the landing page too, with *Open the editor* in its header. Their
screenshots are taken again with Playwright from a local Brick DNN with real trainings, see
[frontend/landing/screenshots/README.md](frontend/landing/screenshots/README.md).

The same generator (`frontend/landing/pages.ts`) makes static content pages in English and
German, with canonical and hreflang links, JSON-LD, breadcrumbs and no script at all:

- **Examples** (`/examples/`, `/de/beispiele/`): one page per built-in example, e.g.
  `/examples/unet/`, with what the network does and when to use it, a diagram (an SVG made at
  build time from the example's graph), every layer with its settings, output shape and
  parameter count, the generated PyTorch or scikit-learn code (highlighted at build time) and
  *Open in the editor*, which links to `/app?example=<id>` (the editor loads that example,
  asking first if another network is on the canvas). The facts and the code come from
  `frontend/landing/examples/examples.json`, which the backend writes from the real examples,
  shape inference and generator: run `python -m brickdnn.examples.export` in `backend/` after
  changing an example, a layer or the generator. The frontend is built without the backend, so
  the file is committed; `backend/tests/test_examples_export.py` and `landing.test.ts` fail
  when it is out of date.
- **Guides** (`/guides/<slug>/`, `/de/anleitungen/<slug>/`): building a network without code,
  gradient boosting vs. MLP for tables, U-Net segmentation and imbalanced classes.
- **German pricing page** (`/de/preise/`) with the plans of `site.ts`; plans are bought on the
  app's `/pricing`, which has no static English counterpart.

Every address of these pages ends with a slash; nginx redirects the one without it, and serves
the folders with the landing pages' strict Content-Security-Policy (without any script). The
build check (`frontend/landing/check.ts`) refuses a build in which a page lacks its title,
description, canonical link, hreflang pair, valid JSON-LD, an image, or its entry in
`sitemap.xml`.

The layer catalogue in `backend/brickdnn/layers.py` is the single source of truth: the UI has
no hard-coded knowledge of layers or their parameters.

```
brick-dnn/
├── backend/
│   ├── brickdnn/            code generator (standalone package + CLI)
│   │   ├── training/        training engine, runner process, `brickdnn train`
│   │   └── data/            data preparation: import, steps, analysis, export
│   ├── brick_dnn_core/      Django app: API views, models, sharing, live editing, MCP, OAuth
│   ├── brick_dnn_site/      Django settings and URLs
│   └── tests/               pytest suite (runs generated models in PyTorch if installed)
├── frontend/
│   ├── landing/             static pages (landing, examples, guides, /de/preise/), plain HTML
│   └── src/
│       ├── builder/         canvas, palette, inspector, code preview
│       ├── sharing/         share dialog, networks shared by link
│       ├── training/        training panel: data, settings, live progress, history
│       ├── data/            Data tab: pipeline editor, data table, analysis views
│       ├── api/             typed API client
│       ├── auth/            login state
│       ├── account/         the account's forms: e-mail, password, two-factor, deletion
│       ├── legal/           imprint, privacy policy, terms of use (safe Markdown)
│       ├── i18n/            languages: English and German texts, switch, number formats
│       └── pages/           login, sign-up, saved networks
├── deploy/                  server setup (Docker Compose, Caddy), legal templates
├── docs/                    graph format, REST API, training, data, database, privacy, scaling, operations
└── docker-compose.yml
```

## Configuration

All settings are environment variables, or lines in a file `.env` in the repository root
(see [`.env.example`](.env.example)):

| Variable                       | Default                    | Meaning                                              |
| ------------------------------ | -------------------------- | ---------------------------------------------------- |
| `DJANGO_SECRET_KEY`            | generated and stored in the data dir | Secret for signing tokens                  |
| `DJANGO_DEBUG`                 | `false`                    | Never enable in production                           |
| `DJANGO_ALLOWED_HOSTS`         | `localhost,127.0.0.1,[::1]` | Host names the server answers to                    |
| `DJANGO_CSRF_TRUSTED_ORIGINS`  | –                          | Needed for the Django admin behind a proxy           |
| `CORS_ALLOWED_ORIGINS`         | `http://localhost:5173,…`  | Only if UI and API run on different origins          |
| `BRICKDNN_DATA_DIR`            | `backend/data` (`/data` in Docker) | Files (datasets, runs), SQLite database, secret key |
| `DATABASE_URL`                 | – (SQLite)                 | PostgreSQL, e.g. Supabase: [docs/database.md](docs/database.md) |
| `COMPOSE_PROFILES`, `BRICKDNN_POSTGRES_PASSWORD` | – (off)   | `postgres` and a password: PostgreSQL as the `db` service of Docker Compose ([docs/database.md](docs/database.md#postgresql-in-docker-compose)) |
| `BRICKDNN_ALLOW_REGISTRATION`  | `true`                     | Set to `false` for a private instance                |
| `BRICKDNN_NUM_PROXIES`         | `0` (`1` in Docker)        | Reverse proxies in front of Django (for rate limits) |
| `BRICKDNN_PORT`                | `8080`                     | Port used by Docker Compose                          |
| `BRICKDNN_TRAINING`            | `true`                     | Set to `false` to disable training                   |
| `BRICKDNN_TRAINING_MAX_RUNS`   | `1`                        | Trainings running at the same time (all users) when the web server trains itself; with Docker Compose also the default of `BRICKDNN_WORKER_SLOTS` |
| `BRICKDNN_TRAINING_WORKER`     | `true` with Docker Compose, else `false` | Trainings wait in a queue in the database and the `worker` service trains them, plans with a higher priority first; `false`: the web server trains itself and refuses a start while it is busy ([docs/training.md](docs/training.md#the-training-queue)) |
| `BRICKDNN_WORKER_SLOTS`        | from the CPUs              | Trainings the worker runs at the same time           |
| `BRICKDNN_QUEUE_MAX_WAITING`   | `3` with plans, else unlimited | Trainings of one account that may wait in the queue |
| `BRICKDNN_MAX_UPLOAD_MB`       | `500`                      | Maximum size of an uploaded dataset                  |
| `BRICKDNN_DATA_MAX_UPLOAD_MB`  | `200`                      | Largest import in the Data tab (file, link or unpacked) |
| `BRICKDNN_DATA_IMPORT_PROCESS_MB` | `20`                  | Imports from this size on are read in a process of their own, so running out of memory does not stop the web server |
| `BRICKDNN_DATA_URL_IMPORT`     | `true`                     | Set to `false` to switch imports from links off      |
| `BRICKDNN_HUGGINGFACE`         | `true`                     | Set to `false` to switch publishing runs to the Hugging Face Hub and importing its dataset files off; `BRICKDNN_HUGGINGFACE_MAX_UPLOAD_MB` (250), `_RATE` (`30/hour`), `_PROXY` ([docs/huggingface.md](docs/huggingface.md#settings)) |
| `BRICKDNN_DATA_URL_ALLOW_PRIVATE` | `false`                 | Allow links to private network addresses (trusted local installations only) |
| `BRICKDNN_INSTALL_TORCH`       | `false`                    | Docker build: include PyTorch (CPU) for training     |
| `BRICKDNN_GP_MAX_ROWS`         | `5000`                     | Training rows a Gaussian process regression is fitted on at most |
| `BRICKDNN_GPC_MAX_ROWS`        | `2000`                     | Training rows a Gaussian process classifier is fitted on at most |
| `BRICKDNN_SVM_MAX_ROWS`        | `50000`                    | Training rows an SVM is fitted on at most             |
| `BRICKDNN_GB_MAX_ROWS`         | `1000000`                  | Training rows gradient boosting is fitted on at most  |
| `BRICKDNN_SEGMENTATION_MEMORY_MB` | `900`                   | Memory a batch of a segmentation training may need; larger batches are refused ([docs/training.md](docs/training.md#settings-memory-and-time)) |
| `BRICKDNN_PUBLIC_URL`          | from each request          | Public address, e.g. `https://brickdnn.com` (OAuth issuer, links in e-mails, the server exported scripts log to) |
| `BRICKDNN_TRACKING_MAX_RUNS` / `_MAX_ACTIVE` / `_MAX_POINTS` | `500` / `10` / `20000` | Runs logged from elsewhere: kept per account, logging at a time, points per run ([docs/experiments.md](docs/experiments.md#runs-that-ran-elsewhere)) |
| `BRICKDNN_SENTRY_DSN` / `_FRONTEND_DSN` | – (off)         | Report errors of the server and the browser app to Sentry, without personal data ([docs/monitoring.md](docs/monitoring.md)) |
| `SENTRY_AUTH_TOKEN`            | – (no upload)              | Sentry token (secret): the frontend build uploads its source maps for readable browser stack traces ([docs/monitoring.md](docs/monitoring.md#readable-stack-traces-in-the-browser)) |
| `BRICKDNN_EMAIL_HOST` / `_PORT` | – (no e-mail) / `587`     | SMTP server of an e-mail provider: password reset, confirming addresses, notices ([docs/email.md](docs/email.md)) |
| `BRICKDNN_EMAIL_USER` / `_PASSWORD` | –                     | SMTP login and password (secret; only in `.env`)     |
| `BRICKDNN_EMAIL_FROM` / `_REPLY_TO` | `Brick DNN <no-reply@localhost>` / – | Sender of the e-mails, e.g. `Brick DNN <no-reply@brickdnn.com>` |
| `BRICKDNN_EMAIL_USE_TLS` / `_USE_SSL` | STARTTLS (TLS on port 465) | How to connect to the SMTP server              |
| `BRICKDNN_ADMIN_EMAIL`         | unset                      | Where server errors (HTTP 500) are mailed, at most one per kind an hour |
| `BRICKDNN_INACTIVE_ACCOUNT_WARNING_DAYS` | `14,3`           | With e-mail: days before an inactive account is deleted that its owner is warned |
| `BRICKDNN_REQUIRE_2FA_FOR_STAFF` | `false`                  | Staff accounts need two-factor authentication for the Django admin |
| `BRICKDNN_LEGAL_DIR`           | `legal/` in the data dir   | Folder with `imprint.md`, `privacy.md`, `terms.md` (shown at `/imprint` …); several separated by `:`, the first with a page wins |
| `BRICKDNN_DELETE_UNUSED_UPLOADS_DAYS` | `0` (off)           | Delete data sources, datasets and finished runs unused for this many days |
| `BRICKDNN_DELETE_INACTIVE_ACCOUNTS_DAYS` | `0` (off)        | Delete accounts unused for this many days, with everything they own |
| `BRICKDNN_EXPORT_MAX_FILES_MB` | `200`                      | Uploaded files included in a user's data export      |
| `BRICKDNN_AGENT_LOG_DAYS`      | `90`                       | Days the activity log of AI agents is kept (`0`: no log) |
| `BRICKDNN_PLANS`               | unset (no limits)          | Plans with their limits per account as JSON: compute per month, storage, compute per training, trainings at a time ([docs/training.md](docs/training.md#plans-and-limits)) |
| `BRICKDNN_DEFAULT_PLAN`        | the first plan             | The plan of accounts without one (`manage.py set_plan` changes it) |
| `BRICKDNN_BUDGET_CPU_MINUTES_PER_MONTH` / `_PER_RUN` | `0` (unlimited) | Without plans: compute per account and month / per training |
| `BRICKDNN_BUDGET_STORAGE_MB`   | `0` (unlimited)            | Without plans: storage per account                   |
| `BRICKDNN_STAFF_UNLIMITED`     | `true`                     | Staff and superusers have no limits                  |
| `BRICKDNN_ADMIN_USERS`         | unset                      | Usernames of accounts that become administrators when the backend starts; nobody can register these names |
| `BRICKDNN_PRICE_PER_CPU_HOUR` / `_PER_GB_MONTH` / `BRICKDNN_PRICE_CURRENCY` | unset / `EUR` | Show usage in money |
| `BRICKDNN_PADDLE_ENV`          | – (paid plans off)         | `sandbox` or `live`: sell the plans with Paddle, see [docs/billing.md](docs/billing.md) |
| `BRICKDNN_PADDLE_CLIENT_TOKEN` | –                          | Paddle's client-side token for the checkout (public) |
| `BRICKDNN_PADDLE_PRICES`       | –                          | The Paddle price of each paid plan: `starter=pri_…,plus=pri_…` |
| `BRICKDNN_PADDLE_PRICES_YEARLY` | –                         | Optional: the yearly Paddle price of plans that can be paid per year too (each needs `price_per_year` in `BRICKDNN_PLANS`) |
| `BRICKDNN_PADDLE_PRICES_PASS`  | –                          | Optional: the one-time Paddle price of plans that can be bought for some months without a subscription (each needs `pass_price` and `pass_months` in `BRICKDNN_PLANS`) |
| `BRICKDNN_PADDLE_OVERAGE_PRODUCT` | –                       | Paddle product that compute beyond the allowance is billed as |
| `BRICKDNN_PADDLE_API_KEY`      | –                          | Paddle API key (secret; only in `.env`)              |
| `BRICKDNN_PADDLE_WEBHOOK_SECRET` | –                        | Secret of Paddle's notification destination (secret; only in `.env`) |
| `BRICKDNN_PADDLE_GRACE_DAYS`   | `7`                        | Days an account keeps its plan after a failed payment |
| `BRICKDNN_BACKUP_DIR`          | – (off)                    | Folder for `manage.py backup` (database and files; the cleanup service runs it daily), see [deploy/server](deploy/server/README.md#backups) |
| `BRICKDNN_BACKUP_KEEP_DAILY` / `_WEEKLY` | `7` / `4`        | Backups kept: the newest of each of the last days / weeks |
| `BRICKDNN_BACKUP_KEEP_HOURLY`  | `0` (off)                  | Hourly backups of the database alone, the newest of each of the last N hours kept |
| `BRICKDNN_BACKUP_FILES`        | `archive`                  | The data directory's files as tarball (`archive`), `list` or `none` |
| `BRICKDNN_BACKUP_MAX_FILES_MB` | `2048`                     | Larger file sets are only listed                     |
| `BRICKDNN_BACKUP_MAX_AGE_HOURS` | `50`                      | `/api/health/` reports a newest backup older than this |
| `BRICKDNN_HEALTH_MIN_FREE_MB`  | `1024`                     | `/api/health/` reports `degraded` below this much free space in the data dir (`0`: no check) |
| `BRICKDNN_HEALTH_TOKEN`        | – (staff only)             | Secret for the `X-Health-Token` header that shows the details of `/api/health/` (only in `.env`) |
| `VITE_API_URL`                 | same origin                | Build-time API URL if the UI is hosted separately    |

The REST API is documented in [docs/api.md](docs/api.md), the MCP server and API tokens in
[docs/mcp.md](docs/mcp.md), publishing to and importing from the Hugging Face Hub in
[docs/huggingface.md](docs/huggingface.md), the database setup (SQLite,
PostgreSQL, Supabase) in [docs/database.md](docs/database.md). Running a server for other
people: [docs/privacy.md](docs/privacy.md) explains what is stored and for how long, the
legal pages (imprint, privacy policy, terms of use; templates in
[deploy/legal/](deploy/legal/README.md)), the settings (`/settings`) where users export their data or
delete their account, and the optional automatic deletion of old data. E-mail (password
reset, confirming addresses, notices) and two-factor login: [docs/email.md](docs/email.md).
Selling plans as
subscriptions with Paddle (off unless configured): [docs/billing.md](docs/billing.md). The
training queue and its worker: [docs/training.md](docs/training.md#the-training-queue); error
monitoring with Sentry (off unless configured): [docs/monitoring.md](docs/monitoring.md); the
business report (sign-ups, paying accounts, compute against capacity):
[docs/operations.md](docs/operations.md); what comes after one server:
[docs/scaling.md](docs/scaling.md).

## Tests

```bash
cd backend && pytest          # 180+ tests; install torch to also execute the generated models:
                              # pip install torch --index-url https://download.pytorch.org/whl/cpu
cd frontend && npm test       # typecheck, prettier, eslint, stylelint, vitest
```

The backend suite builds every example and every layer type, runs the generated code in
PyTorch and checks that output shapes and parameter counts match the analysis exactly. It also
trains the generated CSV scripts end to end and runs the training engine on every example
(demo data, CSV files, image folders, images with masks, built-in datasets with faked
downloads). CI runs everything on Python 3.12 and 3.13 and builds
the Docker images.

## Roadmap

Ideas for future versions, contributions welcome:

- More layers: `GroupNorm`, `MultiheadAttention`, `Upsample`
- Grouping layers into reusable blocks
- Undo/redo
- Import of existing PyTorch models

## Why I built this

Hi everyone,

My name is Alexander Kühling and I am an MSc Computer Science student at ETHZ. I first became interested in data science in 2018 before everyone was talking about LLMs and I started training simple neural networks. I have always enjoyed experimenting with different structures and approaches without the time needed to debug the channel counts and so on of the different layers. That's why I originally started this project.

However, due to other commitments (school, university, other projects, etc.), I never had the time to finish it. But, as coding agents have improved, I have had the opportunity to complete the project in a reasonable amount of time. I'm now glad to be able to share the working code with you.

If you have any feedback or would like to request additional features, you can either email me at alexander.kuehling@brickdnn.com or create a GH issue. I hope I can help you save time or get started on a deep learning project you've always wanted to do, but could never find the time to write the code for.

Have fun!

## Contributing

Bug reports, layer requests and pull requests are very welcome.
Please read [CONTRIBUTING.md](CONTRIBUTING.md) first.

## Support

Brick DNN is open source (Apache 2.0): building, checking and exporting code are free, and you can
run your own instance. The paid plans on [brickdnn.com](https://brickdnn.com/pricing) pay for the
server and further development. If the project helps you, you can also
[buy me a coffee](https://buymeacoffee.com/alexanderkzw) ☕ — thank you!

## History

Brick DNN started as two separate repositories, a Django API (`brick_dnn_api`) and a React
app (`brick_dnn_app`). Version 1.0 merges both into this repository and completes the project:
graph-based code generation, shape inference, more layer types, tests, Docker and documentation.

## License

[Apache License 2.0](LICENSE) © Alexander Kühling
