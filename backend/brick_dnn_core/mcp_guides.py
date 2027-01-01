"""How to use the tools of the MCP server, by topic (tool get_guide).

The instructions of the server are in every request of a conversation, so each sentence there
costs tokens with every step, needed or not, and some clients cut them off after 2,000
characters. They only say what there is; the rest is here and is read once, when it is needed.
"""

from __future__ import annotations

GUIDES: dict[str, str] = {
    "networks": """\
Brick DNN builds neural networks from layers ("bricks") and turns them into PyTorch code.
A network is a JSON graph: {"version": 1, "nodes": [{"id": "in", "type": "Input",
"params": {"shape": [784]}}, {"id": "fc", "type": "Linear", "params": {"out_features": 10}}],
"edges": [{"source": "in", "target": "fc"}]}. Every network starts with an Input layer whose
shape has no batch dimension; nodes without outgoing edges are the outputs.

Typical workflow: look up layer types with list_layer_types (or start from list_examples),
build the graph, call analyze_network until it is valid (it infers shapes and parameter
counts and explains errors), then generate_pytorch_code, save_project, or train it on a
dataset (get_training_options, upload_dataset for a small CSV file ready to train or
import_data for a table the user wants to see and prepare, check_training, start_training,
get_training_run). A finished run can predict new samples (predict) and
its weights can be downloaded with a short-lived link (get_weights_download).
Saved networks also appear in the user's Brick DNN web app.

Answers are compact: lists are capped with their totals, and arguments such as include,
columns_offset or types ask for more.""",
    "classical_models": """\
It also builds classical models (scikit-learn) for tabular data: Gaussian processes
(GaussianProcessRegressor, GaussianProcessClassifier), support vector machines (SVR, SVC)
and gradient boosting (HistGradientBoostingRegressor, HistGradientBoostingClassifier: a
strong baseline for large tables; class_weight "balanced" for rare classes), also from the
libraries of tabular competitions: XGBRegressor/XGBClassifier (XGBoost; scale_pos_weight
for a rare second class), LGBMRegressor/LGBMClassifier (LightGBM; class_weight) and
CatBoostRegressor/CatBoostClassifier (CatBoost; auto_class_weights "Balanced"). These stop
adding trees by early_stopping_rounds on the validation rows (0: off; not in an ensemble or
a cross-validated search; examples lightgbm_classifier, boosting_stacking_ensemble); text
columns are one-hot encoded in a data preparation first, like for every classical model.
Hard voting does not take CatBoostClassifier (use soft voting). Connect the
Input (shape [number of features]) straight to the model; a Gaussian
process can also take a kernel built from kernel bricks (RBF, Matern, RationalQuadratic,
ExpSineSquared, DotProduct, WhiteKernel, ConstantKernel, combined with KernelSum and
KernelProduct), whose edges carry a kernel instead of a tensor. Ensembles combine two or
more classical models of the same task: VotingClassifier (voting "soft" or "hard", optional
weights), VotingRegressor, StackingClassifier and StackingRegressor (a logistic or ridge
regression learns from the cross-validated predictions; cv, passthrough). Connect the Input
to every model and every model to the ensemble: those edges carry an estimator, and the
ensemble ends the network (example voting_ensemble_classifier). Their code is a
scikit-learn script, and they are trained on CSV data or demo data (fitted once, no epochs).""",
    "hybrid_networks": """\
Hybrid networks put neural layers before a classical model: the layers learn the features,
the model (or an ensemble of models) is fitted on them, e.g. Input -> Linear -> ReLU ->
Linear(32) -> HistGradientBoostingClassifier (example hybrid_mlp_gradient_boosting), or a
CNN ending in Flatten/Linear before SVC for images. The last neural layer feeds the model a
flat vector (shape [n]), every neural layer leads to it, nothing neural follows the model.
Training has two phases: the layers learn with a temporary linear head on the target
(epochs, optimizer, early stopping as usual; config feature_training "frozen" skips this for
random features), then the model is fitted on the features of the training rows. A search
(tuning) varies the classical model's parameters (space) and/or the neural training settings
(neural_space: every trial learns the features again and is ranked by the classical model on
the validation rows). Family "hybrid"; the download is a ZIP file with both parts and the
script.""",
    "segmentation": """\
Segmentation (a class for every pixel): a network whose output is as high and wide as its
Input, e.g. the example unet, with one output channel per class (or one channel for two
classes). It trains on the built-in datasets shapes (4 classes) and cells (3 classes:
background, cell, nucleus; give the example's last layer 3 output channels, as the fix of
check_training does), both generated, nothing to upload, or on a ZIP file with the folders
images/ and masks/ (same file names; masks are PNG files with the class index of every
pixel, or black and white), uploaded with create_upload_link. The main metrics are IoU and
Dice without the background (val_fg_iou, val_fg_dice; val_iou and val_dice count it in and
look better than the masks are). Images that belong together (frames of a video, scans of a
patient) need the group at the start of their file names, e.g. patient01__frame001.png: then
the split keeps every group in one part. Use a batch size of 4 to 16 (8 for the example);
predict takes an image file as base64 (image) and returns the class map as a small PNG.""",
    "text": """\
Text (token ids): networks with an Input of data type long and an Embedding layer, e.g. the
examples transformer_classifier and lstm_sentiment, train on the generated built-in text
datasets sentiment (reviews with negations and "but": word order matters, 2 classes),
lookup (key-value pairs and a question: needs attention, an average of the embeddings stays
near chance; 10 classes) and topics (4 topics, easy). The Input shape must be the sequence
length, the Embedding's num_embeddings the vocabulary size and the last layer one output
per class (get_training_options lists them; the fixes of check_training set them). predict
takes texts as strings (split into words, unknown words become <unk>) or token ids.""",
    "tables": """\
Real tables usually need preparing first (missing values, categories, dates, outliers):
import_data (the text of a CSV or JSON file, base64 for Excel or Parquet, or a public link),
create_data_prep with the target column (the column to predict), then repeat
preview_data_prep (column profiles, sample rows and the readiness check: errors, warnings
and fixes) and apply_readiness_fix or update_data_prep (step types: list_prep_steps) until
readiness says ready. export_training_dataset then gives the dataset reference for
check_training and start_training. predict then takes raw rows of the source table
(input_format "raw"): the server prepares them like the training rows.
get_data_prep_script returns the pandas script that prepares new data the same way.
Files too large to pass as text: create_upload_link gives a one-time link for curl.""",
    "ensembles": """\
Finished runs trained on the same exported dataset (e.g. an MLP and gradient boosting) can
be combined into an ensemble with create_ensemble (weighted average or stacking). It is a
run: get_training_run compares it with its members, predict and set_decision_threshold
work on it.""",
    "limits_and_approvals": """\
Trainings and predictions use compute (CPU time), which can be limited per month: for the
account, and for your API token or app. get_usage shows what is left; check_training
estimates what a training will use. CPU time counts every processor core: a training on 4
cores uses up to 4 CPU minutes per minute (cores_per_training in get_training_options,
usage.cores of a run). A training stops by itself (keeping its weights) when the budget runs
out. Only the user can raise budgets, in the web app.

A server may queue trainings: start_training then returns the run as queued, with its
position and a rough estimate of the wait (queue), and it trains when a worker is free.
get_training_run shows where it stands; stop_training cancels it while it waits.

The user may want to approve some actions first: trainings above a number of CPU minutes,
sharing in projects and links that work without logging in (get_weights_download), or
deleting. Such a call does nothing yet and answers with approval_required and the id of
an approval request; the user decides in the web app, and once approved the server does it
and get_approval returns the result. Do not repeat the call: check it with get_approval.""",
    "hugging_face": """\
Only when the user asks for it, publish_to_huggingface uploads a finished run to the Hugging
Face Hub as a model repository, with the user's Hugging Face access token (ask the user for
it; it is used for that call and never stored). If it needs approval, the server cannot do it
later by itself: once get_approval says executed, call it again with approval_id and the
token. import_data also takes files of datasets on the Hub (hf://datasets/<owner>/<name>).""",
}
