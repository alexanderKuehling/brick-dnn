/** The settings page (/settings) and the account menu. */
export const settings = {
  title: 'Settings',
  sentence: 'Your account, your plan and what AI agents may do in your name.',
  /** The section navigation: its name, its two groups and its entries. */
  nav: {
    label: 'Sections of the settings',
    account: 'Account',
    agents: 'Agents',
  },
  sections: {
    profile: 'Profile',
    security: 'Security',
    plan: 'Plan & usage',
    agents: 'API & agents',
    activity: 'Activity',
    data: 'Your data',
    delete: 'Delete account',
  },
  couldNotLoad: 'Your account could not be loaded',
  profile: {
    appearance: 'Language and theme',
    appearanceText: 'How Brick DNN looks and speaks to you.',
    language: 'Language',
    languageHint: 'Of the app and of the e-mails Brick DNN sends you.',
    theme: 'Theme',
    themeHint: 'On this device.',
    light: 'Light',
    dark: 'Dark',
    auto: 'Auto',
  },
  security: {
    sentence: 'Your password and two-factor authentication.',
  },
  plan: {
    planResets: '{{plan}} · resets on {{date}}',
    usageResets: 'Compute and storage this month · resets on {{date}}',
    compare: 'Compare plans',
    compute: 'Compute',
    storage: 'Storage',
    of: 'of {{limit}}',
    noLimit: 'no limit',
    fits_one: 'About {{count}} more run',
    fits_other: 'About {{count}} more runs',
    fitsLike: 'like “{{name}}” ({{cpu}} each) this month.',
    budget: 'Your monthly budget: {{budget}}.',
    noBudget: 'No monthly budget of your own.',
    agentBudgets: 'API tokens and apps can have budgets of their own: <0>API & agents</0>.',
    billing: 'Billing',
    billingText: 'Your subscription, payment method and invoices.',
    overage: 'Beyond the allowance',
    overageText: 'More compute than your plan includes each month, if you want it.',
    runs: 'Runs this month',
    runsText: 'Your latest runs and the compute they used.',
    allRuns: 'All runs',
    run: 'Run',
    status: 'Status',
    started: 'Started',
  },
  agents: {
    sentence:
      'AI assistants and your own scripts use Brick DNN in your name. What they do is listed under <0>Activity</0>.',
    access: 'Access',
    tokensCaution:
      'Treat tokens like passwords: whoever has one can use your account within its limits until it expires or you revoke it.',
    connect: 'Connect an AI assistant (MCP)',
    approvalsText: 'What tokens and apps may do without asking you first.',
  },
  activity: {
    title: 'Agent activity',
  },
  data: {
    sentence: 'What this server keeps for your account.',
  },
  /** The account menu in the header (wireframe 1.3). */
  menu: {
    settings: 'Settings',
    agents: 'API & agents',
    comparePlans: 'Compare plans',
    theme: 'Theme',
  },
};
