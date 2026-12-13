/**
 * Plans, limits and usage: what a plan includes, the message at a limit with the plan that
 * lifts it, the usage indicator of the training panel, the pricing page and the buttons that
 * lead to an account.
 */
export const plans = {
  /** What a plan includes, one line each (pricing cards, the settings). */
  features: {
    compute_one: '{{value}} CPU hour per month for trainings and predictions',
    compute_other: '{{value}} CPU hours per month for trainings and predictions',
    computeUnlimited: 'Unlimited compute for trainings and predictions',
    storage: '{{value}} GB storage for data and trained models',
    storageUnlimited: 'Unlimited storage',
    perRunHours_one: 'Up to {{value}} CPU hour per training',
    perRunHours_other: 'Up to {{value}} CPU hours per training',
    perRunMinutes: 'Up to {{value}} CPU minutes per training',
    concurrent_one: 'One training at a time',
    concurrent_other: '{{count}} trainings at the same time',
    overage: 'More compute if you switch it on: {{price}} per CPU hour',
    now: '(now {{value}})',
  },
  /** The same in a few words, parts of one sentence ("10 CPU hours per month, 3 GB …"). */
  short: {
    compute_one: '{{value}} CPU hour per month',
    compute_other: '{{value}} CPU hours per month',
    computeUnlimited: 'unlimited compute',
    storage: '{{value}} GB of storage',
    storageUnlimited: 'unlimited storage',
    perRunHours_one: 'up to {{value}} CPU hour per training',
    perRunHours_other: 'up to {{value}} CPU hours per training',
    perRunMinutes: 'up to {{value}} CPU minutes per training',
    concurrent_one: '{{count}} training at a time',
    concurrent_other: '{{count}} trainings at a time',
    perMonth: '{{price}} per month',
    perYear: '{{price}} per year',
    noCharge: 'no charge',
    hours: '{{value}} CPU h',
  },
  /** The message where a limit stops the user. */
  limit: {
    cpuTime:
      'This month’s compute of your account is used up: {{used}} of {{limit}}. It is back on {{date}}.',
    cpuTimePlan:
      'This month’s compute of the {{plan}} plan is used up: {{used}} of {{limit}}. It is back on {{date}}.',
    reserved:
      'What is left of this month’s compute is reserved by your trainings that are still running. Wait until they finish, or stop one.',
    overageCap:
      'Your plan’s compute and the extra compute you allowed are used up: {{used}} of {{limit}}. You can raise your limit in Settings › Plan & usage.',
    ownBudget:
      'The monthly budget you set for your account is used up: {{used}} of {{limit}}. You can raise it in Settings › Plan & usage.',
    runTime: 'One training may use up to {{limit}}; this one needs about {{estimate}}.',
    runTimePlan:
      'With the {{plan}} plan one training may use up to {{limit}}; this one needs about {{estimate}}.',
    runTimeStopped: 'This training reached {{limit}}, the most one training may use.',
    runTimeStoppedPlan:
      'This training reached {{limit}}, the most one training may use with the {{plan}} plan.',
    leftThisMonth:
      '{{limit}} are left of this month’s compute; this training needs about {{estimate}}.',
    probablyStopped: 'It will probably stop before it finishes; what it learned by then is kept.',
    fewerEpochs: 'Train fewer epochs, on fewer samples or a smaller network.',
    storage:
      'The storage of your account is full: {{used}} of {{limit}}. Delete data or training runs you no longer need.',
    storagePlan:
      'The storage of the {{plan}} plan is full: {{used}} of {{limit}}. Delete data or training runs you no longer need.',
    concurrent_one:
      'Your account trains one network at a time. Wait until your running training finishes, or stop it.',
    concurrent_other:
      'Your account trains {{count}} networks at a time. Wait until one of them finishes, or stop one.',
    concurrentPlan_one:
      'The {{plan}} plan trains one network at a time. Wait until your running training finishes, or stop it.',
    concurrentPlan_other:
      'The {{plan}} plan trains {{count}} networks at a time. Wait until one of them finishes, or stop one.',
    queued_one:
      'One training of an account can wait in the queue. Wait until yours has started, or cancel it.',
    queued_other:
      '{{count}} trainings of an account can wait in the queue. Wait until one of yours has started, or cancel one.',
    confirmEmail:
      'Until the e-mail address of your account is confirmed, {{limit}} of compute per month can be used ({{used}} are). Confirm it in Settings › Profile for the whole {{full}}.',
    search_trials:
      'The {{plan}} plan searches with up to {{limit}} trials; this search has {{wanted}}. Lower the number of trials or the values to try.',
    predict_file_rows:
      'The {{plan}} plan predicts up to {{limit}} rows from one file. Split the file into several.',
    external_runs_per_month:
      'The {{plan}} plan logs up to {{limit}} runs per month from your own scripts. The next month starts on the 1st.',
    collaborators_one:
      'The {{plan}} plan shares a network with one person. Sharing by link is not limited.',
    collaborators_other:
      'The {{plan}} plan shares a network with up to {{limit}} people. Sharing by link is not limited.',
    feature: {
      share_comparisons: 'Sharing a comparison of runs by link is not part of the {{plan}} plan.',
      agent_write:
        'With the {{plan}} plan, API tokens and AI assistants read, check and predict; saving networks and starting trainings needs a paid plan.',
    },
    titles: {
      cpuTime: 'This month’s compute is used up',
      runTime: 'Too long for one training',
      storage: 'The storage is full',
      concurrent: 'A training is already running',
      queued: 'Too many trainings are waiting',
      budget: 'Not enough compute budget',
      plan: 'More than your plan includes',
    },
  },
  /** The plan that lifts a limit, and the way to it. */
  upgrade: {
    offer: 'The {{name}} plan includes {{includes}} for {{price}} per month.',
    button: 'Upgrade to {{name}}',
    newTab: '(opens in a new tab)',
    overage:
      'You can also allow compute beyond your plan at {{price}} per CPU hour, up to a limit you set.',
    overageButton: 'Allow extra compute',
    overageTitle: 'Compute beyond your plan',
    seePlans: 'See plans',
    usageAndBudget: 'Plan & usage',
  },
  /** The usage line where trainings are started, and in the account menu. */
  usage: {
    label: 'Usage this month',
    compute: '{{used}} of {{limit}}',
    storage: '{{used}} of {{limit}} storage',
    computeNearly: '{{percent}} % of this month’s compute is used.',
    computeFull: 'This month’s compute is used up; it is back on {{date}}.',
    storageNearly: '{{percent}} % of your storage is used.',
    storageFull: 'Your storage is full.',
    offer: '{{name}} includes {{includes}} for {{price}} per month.',
    fits_one: 'About {{count}} training like this one fits into what is left.',
    fits_other: 'About {{count}} trainings like this one fit into what is left.',
    menu: '{{plan}} plan · {{usage}}',
    menuNoPlan: 'Compute this month: {{usage}}',
    trainings: 'trainings {{value}}',
    predictions: 'predictions {{value}}',
    moreSources_one: '{{count}} more token or app',
    moreSources_other: '{{count}} more tokens or apps',
    noLimit: '{{used}} · no limit',
    menuLabel: 'Your plan and usage',
  },
  /** The training panel's estimate. */
  estimate: {
    mayUseRunLimit: 'It may use up to {{limit}} (the limit per training).',
    mayUseBudget: 'It may use up to {{limit}} (what is left of your budget).',
    left: '{{remaining}} left this month, until {{date}}.',
  },
  /** Cores: CPU time counts every processor core a training uses. */
  cores: {
    topic: 'CPU time',
    count_one: '{{count}} core',
    count_other: '{{count}} cores',
    elapsed: '{{duration}} elapsed',
    explain_one:
      'CPU time counts the time of every processor core a training uses. This one uses 1 core: a minute of training is 1 CPU minute.',
    explain_other:
      'CPU time counts the time of every processor core a training uses: on {{count}} cores, a minute of training is up to {{count}} CPU minutes. Some steps use fewer cores.',
    estimate_one: 'Uses 1 core: 1 minute of training = 1 CPU minute.',
    estimate_other: 'Uses {{count}} cores: 1 minute of training = {{count}} CPU minutes.',
    usage_one:
      'CPU time counts every processor core: a training here uses 1 core, 1 CPU minute per minute.',
    usage_other:
      'CPU time counts every processor core: a training here uses {{count}} cores, so up to {{count}} CPU minutes per minute.',
  },
  /** /pricing */
  pricing: {
    monthly: 'Monthly',
    yearly: 'Yearly',
    billing: 'How to pay',
    perYear: 'per year',
    perMonthEquivalent: '{{price}} per month',
    yearlySaving: '{{percent}} % less than paying monthly',
    yearlyOnlyMonthly: 'Only monthly',
    overage:
      'When the compute of a paid plan is used up, trainings stop unless you allow more yourself in Settings › Plan & usage: billed per CPU hour at the price of your plan, up to a limit you set.',
    education:
      'Discounts for teaching and research are available on request: <contact>write to us</contact>.',
    notSold: 'No plans are sold here',
    notSoldText:
      'This server sells no plans. Building networks and generating code is free; what your account may train and store is shown in Settings › Plan & usage.',
    toAccount: 'See your usage',
    toEditor: 'Open the editor',
    failed: 'The plans could not be loaded',
    failedText: 'The server did not answer. Your account and your data are not affected.',
    retry: 'Try again',
    periodPaid: 'Prices are per month or per year',
    pass: 'Or once: {{price}} for {{count}} months, without a subscription.',
    passButton: 'Get {{name}} for {{count}} months',
    passUntil: 'You have {{name}} until {{date}} (bought for some months, without a subscription).',
    compare: 'Compare all features',
    compareCaption: 'Everything the plans include, side by side',
    recommended: 'Recommended',
    yearlyUpTo: 'Up to {{percent}} % less',
    goodToKnow: 'Good to know',
    /** The allowances on a plan's card (what compute is for is said once, below). */
    card: {
      compute_one: '{{value}} CPU hour per month',
      compute_other: '{{value}} CPU hours per month',
      computeUnlimited: 'Unlimited compute',
      storage: '{{value}} GB storage',
      storageUnlimited: 'Unlimited storage',
      /** How many trainings like the example Small CNN (MNIST) the compute holds (planCard.ts). */
      trainings_one: '≈ {{value}} training like the small CNN on MNIST per month',
      trainings_other: '≈ {{value}} trainings like the small CNN on MNIST per month',
    },
    /** The cells of the comparison table. */
    cells: {
      hours_one: '{{value}} CPU hour',
      hours_other: '{{value}} CPU hours',
      minutes: '{{value}} CPU minutes',
      storage: '{{value}} GB',
      perCpuHour: '{{price}} per CPU hour',
    },
    plan: 'Plan',
    unlimited: 'Unlimited',
    yes: 'Included',
    no: 'Not included',
    rows: {
      compute: 'Compute per month',
      storage: 'Storage',
      perRun: 'Longest training',
      concurrent: 'Trainings at a time',
      overage: 'Extra compute, if you switch it on',
      search_trials: 'Trials per hyperparameter search',
      predict_file_rows: 'Rows per file prediction',
      external_runs_per_month: 'Runs logged from your own scripts per month',
      collaborators: 'People a network is shared with',
      share_comparisons: 'Sharing comparisons of runs by link',
      agent_write: 'API tokens and AI assistants',
      queue: 'When the server is busy',
      support: 'Help',
    },
    agents: { full: 'Full access', read: 'Read, check and predict' },
    queue: { first: 'Starts first', before: 'Starts before cheaper plans', normal: 'In turn' },
    support: {
      docs: 'Documentation and guides',
      email: 'By e-mail',
      email_preferred: 'By e-mail, answered first',
      email_1_day: 'By e-mail within one working day',
    },
    alwaysFree:
      'Free on every plan: building networks, exporting code, examples and guides, sharing networks by link, connecting AI agents.',
    onRequest:
      'On request: {{offers}}. <contact>Write to us</contact>, or see the <sheet>price sheet of these offers</sheet>.',
    offers: {
      team: 'a team plan ({{price}} per month for {{seats}} seats, invoiced directly; small business under § 19 UStG, no VAT shown)',
      teamPlain: 'a team plan',
      course: 'course licences',
    },
    planLabel: '{{name}} plan',
  },
  /** Where an account is needed. */
  gate: {
    create: 'Create free account',
    logIn: 'Log in',
    toChoose: 'Create a free account to choose {{name}}',
  },
  /** The footer row. */
  footer: {
    support: 'Support this project',
  },
};
