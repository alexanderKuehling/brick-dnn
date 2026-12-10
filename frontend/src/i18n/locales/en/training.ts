/** The training panel: setup, settings, runs. */
export const training = {
  drawer: {
    title: 'Train this network',
    titleRuns: 'Trainings of this network',
    titleRun: 'Run “{{name}}”',
    sidePanel: 'Back to the side panel',
    fullWidth: 'Full width',
    unavailable: 'Training is not available',
    loginTitle: 'Log in to train',
    loginText:
      'Training runs on the Brick DNN server and needs a free account, just like saving. Your network stays on the canvas while you log in.',
    newTraining: 'New training',
    runs: 'Runs',
    viewerNote:
      'You can view this network: you see how it was trained, but cannot start trainings in it. To train it yourself, duplicate it.',
    cannotLoad: 'Cannot load the training',
    allRuns: 'All runs',
    lostConnection: 'Lost the connection to the server ({{error}}). Retrying …',
    noSklearn: 'scikit-learn is not installed on the server.',
    hybridNoSklearn:
      'This network is hybrid: its neural layers learn the features with PyTorch, which is installed, and its classical model is fitted on them with scikit-learn, which is missing on the machine of the Brick DNN backend. In the <code>backend</code> folder, with the virtual environment active:',
    classicalNoSklearn:
      'Classical models (Gaussian processes, SVMs, gradient boosting) are fitted with scikit-learn on the machine of the Brick DNN backend; they do not need PyTorch. In the <code>backend</code> folder, with the virtual environment active:',
    dockerSklearn: 'The Docker image includes scikit-learn. Restart the backend and check again.',
    checkAgain: 'Check again',
    disabled: 'Training is disabled on this server.',
    noTorch: 'PyTorch is not installed on the server.',
    needsTorch:
      'Training runs on the machine of the Brick DNN backend and needs PyTorch there. To install it:',
    local: 'Local installation',
    inBackend: 'In the <code>backend</code> folder, with the virtual environment active:',
    hybridAlso:
      'This hybrid network also needs scikit-learn for its classical model: <code>pip install -r requirements.txt</code> in the <code>backend</code> folder (the Docker image includes it).',
    restart: 'Then restart the backend and check again.',
  },
  source: {
    label: 'Data source',
    tabs: { builtin: 'Built-in', upload: 'Your data', random: 'Random test data' },
    random:
      'Only shows whether the network can learn at all: the model learns nothing meaningful from random inputs.',
    dataset: 'Dataset',
    downloadedOrGenerated: 'Downloaded to the server on first use, or generated there.',
    downloaded: 'Downloaded to the server on first use.',
    needsTorchvision: 'Downloaded datasets need torchvision on the server.',
    sizes: '{{train}} training and {{test}} test images',
    segmentationDetails_one: '{{sizes}} with masks · {{count}} class ({{classes}}) · no download',
    segmentationDetails_other:
      '{{sizes}} with masks · {{count}} classes ({{classes}}) · no download',
    details_one: '{{sizes}} · {{count}} class · {{mb}} MB download',
    details_other: '{{sizes}} · {{count}} classes · {{mb}} MB download',
    textSizes: '{{train}} training and {{test}} test texts',
    textDetails_one:
      '{{sizes}} · {{count}} class ({{classes}}) · vocabulary of {{words}}, {{length}} tokens per text · no download',
    textDetails_other:
      '{{sizes}} · {{count}} classes ({{classes}}) · vocabulary of {{words}}, {{length}} tokens per text · no download',
    examples: 'Test texts',
    dataTab: 'Data tab',
    messyCsv: 'Messy CSV? Clean, encode and analyse it in the',
  },
  run: {
    by: 'by {{user}}',
    via: 'via “{{name}}”',
    queued: 'queued {{date}}',
    started: 'started {{date}}',
    training: 'Training',
    validation: 'Validation',
  },
  setup: {
    budget: {
      budget_exceeded: 'Not enough compute budget',
      estimate_too_high: 'Too much compute for the budget',
      storage_quota_exceeded: 'The storage of your account is full',
      other: 'Not enough budget',
    },
    deleteTitle: 'Delete “{{name}}”?',
    deleteText:
      'The uploaded data is removed from the server. Finished trainings keep their results.',
    deleteFailed: 'Cannot delete the data',
    empty: 'The canvas is empty. Build a network (or load an example) to train it.',
    fixFirst: 'Fix the layers marked in red first, then come back here.',
    showProblems: 'Show problems',
    running: 'A training is running',
    stillTraining: '“{{name}}” is still training. You can start a new one when it has finished.',
    stillTrainingBy:
      '“{{name}}” (started by {{user}}) is still training. You can start a new one when it has finished.',
    showIt: 'Show it',
    data: 'Data',
    tooMany: 'Too many trainings are waiting',
    another: 'Another training is running',
    cannotStart: 'Cannot start the training',
    openIt: 'Open it',
    visible: 'Visible to everyone in this network',
    startSearch: 'Start search',
    start: 'Start training',
    noWorker: 'No training worker is running',
    noWorkerText:
      'This server cannot train right now. A training you start waits in the queue until a worker is back.',
    afterYours: 'starts after your running training',
    busy: 'The server is busy: this training will wait in the queue (position {{position}}; an estimate).',
    busyStart:
      'The server is busy: this training will wait in the queue (position {{position}}, {{start}}; an estimate).',
    theData: 'the data',
    cannotCheck: 'Cannot check the data',
    checking: 'Checking the network against the data …',
    noFit: 'Does not fit the data',
    ready: 'Ready to train',
    fitExactly: 'To fit “{{name}}” exactly, change:',
    fit: 'To fit “{{name}}”, change:',
    adapt: 'Adapt network to “{{name}}”',
  },
  settings: {
    searched: 'Set by the search',
    notTrained: 'Not used: frozen features are not trained',
    automatic: 'Automatic',
    automaticDevice: 'Automatic: {{device}}',
    name: 'Name',
    valSplit: 'Validation split',
    noValClassical:
      'No validation data: the model is measured on the test rows only (without them, on its training rows).',
    noVal:
      'No validation data: the last epoch is kept, no early stopping or search; scores only on test (or training) data.',
    officialTest: 'Test on the official test images',
    holdOut: 'Hold out a test set',
    ownSplitImages:
      'Split by the folders train, val and test: {{split}} images; training uses it as it is.',
    ownSplitRows:
      'Split from the Data tab: {{split}} rows for training, validation and test; change it there.',
    builtinTest: 'Built-in datasets are always tested on their official test images.',
    testHint:
      'Never trained on and not used to compare settings: the final model is measured on it once, after training.',
    testSplit: 'Test split',
    maxSamples: 'Max. samples',
    maxRowsHint:
      '{{model}} is fitted on at most {{rows}} training rows on this server; larger training sets are subsampled.',
    allUpTo: 'All, up to {{rows}}',
    all: 'All',
    seed: 'Seed',
    random: 'Random',
    classicalNote:
      '{{model}} is fitted once with scikit-learn, on the CPU: only the split, the number of rows and the seed apply.',
    classicalNoteKernel:
      '{{model}} is fitted once with scikit-learn, on the CPU: only the split, the number of rows and the seed apply; the fit optimises the kernel hyperparameters itself.',
    search: 'Hyperparameter search',
    searchClassical: 'Fits the model several times with other parameter values and keeps the best.',
    searchHybrid:
      'Fits {{model}} several times with other parameter values and keeps the best trial.',
    searchNeural: 'Trains the network several times with other settings and keeps the best.',
    hybridNote:
      'Two phases: the neural layers learn {{features}} with a temporary linear head on the target (the settings below), then {{model}} is fitted on the features of the training rows.',
    hybridNoteMax:
      'Two phases: the neural layers learn {{features}} with a temporary linear head on the target (the settings below), then {{model}} is fitted on the features of the training rows (at most {{rows}} on this server).',
    nFeatures_one: '{{count}} feature',
    nFeatures_other: '{{count}} features',
    theFeatures: 'the features',
    features: 'Features',
    frozenHint: 'Nothing is trained: the training settings below are not used.',
    epochs: 'Epochs',
    epochsFrozen: 'Not used: the features stay random',
    perTrial: 'Per trial of the search',
    batchSize: 'Batch size',
    imagesPerStepMax: 'Up to {{max}} fit into memory',
    imagesPerStep: '4 to 16 is usual for segmentation',
    learningRate: 'Learning rate',
    optimizer: 'Optimizer',
    device: 'Device',
    loss: 'Loss',
    lossHint: 'The Dice term helps classes that cover only a few pixels',
    advanced: 'Advanced settings',
    weightDecay: 'Weight decay',
    earlyStopping: 'Early stopping',
    earlyStoppingHint: 'Stop when the validation loss has not improved for this many epochs',
    restoreBest: 'Keep the weights of the best epoch',
    restoreBestNoVal: 'Not used without validation data: the weights of the last epoch are kept.',
    options: {
      featureTraining: {
        pretrain: 'Learn them (temporary head on the target)',
        frozen: 'Frozen random features (no training)',
      },
      loss: {
        cross_entropy: 'Cross-entropy',
        cross_entropy_dice: 'Cross-entropy + Dice',
      },
    },
    sections: {
      model: 'Model and optimizer',
      schedule: 'Epochs and early stopping',
      split: 'Validation and test data',
      search: 'Search',
      fit: 'Fitting',
    },
  },
};
