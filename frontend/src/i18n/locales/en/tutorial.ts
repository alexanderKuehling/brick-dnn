/** The first-steps tutorial after the first login (src/tutorial). */
export const tutorial = {
  label: 'First steps with Brick DNN',
  sections: {
    data: 'Data',
    build: 'Build model',
    train: 'Train',
  },
  progress: 'Section {{section}}, step {{step}} of {{steps}}',
  stepOf: '{{step}}/{{steps}}',
  skipSection: 'Skip section',
  finish: 'Finish',
  connectAgent: 'I only want to connect Claude',
  steps: {
    welcome: {
      title: 'Welcome to Brick DNN!',
      body: 'Here you build neural networks from bricks, see their shapes at once and train them right here. This tour takes about two minutes.',
    },
    data: {
      title: 'Where the data comes from',
      body: 'Under “Data” you find sample datasets such as MNIST, or upload your own CSV file or images and prepare them. For this tour we use MNIST: nothing to upload.',
    },
    example: {
      title: 'A network on the canvas',
      body: 'Networks are built from layers in the palette: drag them onto the canvas and connect them. To start quickly, load a small CNN for handwritten digits.',
      load: 'Load the small CNN',
      loaded: 'Loaded: “{{name}}”',
    },
    check: {
      title: 'Shapes are checked as you build',
      body: 'Every layer shows its output shape, and this badge says whether the whole network fits together. Green means: ready to train.',
      waiting: 'Checking the network …',
      valid: 'All shapes fit.',
      invalid: 'Something does not fit yet: the badge shows what.',
    },
    code: {
      title: 'Your network as code',
      body: '“Code” shows the generated PyTorch code, “Export .py” downloads it as a file that runs on its own.',
    },
    train: {
      title: 'Train it',
      body: 'Click “Train” to open the training panel.',
      open: 'Open training',
      pick: 'Pick the sample dataset MNIST, then press “Train (demo)”.',
      running:
        'The demo run plays back: loss and accuracy are drawn epoch by epoch. The line under the name shows the processor cores and the time.',
      done: 'Done! Next: what the result tells you.',
    },
    results: {
      title: 'The result',
      body: 'The tiles show loss and accuracy, the curves how training went. Right under the summary you try the model (“Predict”) and download the weights.',
    },
    usage: {
      title: 'Compute and plans',
      body: 'Trainings count in CPU minutes; the account menu shows what you have used this month.',
      plan_one: 'Your plan “{{plan}}” includes {{hours}} CPU hour a month.',
      plan_other: 'Your plan “{{plan}}” includes {{hours}} CPU hours a month.',
      unconfirmed: 'Until you confirm your e-mail address: {{minutes}} CPU minutes.',
      pricing: 'Plans and prices',
    },
    agents: {
      title: 'Work together with AI agents',
      body: 'Claude and other AI agents can build and train networks for you via MCP: create an API token in the account menu under “API & agents”.',
    },
    done: {
      title: 'You are all set',
      body: 'That was the tour. The network is still on the canvas: change it, train it on real data, or start from another example. Have fun!',
    },
  },
  demo: {
    title: 'Training',
    badge: 'Demo run: no compute used',
    note: 'A recorded training of this small CNN is played back. Nothing is computed, it does not count towards your CPU minutes and is not saved in your runs.',
    dataset: 'Data',
    random: 'Random test data',
    mnist: 'MNIST (sample dataset): handwritten digits, 28×28',
    upload: 'Your own data (CSV, images)',
    uploadHint: 'Upload it under “Data”.',
    settings: '{{epochs}} epochs · batch size {{batch}} · Adam',
    start: 'Train (demo)',
    message:
      'Finished {{epochs}} epochs; kept the weights of epoch {{best}} (lowest validation loss).',
  },
};
