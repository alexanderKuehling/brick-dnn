# Training

Brick DNN can train the network you built **on the machine that runs the backend**, with
PyTorch. You start and watch the training in the editor; nothing is computed in the browser.
The same engine is available on the command line as `brickdnn train`. Networks that give
every pixel a class are covered in [Image segmentation](#image-segmentation). Classical models
(Gaussian processes, support vector machines and gradient boosting) are fitted with
scikit-learn instead, see [Classical models](#classical-models); neural layers can learn
their features in a [hybrid network](#hybrid-networks). Finished runs of one dataset can be
combined into an [ensemble](#ensembles).

![Finished training of a small CNN on MNIST with loss and accuracy curves](images/training.png)

## Setup

Training needs PyTorch and torchvision in the backend environment. Everything else in Brick DNN
works without them. Classical models only need scikit-learn, which is part of the backend's
requirements (and of the default Docker image), so they train even without PyTorch. Pillow,
which reads the masks of an uploaded [segmentation dataset](#image-segmentation), is part of
the requirements too.

```bash
# local development setup (see the README)
make install-training            # = backend/.venv/bin/pip install torch torchvision

# Docker: PyTorch (CPU) is not in the default image because it adds about 1 GB
BRICKDNN_INSTALL_TORCH=true docker compose up -d --build     # or: make docker-training
```

Restart the backend afterwards. The **Train** button in the editor then shows which devices
are available. Training uses an NVIDIA GPU (CUDA) or the GPU of an Apple Silicon Mac (MPS)
automatically when PyTorch supports one, otherwise the CPU. On Intel Macs the CPU is the
default: PyTorch's GPU support there is no faster and has been seen computing wrong results.
Before training on an Apple GPU, Brick DNN compares one batch with the CPU and switches to the
CPU if the results differ. Docker containers only get the CPU build, so for GPU training run
the backend outside Docker.

Training requires an account (like saving networks), because runs and uploaded datasets are
stored per user.

## Training in the editor

1. Build a network, or load one of the examples. It must be free of errors.
2. Press **Train** at the end of the toolbar (on phones: under the canvas). The button says
   what is missing first: *Add layers first* on an empty canvas, *Fix 2 problems first* while
   the network has problems (it is disabled then), *Then choose the data* while the random
   test data is selected.
3. Choose the data (see below). A network that fits one of the built-in datasets gets it
   preselected (the MNIST examples get MNIST), unless you chose other data for this network
   before: the panel remembers the choice per network (saved networks by their id, unsaved ones
   by their name). Brick DNN immediately checks whether the network fits the data
   and explains what to change, for example *"The network outputs 5 values, but MNIST has 10
   classes. The last layer should output 10 values."* The Input layer follows the data: see
   [Adapting the network to the data](#adapting-the-network-to-the-data).
4. Adjust the settings (epochs, batch size, learning rate, optimizer, device) and press
   **Start training**. Optionally hold out a [test set](#validation-and-test-data), let
   [early stopping](#early-stopping-and-the-kept-weights) end the training when the network
   stops improving, or let a [hyperparameter search](#hyperparameter-search) choose some of
   the settings.
5. Watch loss and accuracy (for a regression: RMSE and R², for a segmentation: IoU, Dice
   and pixel accuracy) per epoch. You can close the panel; the training continues and
   the **Train** button shows its progress (*Training… 45%*, the epoch below it, or the place
   in the queue) and opens the run again.
6. When the run is finished (or stopped), download the **weights** (`.pt`) and the matching
   **script** (`.py`).

The panel can be widened to the full width of the window with the button next to its close
button (and back); the browser remembers the choice. At full width the run view shows its
results on the left and the [explanations](explain.md) on the right. On phones the panel
always fills the screen.

All runs are kept in the **History** tab together with the exact network that was trained.
*Compare runs* there opens the [runs page](experiments.md): every run in one table with its
settings and results, the curves of several runs in one chart, tags and notes, and
comparisons shared with a link. Trainings of the exported script on your own machine can log
their curves there too ([Runs that ran elsewhere](experiments.md#runs-that-ran-elsewhere)).
With Docker Compose, trainings wait in a [queue](#the-training-queue) and a worker trains
them one after the other; without it, the web server trains itself, one training at a time
by default (`BRICKDNN_TRAINING_MAX_RUNS`), and refuses a start while it is busy.

### Data

| Source | What it is | Network requirements |
| ------ | ---------- | -------------------- |
| **MNIST**, **Fashion-MNIST** | 70,000 grayscale 28×28 images of digits / clothing, 10 classes. Downloaded on first use (12 / 30 MB). | Input `1, 28, 28`, `28, 28` or `784`; 10 outputs |
| **CIFAR-10** | 60,000 colour 32×32 photos, 10 classes. Downloaded on first use (170 MB). | Input `3, 32, 32` or `3072`; 10 outputs |
| **CSV file** | Upload a `.csv`: every column but the last is a numeric feature, the last column is the target. | Input = number of feature columns; 1 output (regression) or one output per class |
| **Image folder** | Upload a `.zip` with one folder per class, e.g. `cats/001.jpg`, `dogs/001.jpg`. | Input `1, H, W` or `3, H, W` (or flat: `3·S·S` or `S·S` values for S×S images); one output per class |
| **Labeled images** | Made with *Train with this data* in a label set of the step Data ([labeling.md](labeling.md)): a list `labels.csv` of the labeled images and their classes over the images of the set, which are not copied. Its split is stored: validation and test images are confirmed labels only. | as an image folder |
| **Shapes** | 500 generated 64×64 images of squares, circles and triangles with a class for every pixel (4 classes). Nothing is downloaded. See [Image segmentation](#image-segmentation). | Input `3, H, W` or `1, H, W`; output `4, H, W` |
| **Cells** | 500 generated 96×96 images like fluorescence microscopy: cells and their nuclei, with a class for every pixel (3 classes: background, cell, nucleus). Nothing is downloaded. See [Image segmentation](#image-segmentation). | Input `3, H, W` or `1, H, W`; output `3, H, W` |
| **Images with masks** | Upload a `.zip` with the folders `images` and `masks` (same file names), see [Image segmentation](#image-segmentation). | Input `1, H, W` or `3, H, W`; output one channel per class at the same height and width |
| **Sentiment**, **Key lookup**, **Topics** | Generated texts as token ids, one class per text: reviews where word order matters (2 classes), key-value pairs and a question (10 classes), four topics (4 classes). Nothing is downloaded. See [Text classification](#text-classification). | Input `24`, `10` or `64` with data type `long`, an Embedding of 151, 289 or 161 words; one output per class |
| **Random test data** (last in the panel) | Random inputs plus a hidden rule that the network can learn. Only shows whether a network trains at all: the model learns nothing meaningful from it. Works with every network, including text models and several inputs/outputs. | none |

Details:

- **Images** are converted to the number of channels of the Input layer (grayscale or RGB) and
  resized to its height and width, so a CNN built for 32×32 also trains on MNIST. Pixel values
  are normalised per channel. A flat Input (e.g. followed by a Linear layer) takes the images
  flattened: `784` = 28×28 grayscale for MNIST, `3072` = 3×32×32 for CIFAR-10; for an image
  folder, `12288` = 3×64×64 RGB or `784` = 28×28 grayscale (square images of at least 8×8).
- How much data is held out for validation and testing is explained
  [below](#validation-and-test-data).
- **CSV files** may use `,`, `;` or tabs as separators and decimal commas (`1,5`). A header
  line is detected automatically. Features are standardised (mean 0, standard deviation 1).
  - *Classification*: the target is a class index `0 … K-1` or a text label (`setosa`,
    `virginica` …; mapped to indices in alphabetical order). The network needs K outputs.
  - *Regression*: the target is a number and the network has a single output. Besides the
    loss, the validation and test results are reported as RMSE in the units of the target and
    as R², see [Regression metrics](#regression-metrics).
- Text models (Input data type `long`) train on the built-in text datasets (see
  [Text classification](#text-classification)) or on random test data. Networks with several
  inputs or outputs can only be trained on random test data so far.
- Uploads are limited to `BRICKDNN_MAX_UPLOAD_MB` (default 500 MB).

### Adapting the network to the data

The Input layer follows the dataset chosen for training. When the network does not fit, the
check also says how to fix it, and Brick DNN applies the fix for you:

- **Automatically**, once each time you choose a dataset (in the training panel, after an
  upload, or with **Train with this data** in the [Data tab](data-preparation.md)), if only the
  Input layer's shape (and data type) and the number of outputs of the last layer have to
  change. A notification says what changed, e.g. *"Input set to 4 features, last layer to 3
  outputs from “iris”"*, with **Undo**. On an empty canvas, choosing a dataset starts a small
  network for it (Input → Linear → ReLU → Linear; images are flattened first).
- **With one click** otherwise: **Adapt network to “…”** below the check result lists the
  changes, for example also when the network fits but has more outputs than there are classes.
  The Inspector of an Input layer shows *Matches “…”* or offers **Set from dataset**.

Only two layers are ever changed: the Input layer (`shape`, data type `float`) and the last
Linear layer (also behind activations or dropout; `out_features` = one per class for
classification, 1 for a regression); for a segmentation dataset instead the last `Conv2d` or
`ConvTranspose2d` layer (`out_channels` = one per class). A shape that works is kept (a CNN for 1×28×28 also trains
on CIFAR-10); otherwise the Input gets the shape of the data, flat when it is flat now (e.g.
`784` for MNIST before a Linear layer). Nothing is suggested when other layers would have to
change too, e.g. a CNN on a CSV file or a Linear layer with a fixed number of input features;
the check then explains what to do. Opening a network does not change it, even if a dataset is
remembered from before, and people who can only view a network never get any of this. In a
shared network, the changes reach the others like any edit. For a
[classical model](#classical-models) only the Input's shape is ever changed: its output
follows the data.

### Settings

| Setting | Default | Notes |
| ------- | ------- | ----- |
| Epochs | 10 | Passes over the training data |
| Batch size | 64 | Lower it if you run out of memory |
| Learning rate | 0.001 | If the loss becomes NaN, lower it |
| Learning rate schedule | Constant | How the learning rate changes during the training, see [Learning rate schedule](#learning-rate-schedule) |
| Optimizer | Adam | Adam, AdamW or SGD (momentum 0.9) |
| Weight decay | 0 | L2 regularisation |
| Validation split | 0.2 | Share of the data used for validation (built-in datasets: of the training images); 0 to 0.5, 0 = no validation data (see [Training without validation data](#training-without-validation-data)) |
| Test split | 0 (none) | Share held out as test set; not used for built-in datasets, which always test on their official test images |
| Device | Automatic | CUDA → Apple GPU (Apple Silicon) → CPU |
| Max. samples | all | Train on a subset for quick experiments; validation shrinks in proportion |
| Seed | random | Fix it for reproducible runs |
| Change the training images | none | Images only: random flips, rotations, shifts, zoom and brightness, see [Changing the training images](#changing-the-training-images) |
| Keep groups together | on | Uploaded images whose file names name a group: see [Images that belong together](#images-that-belong-together) |
| Early stopping (patience) | off | Stop when no better epoch has come for this many epochs (needs validation data) |
| Best epoch by | Loss | The value on the validation data that decides which epoch is the best, see [Early stopping and the kept weights](#early-stopping-and-the-kept-weights) |
| Keep the best weights | on | Test and save the weights of the best epoch, not those of the last epoch (without validation data the last epoch is always kept) |
| Loss | Automatic | The default of the task, or a loss of it, see [Losses](#losses) |
| Features | Learn them | [Hybrid networks](#hybrid-networks) only: learn the features with a temporary head (`pretrain`), or keep random ones (`frozen`) |

### Losses

By default (*Loss: Automatic*, `loss: "auto"`) the loss follows the task: cross-entropy for
classification (the network should end with raw scores, not Softmax), mean squared error for
regression, the cross-entropy of every pixel for a [segmentation](#image-segmentation). Runs
and settings of older versions keep exactly that (their settings say `cross_entropy` for every
task, which a regression reads as the mean squared error). A run stores the loss it trains
with in its settings. The training settings offer the losses of the task of the data (the
check finds it) instead:

| Task | Loss | `loss` | Settings | When |
| ---- | ---- | ------ | -------- | ---- |
| Classification | Cross-entropy | `cross_entropy` (default) | `label_smoothing` | The usual choice: the log loss of the predicted probabilities |
| Classification | Weighted cross-entropy | `weighted_cross_entropy` | `class_weights` (default `"balanced"`), `label_smoothing` | Imbalanced classes (fraud at 2 %, rare diagnoses): the rare classes count more |
| Classification | Focal loss | `focal` | `focal_gamma` (default 2), optional `class_weights` | Many easy and few hard samples: well-classified samples count less (`focal_gamma` 0 is the cross-entropy) |
| Regression | Mean squared error | `mse` (default) | | The usual choice; large errors count most |
| Regression | Mean absolute error | `mae` | | Outliers in the target: every error counts by its size |
| Regression | Huber loss | `huber` | `huber_delta` (default 1) | Squared for small errors, linear beyond `huber_delta`: a compromise of both |
| Segmentation | Cross-entropy | `cross_entropy` (default) | | The usual choice |
| Segmentation | Cross-entropy + Dice | `cross_entropy_dice` | | Classes that cover only a few pixels (the nuclei of the built-in Cells) |
| Segmentation | Weighted cross-entropy | `weighted_cross_entropy` | `class_weights` (default `"balanced"`, from the pixel counts) | Pixels of rare classes count more |
| Segmentation | Focal loss | `focal` | `focal_gamma` (default 2), optional `class_weights` | Few hard pixels, e.g. at the edges: pixels the network is sure about count less |
| Segmentation | Dice loss | `dice` | | Only the overlap of the masks counts. It gets stuck easily, see below |

- **Class weights** (`class_weights`): `"balanced"` weighs every class by
  `n / (k · count)`, from the class counts of the training rows (`n` rows, `k` classes that
  occur; a segmentation counts the pixels of the training images, without ignored ones), so
  every class counts as much as a whole; or a list with one weight per class (`[1, 25]`), or
  `{"fraud": 25}` with class names or indices (missing classes get 1). The weighted
  cross-entropy is the weighted mean over the samples (like PyTorch's `CrossEntropyLoss`
  with `weight`); for the focal loss the weights are its alpha. A list must have one weight
  per class, and named classes must exist: the check says what is wrong. The run shows the
  weights it computed.
- **Label smoothing** (`label_smoothing`, 0 to 0.3, default 0): the target gives this share
  to all classes evenly (`torch.nn.CrossEntropyLoss(label_smoothing=…)`), which keeps the
  network from becoming overconfident. Only with the two cross-entropies of a classification.
- **Focal gamma** (`focal_gamma`, 0 to 10): the focal loss is
  `−alpha · (1 − p)^gamma · log(p)` (`p`: the predicted probability of the true class),
  averaged over the samples.
- **The Dice loss alone** (`dice`) can get stuck: a deep network may call every pixel background
  within the first steps, and from then on the loss gives no gradient any more (the U-Net example
  on Shapes stays at an IoU of 0, whatever its learning rate). *Cross-entropy + Dice* also makes
  up for a large background and does not get stuck. The check warns.
- **Huber delta** (`huber_delta`, above 0 up to 10): in **standard deviations of the
  target**, because the target of a regression is standardised (see
  [Regression metrics](#regression-metrics)): 1 means one standard deviation.
- Settings of another loss are ignored (the check warns about class weights or label
  smoothing that the loss does not use). A loss of another task is refused with the list of
  possible ones, e.g. *"The loss 'mae' is for regression, and this is a classification.
  Possible: auto, cross_entropy, weighted_cross_entropy, focal."*

**Class weights, oversampling or the decision threshold.** On imbalanced data (2 % fraud)
there are three levers. *Class weights* (or the focal loss) change what the network learns:
mistakes on the rare class cost more, without copying rows. *Oversampling* in the
[Data tab](data-preparation.md) does something similar by repeating the rare rows of the
training split, which also changes the class shares the network sees and makes epochs
longer. The *decision threshold* (see [binary classification](#metrics-of-the-finished-model))
changes nothing in training: it moves the point where a probability counts as positive, which
is often enough on its own. Weights and oversampling shift the predicted probabilities
towards the rare class, so after either one the threshold needs a new look; combining both is
rarely needed.

**The loss in the results.** The training and validation loss in the curves, the tiles,
*Values per epoch*, the trials and `history` is the chosen loss, and the run view says which
one. Losses of different kinds are not comparable (a focal loss is smaller than the
cross-entropy of the same model, a mean absolute error is no squared one), so compare runs
with different losses by their metrics. [Early stopping and the kept
epoch](#early-stopping-and-the-kept-weights) and the default [objective
metric](#the-objective-metric) `loss` use the chosen loss. The [final
evaluation](#metrics-of-the-finished-model) keeps its metrics: the log loss there is always
the cross-entropy of the predicted probabilities, and a regression's RMSE comes from the
squared errors, whatever the loss.

### Learning rate schedule

*Learning rate schedule* (`lr_schedule`, `--lr-schedule`) changes the learning rate during the
training, after every batch. The *Learning rate* is its highest value:

| Schedule | `lr_schedule` | What happens |
| -------- | ------------- | ------------ |
| Constant | `constant` (default) | It stays the same |
| Cosine | `cosine` | It falls in a smooth curve to 1 % |
| One cycle | `one_cycle` | It rises from 4 % in the first 30 % of the steps and then falls to 0.01 %; the learning rate may be a little larger than usual |
| Step decay | `step` | A tenth after half of the epochs, a hundredth after three quarters (at whole epochs) |

The planned number of epochs sets the pace, so a training that early stopping ends has not
seen the small learning rates at the end. With *one cycle* that costs the best part, and the
check warns. The log says which schedule a run uses, and *Values per epoch* has the learning rate
at the end of every epoch (`learning_rate` in `history`). A search can try schedules
(`"lr_schedule": ["constant", "cosine"]`).

### Changing the training images

With few images, a network memorises them. *Change the training images* (`augment`, `--augment`)
shows it every image a little differently in every epoch. It is offered when the network learns
from images (classification and segmentation) and is off by default:

| Change | Name | Usual strength | Largest |
| ------ | ---- | -------------- | ------- |
| Flip left-right | `flip_horizontal` | half of the images | |
| Flip upside down | `flip_vertical` | half of the images | |
| Rotate | `rotate` | up to 15° in both directions | 180 |
| Shift | `shift` | up to 10 % of the width and height | 0.5 |
| Zoom | `zoom` | up to 15 % larger or smaller | 0.5 |
| Brightness | `brightness` | up to 20 % darker or lighter | 0.9 |

- `augment` is a list of names for the usual strengths (`["flip_horizontal", "rotate"]`) or an
  object with strengths (`{"rotate": 30, "shift": 0.2}`). The form has the usual strengths.
- **Only the training images change**, the validation and test images stay as they are. The
  training loss can therefore be higher than the validation loss.
- **Masks move with their images.** Their pixels keep whole class numbers (nearest pixel), and what
  comes in at the edges is the mirrored image.
- **Choose only what happens in real images.** A mirrored digit or letter is another sign, and
  a heart scan has a left and a right side.
- It costs CPU time, which the estimate includes, and often needs more epochs: a network that
  has not learned the images yet does not get better by seeing harder ones.
- `seed` also fixes the changes. For data without images the setting is ignored (the check says
  so).

The code of a network and its exported script do not contain the schedule and the changes of the
images; they are settings of a training on the server and of `brickdnn train`.

### Validation and test data

The data is split randomly (with the seed) into up to three parts:

- **Training data** is what the network learns from.
- **Validation data** is measured after every epoch (the curves). It also chooses the kept
  weights (the best epoch) and, in a search, the best trial, so the validation result is
  slightly optimistic.
- **Test data** (optional, *Test split* > 0; built-in datasets: always their official test
  images) is not touched until training is over. Then the kept weights are measured on it
  once. This is the number to report. Stopped runs are not tested.

| Data | Validation | Test |
| ---- | ---------- | ---- |
| CSV file, image folder, random test data | `val_split` of the data | `test_split` of the data (none if 0); the rest, at least 20 %, is for training |
| MNIST, Fashion-MNIST, CIFAR-10 | `val_split` of the training images | always the official test images (10,000); `test_split` is not used |
| Datasets from the *Data* tab | the split made there (also a split by groups) | the split made there; `val_split` and `test_split` are not used |

When rows belong together (several measurements of one person), split them by group in the
*Data* tab (*Target & split → Keep rows of a group together*): the exported dataset brings
that split along, so no person is in training and validation at once.

#### Images that belong together

The frames of a video or the slices of one patient look almost the same. A random split puts
such twins into the training **and** the validation data, and the result looks much better than
the network is on a new video or patient. Name the files with the group, two underscores and
the image, and the images of a group stay in one part of the split:

```
patient01__frame001.png   patient01__frame002.png   patient02__frame001.png   …
```

- This works for uploaded image folders and for images with masks, with at least 3 groups (in
  image folders: at least 2 in every class). Images without two underscores in their name count
  as a group of their own.
- It is on by default (*Keep groups together*, `split_by: "auto"`). `"groups"` insists on it
  (an error without groups) and `"random"` (`--split-by random`) splits the images one by one;
  the check then warns.
- The parts have the shares you set as closely as whole groups allow. The log and
  `state.preprocessing.split` say how many images and groups each part has.
- Without such names, the check compares neighbouring images and warns when many of them look
  alike, as in a video.
- A dataset that brings its own split (folders `train` and `val`) is used as it is.

#### Training without validation data

A validation split of 0 (`val_split: 0`, `--val-split 0`), or a dataset from the *Data* tab
whose split has no validation rows, trains on everything that is not test data. What changes:

- After every epoch only the **training** loss (and accuracy) is known; the validation values
  in the history are null, and the curves, tiles and the table of the run view show the
  training values only.
- The weights of the **last epoch** are kept: there is no best epoch, so *Keep the best
  weights* has no effect (the run message says *"No validation data, so the weights of the
  last epoch were kept."*).
- **Early stopping** and a **hyperparameter search** need validation losses to compare. The
  training settings, `check_training` and `start_training` refuse them with *"Early stopping
  needs validation data …"* or *"A hyperparameter search needs validation data …"*. (A
  [classical model](#classical-models)'s search cross-validates on the training rows instead.)
- The final model is measured on the **test** data, if there is some. With neither validation
  nor test data, the final evaluation measures the training rows instead (`evaluation.training`;
  the run view labels it *Training (optimistic)*): the model has learned from these rows, so the
  numbers do not say how well it works on new data. Classical models follow the same rules.
- A segmentation shows its preview images from the test images (without them: the training
  images); explanations and the *Use a sample* rows of the prediction form take test rows
  (without them: training rows) instead of validation rows.
| Shapes, Cells | `val_split` of its 400 training images | always its 100 test images; `test_split` is not used |
| Sentiment, Key lookup, Topics | `val_split` of its training texts | always its test texts; `test_split` is not used |
| Images with masks | `val_split` of the data, or the folder `val` | `test_split` of the data, or the folder `test` (none without it) |
| Datasets from the *Data* tab | the split made there | the split made there; `val_split` and `test_split` are not used |

The official test images of the built-in datasets are never used to choose an epoch or a trial,
so their test result is not optimistic. With 20 % validation, MNIST trains on 48,000 images,
validates on 12,000 and tests on the 10,000 official test images.

Normalisation statistics (CSV features and targets, converted images) are computed from the
training part only. With *Max. samples*, validation and test data shrink in proportion.

### Regression metrics

The loss of a regression is, by default, the mean squared error of the standardised target
(the target minus its mean on the training data, divided by its standard deviation there), so
it does not depend on the units of the data; the mean absolute error and the Huber loss (see
[Losses](#losses)) are computed on the standardised target as well. Every regression run, of
a neural network or a [classical model](#classical-models), also reports two numbers on the
validation data (per epoch) and on the test data:

- **RMSE**, the root mean squared error in the units of the target column (a price in euros,
  a temperature in °C …).
- **R²**, the coefficient of determination: `1 − SS_res / SS_tot`, the sum of the squared
  errors divided by the sum of the squared differences of the targets from their mean, both
  on the validation (or test) rows themselves. 1 is a perfect fit, 0 is no better than always
  predicting that mean, and it is negative for a network that predicts worse than that, for
  example in the first epochs. It is the same number as scikit-learn's `r2_score` (with
  several outputs, their mean R²), and it is not given (null, *–*) when all targets of the
  split are equal.

The run view shows both next to the loss, per epoch in a curve and in the table of the
epochs, and in the table of the trials of a search; the list of runs shows the test R²
(without a test set, the validation R²). Runs of older versions of Brick DNN have no R² for
neural networks.

### Metrics of the finished model

When a classification or regression run completes, the kept weights (in a search: those of the
best trial; a [classical model](#classical-models): the fitted model) are measured once more,
on the validation rows and, if there is a test set, on the test rows. The run view shows them
under **Metrics**, validation and test side by side; `brickdnn train` prints them as a table at
the end. The validation numbers come from the rows that chose the kept epoch (and the best
trial), so they are slightly optimistic; the test numbers are the ones to report. Stopped and
failed runs, segmentations ([their own metrics](#metrics)) and networks with several outputs
get none, and runs of older versions show nothing new.

**Classification**

- **Confusion matrix**: how many rows of each true class (row) were predicted as each class
  (column); the diagonal is right. The run view colours every cell by its share of the true
  class (so small and large classes read alike) and shows the counts or, switched, that
  share; hovering a cell shows both. With more than 50 classes (CIFAR-100, say) no matrix is
  kept; the ten most confused pairs (true → predicted, with their count) are shown instead.
- Per class: **precision** (of the rows predicted as the class, the share that is right),
  **recall** (of the rows of the class, the share that was found), **F1** (their harmonic
  mean) and **support** (rows of the class). A class that was never predicted has no
  precision, one without rows no recall (*–*); the averages count them as 0, like
  scikit-learn with `zero_division=0`. The table sorts by any column.
- **Accuracy** (share of right predictions), **balanced accuracy** (the mean recall over the
  classes that occur: 50 % for a model that always predicts the larger of two classes, however
  unbalanced they are), **macro F1** (the mean F1 over the classes that occur in the true or
  predicted labels) and **weighted F1** (weighted by support).
- **Log loss**: the cross-entropy of the predicted probabilities, the classification loss of
  both families. With another [loss](#losses) it differs from the run's loss.
- **Top-3 / top-5 accuracy**: the share of rows whose true class is among the 3 (5) most
  probable ones; only with more than 3 (5) classes.

**Binary classification** (two classes: a neural network with two outputs, or a classical
classifier of two classes; a network with one output is trained as a regression) adds a
threshold analysis. The second class is the *positive* one (the one whose probability is
compared with the threshold: in alphabetical order of text labels, index 1 for class indices,
so `fraud` before `ok` makes `ok` positive; name the classes so the rare one comes second, or
use 0/1). The model gives every row a probability of the positive class, and a row is
predicted positive when that probability is **at least the decision threshold**. 0.5 is the
same as the most probable class, but on imbalanced data (2 % fraud, say) it often finds few
of the rare class: a lower threshold finds more of it (higher recall) and raises more false
alarms (lower precision).

- **ROC AUC**: the area under the ROC curve (recall against the false-positive rate over all
  thresholds); 0.5 is guessing, 1 is perfect. It does not depend on how rare the positive
  class is.
- **PR AUC**: the area under the precision-recall curve, as average precision (scikit-learn's
  `average_precision_score`). On imbalanced data it says more than ROC AUC; a model that
  guesses gets the share of positives.
- **The decision threshold** under *Metrics*: a slider over the measured thresholds shows
  precision, recall, F1, the false-positive rate and the counts (true and false positives
  and negatives) on the validation and the test rows, and the precision-recall and ROC curves
  mark the chosen point. Two buttons jump to the suggestions: the threshold with the **best
  F1** and the **highest threshold with a recall of at least 80 %**. *Use this threshold for
  predictions* saves it on the run: from then on its predictions (the prediction panel, the
  [REST API](api.md) and the MCP tool `predict`) use it. Only who started the run can change
  it; everyone who sees it sees which threshold the predictions use.
- The thresholds and the suggestions come from the **validation rows**, and the test rows are
  measured at the same thresholds, so a threshold picked on validation can be checked on
  test. Without validation rows they come from the test rows (then the test numbers of the
  threshold you pick are optimistic), without either from the training rows (optimistic, as
  all numbers of such a run). `evaluation.binary.source` says which.
- Per split at most 199 thresholds are kept: 0, 0.01 … 1, the probabilities of 48 evenly
  spaced positive and negative rows (where the curve changes on rare classes) and the two
  suggestions; the AUCs are computed from all rows.

Runs of older versions have no threshold analysis; their predictions take the most probable
class (threshold 0.5) as before. Explanations (*Explain*) explain the most probable class,
not the thresholded decision.

**Regression** (in the units of the target column; a neural network's standardised target is
turned back first):

- **MAE** (mean absolute error), **MSE** and **RMSE** (mean and root mean squared error),
  **R²** (see [above](#regression-metrics)), **median absolute error** (half of the rows are
  closer) and **max error** (the worst row).
- **MAPE**, the mean absolute percentage error, only when no target is close to 0: it is left
  out (*–*) when a target is 0 or smaller in size than 1 % of the mean absolute target, because
  the relative error of such a row would dominate the mean.
- **Residuals** (predicted − actual): the 5 %, 25 %, 50 %, 75 % and 95 % quantiles, and a
  scatter plot of predicted against actual values (up to 500 evenly spaced rows; on the
  dashed line the prediction is exact).

**Loss**: the run's [loss](#losses) of the kept epoch on the training rows (the mean over the
batches of that epoch, as in the curves; classical models: the fitted model on its training
rows), on the validation rows and on the test rows. Per epoch, the train and validation loss
and, for classification, the train and validation accuracy are in the curves and in *Values
per epoch*.

The evaluation costs one more pass over the validation rows (the test rows are collected while
they are tested). It is stored in the run state (`evaluation`, see the [REST API](api.md)).

### Early stopping and the kept weights

Training longer does not always help: once the network starts to memorise the training data
(overfitting), the validation loss goes up again. Brick DNN therefore remembers the weights of
the **best epoch** and keeps those at the end: they are measured on the test set and saved as
`weights.pt`, and the run view says which epoch they come from (`weights_epoch` in the run
state). Switch *Keep the best weights* off (`restore_best: false`, `--no-restore-best`) to
keep the weights of the last epoch instead.

The best epoch is the one with the **lowest validation loss** (of the chosen [loss](#losses)).
*Best epoch by* (`select_by`, `--select-by`) chooses another value on the validation data:
`accuracy`, `balanced_accuracy` or `macro_f1` for a classification, `rmse` or `r2` for a
regression, `iou` or `dice` (without the background) for a segmentation. That helps when the
loss goes up again while the result you care about still gets better.

With **early stopping** (*Patience* N, `patience`, `--patience N`), the training ends when no
better epoch has come for N epochs in a row, for example *"Stopped early after epoch
12: no improvement for 5 epochs; kept the weights of epoch 7."* Such a run counts as completed
and is tested like any other. Early stopping is off by default, so every epoch is trained.

A run you stop yourself also keeps the weights of the best epoch so far (or, without *Keep the
best weights*, those of the moment it stopped).

### Hyperparameter search

Instead of guessing the learning rate or batch size, let Brick DNN try several values. A search
trains the network several times (*trials*), each time with other values for the chosen
settings and otherwise the normal settings (every trial runs the full number of epochs).

- **Random search** draws the given number of trials. Learning rate and weight decay are given
  as a range (for example 0.0001 to 0.01) and drawn on a logarithmic scale; batch sizes and
  optimizers as lists of values to choose from. If the lists only allow fewer combinations
  than trials, each combination is tried once.
- **The loss** can be searched too: `loss` as a list of losses of the task
  (`["cross_entropy", "weighted_cross_entropy", "focal"]`), and `focal_gamma`,
  `label_smoothing` and `huber_delta` as lists or ranges (`{"min": 0, "max": 3}`, drawn
  evenly; `"scale": "log"` on a log scale). A setting of a loss needs that loss in the
  trials. Losses of different kinds cannot be compared, so a search over the loss is
  refused with the objective metric `loss`: rank it by PR AUC, balanced accuracy, macro F1
  or, for a regression, RMSE or MAE. Searching only a setting of one loss (say
  `focal_gamma`) by the loss is allowed with a warning, since the setting changes the loss
  itself.
- **Grid search** tries every combination of the listed values, at most 100 (in the editor,
  the learning rates are then picked from a list as well).
- All trials use the same training and validation data and start from the same initial
  weights with the same order of batches, so only the settings make the difference.
- Every trial keeps the weights of its best epoch (see
  [above](#early-stopping-and-the-kept-weights)) and may stop early; the trial whose kept
  weights have the best **objective metric** wins, by default the **lowest validation loss**
  (see [below](#the-objective-metric)). Its weights are saved, its curves are shown, and it is
  the model that is measured on the test set.
- A trial whose loss becomes NaN or that runs out of memory (for example with a large batch
  size) is marked as failed; the search continues with the next one.
- Stopping a search keeps the best trial finished so far (during the first trial: its best
  epoch so far).

In the editor, switch on **Hyperparameter search** in the settings and tick the settings to
tune; the normal fields of those settings are then filled in by the search. The run view lists
every trial with its settings and result, the best one highlighted. A search
takes as long as all its trials together: start with few epochs or *Max. samples* to find the
region of good values, then train once with them. The compute estimate counts every trial.

#### The objective metric

What ranks the trials can be chosen (*Objective metric* in the search settings, `metric` in
the API, `--metric` on the command line). Its direction follows from the metric:

| Metric | `metric` | Better | For |
| ------ | -------- | ------ | --- |
| Loss (the run's [loss](#losses): by default the cross-entropy, or the MSE of the standardised target) | `loss` (default) | lower | every task |
| Accuracy | `accuracy` | higher | classification |
| Balanced accuracy | `balanced_accuracy` | higher | classification |
| Macro F1 | `macro_f1` | higher | classification |
| ROC AUC | `roc_auc` | higher | two classes |
| PR AUC (average precision) | `pr_auc` | higher | two classes |
| RMSE | `rmse` | lower | regression |
| MAE | `mae` | lower | regression |
| R² | `r2` | higher | regression |
| IoU without the background | `iou` | higher | segmentation |
| Dice without the background | `dice` | higher | segmentation |

The metrics other than the loss need a single class output or a single value output (the
networks that get a [final evaluation](#metrics-of-the-finished-model)) and are computed like
there, or a segmentation ([its metrics](#metrics)). The check refuses a metric the data does
not have, e.g. *"The objective metric ROC AUC needs two classes, this data has 3. Possible:
loss, accuracy, …"*. On imbalanced data, balanced accuracy, macro F1 or PR AUC rank the trials
better than the accuracy, and they are the metrics to compare trials (or runs) with different
[losses](#losses). Within a trial of a neural network the kept epoch is still the one
of *Best epoch by* (by default the lowest validation loss); the metric only ranks the trials.
Metrics that are not in the history (balanced accuracy, macro F1, the
AUCs, MAE) cost one more pass over the validation data per trial. Every trial stores its value
as `score` (see the [REST API](api.md)); the run view shows it in a column of the trial table
and names the metric and its direction above it. Runs of older versions have no `score`: their
trials were ranked by the loss.

Tuning parameters of the layers of a network (e.g. the size of a `Linear` layer) is not
possible: the weights and the exported code of a run belong to the network it was started
with.

#### Searching a classical model

A [classical model](#classical-models) searches over the parameters of its brick instead of
training settings. Tick them under **Hyperparameter search** in its training settings and give
a range or a list of values; each model starts with sensible defaults:

| Model | Parameters (searched by default in bold) |
| ----- | ---------------------------------------- |
| Gradient boosting | **`learning_rate`** (0.01 to 0.3), `max_iter`, **`max_leaf_nodes`** (15 to 127), `max_depth` (`null`: no limit), **`min_samples_leaf`** (5 to 100), `l2_regularization`, and for the classifier `class_weight` (`none`, `balanced`) |
| XGBoost | **`learning_rate`**, `n_estimators`, **`max_depth`** (3, 6, 9), **`min_child_weight`** (1 to 10), `subsample`, `colsample_bytree` (0.5 to 1), `reg_alpha`, `reg_lambda`, and for the classifier `scale_pos_weight` |
| LightGBM | **`learning_rate`**, `n_estimators`, **`num_leaves`** (15 to 127), `max_depth`, **`min_child_samples`** (5 to 100), `subsample`, `colsample_bytree`, `reg_alpha`, `reg_lambda`, and for the classifier `class_weight` |
| CatBoost | **`learning_rate`**, `iterations`, **`depth`** (4, 6, 8), **`l2_leaf_reg`** (1 to 10), and for the classifier `auto_class_weights` |
| SVC, SVR | **`C`** (0.1 to 100), **`gamma`** (0.001 to 1; also `scale` and `auto` in a list), `kernel` (`linear`, `poly`, `rbf`, `sigmoid`), SVR `epsilon`, SVC `class_weight` |
| Gaussian process regression | **`alpha`**, `normalize_y`, `n_restarts_optimizer` |
| Gaussian process classification | **`n_restarts_optimizer`** |

A Gaussian process has little to tune: its fit optimises the kernel hyperparameters itself
(see [Classical models](#classical-models)), so a search only varies what the fit does not.

- A **range** `{"min": 0.01, "max": 0.3}` is drawn on a log scale (`"scale": "linear"`:
  evenly); a log range needs a minimum above 0, so a range that starts at 0 (e.g. `epsilon`,
  `l2_regularization`) needs `"scale": "linear"`, or use a list such as `[0, 0.1, 1]`.
  Parameters that are whole numbers (`max_iter`, `max_leaf_nodes`, …) are drawn as whole
  numbers. **Lists** give the values to try. **Grid search** needs lists (at most 100
  combinations).
- The trials are compared on the **validation rows**: each trial is fitted on the training
  rows and measured on the validation rows, and the best trial's model is the one that is
  kept (it already is fitted on all training rows).
- With **cross-validation** (*Cross-validate on the training rows*, `cv_folds`: 2 to 10) the
  training rows are split into k folds, stratified by class for a classifier, and every trial
  is fitted k times, each time without one fold; its metric comes from the predictions of
  every training row by the model that did not see it. The best trial is then fitted once more
  on all training rows. The validation rows are not used by the search at all, so their result
  is not optimistic. **Without validation rows** (a validation split of 0, or a prepared split
  without them) the search always cross-validates, with 5 folds unless `cv_folds` says
  otherwise; the check says so as a warning.
- The kept model is measured, evaluated (with the threshold analysis of two classes),
  saved and used for predictions and downloads like the model of a single fit; the evaluation
  says which trial it is (`evaluation.trial`). The trial table shows the parameters of every
  trial and, with cross-validation, the cross-validated results (*CV loss*, …).
- The **compute estimate** counts every fit: trials × folds plus the final fit with
  cross-validation, trials without.
- A trial that fails (for example an SVC whose calibration needs more rows of a class than a
  fold has, or a combination the brick refuses) is marked as failed and the search goes on.
- **Stopping** keeps the best trial so far: its model is saved (with cross-validation it is
  fitted on all training rows first, which cannot be stopped), but, like a stopped network, not
  tested or evaluated. A fit that is running when the stop comes cannot be interrupted: the
  server leaves it and ends the training process once the best trial is saved. Before the
  first trial has finished, nothing is saved.
- The parameters of the brick in the editor do not change: apply the best values from the
  trial table to the brick to fit it again without a search.

### Using the trained weights

The weights belong to the exported script of the same network (class `NeuralNetwork`):

```python
import torch
from small_cnn import NeuralNetwork      # the downloaded script

model = NeuralNetwork()
model.load_state_dict(torch.load("small_cnn.pt"))
model.eval()
```

Prepare new inputs the same way as during training. The values that this needs are saved with
the weights: in the run view, download **Preprocessing (.json)** next to the weights
(`brickdnn train` writes `<name>.preprocessing.json` next to `<name>.pt`). It holds the
normalisation (mean and standard deviation per image channel or CSV column, computed from the
training part only), the image size and layout or the CSV feature columns and target, and the
class names. *How to use the weights* in the run view shows the code for one input.

The server can also predict with the weights, without downloading them:
`POST /api/training/runs/<id>/predict/` (see [api.md](api.md#training-login-required)) or the
MCP tool `predict`. It prepares the inputs like the training data and runs the network in a
separate process, like a training. AI assistants get the weights with `get_weights_download`:
a download link valid for 15 minutes, the model code, the preprocessing and a snippet like the
one above (see [mcp.md](mcp.md#downloading-the-weights)).

### Predicting in the web app

A finished or stopped run with weights has **Predict** in the action bar under its summary,
next to the weights download and a ⋯ menu (*Load into editor*, *Delete*); it opens the
prediction form right there. Everyone who can see the run can use it, also viewers of a
shared project:

- **Tables** (CSV files, datasets from the Data tab): a form with one field per input column
  (numbers, a list of the known categories, a date picker for dates, true/false). **Use a
  sample** fills in a row of the validation data (of the dataset for uploaded CSV files, whose
  split is not stored) and shows its actual value next to the prediction. **Paste CSV rows**
  takes a header line and up to 300 rows (`,` or `;` separated), sent in requests of 64 rows;
  the results table can be downloaded as a CSV file with the inputs and the predictions. More
  rows are predicted from a file (below). Classification shows the class, its probability and
  the top 3 classes; regression the value in the units of the target, a Gaussian process with
  ± its standard deviation.
- **Images** (built-in sets, image folders): drop or choose an image file; it is resized to
  the training size (and turned grayscale for one channel) in the browser, then normalised by
  the server like the training images. Grayscale sets of at most 64×64 pixels (MNIST,
  Fashion-MNIST) can also be **drawn**: the drawing is scaled into the inner 20×20 of 28×28
  pixels and centred by its centre of mass, like the MNIST digits (white on black). The panel
  shows what the network gets.
- Runs trained on random test data only get a note: their predictions mean nothing.

Errors of the server appear next to the field they are about. Predictions use compute; when a
budget is used up, the panel says so and the server refuses them.

### Predicting a file

**Predict a file** in the same panel takes a whole CSV file, e.g. the test file of a
competition: every run trained on a table can (neural networks, classical models, hybrid
networks, ensembles of runs). The browser uploads the file as it is, the server predicts
every row and keeps a result file to download. Once a file is chosen, the options of the
result appear:

- **Columns of the result**: all columns of the file (default) or only chosen ones, typically
  an id, each followed by the prediction.
- **Name of the prediction column** (`prediction`; the name of the target column when the
  file does not have it).
- Classifiers, **what is written**: the class, the probability of one class (for metrics such
  as AUC or log loss; the second class of a binary classification by default) or the
  probabilities of all classes, one column per class named like the class. The class follows
  the run's decision threshold. Regressions write the value in the units of the target.

The columns are matched by name; their order does not matter, and other columns (an id, a
name …) are ignored by the model but can be kept in the result. A run trained on a dataset
from the Data tab takes the columns of the imported source table and applies its data
preparation with the values it learned (so missing values are filled as in the training,
[raw rows](#raw-rows-for-datasets-from-the-data-tab)); a file with the prepared feature columns
works too. Delimiter (`,` `;` tab `|`) and text encoding (UTF-8, UTF-16, Windows-1252) are
detected like at the import, a file with `;` usually has decimal commas, and a file without a
header line is read by position like a training file without one. A file without one of the
model's columns is refused with the names of the missing columns.

The result has the same rows in the same order (empty lines are no rows). A row that cannot
be predicted (a value that is not a number, too few values, no value in a feature after the
preparation) keeps its place with an empty prediction; the summary counts these rows and lists
the first 20 with the reason. The panel shows the first 20 rows of the result, how many rows
each class got (or the range of the values), warnings of the preparation (e.g. categories the
training never saw) and, **if the file has the target column**, the metrics on it: accuracy,
log loss and for two classes the ROC AUC, or RMSE, MAE and R². They are left out for a
regression when the data preparation changes the target column, because the file's values are
then in other units than the predictions.

*A submission for a competition:* choose the test file, **Only chosen** with the id column,
name the prediction column like the sample submission does, for a metric on probabilities
choose the probability of the positive class, predict, download.

Limits: a file may have `BRICKDNN_PREDICT_FILE_MAX_MB` (200 MB, and never more than a dataset
upload, `BRICKDNN_MAX_UPLOAD_MB`) and `BRICKDNN_PREDICT_FILE_MAX_ROWS` (1,000,000) rows, and
predicting it may take `BRICKDNN_PREDICT_FILE_TIMEOUT` (270) seconds; one file is predicted at
a time per `BRICKDNN_MAX_PREDICTIONS`, in a process of its own that reads the file in chunks
of 2,000 rows, so its memory does not grow with the file. The CPU time counts as a prediction
against the budgets of who asks, like single predictions, and a used-up budget refuses the
file. **Both files are temporary**: the uploaded file is deleted as soon as the prediction
has ended, the result with its download, and at the latest
`BRICKDNN_PREDICT_FILE_KEEP_MINUTES` (60) after it was made. They do not count as storage.

### Raw rows for datasets from the Data tab

A network trained on a dataset exported from a data preparation takes the *prepared* columns
(one-hot columns, date parts, scaled values …). It can also predict **raw rows**: rows in the
columns of the imported source table, before the steps (`input_format: "raw"` in the API and
the MCP tool, **Raw columns** in the web app, the default there). The server prepares them
exactly like the training rows, with the values the preparation learned from them, then
predicts:

- **What is stored.** The export keeps the preparation next to the dataset
  (`datasets/<id>/prepare/recipe.json`): every step with its settings and what it learned
  (means, medians, categories, bounds, KNN reference rows …), the source columns with their
  types and the categories of the training rows, and a few validation rows as samples. Tables
  joined by the preparation are stored with it as they were at the export (`prepare/sources/`),
  so later changes or the deletion of a source do not change the predictions. A run keeps its
  own copy when its dataset is deleted. Datasets exported before this feature have no such
  folder: export the preparation again for raw rows.
- **Exactly like the training rows.** The steps run as the code of the pandas script that the
  Data tab exports (`Step.to_pandas`, with the learned values as constants), which reproduces
  the training table; preparing the training's own source rows this way gives the rows of the
  exported dataset, value for value. Nothing is learned from the new rows: a row predicted
  alone gets the same values as in a batch.
- **Steps that change rows.** Removing duplicates, sorting, class balancing and the removal of
  outliers from the training rows are skipped: every row you send is predicted, in order.
  Filters (filter rows, drop rows with missing values, removing outliers from all rows) keep
  the row and add a warning that the training data had no rows like it; a filter or missing
  value check on the target is left out. A join looks the row up in the stored table (the
  first match if a key is repeated); a row without a match gets missing values there. An
  append step adds only the columns it created.
- **Columns.** Send the source columns as imported (the target is optional and ignored).
  Numbers can use the decimal mark of the file, dates are best written `2024-05-31` (or
  `2024-05-31T14:30`), booleans `true`/`false`. Columns the preparation drops before reading
  them are not needed. Columns that are left out count as missing values (with a warning);
  unknown columns, values of the wrong type and rows with an empty feature after the
  preparation are refused, with one message per row and column. A category that the training
  rows did not have is a warning (one-hot encoding gives all zeros, ordinal −1 …).

Raw rows count against the same limits as other predictions (64 rows per request, the rate
limit and compute; preparing them in the web server counts as prediction compute too).

## Ensembles

Finished runs can be combined into one model, an *ensemble*. A neural network and a gradient
boosting model trained on the same table often make different mistakes; together they can do
better than either. An ensemble is used like a run: it has metrics, the threshold analysis and
its own decision threshold, and it predicts in the web app, over the REST API and over MCP.

**Members.** 2 to 10 finished runs (completed, or stopped with weights) that you can see: your
own and those of your shared networks. They must

- solve the same task: classifications with the same classes (a network with more outputs
  than the dataset has classes has other classes), or regressions;
- be trained on the **same dataset made in the Data tab**. Its stored split gives every
  member the same validation and test rows, so their predictions line up row by row. CSV
  files uploaded without a preparation split their rows anew for every run and cannot be
  used; nor can image and segmentation runs or runs on random test data.

Neural networks and classical models can be mixed; that is the point. The server checks all
of this and says which run does not fit and why.

**Methods.**

- **Weighted average** (the default): the members' class probabilities (or predicted values)
  averaged with weights. The weights start equal; they are scaled to add up to 1. Who created
  the ensemble can change them later in its run view (or with `PATCH …/ensemble/`): the
  ensemble is measured again on the members' saved predictions, without predicting again.
- **Stacking**: a small model learns how to combine the members, from their predictions of the
  **validation rows**: a logistic regression for a classification (on each member's
  probability of the second class with two classes, on all its probabilities otherwise) and a
  ridge regression for a regression (on the predicted values), both with scikit-learn's
  defaults. It is measured on the **test rows**. Its numbers on the validation rows come from
  the rows it was fitted on, so they are optimistic; if the dataset has no test rows, all its
  numbers are, and the run view and `get_training_run` say so. Stacking needs validation rows.

**Combining.** In the list of runs, **Combine runs** lets you select finished runs and
**Combine into an ensemble** opens a dialog for the name, the method and the weights. With an
open network you own or edit, the ensemble belongs to it like a training started there. The
REST API (`POST /api/training/ensembles/`) and the MCP tool `create_ensemble` do the same.

**What happens.** The ensemble runs like a short training (in the queue when the server has a
training worker; it can be stopped while it runs): every member predicts the validation and
test rows of the dataset (without either: its training rows, optimistic like any run without
them), the predictions are kept in the run directory (`ensemble.npz`), combined and measured
with the same final evaluation as a run, including the threshold analysis of two classes.
Every member is measured on the same rows too, even if it was trained with *Max. samples*
(which shrinks its own validation and test rows), so the comparison is fair. This is cheap,
but its CPU time counts like a training's against the budgets.

**The run view** of an ensemble shows its members (with links to their runs), the method and
the weights, a table that compares every member with the ensemble on the validation, test (or
training) rows (accuracy, balanced accuracy, macro F1, ROC AUC with two classes and log loss;
RMSE, MAE and R² for a regression; the best value of each column is green), the ensemble's
metrics with the decision threshold, and **Try the ensemble: predict**.

**Predictions.** Raw rows are prepared once, with the preparation of the dataset (the members
share it). Every member then predicts them in a prediction process of its own, one after the
other; the ensemble combines their probabilities (or values) and applies its own decision
threshold. With `members: true` (the switch *Show what each member predicts* in the web app)
the answer also has what each member predicted, each with its own threshold. Ensembles take
rows as in the CSV file or raw rows, not images, and not `input_scale` `normalized` (their
members standardise the columns each in their own way). The CPU time of all members counts for
the ensemble.

**Deleting.** A run cannot be deleted while an ensemble you can see uses it: delete the
ensemble first (which keeps its members). If a member goes another way (its owner deletes a
run of a shared network that is part of someone else's ensemble, or deletes their account),
the ensemble keeps its results but cannot predict any more and names the member that is gone.
The automatic clean-up of old runs keeps the members of an ensemble as long as the ensemble
exists.

An ensemble has no weights, code or explanations of its own: its members have them.

## Text classification

Networks that read **token ids** (an Input with data type `long` followed by an `Embedding`
layer, like the examples *Transformer text classifier* and *LSTM text classifier*) train on
three built-in text datasets. They are generated on the server like Shapes and Cells (nothing
is uploaded or downloaded), the same on every machine, and small enough for a CPU: ten
epochs of the Transformer example take about a minute.

| Dataset | id | Texts (training + test) | Vocabulary | Tokens per text | Classes | What it tests |
| ------- | -- | ----------------------- | ---------- | --------------- | ------- | ------------- |
| **Sentiment** | `sentiment` | 6,000 + 1,000 | 151 words | 24 | 2: negative, positive | Word order: negations and "but" |
| **Key lookup** | `lookup` | 12,000 + 2,000 | 289 tokens | 10 | 10: the digits 0–9 | Retrieval: attention |
| **Topics** | `topics` | 3,000 + 1,000 | 161 words | 64 | 4: science, sports, cooking, travel | Words, in any order (easy) |

- **Sentiment**: short reviews like *"the soup was not very tasty but the staff was
  friendly"* (positive). A negation (*not*, *never*, *hardly*) in front of the adjective flips
  it, an intensifier (*very*, *really* …) does not; in *"… but …"* the second half decides, in
  *"… and …"* both halves agree. The same words in another order can mean the opposite, so an
  average of the word embeddings stays at chance (about 50 %), while a network that reads the
  order learns it.
- **Key lookup**: eight pairs, each one token of a letter and a digit, then a question:
  *"c7 x2 m4 f9 a1 q5 z0 k3 ? x"* is answered by the digit of the pair with the asked key, *2*.
  Self-attention compares the question with every pair and reads the digit of the one that
  matches; an average of the embeddings knows which pairs occur, but not which one is asked
  for, and an LSTM has to remember all eight pairs.
- **Topics**: 40 to 64 words of filler (*the, and, after, people …*) with topic words
  (*oven, garlic, sauce …*) and a few words of another topic. Recognising the topic needs no
  order: a first dataset that every text network learns quickly.

Every text is padded with the token `<pad>` (id 0) to its length; id 1 is `<unk>`, which only
occurs in texts typed in for predictions (words that are not in the vocabulary). Validation
data is taken from the training texts (`val_split`), the test texts are the test set, like
the official test split of the other built-in datasets.

**The network** needs an Input of shape `L` (the tokens per text) with data type `long`, an
Embedding whose vocabulary size (`num_embeddings`) is the size of the vocabulary, and one
output per class. The check of the training says what does not fit and offers the fix (see
[Adapting the network](#adapting-the-network-to-the-data)): choosing *Built-in → Key lookup*
for the Transformer example sets its Input to 10 tokens, its Embedding to 289 words and its
last layer to 10 outputs. The Transformer example fits Topics as it is (its Embedding of
10,000 words gets a warning and a fix: only 161 are used). An empty canvas gets a small
Transformer for the chosen dataset.

What the examples (with the fixes) reach after ten epochs on a CPU (default settings,
batch size 64, 20 % validation; test accuracy), next to an average of the word embeddings
(Embedding → SequencePool *mean* → Linear → ReLU → Linear):

| Dataset | Transformer example | LSTM example | Average of the embeddings | Chance |
| ------- | ------------------- | ------------ | ------------------------- | ------ |
| Sentiment | 98 % | 100 % | 52 % | 50 % |
| Key lookup | 99 % | 38 % | 33 % | 10 % |
| Topics | 98 % | 98 % | 100 % | 25 % |

**Predictions** in the run view take texts, one per line (or a test text of the dataset):
they are lower-cased and split into words and punctuation marks, looked up in the vocabulary
of the training (`preprocessing.vocabulary` of the run) and cut or padded to the length. The
answer shows the words the network read, unknown words as `<unk>`. The REST API and MCP's
`predict` take `inputs` as texts (strings) or lists of token ids and return `tokens` and
`unknown_words` with every prediction. The download's `how_to_use` contains the vocabulary and
an `encode()` function that turns a text into token ids the same way.

**The generated script** of a network that fits one of the datasets (its Input length, enough
words in its Embedding, one output per class) contains the generator of the datasets
(`brickdnn/training/textsets.py`, standard library only) and trains on the same texts:
`python net.py --train --epochs 10` (80 % of the training texts for training, the rest for
validation, then the test texts), `python net.py --predict "the soup was not good"`. The
option `dataset` of the code generation chooses one of them. On the command line,
`brickdnn train --example transformer_classifier --data topics` trains the example as it is.

## Image segmentation

A segmentation network gives every pixel of an image a class instead of one answer for the
whole image: its output is as high and wide as its Input. Load the example **U-Net (image
segmentation)**, press **Train**, choose **Built-in → Shapes** and start: it fits as it is
(Input `3, 64, 64`, four classes) and reaches an IoU of about 74 % without the background
(80 % with it) in ten epochs on a CPU.
**Built-in → Cells** has three classes: choosing it sets the last layer of the example
(`mask`) to 3 output channels (see [Adapting the network](#adapting-the-network-to-the-data);
the check warns about the fourth channel and offers the fix if it was not applied).

![A finished U-Net run on Shapes: the IoU of every class and, for validation images, the true and the predicted masks](images/training-segmentation.png)

### Datasets

**Shapes** is built in and generated on the server (nothing is uploaded or downloaded): 400
training and 100 test images of 64×64 pixels with one to three squares, circles and triangles
on a noisy background, and for every pixel its class (*background*, *square*, *circle*,
*triangle*). The colour of a shape hints at its class (squares are bluish, circles reddish,
triangles greenish), but the hues overlap, so a network needs the outlines for the rest. That
makes it quick to learn; it shows that a network trains, not how good it is on photos.

**Cells** is built in and generated on the server as well: 400 training and 100 test images
of 96×96 pixels that look like fluorescence microscopy. Two to seven cells lie on a dark,
slightly tinted background with sensor noise and vignetting; a cell is an ellipse of random
size, aspect and rotation, stained pink to magenta, with its nucleus, a smaller blue to violet
ellipse, a little off its centre. Most cells lie apart, some touch each other or the border of
the image. Images differ in brightness and contrast and the stains in colour, so the outlines
matter, not only the colour. The classes are *background* (81 % of the pixels), *cell* (the
cytoplasm, 16 %) and *nucleus* (3 %): the nucleus is a small class, which shows what the
[losses](#losses) for small classes do. The U-Net example with 3 output channels and the
Input at the size of the images (`3, 96, 96`) reaches after ten epochs on a CPU about 88 %
test mean IoU with the cross-entropy (nucleus 75 %) and about 91 % with *Cross-entropy +
Dice* (nucleus 84 %); at the example's own Input `3, 64, 64` about 86 % (nucleus 70 %).
On the command line, `brickdnn train --example unet --data cells` trains the example as it
is, at 64×64 and with four channels (a warning says that the fourth is never right). For three
channels, save the example as a JSON file, set `out_channels` of the layer `mask` to 3 and
train that file.

**Your own data** is a `.zip` file with the images in a folder `images` and one mask per
image in a folder `masks`. An image and its mask have the same file name; the ending may
differ, and the mask may end in `_mask`, `_label`, `_seg` or `_gt`:

```text
images/001.jpg        masks/001.png
images/002.jpg        masks/002_mask.png
classes.txt           (optional: one class name per line, the first one for the value 0)
```

- The folders may also be called `image`, `imgs`, `img` and `mask`, `labels`, `label`,
  `annotations`, and may lie inside other folders.
- With `train/images`, `train/masks`, `val/images`, `val/masks` (and optionally `test/…`;
  also `images/train`, `masks/train` …) the folders are the split: training uses them
  instead of the validation and test split of the settings. Both a training and a validation
  folder are needed for that; otherwise all pairs are split at random.
- Images may have any size (up to 4096×4096) and are resized to the Input of the network;
  masks are resized with nearest neighbour, so no classes are mixed. A dataset has at most
  20,000 images with masks.

How the **masks** are read is decided once for the whole dataset, from the values that occur
in them:

| Masks | Read as |
| ----- | ------- |
| only black (0) and white (255) | two classes: *background* and *foreground* |
| grey values or palette indices below 32 (a palette PNG counts by its indices, not its colours) | the class of each pixel: 0, 1, 2 …; the value **255 marks pixels to ignore** (they count neither for the loss nor for the metrics) |
| at most 32 other grey values, e.g. 0, 128, 255 | classes in ascending order (0, 128, 255 → 0, 1, 2) |
| colour masks with at most 32 different colours | one class per colour: black first, then sorted by red, green, blue, or in the order of `classes.json` |

Everything else is refused when the file is uploaded, with the reason: no folder of masks, no
image with a mask of the same name, more than 32 classes, masks that are all background, and
masks with many in-between values. The last one is what JPEG compression and smoothed
(anti-aliased) edges do to a mask: save masks as PNG, without smoothing. Images without a
mask and masks without an image are left out and counted, and masks whose size differs from
their image are counted too (they are resized).

`classes.txt` names the classes in the order of their values. `classes.json` does the same as
a list of names, or for colour masks as a list like
`[{"name": "road", "color": [128, 64, 128]}, …]`, which also fixes the order of the classes.
Without either, the classes are called *background*, *class 1*, *class 2* …

A ZIP file with these folders becomes a segmentation dataset by itself; in the API the form
field `kind` (`segmentation` or `images`) says which one is meant when the folders should not
decide. The usual limits of ZIP uploads apply (size, number of files, unpacked size, the
storage of the account).

### Networks

- The **Input** is `channels, height, width` with 1 or 3 channels, at most 512×512.
- The **output** has the height and width of the Input and one channel per class: shape
  `classes, height, width`. For two classes a single channel works too: its value is the
  score of the second class (binary cross-entropy on logits).
- The network ends with raw scores, not with Softmax or Sigmoid.

When the output is smaller than the Input, the check says so and what usually causes it:
convolutions with *valid* padding (use *same*), or pooling layers that no upsampling layer
(`ConvTranspose2d`) undoes; with pooling, height and width must also be divisible
by 2 for every pooling layer (by 8 for the U-Net example). The fixes that
[adapt the network](#adapting-the-network-to-the-data) set the Input shape and the
`out_channels` of the last `Conv2d` or `ConvTranspose2d` layer. A classifier (one answer per
image) is refused on a segmentation dataset and a segmentation network on MNIST or a CSV
file, both with the reason; classical models do not segment.

### Settings, memory and time

- **Batch size.** Every layer keeps its output for all pixels of a batch, so batches are
  much smaller than for classification: 4 to 16 is usual, and the form has a batch size of
  its own for segmentation (8). Small datasets learn faster with small batches: 44 images
  in batches of 16 are only three optimizer steps per epoch. A batch that would need more than
  `BRICKDNN_SEGMENTATION_MEMORY_MB` (default 900 MB) is refused before the start with the
  batch size that fits, e.g. 52 for the U-Net example at 64×64 and 13 at 128×128.
- **Loss.** *Cross-entropy* of every pixel, *Cross-entropy + Dice* (`loss`:
  `cross_entropy_dice`), which adds one minus the Dice score of the predicted probabilities,
  the *weighted cross-entropy* (`weighted_cross_entropy`) with balanced class weights from
  the pixel counts of the training images (or `class_weights`), the *focal loss* (`focal`) or the
  *Dice loss* alone (`dice`), see [Losses](#losses). The
  Dice term or the weights help when a class covers only a few pixels; the check suggests
  them when one class has more than 97 % of the pixels.
- **Few images.** [Change the training images](#changing-the-training-images): the masks turn, flip
  and shift with them.
- **Time.** CPU time grows with the number of pixels. On an otherwise idle CPU, the U-Net
  example needs about 0.05 CPU seconds per training image and epoch at 64×64 (about four times
  that at 128×128): ten epochs on Shapes take about 3 CPU minutes, on Cells at its 96×96 about
  5, on a busy machine up to three times as much. (Cells is 96×96 rather than 128×128 for that
  reason: a nucleus is still about 5 to 15 pixels across.) Use a smaller Input, *Max. samples*
  or fewer epochs for a first try.
- Datasets up to 256 MB (at the size of the Input, one byte per pixel and channel plus the
  mask) are loaded into memory; larger ones are read from disk batch by batch.

### Metrics

After every epoch the validation images are measured, and the test images once at the end:

- **IoU** (`val_fg_iou`, `test_fg_iou`): for each class the pixels that are both predicted and
  truly of that class, divided by the pixels that are predicted or truly of it (intersection
  over union), counted over all pixels of the split together; then the mean over the classes
  that occur in the masks or the predictions, **without the background**. Nearly every network
  finds the background, so with it a poor mask looks good: a network that misses the only
  other class completely would still have a mean of about 50 %. This is the headline number of
  a run.
- **Dice** (`val_fg_dice`, `test_fg_dice`): `2 · overlap / (predicted + true pixels)` per class,
  averaged the same way. It is always at least the IoU.
- **Mean IoU and Dice of all classes** (`val_iou`, `val_dice`, `test_iou`, `test_dice`): the
  same with the background, as other tools often report them. The table of the classes has both.
  The background is class 0 if it is called *background* (or *bg*, *unlabeled*, …; two classes
  from black and white masks always have one). Without a background these are the main numbers,
  as in runs of older versions.
- **Pixel accuracy** (`val_pixel_accuracy`, `test_pixel_accuracy`): the share of pixels with
  the right class. With much background it is high even for a poor network.

The kept weights are those of the epoch with the **lowest validation loss**, as for every
other training, so the kept epoch is not always the one with the highest IoU: choose
*Best epoch by* → *IoU* or *Dice* ([more](#early-stopping-and-the-kept-weights)) for that. A
search can rank its trials by them too (`metric`). The run view shows the three numbers as
tiles and as curves per epoch, a table with the IoU of every class for the kept weights
(validation and test), and the IoU of every trial of a search. Run lists show the
test IoU without the background (without a test set, the validation IoU).

The [exported script](graph-format.md#generated-code) of a segmentation network trains and
measures it the same way on a folder of your images and masks.

### Seeing the predictions

Once the weights are saved (also when a run is stopped), the training predicts the first
eight validation images with the kept weights and saves them as small PNG files in the run
directory (`previews/`): the image as the network got it, its mask, the predicted mask and
the prediction drawn over the image, scaled down to at most 192 pixels. The run view shows
them as **Predictions**, with a legend of the class colours and the IoU and pixel accuracy
of every image. They count as storage of the run (a few hundred KB at most) and are deleted
with it. Everyone who may see the run may see them; in the API:
`GET /api/training/runs/<id>/previews/`.

To predict a new image, send it as a file: `POST /api/training/runs/<id>/predict/` with
`{"image": "<base64 of a PNG or JPEG file>"}` (or the MCP tool `predict`). It is converted and
resized like the training images, and the answer has the share of the pixels of every class
and the predicted class map as a small PNG whose pixel values are the class indices. *How to
use the weights* shows the same in Python: `output.argmax(dim=1)` is the class of every pixel.

### Explaining the trained model

**Explain the model** under the name of a finished run opens explanations of the trained
model and views inside it:
saliency maps, Grad-CAM and occlusion for images, Shapley values, integrated gradients and
permutation importance for CSV data, decision boundaries for models with two input features,
the output of every brick for one sample, the learned filters and weight histograms. The run
view previews the most telling of them in *Why the model decides* (feature importance,
decision boundary, Grad-CAM of a few validation images). They run like predictions (and count
as such); see [explain.md](explain.md).

## Classical models

Besides neural networks, Brick DNN builds and trains classical models for tabular data
(the bricks are described in [graph-format.md](graph-format.md#classical-models)):

| Model | Task | Brick |
| ----- | ---- | ----- |
| Gaussian process regression | predicts a number with its uncertainty | `GaussianProcessRegressor` + optional kernel bricks |
| Gaussian process classification | classes with probabilities | `GaussianProcessClassifier` + optional kernel bricks |
| Support vector regression | predicts a number | `SVR` |
| Support vector classification | classes with probabilities (Platt scaling) | `SVC` |
| Gradient boosting regression | predicts a number | `HistGradientBoostingRegressor` |
| Gradient boosting classification | classes with probabilities | `HistGradientBoostingClassifier` |
| XGBoost, LightGBM, CatBoost regression | predicts a number | `XGBRegressor`, `LGBMRegressor`, `CatBoostRegressor` |
| XGBoost, LightGBM, CatBoost classification | classes with probabilities | `XGBClassifier`, `LGBMClassifier`, `CatBoostClassifier` |

Connect the Input (shape: the number of feature columns) straight to the model; a Gaussian
process may also take a kernel built from kernel bricks (`RBF`, `Matern`, `RationalQuadratic`,
`ExpSineSquared`, `DotProduct`, `WhiteKernel`, `ConstantKernel`, combined with `KernelSum`
and `KernelProduct`). Their hyperparameters are starting values that the fit optimises. The
examples *Gaussian process regression (RBF + noise)*, *SVM classifier*, *Periodic Gaussian
process* and *Gradient boosting classifier* are good starting points.

**Gradient boosting** (scikit-learn's histogram-based `HistGradientBoostingRegressor` and
`HistGradientBoostingClassifier`) adds decision trees one after the other, each correcting
the ones before. It is the usual strong baseline for tabular data, and its time grows about
linearly with the rows, so it suits large tables (hundreds of thousands of rows) where an MLP
plateaus. Its settings: *Learning rate* (0.1), *Max. iterations* (200; one tree per
iteration, or per class and iteration with more than two classes), *Max. leaves per tree*
(31), *Max. depth* (empty: no limit), *Min. rows per leaf* (20), *L2 regularisation* (0),
*Early stopping* (`auto`: on above 10,000 training rows; it holds out 10 % of the training
rows, stratified by class, and stops when their loss has not improved for 10 iterations),
*Random state* (0) and, for the classifier, *Class weights*: `balanced` weights every class
inversely to its frequency, which helps with rare classes (e.g. 2 % fraud cases), where an
unweighted model can reach a high accuracy by hardly ever predicting the rare class. Look at
the balanced accuracy, the recall of the rare class and the confusion matrix in the run's
evaluation rather than at the accuracy. The trees do not need standardised features; the
pipeline standardises them anyway (it does not change the splits), so the saved model has
the format of the other classical models. Missing values have to be filled in first (e.g. in
the *Data* tab), as for the other models.

**XGBoost, LightGBM and CatBoost**, the gradient boosting libraries of tabular competitions,
are bricks too, each for regression and classification (`XGBRegressor`, `XGBClassifier`,
`LGBMRegressor`, `LGBMClassifier`, `CatBoostRegressor`, `CatBoostClassifier`; examples
*LightGBM classifier* and *XGBoost, LightGBM and CatBoost stacked*). Their settings are
short: *Max. trees* (500, CatBoost 1,000), *Learning rate* (0.05), the size of the trees
(XGBoost *Max. depth* 6 and *Min. child weight*; LightGBM *Max. leaves per tree* 31, *Max.
depth* and *Min. rows per leaf*; CatBoost *Depth* 6), *Row sample* and *Column sample*
(XGBoost, LightGBM), L1/L2 regularisation, *Early stopping rounds* (50; 0: off), *Random
state* and for rare classes XGBoost's *Positive class weight* (`scale_pos_weight`, two
classes: e.g. negatives / positives), LightGBM's *Class weights* (`balanced`) or CatBoost's
(`Balanced`, `SqrtBalanced`). Early stopping hands the model the **validation rows** of the
run: it stops adding trees when their loss has not improved for that many rounds and keeps
the best round; the run reports the trees kept (*Boosting iterations*). The validation
metrics are then a little optimistic; the test rows are never used. Without validation rows,
in an ensemble and in a cross-validated search the models fit all their trees (the run log
says so). Hard voting does not take `CatBoostClassifier`. `XGBClassifier` needs training
rows of every class up to the last one (it learns class indices); LightGBM and CatBoost take
any classes.

The libraries are dependencies of the server (`xgboost-cpu`, `lightgbm`, `catboost` in
`requirements.txt`; the Docker image installs `libgomp1` for LightGBM), but the `brickdnn`
package does not need them: the analysis and the generated code work without them, and a
brick whose library is missing gets the check *"XGBoost is not installed on this server, so
XGBoost classification cannot be trained here. Install it with: pip install xgboost"*
(`pip install "brickdnn[boosting]"` for the command line). Their fits use one thread on small
data, like scikit-learn's gradient boosting, and otherwise `OMP_NUM_THREADS` (CatBoost does
not read it, so the engine sets its `thread_count`). Text columns are one-hot encoded in the
*Data* tab first, as for every classical model: the native categorical handling of CatBoost
and LightGBM is not used yet. Explanations (permutation importance, feature attributions)
work as for the other classical models.

In the editor, the bricks are in the *Classical · scikit-learn* part of the palette. A Gaussian
process has two inputs, *features* (from the Input) and *kernel*; kernel connections are
dashed, and the editor refuses a kernel into a data input and data into a kernel input.
Selecting a Gaussian process or a kernel sum and clicking a kernel in the palette connects
the kernel to it. The inspector shows the kernel of the selected brick as scikit-learn code
(for a Gaussian process without kernel bricks, its default kernel), and the toolbar counts
the hyperparameters the fit optimises instead of trainable parameters.

They are trained with scikit-learn by the same runner process, with the same run view,
history and API, but **fitted once instead of epoch by epoch**:

- **Data**: CSV files, datasets from the *Data* tab (with their split) and random test data
  (random rows with a hidden rule: 500 for Gaussian processes, 1,000 for SVMs, 2,000 for
  gradient boosting; 3 classes for classifiers). Images and the
  built-in datasets give a compatibility error. Regression models need a numeric target;
  classifiers take text labels, whole numbers (each value is a class) or the classes of a
  prepared dataset. The check explains mismatches, e.g. *"The target column 'species'
  contains text labels (3 classes), so this is a classification task: use
  GaussianProcessClassifier, SVC, HistGradientBoostingClassifier, XGBClassifier,
  LGBMClassifier or CatBoostClassifier instead of Support vector regression."*
- **Split and scaling**: the same rules as for neural networks (validation split, test split,
  the split of a prepared dataset, *Max. samples*, *Seed*); the random split uses NumPy's
  generator, so the rows differ from a neural run with the same seed. The model is a
  `Pipeline` of a `StandardScaler` and the estimator, and the scaler learns from the
  training rows only.
- **Settings**: only validation split, test split, max. samples and seed apply, and a
  [hyperparameter search](#searching-a-classical-model) over the parameters of the brick.
  Epochs, batch size, learning rate, optimizer, weight decay, device, early stopping and the
  kept weights do not (a Gaussian process optimises its kernel hyperparameters itself).
  Gradient boosting has an early stopping of its own, set on the brick (XGBoost, LightGBM
  and CatBoost: on the validation rows).
- **Size limits**: fitting a Gaussian process takes O(n³) time and O(n²) memory, an SVM
  between O(n²) and O(n³), gradient boosting about O(n) per tree. A Gaussian process
  classifier is much slower than a regression (its Laplace approximation is iterative, and it
  fits one Gaussian process per class when there are more than two). Gaussian process regression is fitted on at most 5,000 training
  rows (`BRICKDNN_GP_MAX_ROWS`), classification on at most 2,000 (`BRICKDNN_GPC_MAX_ROWS`),
  SVMs on at most 50,000 (`BRICKDNN_SVM_MAX_ROWS`), gradient boosting on at most 1,000,000
  (`BRICKDNN_GB_MAX_ROWS`). On small data (fewer than 200,000 training values, rows ×
  features) gradient boosting fits with one thread, otherwise with all threads the training
  may use (`OMP_NUM_THREADS`). Larger training sets are subsampled like with *Max. samples*
  (validation and test shrink in proportion), which the check warns about and the log says;
  a larger *Max. samples* is refused.
- **In the training panel** only the settings above are shown; *Max. samples* says how many rows
  the model is fitted on at most on this server and refuses more. Classical models train even
  when PyTorch is not installed. After the fit, the run shows the fit time, the rows it was
  fitted on, the fitted and the starting kernel with the log marginal likelihood (Gaussian
  processes), the number of support vectors (SVMs) or the boosting iterations (gradient
  boosting: fewer than *Max. iterations* when early stopping ended the fit), and the
  accuracy and loss or the RMSE and R² on the training, validation and test rows, instead
  of loss curves.
- **What is reported**: the status says what happens ("Fitting the Gaussian process on 4,000
  rows …"); there is no progress during the fit. Afterwards the run has one history entry
  (epoch 1): the training and validation loss (cross-entropy of the predicted probabilities,
  or the mean squared error of the standardised target, like for neural networks), the
  accuracy or the RMSE and R², the test result if there is a test set, the fit time, the
  fitted kernel and log marginal likelihood of a Gaussian process (one kernel per class for
  a classifier with more than two classes), the number of support vectors of an SVM or the
  boosting iterations of gradient boosting (`iterations` of at most `max_iterations`), and
  warnings of the fit in the log.
- **Hyperparameters at a bound**: scikit-learn only warns when the optimiser stops at a bound
  of a kernel hyperparameter. Brick DNN compares every optimised hyperparameter with its
  bounds after the fit and reports the ones that ended there (in log space, within 0.1 %) in
  `state.classical.at_bounds`, in the log, in the run's results and in the MCP tool
  `get_training_run`: *"Noise level of white_1 ended at its lower bound 1e-05: the model may
  be overfitting; set custom bounds, e.g. ≥ 0.001."* A noise level or length scale at its
  lower bound usually means the model follows every training point; at the upper bound, the
  fit wanted a larger value (a length scale there often means the kernel does not matter).
  In the builder, a button on the hint switches the brick to *custom bounds* with the
  suggested bound (two orders of magnitude further in, or out for an upper bound) and
  selects it; *Undo* puts the old settings back. Each entry has the brick (`node`, `name`,
  `type`), `parameter`, `value`, `bound`, `side` (`lower`/`upper`), the classes of a
  multi-class classifier, the `suggestion` (new brick parameters) and the `message`.
- **Stopping**: scikit-learn cannot be interrupted, so stopping during the fit ends the
  training process at once and nothing is saved.
- **The model**: the fitted pipeline is saved with joblib as `model.joblib` (download:
  `<run name>.joblib`), with `model.preprocessing.json` next to it. It is a dictionary
  `{"format": "brickdnn-sklearn-1", "model": <Pipeline>, "task", "columns", "target",
  "class_names"}`, the same as the exported script's `--save`, so the script predicts with
  it: `python my_gp.py --predict new.csv --save my-gp.joblib`. In Python:

  ```python
  import joblib

  bundle = joblib.load("my-gp.joblib")  # a pickle: only load files you trust
  mean, std = bundle["model"].predict([[3.0, 120.0]], return_std=True)
  ```

- **Predictions** on the server (REST and MCP) work like for neural networks; classifiers
  return their own probabilities, a Gaussian process regressor also its standard deviation.

### Ensembles of classical models in the graph

Two or more classical models of the same task can be combined by an ensemble brick (palette
category *Ensembles*): `VotingClassifier` (soft voting averages the class probabilities,
hard voting counts the predicted classes; optional weights), `VotingRegressor` (the
optionally weighted average), `StackingClassifier` and `StackingRegressor` (a logistic or
ridge regression learns from the models' predictions for rows they were not fitted on how
much to trust each one; *Cross-validation folds* 5, *Pass the features through* off).
Connect the Input to every model and every model to the ensemble; those connections are
dotted and carry the model, not its prediction (see
[graph-format.md](graph-format.md#ensembles)). The examples *Voting ensemble classifier*
(gradient boosting, an SVM and a Gaussian process with soft voting) and *Stacking ensemble
regression* are good starting points. The canvas summarises an ensemble with its models in
the order of their connections, which is also the order of the weights, and the inspector
lists them (a click selects one).

An ensemble trains like a single classical model, with the same checks, metrics, final
evaluation (also the confusion matrix and the threshold analysis), predictions on raw rows,
explanations (permutation importance and Shapley values only need predictions), download
and generated script:

- **Fitting**: scikit-learn fits every model on the training rows; stacking fits each model
  once per fold and once more on all rows, so it takes about *folds + 1* times as long. The
  compute estimate adds up the models (times *folds + 1* for stacking).
- **Row limit**: the strictest limit of its models applies, e.g. 2,000 training rows with a
  Gaussian process classifier among them (`BRICKDNN_GPC_MAX_ROWS`). Random test data has as
  many rows as the slowest model gets.
- **Results**: the run lists the models with their own scores on the validation rows (the
  training rows without them) next to the ensemble's (`state.classical.members`, each with
  `metrics`), so it shows whether the ensemble beats its best model.
- **Hard voting** predicts classes without probabilities: Brick DNN uses the share of the
  (weighted) votes as the probability of each class, in the loss, the evaluation, the
  threshold analysis and predictions. The generated script's `--predict` prints the class
  only.
- **Stacking classifiers** need at least as many training rows of some class as folds; the
  run says so otherwise.

## Hybrid networks

Neural layers can learn the features of a classical model: an MLP before gradient boosting
for a table, a small CNN (ending in `Flatten` or `Linear`) before an SVM for images, or
several models after the same layers combined by an ensemble brick. The graph rules are in
[graph-format.md](graph-format.md#hybrid-networks); the example *MLP features for gradient
boosting (hybrid)* is a good start. Such a network needs PyTorch and scikit-learn.

**Two phases**, in one run:

1. **Learning the features.** The neural layers get a temporary `Linear` head after the
   boundary: one output per class if the classical model is a classifier, one output for the
   standardised target if it is a regression model, trained with the chosen
   [loss](#losses) (by default the cross-entropy, or the mean squared error; e.g. the focal
   loss for rare classes). They are trained like a network of their own, with the normal
   settings (epochs, batch size, learning rate, optimizer, weight decay, device, early
   stopping, the kept weights). Their curves are the run's curves. Then the head is dropped. With
   *Features: Frozen random features* (`feature_training: "frozen"`, `--frozen-features`)
   nothing is trained: the random initial weights (fixed by the seed) make the features, a
   quick baseline for what the learning adds.
2. **Fitting the classical model.** The neural layers compute the features of the training,
   validation and test rows (the split of phase 1: the model never learned from a validation
   or test row), and the classical model (or ensemble) is fitted on the features of the
   training rows, at most its row limit of them (the neural layers learn from all of them).
   It is measured, evaluated (with the threshold analysis of two classes) and saved like a
   classical model.

**Settings.** The training panel shows the settings of a network (they learn the features)
and *Features* (learn them, or keep random ones; frozen features use none of the training
settings, so epochs, batch size, learning rate, optimizer, weight decay, early stopping and
the kept weights are switched off then). Data: CSV files, datasets from the *Data* tab,
image folders, the built-in image datasets and demo data; not segmentation data.
The task follows the classical model: a classifier needs classes, a regression model a
number (*"The target column 'species' contains text labels (3 classes), so this is a
classification task: use … instead of Support vector regression."*). Only the Input's shape
is adapted to a dataset: the head follows the data.

**Hyperparameter search.** A search of a hybrid network varies the parameters of its
classical model, the training settings of its neural layers, or both:

- **The classical model only** (the default, `space` of the `tuning`): the features are
  learned once, then the model brick's parameters are searched like for a
  [classical model](#searching-a-classical-model) on those features, compared on the
  validation rows or by cross-validation.
- **The neural settings** (*Search the training settings of the neural layers*,
  `neural_space`: learning rate, batch size, optimizer, weight decay and the loss with its
  settings, given like for a [network](#hyperparameter-search)): every trial learns the
  features again with its
  settings (the data is prepared once and every trial starts from the same initial weights),
  fits the classical model on them with the trial's parameters (those of the brick if
  `space` searches none) and is ranked by the objective metric of that model on the
  validation rows. Its objective `loss` is the classical model's loss, which does not
  depend on the loss of the neural layers, so it may rank a search over losses. Such a
  search needs validation rows and learned features (not frozen
  ones), and it cannot cross-validate: the features of the training rows were learned from
  those rows, so a cross-validation on them would favour the settings that memorise them.
- **Both**: each trial combines neural settings and parameters of the model (a grid tries
  every combination of both, at most 100).

```json
{"method": "random", "trials": 12, "metric": "accuracy",
 "neural_space": {"learning_rate": {"min": 0.0001, "max": 0.01}, "batch_size": [32, 64]},
 "space": {"C": {"min": 0.1, "max": 100}}}
```

The trial table lists the neural settings with the prefix `neural.` (`"params":
{"neural.learning_rate": 0.0031, "neural.batch_size": 64, "C": 3.2}`; the gradient boosting
brick has a `learning_rate` of its own), the classical model's validation scores and the
score, and the run keeps the best trial: its curves, neural layers and fitted model, tested
and evaluated like a single run (`evaluation.trial`). The compute estimate counts both
phases per trial. On the command line the options of a network's search (`--tune-lr`,
`--tune-batch-size`, `--tune-optimizer`, `--tune-weight-decay`) search the neural settings
of a hybrid network, `--tune-param` its classical model.

**Results.** The run view shows *Phase 1 · The neural layers learn the features* (the curves
of the head, and the epoch whose weights are kept) and *Phase 2 · … on the learned features*
(fit time, rows, what the fit found, the training, validation and test scores, the trials of
a search and the final evaluation). The run's metrics (in the list of runs, `metrics`) are
those of the classical model, which is what predicts; `state.classical` adds `hybrid`
(`boundary`, `features`, `feature_training`, `epochs`) and `validation` (the fitted model on
the validation rows), while `history` and `best` keep the curves of phase 1.

**Compute.** The estimate adds both phases: the epochs of the neural layers (none for frozen
features), one pass that computes the features of every row, and the fit of the classical
model on them (times the trials and folds of a search). A search of the neural settings
counts both phases for every trial.

**Stopping.** A stop while the features are learned keeps what the neural layers have
learned so far (the best epoch so far with *Keep the weights of the best epoch*, as a
network does) and fits the classical model on those features, with the parameters
of its brick; the model is measured on the training and validation rows and both parts are
saved, but not tested or evaluated (*"Stopped after 3 of 50 epochs. Kept the weights of
epoch 3 (lowest validation loss). Kept the 6 features learned so far with SVC fitted on them
(not tested): validation accuracy 84.0% …"*). That fit cannot be stopped, so it only runs
when it is estimated to take at most 10 CPU seconds (with the pass that computes the
features): the server ends a run that has not stopped 30 seconds after a stop request, and a
run stopped by its budget should not use much more. Otherwise, and before the first epoch
has finished, nothing is saved, and the message says why. A search of the neural settings
keeps its best trial (its model is already fitted), or during its first trial what that
trial has learned. While the classical model is fitted, the run stops like a classical run
(a search of the classical model keeps its best trial).

**The model** is two files in the run directory: `weights.pt` with the neural layers and
their preprocessing (`{"state_dict", "preprocessing"}`, the format of the generated
script's `--weights`), and `model.joblib` with the classical pipeline fitted on the
features (the classical format, with `"columns": ["feature_1", …]` and `"hybrid":
{"features", "input_columns"}`). The download (**Model (.zip)**) is a ZIP file with both
(`<run>.features.pt`, `<run>.joblib`), `<run>.preprocessing.json`, the generated script and
a short README:

```bash
unzip my-run.zip
python my_run.py --predict new.csv --weights my-run.features.pt --save my-run.joblib
```

**Predictions** (web app, REST and MCP, also of raw rows of a dataset from the *Data* tab)
prepare the inputs like those of a network, let the neural layers compute the features and
the classical model predict: classes with their probabilities and the run's decision
threshold, or values in the units of the target. A hybrid run can be a **member of an
ensemble** of runs like any run that predicts probabilities or values.

**Explanations.** Permutation importance, Shapley values and decision boundaries work on the
whole pipeline (they only need predictions); activations and weights show the neural layers
(the last one's output is the feature vector). Saliency maps and Grad-CAM are not available:
the network's gradients do not reach through the classical model.

## Command line

The `brickdnn` package trains without the web UI:

```bash
pip install "brickdnn[train] @ git+https://github.com/alexanderKuehling/brick-dnn#subdirectory=backend"

brickdnn train my_network.json --data mnist --epochs 5          # built-in dataset
brickdnn train --example tabular_regression --data houses.csv   # CSV file
brickdnn train my_cnn.json --data ./pets/ --epochs 20           # image folder (or a .zip)
brickdnn train --example lstm_sentiment --data demo             # demo data
brickdnn train --example unet --data shapes --batch-size 16     # segmentation: a class per pixel
brickdnn train --example unet --data cells --loss cross_entropy_dice   # cells and nuclei
brickdnn train my_unet.json --data scans.zip --previews out/    # images/ and masks/ (or a folder)
brickdnn train my_cnn.json --data houses.csv --test-split 0.2   # hold out 20 % as a test set
brickdnn train --example gp_regression --data houses.csv        # a classical model: houses.joblib
```

Classical models only need scikit-learn (`pip install "brickdnn[classic]"`; `[train]`
includes it) and save the fitted model as `<name>.joblib`.

Options: `--epochs`, `--batch-size`, `--lr`, `--optimizer`, `--weight-decay`, `--val-split`,
`--test-split`, `--device`, `--max-samples`, `--seed`, `--patience N` (early stopping),
`--select-by METRIC` (what decides which epoch is the best), `--split-by auto|groups|random`
([images that belong together](#images-that-belong-together)), `--no-restore-best` (keep the
weights of the last epoch), `--loss NAME` (see
[Losses](#losses)) with `--class-weights balanced|1,25|fraud=25`, `--focal-gamma`,
`--label-smoothing` and `--huber-delta`, `--lr-schedule NAME`
([schedule](#learning-rate-schedule)), `--augment NAMES` ([changes of the training
images](#changing-the-training-images), e.g. `flip_horizontal,rotate=10`), `--frozen-features` (a hybrid
network: fit the classical model on random features), `--save weights.pt` (a hybrid network:
`<name>.joblib` and its neural layers in `<name>.features.pt`), `--data-root`
(download folder for built-in datasets, default `~/.cache/brickdnn/datasets`), and for a
segmentation `--previews DIR` (write the
[predictions](#seeing-the-predictions) for eight validation images into a folder). Press
<kbd>Ctrl</kbd>+<kbd>C</kbd> to stop; the weights of the best epoch so far are saved anyway.

Hyperparameter search: any of the following options starts one. `VALUES` is a comma-separated
list or, for the learning rate and weight decay, a range `MIN:MAX`.

```bash
brickdnn train my_cnn.json --data mnist --tune                   # learning rate 1e-4:1e-2, batch size 32,64,128
brickdnn train my_cnn.json --data mnist --trials 20 --tune-lr 1e-5:1e-1 --tune-optimizer adam,sgd
brickdnn train net.json --data houses.csv --search grid --tune-lr 0.01,0.001 --tune-batch-size 32,64
```

| Option | Meaning |
| ------ | ------- |
| `--tune` | Search with the default space (learning rate 1e-4:1e-2, batch size 32,64,128) |
| `--search random\|grid` | Random search (default) or every combination of the lists |
| `--trials N` | Trials of a random search (default 10, at most 100) |
| `--tune-lr VALUES` | Learning rates to try |
| `--tune-batch-size VALUES` | Batch sizes to try (list) |
| `--tune-optimizer VALUES` | Optimizers to try, e.g. `adam,adamw,sgd` |
| `--tune-weight-decay VALUES` | Weight decays to try |
| `--tune-lr-schedule VALUES` | Schedules to try, e.g. `constant,cosine` |
| `--tune-loss VALUES` | Losses to try, e.g. `cross_entropy,focal` (with a `--metric` other than `loss`) |
| `--tune-focal-gamma`, `--tune-label-smoothing`, `--tune-huber-delta VALUES` | Settings of the losses to try |
| `--metric NAME` | What ranks the trials (default `loss`; see [the objective metric](#the-objective-metric)) |
| `--tune-param NAME=VALUES` | Classical models: a parameter of the model brick, a list or a range `MIN:MAX` (`MIN:MAX:linear` drawn evenly); repeat it for several |
| `--cv-folds K` | Classical models: compare the trials by K-fold cross-validation on the training rows |

```bash
brickdnn train svm.json --data mail.csv --tune-param C=0.1:100 --tune-param kernel=rbf,linear
brickdnn train trees.json --data fraud.csv --tune --metric pr_auc --cv-folds 5
```

A classical model without `--tune-param` searches its default parameters.

The command prints every trial, a table of all trials (best first) and the test result, and
saves the weights of the best trial. Regressions add the RMSE and R² everywhere, for example
`Epoch   3/10  train loss 0.2412  val loss 0.2287  val rmse 41.27  val R² 0.823` and
`Test: loss 0.2034, rmse 43.9, R² 0.796`. Segmentations print the IoU and Dice without the
background and the pixel accuracy instead
(`val IoU 69.3%  val Dice 81.6%  val pixel acc 96.9%`) and, at the end, a table with the IoU of
every class.

## How it works

```
editor ──REST (polls every second)──▶ Django API ──spawns──▶ python -m brickdnn.training.runner <run dir>
                                         │                          │
                                         │  job.json  ─────────────▶│ builds the model from the exported code,
                                         │  STOP      ─────────────▶│ prepares the data, trains
                                         ◀───────────── state.json ─┤ progress, written atomically
                                         ◀───────────── weights.pt ─┘ (a search: the best trial)
```

- Every run is a **separate process**. The web server never imports PyTorch and stays
  responsive; a crash in training cannot take it down. The process has a lower CPU priority
  than the web server, and if memory runs out, the system kills the training first (Linux).
- The model is created by executing the code that **Export .py** produces, so the trained
  weights always match the exported script.
- Run directories live in `BRICKDNN_DATA_DIR/training/runs/<id>/` (`job.json`, `state.json`,
  `weights.pt`, `weights.preprocessing.json` and `output.log` with the full output, useful when
  a run fails; a segmentation adds `previews/`). Uploaded datasets
  are in `training/datasets/`, downloaded built-in datasets in `training/builtin/`.
  Explanations keep the validation samples they read and their cached answers in
  `explain/` inside the run directory ([explain.md](explain.md#limits-and-costs)).
- Stopping creates a `STOP` file; the runner finishes the current batch, saves the weights
  (of the best epoch so far) and exits. A run whose process disappears (for example because the server was restarted) is
  marked as failed.
- With a [training queue](#the-training-queue), the process is started and watched by the
  worker instead of the web server, which only reads `state.json`; a run whose worker
  disappears is started again.
- Predictions start `python -m brickdnn.training.predict <run dir>` per request: it builds the
  network from `job.json`, loads `weights.pt`, reads the prepared inputs from stdin and prints
  the outputs. It runs on the CPU with a lower priority and is stopped after 30 seconds; the
  web server waits for it.

The REST endpoints are documented in [api.md](api.md#training-login-required).

## The training queue

With `BRICKDNN_TRAINING_WORKER=true` the web server does not train itself. Starting a training
only stores the run as **queued** and answers at once; a separate **worker** process
(`python manage.py training_worker`, in Docker its own container) takes the runs from the
database one after the other and trains them. Trainings wait instead of being refused, and
the site stays responsive whatever the trainings do. Docker Compose switches this on and
starts the worker; without Docker (`make backend`) it is off and the web server trains
itself, as described above.

```
editor ──REST──▶ Django API ──▶ run "queued" in the database
                     ▲                    │ claim (plans with a higher priority first)
                     │                    ▼
                     │          manage.py training_worker ──spawns──▶ runner <run dir>
                     │               heartbeat, usage, budgets, kill      │
                     └──────── state.json, weights.pt (shared data directory) ◀─┘
```

**What users see.** A queued run shows its position and a rough start time ("Queued —
position 3, starts in about 4 minutes") in the training panel, in the run list and on the
toolbar button; they update while the panel polls. A queued run can be **cancelled** (the
*Cancel* button, `POST …/stop/`): it ends as `stopped` without having used compute. The start
time is an estimate from the CPU-time estimates (at most the limits) of the trainings ahead
and the worker's slots, so it is often off, and a run of a higher plan may still come first.
If no worker is running, the panel and the API say so ("No training worker is running")
instead of promising a start; the runs keep their place.

**Order.**

1. The plan's `priority` decides first: the higher, the earlier. Accounts without limits
   (staff, `set_plan --unlimited`) come before every plan. A plan change takes effect at
   once, also for runs that already wait. Where the plans of a server differ in priority,
   the panel says so in one line ("Paid plans start first").
2. Among runs of the same priority the accounts take turns: every account's first waiting run
   comes before any account's second one, and a training an account has running counts like
   a turn it already had. One account with many waiting runs cannot keep the others waiting.
3. Within a turn, the run that waits longest goes first.

**Limits per account.** A plan's `concurrent_trainings` limits how many of an account's runs
*train* at the same time: the next one keeps its place in the queue and is passed over until
one has ended. `queued_trainings` limits how many may *wait*; without it the limit is
`BRICKDNN_QUEUE_MAX_WAITING`, by default 3 on a server with plans and none on a server
without (accounts without limits never have one). A start beyond it is refused with `409`.

**Budgets.** A waiting run reserves the CPU time it may use like a running one, so two queued
runs cannot both count on the same rest of a budget. When a worker takes the run, the budgets
are checked again: the run gets what is left then (it can be less than when it was queued,
e.g. after a budget was lowered), and if nothing is left it ends as `failed` with the budget's
message ("Not started: …") without having used compute. While a run trains, the worker counts
its usage every two seconds and stops it when a budget is used up, also when nobody looks at
the run in the web app.

**Stopping and deleting.** The web server cannot signal a process in another container. A
stop is a `STOP` file in the run directory (which the runner follows) and a time in the
database; the worker kills a runner that does not react within 30 seconds, and passes a
request it only finds in the database on to the runner. When an active run is deleted, the
worker notices that it is gone, kills its process and removes what the process wrote
meanwhile.

### The worker

```bash
python manage.py training_worker                # train until stopped (SIGTERM, Ctrl+C)
python manage.py training_worker --slots 2      # two trainings at the same time
python manage.py training_worker --once         # one run, then end (see docs/scaling.md)
python manage.py training_queue                 # who waits, who trains, the last 7 days
```

It needs the same database and data directory as the web server and
`BRICKDNN_TRAINING_WORKER=true` (without it, the command only says that there is nothing to
do). To try it without Docker, start the web server and the worker with that variable set.

- **Slots.** A worker trains `--slots` / `BRICKDNN_WORKER_SLOTS` runs at the same time. By
  default as many as fit on its CPUs (the limit of its container) with `OMP_NUM_THREADS`
  threads each, and one if that variable is not set: PyTorch then uses every CPU for one
  training. Docker Compose also takes `BRICKDNN_TRAINING_MAX_RUNS` as the default.
- **Claiming** is safe with several workers: on PostgreSQL the run is taken with
  `SELECT … FOR UPDATE SKIP LOCKED` and the account with an advisory lock, in one transaction
  with the change of its status; on SQLite (one server) a file lock serialises the claims.
- **Heartbeat.** Every worker has a row (*Training workers* in the Django admin) and says
  every few seconds that it is alive. Without a heartbeat for `BRICKDNN_WORKER_TIMEOUT`
  seconds (60) it counts as dead.
- **A worker that is stopped** (`docker compose stop`, a deploy: SIGTERM) takes no new runs,
  lets the running ones finish for `BRICKDNN_WORKER_DRAIN_SECONDS` (30), then kills what is
  left and puts those runs back into the queue, in their old place. The next worker starts
  them again **from the beginning** (there are no checkpoints to continue from).
- **A worker that dies** (killed, out of memory, the server crashed): its runs go back into
  the queue once its heartbeat is too old; a worker that starts again under the same name
  (`BRICKDNN_WORKER_NAME`, by default the host name) does that at once. Without Docker, a
  training process can survive its worker: a worker of the same name on the same machine then
  watches it again instead of starting it anew.
- **How often.** A run is started again once after a worker died, and at most
  `BRICKDNN_WORKER_MAX_RESTARTS` times (3) in all; beyond that it fails with a message that
  says so. A run that had finished, or was asked to stop, ends that way instead.
- **Usage is counted once.** The CPU time of an interrupted attempt stays counted; the new
  attempt only adds what it uses beyond that (the ledger compares with what is counted, see
  below). So a restarted run costs as much as its longest attempt, and overage is not billed
  twice.

### Watching the queue

*Training workers* in the Django admin (`/admin/`) shows the waiting and running trainings
with account, plan, priority and waiting time, the workers with their heartbeat, slots and
current runs, and two numbers for the last seven days that say whether the server is large
enough: how long trainings **waited** for a slot (median and 95th percentile, also per plan)
and the **utilisation** of the worker (the time its slots trained / the time they were
there). Long waits with a utilisation near 100 % mean too little capacity. `python manage.py
training_queue` prints the same in a terminal (`--days 30`, `--recover`).

[scaling.md](scaling.md) describes what this setup is meant for and what comes after it.

### Jobs of labeling

Suggestions of a training for a label set ([labeling.md](labeling.md#suggestions-from-a-training-phase-b))
are jobs of the same queue with the lowest priority: a worker only takes one when it has a
free slot and no training waits, and runs it as `manage.py run_label_job <id>` at the lowest CPU
priority. A job that a worker was running when it stopped goes back into the queue; one whose
process ended without finishing fails with a message. Without a worker the web server starts
the same command itself. `BRICKDNN_LABEL_JOB_CPU_MINUTES` (default 30) limits the CPU time of a
job.

## Usage and budgets

Trainings and predictions use **compute**, measured as CPU time (all threads of the process).
The runner measures its own CPU time and writes it into `state.json` (`usage`) with every
update, so the server counts it whichever of its processes looks at the run; predictions
report theirs when they end. Runs that end without a report (an old runner, a crash right at
the start) count their wall time × the cores they reported (else the CPU threads of a
training: `OMP_NUM_THREADS`, else the number of CPUs). Analysing networks, generating code,
checks and listings are never counted. GPU time is not measured separately: a run on a GPU
counts the CPU time of its process.

**Cores.** CPU time counts every processor core a training uses, so it grows faster than the
clock: a training on 4 cores uses up to 4 CPU minutes per minute. A training may use
`OMP_NUM_THREADS` cores (PyTorch, NumPy, scikit-learn and the boosting libraries all follow
it; without it every CPU the process may run on). On a server deployed with
`deploy/server/` that is `BRICKDNN_WORKER_THREADS`, three quarters of the server's CPUs, the
same for every plan and model. Some steps use fewer (XGBoost, LightGBM and CatBoost use one
thread on small data; many scikit-learn models are single-threaded), so the CPU time then grows
more slowly. The runner reports its cores in `state.json` (`usage.cores`), the run keeps them
(`usage.cores` of the API), and before a start the check (`estimate.cores`), `GET
/api/training/` (`cores_per_training`) and the usage (`compute.cores_per_training`) say how
many a training gets: the cores the training workers online give each training (the fewest),
else `OMP_NUM_THREADS` of the web server. The run view shows them beside the time and the CPU
time ("4 cores · 2 min 30 s elapsed · 9.8 CPU min"), the estimate before a start says "Uses 4
cores: 1 minute of training = 4 CPU minutes".

The counted usage goes into a ledger (`UsageRecord`, one row per run and calendar month, which
grows while the run is active, and one per prediction), with the API token or connected app
that started it. **Storage** is what an account stores now: imported tables (Data tab),
training datasets and the files of training runs (weights and log, measured when a run ends).

### Plans and limits

An account's limits come from its **plan**. `BRICKDNN_PLANS` defines the plans as JSON, an
object of plans by key; `BRICKDNN_DEFAULT_PLAN` is the plan of accounts without one:

```json
{"free": {"name": "Free", "price": 0, "cpu_hours_per_month": 0.5, "storage_gb": 1,
          "cpu_minutes_per_run": 15, "concurrent_trainings": 1, "priority": 0},
 "starter": {"name": "Starter", "price": 5, "cpu_hours_per_month": 10, "storage_gb": 5,
             "cpu_minutes_per_run": 60, "concurrent_trainings": 1, "priority": 1,
             "overage_price_per_cpu_hour": 0.4}}
```

| Key | Meaning (missing or 0: unlimited) |
| --- | --- |
| `name`, `price` | Shown in the settings (Plan & usage); `price` per month in `BRICKDNN_PRICE_CURRENCY` (for display; with [paid plans](billing.md) the customer pays the price set in Paddle) |
| `cpu_hours_per_month` | Compute allowance per calendar month (UTC) |
| `storage_gb` | Storage quota |
| `cpu_minutes_per_run` | The most compute one training may use |
| `concurrent_trainings` | Trainings of the account that may run at the same time |
| `queued_trainings` | Trainings of the account that may wait in the [queue](#the-training-queue) (missing: `BRICKDNN_QUEUE_MAX_WAITING`) |
| `priority` | The place in the [queue](#the-training-queue): runs of plans with a higher priority start first (default 0) |
| `overage_price_per_cpu_hour` | Offer compute beyond the allowance at this price (see below) |
| `price_per_year`, `pass_price` and `pass_months` | With [paid plans](billing.md#paying-per-year): the price per year, and the plan for some months, paid once |
| `cpu_minutes_unconfirmed` | The monthly compute until the account's e-mail address is confirmed (only on a server that sends e-mail; the limit message leads to the settings) |
| `features`, `limits`, `support` | What only some plans include, how much of something a plan allows, and the help that comes with it: [what plans gate](billing.md#what-plans-gate). Enforced only where plans are sold |

Without `BRICKDNN_PLANS` there is one plan whose limits are `BRICKDNN_BUDGET_CPU_MINUTES_PER_MONTH`,
`BRICKDNN_BUDGET_CPU_MINUTES_PER_RUN` and `BRICKDNN_BUDGET_STORAGE_MB` — all unset by default,
so a server of your own has **no limits** unless you configure them. brickdnn.com's plans are
in [`deploy/sites/brickdnn.com/settings.env`](../deploy/sites/brickdnn.com/settings.env):

| Plan | Price (EUR incl. VAT) per month / year | Compute | Storage | Per training | At a time | Priority | Overage per CPU hour |
| ---- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Free | 0 | 1 CPU hour (10 CPU min until the e-mail address is confirmed) | 0.5 GB | 15 CPU min | 1 | 0 | – |
| Starter | 9 / 90, or 39 once for 6 months | 12 CPU hours | 3 GB | 60 CPU min | 1 | 0 | 0.80 |
| Plus | 24 / 240 | 40 CPU hours | 10 GB | 3 CPU hours | 1 | 1 | 0.70 |
| Pro | 69 / 690 | 120 CPU hours | 25 GB | 6 CPU hours | 2 | 2 | 0.50 |

What else these plans differ in (trials of a search, rows of a file prediction, runs logged
from scripts, people per network, sharing comparisons) is in
[billing.md](billing.md#what-plans-gate). API tokens and AI assistants have full access on
every plan of brickdnn.com, Free included, within the same limits as the web app.

The paid plans offer compute beyond the allowance at their price per CPU hour (*overage*). It is
off for every account until its user switches it on in the settings (Plan & usage; optionally with a cap
in CPU hours); the ledger marks the part of the usage beyond the allowance (`overage`). With
[paid plans](billing.md#overage-compute-beyond-the-allowance) it is billed to the account's
subscription after the month, and it can only be switched on while there is a subscription to
bill it to. Without the switch a run stops when the allowance is used up.

**Changing plans and unlimited accounts.** The operator sets an account's plan in the Django
admin (*User profiles*: plan, *unlimited*, and overrides of single limits) or on the server:

```bash
python manage.py set_plan --list                 # the plans
python manage.py set_plan ada                    # ada's plan and the limits that apply
python manage.py set_plan ada --plan plus        # another plan (--plan default: the default)
python manage.py set_plan ada --unlimited        # no limits of the plan
python manage.py set_plan ada --limited          # the plan's limits again, also for staff
```

(in Docker: `docker compose exec backend python manage.py set_plan …`). The admin list of
profiles filters by plan and *limits* and has the bulk actions *Make unlimited* and *Back to
the limits of their plan*. A change takes effect at once, also for running trainings. **Staff
members and superusers are unlimited** unless marked otherwise (`BRICKDNN_STAFF_UNLIMITED=false`
switches that off). Unlimited accounts are still measured and see their usage; budgets their
users set themselves (for the account or a token) still apply. With
[paid plans](billing.md), a subscription at Paddle sets the plan (`budgets.set_plan(user,
key)`) and budget messages name the pricing page; `budgets.limits_for(user)` gives the limits
that apply.

**Budgets of users and agents.** In the settings users can set a monthly budget for their
whole account (Plan & usage), and under API & agents one for each API token and each connected app (an
agent cannot raise its own budget: only a website login can change budgets). With
`BRICKDNN_PRICE_PER_CPU_HOUR` (and `BRICKDNN_PRICE_PER_GB_MONTH`), usage is also shown in
money.

### Enforcement

- **Before a training starts** (web, REST, MCP), every budget that applies — the plan's
  allowance, the account's own budget, the budget of the token or app starting it — must have
  CPU time left, the storage quota must not be used up and the plan must allow another training
  at a time. Otherwise the start is refused (HTTP 403 with `code` `budget_exceeded` or
  `storage_quota_exceeded`, 409 for trainings at a time) with what is used, the limit, when it
  resets and how to get more: on a server that sells plans, the next plan that lifts the
  limit ([billing.md](billing.md#where-limits-lead), [api.md](api.md#limits-in-answers)). With a [training queue](#the-training-queue), the trainings at
  a time do not refuse a start (the run waits for its turn); 409 then means that the account
  has as many runs waiting as it may.
- The run gets what is left as its **limit** (at most the plan's limit per training), written
  into `job.json`; the runner stops by itself when it has used it, like after a stop request:
  the weights of the best epoch so far are kept (a classical model being fitted cannot be
  interrupted and is not saved). Its message says why, and `usage.stop_reason` is `budget` or
  `run_limit`. Active runs (waiting in the queue or training) reserve their limits, and
  starts are serialised by the start lock, so two trainings started at once cannot both spend
  the rest of a budget. A run that waited in the queue is checked again when it starts.
- **During a run**, every look at it (the panel polls it every second) counts the CPU time used
  since and stops the run when a budget is used up, e.g. after the user lowered a budget or the
  plan changed.
- **The estimate.** The training check (`POST /api/training/check/` with the settings, MCP
  `check_training`, the training panel) estimates the CPU time of the planned run: the
  arithmetic of one forward pass is estimated from the layers (a layer's weights × the
  positions they are applied to; one operation per value for layers without weights), a
  training step costs about three passes, plus a cost per step, per sample and for the start.
  Gaussian processes cost about n³ per optimizer step for n training rows, SVMs about n². It
  was calibrated with the examples on a 4-core Xeon and was within 0.4–2.5× of the measured
  CPU time. The server then corrects it by its own trainings: the median of measured to
  estimated CPU time of the last 30 finished networks (`estimate.details.speed_factor`,
  between 0.25 and 4; 1 while there are none). It is labelled as a rough estimate with a range (a third to three times the
  estimate). A run whose estimate exceeds what it may use gets a warning; one where even the
  low end exceeds it is refused (`estimate_too_high`).
- **Predictions** need compute left; **uploads**, imports in the Data tab and datasets made
  from a preparation need room in the storage quota.

`GET /api/account/usage/` (and the MCP tool `get_usage`) shows this month's usage, the plan,
limits, what is left and when it resets; see [api.md](api.md#usage-and-budgets). The training
panel shows the same in one line under the estimate ("Usage this month: 18 of 30 CPU min ·
100 MB of 512 MB storage"), which says so from 80 % of a limit and at 100 %, and the estimate
says how many trainings like the planned one fit into what is left.

## Examples for visitors

Visitors without an account see the same app with the server's examples (the guest demo,
[wireframe 1.5](design/wireframe.md#15-gäste-die-demo)): finished trainings under Results, an
example table with its preparation under Data, and in the training panel the setup with "Sign in
to train". The examples are real trainings of this server:

| Example | Network | Data | Settings |
| ------- | ------- | ---- | -------- |
| `cnn_mnist` | Small CNN (MNIST) | MNIST (12,000 images) | 6 epochs, batch 64, early stopping |
| `unet_shapes` | U-Net (image segmentation) | Shapes | 14 epochs, batch 8, learning rate 0.002 |
| `boosting_field_trials` | Gradient boosting classifier | the prepared table *Field trials 2021–2024* | fitted once |

The table (`backend/brick_dnn_core/example_data/field_trials.csv`, 900 rows) is the one in the
pictures of the landing page, made by `frontend/landing/screenshots/setup.mjs`; its preparation
drops the plot id, takes year and day of the year from the sowing date, fills missing values,
clips the outlying nitrogen values and one-hot encodes site, soil and variety.

**Making them.** `python manage.py seed_example_runs` creates what is missing and leaves the
rest alone, so it can run any number of times: the account `brickdnn-examples` (no password,
nobody can log in or register that name; no limits), the table with its preparation and
dataset, and the three trainings, which the training worker trains like anyone's (without a
worker the web server starts them one at a time; a failed one is started again next time).
Once a training has finished, the command computes the explanations its results page shows
first (feature importance, Grad-CAM and saliency of a few validation images), so that visitors
see them without anything being computed for them. `--wait` waits for the trainings,
`--no-explain` skips the explanations. With `BRICKDNN_EXAMPLE_RUNS=true` the backend's Docker
image runs `seed_example_runs --if-enabled --wait` in the background whenever it starts (set in
`deploy/sites/brickdnn.com/settings.env`); nothing has to be run by hand. The first start after
the feature arrives queues the trainings (a few CPU minutes on the worker); the examples appear
as they finish.

**What visitors can read.** `/api/examples/runs/` (list, detail, `table`, `curves`,
`previews`, `explain`) and `/api/examples/data/preps/` and `…/sources/` answer without a login
and only with the finished runs of the examples account that the seed marked
(`TrainingRun.example`), and its preparations and tables. Nothing there writes: no training,
predictions, weights, exports, downloads or annotations; explanations only from the cache;
data previews run the saved preparation (steps sent along are ignored), rate limited like
everyone's. An account named `brickdnn-examples` that someone can log in to is never taken for
the examples account: then no example is shown at all. The automatic deletion of unused data
and inactive accounts leaves the examples alone. `tests/test_example_runs.py` checks all of
this.

## Configuration

| Variable | Default | Meaning |
| -------- | ------- | ------- |
| `BRICKDNN_TRAINING` | `true` | Set to `false` to disable training completely |
| `BRICKDNN_EXAMPLE_RUNS` | `false` | Make the [examples for visitors](#examples-for-visitors) when the backend starts |
| `BRICKDNN_TRAINING_MAX_RUNS` | `1` | Without the queue: trainings that may run at the same time (all users) |
| `BRICKDNN_TRAINING_WORKER` | `false` (`true` with Docker Compose) | Queue trainings in the database for `manage.py training_worker` instead of training in the web server (see [The training queue](#the-training-queue)) |
| `BRICKDNN_WORKER_SLOTS` | from the CPUs and `OMP_NUM_THREADS` | Trainings a worker runs at the same time |
| `BRICKDNN_WORKER_NAME` | the host name | Name of a worker; one that starts again under the same name takes over what its predecessor left |
| `BRICKDNN_WORKER_TIMEOUT` | `60` | Seconds without a heartbeat after which a worker counts as dead |
| `BRICKDNN_WORKER_DRAIN_SECONDS` | `30` | Seconds a worker that is stopped lets its trainings finish before it puts them back into the queue |
| `BRICKDNN_WORKER_MAX_RESTARTS` | `3` | How often a run is started again after its worker restarted or died (after a dead worker: once) |
| `BRICKDNN_QUEUE_MAX_WAITING` | `3` with plans, else unlimited | Trainings of one account that may wait in the queue (`0`: no limit; a plan's `queued_trainings` wins) |
| `BRICKDNN_MAX_UPLOAD_MB` | `500` | Maximum size of an uploaded dataset |
| `BRICKDNN_TRAINING_RATE` | `120/hour` | Rate limit for starting runs |
| `BRICKDNN_UPLOAD_RATE` | `60/hour` | Rate limit for uploads |
| `BRICKDNN_MAX_PREDICTIONS` | `1` | Predictions running at the same time (all users) |
| `BRICKDNN_PREDICT_RATE` | `120/hour` | Rate limit for predictions |
| `BRICKDNN_PREDICT_FILE_MAX_MB` | `200` | Largest CSV file for [Predict a file](#predicting-a-file) (never more than `BRICKDNN_MAX_UPLOAD_MB`) |
| `BRICKDNN_PREDICT_FILE_MAX_ROWS` | `1000000` | Most rows of such a file |
| `BRICKDNN_PREDICT_FILE_TIMEOUT` | `270` | Seconds predicting a file may take (below gunicorn's 300) |
| `BRICKDNN_PREDICT_FILE_KEEP_MINUTES` | `60` | Minutes a result that is not downloaded is kept |
| `BRICKDNN_MCP_UPLOAD_MB` | `5` | Largest CSV file AI assistants can upload over MCP |
| `BRICKDNN_INSTALL_TORCH` | `false` | Docker build: install PyTorch (CPU) into the backend image |
| `BRICKDNN_GP_MAX_ROWS` | `5000` | Training rows a Gaussian process regression is fitted on at most (more are subsampled) |
| `BRICKDNN_GPC_MAX_ROWS` | `2000` | Training rows a Gaussian process classifier is fitted on at most (more are subsampled) |
| `BRICKDNN_SVM_MAX_ROWS` | `50000` | Training rows an SVM is fitted on at most (more are subsampled) |
| `BRICKDNN_GB_MAX_ROWS` | `1000000` | Training rows gradient boosting is fitted on at most (more are subsampled) |
| `BRICKDNN_SEGMENTATION_MEMORY_MB` | `900` | Memory a batch of a segmentation training may need (every layer's output for all its images); larger batches are refused before the start. Fits a training process with about 1.8 GB; raise it on larger servers |
| `BRICKDNN_PLANS` | unset | The plans and their limits as JSON (see [Plans and limits](#plans-and-limits)) |
| `BRICKDNN_DEFAULT_PLAN` | the first plan | The plan of accounts without one |
| `BRICKDNN_BUDGET_CPU_MINUTES_PER_MONTH` | `0` (unlimited) | Without plans: compute per account and calendar month |
| `BRICKDNN_BUDGET_CPU_MINUTES_PER_RUN` | `0` (unlimited) | Without plans: the most compute one training may use |
| `BRICKDNN_BUDGET_STORAGE_MB` | `0` (unlimited) | Without plans: storage per account |
| `BRICKDNN_STAFF_UNLIMITED` | `true` | Staff members and superusers have no limits (unless marked otherwise) |
| `BRICKDNN_PRICE_PER_CPU_HOUR` | unset | Show compute in money at this price |
| `BRICKDNN_PRICE_PER_GB_MONTH` | unset | Show storage in money at this price |
| `BRICKDNN_PRICE_CURRENCY` | `EUR` | Currency of the prices and plans |

On a public server, keep in mind that every registered user can use the server's CPU/GPU for
training and predictions: configure [plans](#plans-and-limits), or disable registration or
training if that is not wanted.

## Troubleshooting

- **"PyTorch is not installed on the server"**: run `make install-training` (or rebuild the
  Docker image with `BRICKDNN_INSTALL_TORCH=true`) and restart the backend.
- **"Could not download MNIST"**: the server needs internet access once per dataset.
- **Loss becomes NaN**: lower the learning rate. In a search, only that trial fails.
- **"scikit-learn is not installed on the server"**: run
  `pip install -r requirements.txt` (or `pip install scikit-learn`) in the backend
  environment and restart it.
- **A Gaussian process takes very long or runs out of memory**: set *Max. samples*, or lower
  `BRICKDNN_GP_MAX_ROWS` / `BRICKDNN_GPC_MAX_ROWS`. A fit that fails with a matrix that is not positive definite needs
  a larger `alpha` or a `WhiteKernel` in its kernel.
- **A training stays "Queued" and the panel says that no training worker is running**: the
  worker is not running (`docker compose ps worker`, `docker compose logs worker`), or it runs
  without `BRICKDNN_TRAINING_WORKER=true`. Without a worker, set
  `BRICKDNN_TRAINING_WORKER=false` for the web server: it then trains itself.
- **Out of memory**: lower the batch size, the image size or the network size. On a server
  with limits ([deploy/server](../deploy/server/README.md#cpu-and-memory-the-site-comes-first))
  such a run often only says "The training process stopped unexpectedly".
- **Something else failed**: the last lines of `output.log` in the run directory contain the
  full error.
