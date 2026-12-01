/**
 * The English pricing page (/pricing), the counterpart of pricing.de.ts. /pricing is also the
 * app's page where plans are bought: this text is in the first response, readable without
 * JavaScript, and the app takes over in the browser (appPages.ts). The figures come from
 * site.ts (brickdnn.com's plans), the conditions from the terms of use and the refund policy
 * (deploy/sites/brickdnn.com/legal/) and docs/billing.md.
 */
import { CONTACT_EMAIL, OVERAGE_PRICE, PLANS, type PlanFacts } from '../site.ts';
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
const mail = `<a href="mailto:${CONTACT_EMAIL}">${CONTACT_EMAIL}</a>`;

export const pricingEn: PricingPageContent = {
  title: 'Brick DNN pricing – plans for training, compute and storage',
  description: `Building and exporting code are free. Plans from ${euro(cheapest.price)} a month incl. VAT: compute, storage and the longest training of each plan compared.`,
  h1: 'Pricing and plans',
  lead: 'Building and checking networks and exporting them as code are free and work without an account. The plans differ in how much compute the server spends on your trainings and predictions each month and how much it stores for you. All prices are per month and include VAT.',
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
      html: `<ul class="checks"><li>Building networks and classical models, checking their shapes and exporting the PyTorch or scikit-learn code: without an account and without a limit.</li><li>The free plan ${free.name} for every account without a subscription: ${cpuHours(free.cpuHoursPerMonth)} of compute per month, ${free.storageGb} GB of storage and up to ${cpuTime(free.cpuMinutesPerRun)} per training. That is enough for a U-Net on the built-in shapes data or a small CNN on MNIST. You do not need a payment method for it.</li><li>Only trainings and predictions count as compute (also the explanations of a trained model); analysing networks, checks and generating code do not.</li></ul>`,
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
      html: `<p>On the paid plans you can use compute beyond the allowance for ${euro(OVERAGE_PRICE)} per CPU hour. It is off until you switch it on yourself under <strong>Account</strong>, optionally with a cap in CPU hours. It is billed with your subscription after the calendar month ends, at once if you cancel or delete your account. Without it, a training ends when the allowance is used up.</p>`,
    },
    {
      id: 'vat',
      title: 'VAT, payment and invoices',
      html: '<p>All prices include VAT. The plans are sold by Paddle.com Market Ltd (Paddle) as merchant of record: Paddle shows the checkout, takes the payment, calculates and pays the VAT of your country and issues the invoice. You enter your payment details only at Paddle; Brick DNN only learns which subscription your account has. Your payment method and invoices are in Paddle’s customer portal, which <strong>Account</strong> links to.</p>',
    },
    {
      id: 'teaching',
      title: 'Teaching and research',
      html: `<p>Students build and export networks without an account, and the free plan is enough for small trainings. Courses and research groups get a discount on request: ${mail}.</p>`,
    },
  ],
  faq: {
    title: 'Frequently asked questions about billing',
    items: [
      {
        question: 'How do I cancel?',
        html: 'At any time, effective at the end of the month you paid for, under <strong>Account</strong> or in Paddle’s customer portal. Until then you keep the plan and can take the cancellation back. Nothing is charged after that.',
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
        question: 'Is anything charged besides the monthly price?',
        html: `Only extra compute, and only if you switch it on yourself (${euro(OVERAGE_PRICE)} per CPU hour, up to your cap). VAT is included in all prices.`,
      },
    ],
  },
};
