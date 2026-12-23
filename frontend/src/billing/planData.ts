/**
 * brickdnn.com's plans as facts: the one data source of the pricing pages of the website
 * (/pricing, /de/preise/, the plans on / and /de/, landing/site.ts re-exports them) and of the
 * app where it needs them without asking the server (the plans the app sells come from the
 * server, GET /api/billing/, which reads the same values from
 * deploy/sites/brickdnn.com/settings.env; landing.test.ts compares the two).
 *
 * No React and no i18next here: the website's build imports this file.
 */

export interface PlanFacts {
  key: string;
  name: string;
  /** EUR per month incl. VAT. */
  price: number;
  /** EUR per year incl. VAT, for plans that can be paid per year. */
  pricePerYear: number | null;
  cpuHoursPerMonth: number;
  storageGb: number;
  cpuMinutesPerRun: number;
  concurrentTrainings: number;
  /** Compute beyond the allowance, EUR per CPU hour (each account switches it on). */
  overagePrice: number | null;
  /** What the plan gates (settings.env "limits" and "features"); null: no limit. */
  searchTrials: number | null;
  predictFileRows: number | null;
  externalRunsPerMonth: number | null;
  collaborators: number | null;
  /**
   * Sharing comparisons of runs by link (the plan feature share_comparisons). API tokens and AI
   * assistants have full access on every plan, the free one included: what the web app may do.
   */
  shareComparisons: boolean;
  /** The place in the training queue: a higher number starts first. */
  priority: number;
  support: 'docs' | 'email' | 'email_preferred' | 'email_1_day';
}

/** brickdnn.com's plans (BRICKDNN_PLANS in deploy/sites/brickdnn.com/settings.env). */
export const PLANS: PlanFacts[] = [
  {
    key: 'free',
    name: 'Free',
    price: 0,
    pricePerYear: null,
    cpuHoursPerMonth: 1,
    storageGb: 0.5,
    cpuMinutesPerRun: 15,
    concurrentTrainings: 1,
    overagePrice: null,
    searchTrials: 5,
    predictFileRows: 10_000,
    externalRunsPerMonth: 10,
    collaborators: 1,
    shareComparisons: false,
    priority: 0,
    support: 'docs',
  },
  {
    key: 'starter',
    name: 'Starter',
    price: 9,
    pricePerYear: 90,
    cpuHoursPerMonth: 12,
    storageGb: 3,
    cpuMinutesPerRun: 60,
    concurrentTrainings: 1,
    overagePrice: 0.8,
    searchTrials: 20,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: 200,
    collaborators: 3,
    shareComparisons: true,
    priority: 0,
    support: 'email',
  },
  {
    key: 'plus',
    name: 'Plus',
    price: 24,
    pricePerYear: 240,
    cpuHoursPerMonth: 40,
    storageGb: 10,
    cpuMinutesPerRun: 180,
    concurrentTrainings: 1,
    overagePrice: 0.7,
    searchTrials: null,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: null,
    collaborators: 10,
    shareComparisons: true,
    priority: 1,
    support: 'email_preferred',
  },
  {
    key: 'pro',
    name: 'Pro',
    price: 69,
    pricePerYear: 690,
    cpuHoursPerMonth: 120,
    storageGb: 25,
    cpuMinutesPerRun: 360,
    concurrentTrainings: 2,
    overagePrice: 0.5,
    searchTrials: null,
    predictFileRows: 1_000_000,
    externalRunsPerMonth: null,
    collaborators: null,
    shareComparisons: true,
    priority: 2,
    support: 'email_1_day',
  },
];
export const CURRENCY = 'EUR';
/** The semester pass: a plan for some months, paid once (settings.env pass_price, pass_months). */
export const SEMESTER_PASS = { plan: 'starter', price: 39, months: 6 };
/** The free plan's compute per month until the account's e-mail address is confirmed. */
export const FREE_CPU_MINUTES_UNCONFIRMED = 10;
/**
 * Offers on request (BRICKDNN_PLANS_ON_REQUEST): EUR per month for so many seats, invoiced by
 * the operator directly. The operator is a small business under § 19 UStG
 * (Kleinunternehmer): the invoice shows no VAT, so the pages never say "plus VAT" for it.
 * The plans sold through Paddle are incl. VAT.
 */
export const TEAM_ON_REQUEST = { price: 149, seats: 5 };

/**
 * The training that "≈ N trainings like …" on a plan counts in (planCard.ts): the example
 * "Small CNN (MNIST)" of the editor and of the guest demo (6 epochs on 12,000 images), which
 * used 87 CPU seconds on a server like brickdnn.com's (December 2026). Rounded up, so that the
 * number promises no more than a plan holds.
 */
export const REFERENCE_TRAINING = { example: 'cnn_mnist', cpuMinutes: 1.5 } as const;
