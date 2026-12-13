/** What plans include and cost, in words. */
import type { BillingInterval, Plan } from '@/api';
import { currentLocale, i18n, longDateLocale } from '@/i18n';
import { planLinesWith, type Numbers, type PlanLine, type Translate } from './planCard';

/** 14, "EUR" → "€14", 4.5 → "€4.50". */
export function formatPrice(amount: number, currency: string | null): string {
  const digits = Number.isInteger(amount) ? 0 : 2;
  try {
    return amount.toLocaleString(currentLocale(), {
      style: 'currency',
      currency: currency ?? 'EUR',
      minimumFractionDigits: digits,
      maximumFractionDigits: 2,
    });
  } catch {
    return `${amount.toFixed(digits)} ${currency ?? ''}`.trim();
  }
}

function count(value: number): string {
  return value.toLocaleString(currentLocale(), { maximumFractionDigits: 2 });
}

/** "9 December 2026": a day a subscription renews or ends. */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) {
    return '–';
  }
  return new Date(iso).toLocaleDateString(longDateLocale(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/** What the plan costs per `interval`; null where it is not sold that way. */
export function planAmount(plan: Plan, interval: BillingInterval = 'month'): number | null {
  return interval === 'year' ? (plan.price_per_year ?? null) : plan.price;
}

/** "€14 per month" or "€140 per year" ("" for a plan without that price). */
export function priceFor(
  plan: Plan,
  interval: BillingInterval = 'month',
  currency: string | null = plan.currency
): string {
  const amount = planAmount(plan, interval);
  if (!amount) {
    return '';
  }
  return i18n.t(interval === 'year' ? 'plans.short.perYear' : 'plans.short.perMonth', {
    price: formatPrice(amount, plan.currency ?? currency),
  });
}

export type { PlanLine } from './planCard';

/** Numbers and prices in the language of the app. */
function appNumbers(): Numbers {
  return { count, price: formatPrice };
}

/** "up to 1 CPU hour per training", as part of a sentence; null without a limit. */
function perRunShort(plan: Plan): string | null {
  const minutes = plan.cpu_minutes_per_run;
  if (minutes === null) {
    return null;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    return i18n.t('plans.short.perRunHours', { count: minutes / 60, value: count(minutes / 60) });
  }
  return i18n.t('plans.short.perRunMinutes', { value: count(minutes) });
}

/** i18next's `t` with keys that are only known at run time. */
const appT: Translate = (key, values) => i18n.t(key as never, values as never) as unknown as string;

/**
 * What a plan includes, one line each (planCard.ts, shared with the website). `overage`: the
 * server bills compute beyond the allowance; `brief`: the cards of the pricing page.
 */
export function planLines(
  plan: Plan,
  options: { overage?: boolean; brief?: boolean } = {}
): PlanLine[] {
  return planLinesWith(plan, options, appT, appNumbers());
}

/** The lines of `planLines` as text. */
export function planFeatures(plan: Plan, overage: boolean): string[] {
  return planLines(plan, { overage }).map((line) => line.text);
}

/** "A, B and C" in the language of the app. */
export function listText(parts: string[]): string {
  try {
    return new Intl.ListFormat(currentLocale(), { style: 'long', type: 'conjunction' }).format(
      parts
    );
  } catch {
    return parts.join(', ');
  }
}

/**
 * "10 CPU hours per month, 3 GB of storage and up to 1 CPU hour per training": what a plan
 * includes as part of a sentence.
 */
export function planIncludes(plan: Plan): string {
  const hours = plan.cpu_hours_per_month;
  const parts = [
    hours !== null
      ? i18n.t('plans.short.compute', { count: hours, value: count(hours) })
      : i18n.t('plans.short.computeUnlimited'),
    plan.storage_gb !== null
      ? i18n.t('plans.short.storage', { value: count(plan.storage_gb) })
      : i18n.t('plans.short.storageUnlimited'),
  ];
  const run = perRunShort(plan);
  if (run) {
    parts.push(run);
  }
  if (plan.concurrent_trainings !== null && plan.concurrent_trainings > 1) {
    parts.push(i18n.t('plans.short.concurrent', { count: plan.concurrent_trainings }));
  }
  return listText(parts);
}

/** "0.5 CPU h per month · 1 GB · 15 CPU min per training · 1 training at a time". */
export function planLimits(plan: Plan): string {
  const hours = plan.cpu_hours_per_month;
  const parts = [
    hours !== null
      ? i18n.t('plans.short.compute', { count: hours, value: count(hours) })
      : i18n.t('plans.short.computeUnlimited'),
    plan.storage_gb !== null
      ? i18n.t('plans.short.storage', { value: count(plan.storage_gb) })
      : i18n.t('plans.short.storageUnlimited'),
  ];
  const run = perRunShort(plan);
  if (run) {
    parts.push(run);
  }
  if (plan.concurrent_trainings !== null) {
    parts.push(i18n.t('plans.short.concurrent', { count: plan.concurrent_trainings }));
  }
  return parts.join(' · ');
}
