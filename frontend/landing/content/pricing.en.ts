/**
 * The English pricing page (/pricing), the counterpart of pricing.de.ts. /pricing is also the
 * app's page where plans are bought: this text is in the first response, readable without
 * JavaScript, and the app takes over in the browser (appPages.ts). The figures come from
 * site.ts (brickdnn.com's plans), the conditions from the terms of use and the refund policy
 * (deploy/sites/brickdnn.com/legal/) and docs/billing.md.
 */
import {
  ABOUT_PATHS,
  CONTACT_EMAIL,
  FREE_CPU_MINUTES_UNCONFIRMED,
  PLANS,
  SEMESTER_PASS,
  TEACHING_PATHS,
  TEAM_ON_REQUEST,
  type PlanFacts,
} from '../site.ts';
import type { PricingPageContent } from './types.ts';

function euro(amount: number): string {
  return `€${Number.isInteger(amount) ? amount : amount.toFixed(2)}`;
}

function cpuHours(hours: number): string {
  return `${hours} CPU ${hours === 1 ? 'hour' : 'hours'}`;
}

function cpuTime(minutes: number): string {
  return minutes >= 60 && minutes % 60 === 0 ? cpuHours(minutes / 60) : `${minutes} CPU minutes`;
}

const free = PLANS.find((plan) => plan.price === 0)!;
const paid = PLANS.filter((plan) => plan.price > 0);
const cheapest = paid[0];
const passPlan = PLANS.find((plan) => plan.key === SEMESTER_PASS.plan)!;
/** "€0.80 (Starter), €0.70 (Plus), €0.50 (Pro)" */
const overagePrices = paid
  .filter((plan) => plan.overagePrice !== null)
  .map((plan) => `${euro(plan.overagePrice!)} (${plan.name})`)
  .join(', ');
/** "Starter €90, Plus €240, Pro €690" */
const yearlyPrices = paid
  .filter((plan) => plan.pricePerYear !== null)
  .map((plan) => `${plan.name} ${euro(plan.pricePerYear!)}`)
  .join(', ');
const mail = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;

/** "5", "unlimited" */
function amount(value: number | null): string {
  return value === null ? 'unlimited' : value.toLocaleString('en-US');
}

/** "Starter, Plus and Pro" */
function names(plans: PlanFacts[]): string {
  const all = plans.map((plan) => plan.name);
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
}

const SUPPORT: Record<PlanFacts['support'], string> = {
  docs: 'Documentation and guides',
  email: 'By e-mail',
  email_preferred: 'By e-mail, answered first',
  email_1_day: 'By e-mail within one working day',
};

/** What the plans differ in besides compute and storage, as a table. */
const gates = `<table><caption>What else the plans differ in</caption><thead><tr><th scope="col">Plan</th><th scope="col">Trials per hyperparameter search</th><th scope="col">Rows per file prediction</th><th scope="col">Runs logged from your own scripts per month</th><th scope="col">People a network is shared with</th><th scope="col">Help</th></tr></thead><tbody>${PLANS.map(
  (plan) =>
    `<tr><th scope="row">${plan.name}</th><td>${amount(plan.searchTrials)}</td><td>${amount(plan.predictFileRows)}</td><td>${amount(plan.externalRunsPerMonth)}</td><td>${amount(plan.collaborators)}</td><td>${SUPPORT[plan.support]}</td></tr>`
).join('')}</tbody></table>`;
const withFeatures = PLANS.filter((plan) => plan.paidFeatures);
/** Who starts first when the server is busy: "trainings of Plus start before those of Free and Starter, those of Pro first" */
const priorities = [...new Set(PLANS.map((plan) => plan.priority))].sort((a, b) => a - b);
const atPriority = (priority: number) => PLANS.filter((plan) => plan.priority === priority);
const before = priorities
  .slice(1, -1)
  .map(
    (priority) =>
      `trainings of ${names(atPriority(priority))} start before those of ${names(PLANS.filter((plan) => plan.priority < priority))}`
  );
const first = names(atPriority(priorities.at(-1)!));
const queue = before.length
  ? `${before.join(', ')}, those of ${first} first`
  : `trainings of ${first} start first`;

