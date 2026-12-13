/**
 * What visitors without an account see (docs/design/wireframe.md, 1.5): the same app with the
 * examples of the server (finished trainings, a prepared table) and a note that an account is
 * needed to do more.
 */
export const guest = {
  /** The note on every page of the demo (Notiz: key word, one sentence, one link). */
  note: {
    title: 'You are looking at examples.',
    text: 'Sign in to upload your own data, train and keep your results.',
    action: 'Create a free account',
  },
  /** Results in the step bar: the examples, not trainings of one's own. */
  examples_one: '{{count}} example',
  examples_other: '{{count}} examples',
  signInToTrain: 'Sign in to train',
  signInToPredict: 'Sign in to predict',
  noAccount: 'No account yet?',
  signUpFree: 'Sign up free',
  /** The training panel. */
  training: {
    uploadNote:
      'Your own datasets come after signing in: from the Data step or uploaded. Until then, choose a sample dataset.',
    exampleTitle: 'This is what a finished training looks like',
    exampleOf: '{{name}} on {{dataset}}',
    viewResults: 'View the results',
  },
  /** The results: the list of examples and an example's page. */
  runs: {
    intro: 'Finished trainings of the examples: curves, evaluation, explanations and code.',
    emptyTitle: 'No examples yet',
    empty:
      'This server has no example trainings yet. Sign in to train a network on a sample dataset.',
    allExamples: 'All examples',
    filesNote:
      'The weights of an example stay on the server. Train it yourself to download them and to predict.',
    explainNote:
      'These explanations were computed in advance. Sign in to explain other samples and your own trainings.',
  },
  /** The Data step. */
  data: {
    examples: 'Examples',
    example: 'Example',
    exampleHint: 'An example: look at it, change nothing',
    tables: 'Example tables',
    emptyTitle: 'No example data yet',
    empty: 'This server has no example table yet. Sign in to import your own data.',
  },
};