export const pricingEn: PricingPageContent = {
  title: 'Brick DNN pricing – plans for training, compute and storage',
  description: `Building and exporting code are free. Plans from ${euro(cheapest.price)} a month incl. VAT: compute, storage and the longest training of each plan compared.`,
  h1: 'Pricing and plans',
  lead: 'Building and checking networks and exporting them as code are free and work without an account. The plans differ in how much compute the server spends on your trainings and predictions each month and how much it stores for you. All prices are per month and include VAT; paid per year, the plans cost less.',
  caption: 'Plans on brickdnn.com, prices per month including VAT',
  columns: [
    'Plan',
    'Price per month',
    'Compute per month',
    'Storage',
    'Longest training',
    'Trainings at a time',
  ],
  row: (plan: PlanFacts) => [
    plan.name,
    euro(plan.price),
    cpuHours(plan.cpuHoursPerMonth),
    `${plan.storageGb} GB`,
    cpuTime(plan.cpuMinutesPerRun),
    String(plan.concurrentTrainings),
  ],
  buy: {
    title: 'Buying a plan',
    html: 'Plans are bought on this page in the app: sign in, choose a plan, and Paddle opens the checkout. The plan applies as soon as the payment is confirmed, usually after a few seconds. Afterwards <strong>Account</strong> shows your plan and when it renews, and you can change or cancel it there.',
    button: 'Sign in to choose a plan',
  },
  sections: [
    {
      id: 'free',
      title: 'What is free',
      html: `<ul class="checks"><li>Building networks and classical models, checking their shapes and exporting the PyTorch or scikit-learn code: without an account and without a limit.</li><li>The free plan ${free.name} for every account without a subscription: ${cpuHours(free.cpuHoursPerMonth)} of compute per month, ${free.storageGb} GB of storage and up to ${cpuTime(free.cpuMinutesPerRun)} per training. That is enough for a U-Net on the built-in shapes data or a small CNN on MNIST. You do not need a payment method for it. Until you confirm the e-mail address of your account, it is ${FREE_CPU_MINUTES_UNCONFIRMED} CPU minutes per month.</li><li>Only trainings and predictions count as compute (also the explanations of a trained model); analysing networks, checks and generating code do not.</li></ul>`,
    },
    {
      id: 'compute',
      title: 'Compute',
      html: '<p>A CPU hour is one hour of one processor core working on your trainings or predictions. A training with four threads uses one CPU hour in a quarter of an hour. The allowance applies per calendar month; unused hours expire at the end of the month.</p><p>Before each start Brick DNN estimates the compute of the planned training and warns you when it gets tight. Once the allowance is used up, no new training starts until the next month begins, you change your plan or you switch on extra compute.</p>',
    },
    {
      id: 'per-training',
      title: 'Limit per training',
      html: '<p>“Longest training” is the most compute a single training may use. When a training reaches this limit or the rest of the monthly allowance, it stops by itself and keeps the weights of the best epoch so far, as if you had stopped it. A classical model that is being fitted cannot be interrupted and is then not saved. The column “Trainings at a time” says how many trainings of your account may run at once; further ones wait in the queue.</p>',
    },
    {
      id: 'storage',
      title: 'Storage',
      html: '<p>Storage counts imported tables in the Data area, training datasets and the files of finished trainings (weights and log). Networks themselves do not count. When the storage is full, Brick DNN accepts no new uploads until you delete something or change to a larger plan. When a subscription ends, nothing is deleted; as long as more is stored than the free plan allows, you just cannot upload anything new.</p>',
    },
    {
      id: 'extra-compute',
      title: 'Extra compute',
      html: `<p>On the paid plans you can use compute beyond the allowance per CPU hour: ${overagePrices}. It is off until you switch it on yourself under <strong>Account</strong>, optionally with a cap in CPU hours. It is billed with your subscription after the calendar month ends, at once if you cancel or delete your account. Without it, a training ends when the allowance is used up.</p>`,
    },
    {
      id: 'yearly-and-semester',
      title: 'Paying per year and the semester pass',
      html: `<p>Paid per year, the plans cost: ${yearlyPrices}. The plan and the monthly allowances are the same; a running subscription keeps how it is paid, also when you change the plan.</p><p>The <strong>semester pass</strong> gives you ${passPlan.name} for ${SEMESTER_PASS.months} months for ${euro(SEMESTER_PASS.price)}, paid once. It is not a subscription: it does not renew and need not be cancelled; afterwards the free plan applies again, and nothing is deleted. Extra compute beyond the allowance is only available with a subscription.</p>`,
    },
    {
      id: 'differences',
      title: 'What else the plans differ in',
      html: `${gates}<ul class="checks"><li>Sharing comparisons of runs by link and full access for API tokens and AI assistants (saving networks, starting trainings) are part of ${names(withFeatures)}. On the free plan, tokens and assistants read, check and predict, and scripts log runs.</li><li>When the server is busy, ${queue}.</li><li>Free on every plan: building networks, exporting code, examples and guides, sharing networks by link.</li><li>What an account or a network already has stays when you change to a smaller plan; only new things are limited then.</li></ul>`,
    },
    {
      id: 'on-request',
      title: 'Teams, courses and your own server',
      html: `<p>On request: a team plan (${euro(TEAM_ON_REQUEST.price)} per month plus VAT for ${TEAM_ON_REQUEST.seats} seats), course licences for teaching and support for running your own instance. Write to ${mail}.</p>`,
    },
    {
      id: 'vat',
      title: 'VAT, payment and invoices',
      html: '<p>All prices include VAT. The plans are sold by Paddle.com Market Ltd (Paddle) as merchant of record: Paddle shows the checkout, takes the payment, calculates and pays the VAT of your country and issues the invoice. You enter your payment details only at Paddle; Brick DNN only learns which subscription your account has. Your payment method and invoices are in Paddle’s customer portal, which <strong>Account</strong> links to.</p>',
    },
    {
      id: 'continuity',
      title: 'If the service ends',
      html: `<p>Brick DNN is run by one person, so this is a fair question. If the hosted service ever has to end, I will announce it at least 90 days before, by e-mail to every account and on this site. All exports keep working until the last day, time paid in advance beyond the end (such as a yearly plan or a semester pass) is refunded in proportion, and the source code stays available under the Apache 2.0 licence. The commitments in full: <a href="${ABOUT_PATHS.en}#continuity">If the service ends</a>.</p>`,
    },
    {
      id: 'teaching',
      title: 'Teaching and research',
      html: `<p>Students build and export networks without an account, and the free plan is enough for small trainings. Courses and research groups get a discount on request: ${mail}. What else a course needs is on the page <a href="${TEACHING_PATHS.en}">Brick DNN in a course</a>.</p>`,
    },
  ],
  faq: {
    title: 'Frequently asked questions about billing',
    items: [
      {
        question: 'How do I cancel?',
        html: 'At any time, effective at the end of the period you paid for (month or year), under <strong>Account</strong> or in Paddle’s customer portal. Until then you keep the plan and can take the cancellation back. Nothing is charged after that.',
      },
      {
        question: 'Can I change my plan?',
        html: 'Yes, the change applies at once. When you move to a higher plan, the difference for the rest of the paid month is charged at once; when you move to a lower plan, it is credited on the next invoice. You see the amount before you change.',
      },
      {
        question: 'Do I get my money back if the plan does not suit me?',
        html: `Within 14 days of your first purchase of a plan you get the full amount back on request, without giving a reason; the subscription then ends at once. Request the refund at Paddle (paddle.net, with the e-mail address of the purchase) or by e-mail to ${mail}. Later months are not refunded pro rata. Your statutory right of withdrawal is not affected. The details are in the <a href="/refund">refund policy</a> and the <a href="/terms">terms of use</a> (in German).`,
      },
      {
        question: 'What happens to my data when the subscription ends?',
        html: 'Nothing is deleted: networks, data and trainings stay, and the limits of the free plan apply again. As long as more is stored than it allows, you cannot upload anything new.',
      },
      {
        question: 'What happens if a payment fails?',
        html: 'Paddle tries again. You keep the plan for 7 more days meanwhile; after that the limits of the free plan apply until the payment has arrived.',
      },
      {
        question: 'Do I need a credit card for the free plan?',
        html: 'No. Every account without a subscription has the free plan, without a payment method and without a term.',
      },
      {
        question: 'What is the semester pass?',
        html: `${passPlan.name} for ${SEMESTER_PASS.months} months for ${euro(SEMESTER_PASS.price)}, paid once and without a subscription. It ends by itself; a second pass follows on from the first.`,
      },
      {
        question: 'Can I change from paying monthly to paying yearly?',
        html: 'Not on a running subscription. Cancel at the end of the period you paid for and then buy the plan with the other way of paying.',
      },
      {
        question: 'Is anything charged besides the price of the plan?',
        html: `Only extra compute, and only if you switch it on yourself (per CPU hour ${overagePrices}, up to your cap). VAT is included in all prices.`,
      },
    ],
  },
};
