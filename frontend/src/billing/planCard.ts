/**
 * What a plan includes, in words: the one place that says it for the app (the cards of the
 * pricing page, the settings) and for the website (the cards of /pricing and /de/preise/, made
 * at build time). The words are the app's (`plans` in `src/i18n/locales/<lang>/plans.ts`), so
 * English and German come from one source; the app passes i18next's `t`, the website the
 * small `translator` below over the same texts.
 *
 * No React and no i18next here: the website's build imports this file.
 */
import type { Plan } from '../api/types.ts';
import { PLANS, REFERENCE_TRAINING, type PlanFacts } from './planData.ts';

/** A function like i18next's `t`: a key and its values (with `count` for plurals). */
export type Translate = (key: string, values?: Record<string, unknown>) => string;

/** The part of a plan the lines need: the app's plans from the server, or the facts. */
export type PlanAllowances = Pick<
  Plan,
  | 'cpu_hours_per_month'
  | 'storage_gb'
  | 'cpu_minutes_per_run'
  | 'concurrent_trainings'
  | 'overage_price_per_cpu_hour'
  | 'currency'
>;

/** One thing a plan includes: the line, and what it is about (to compare two plans). */
export interface PlanLine {
  key: 'compute' | 'storage' | 'perRun' | 'concurrent' | 'overage' | 'trainings';
  text: string;
  /** The amount alone ("10", "3 GB", "1 h"), for "(now …)" next to another plan's line. */
  amount: string | null;
}

/** How a number and a price are written in the language. */
export interface Numbers {
  count: (value: number) => string;
  price: (amount: number, currency: string | null) => string;
}

/** Numbers for a locale ("en-GB", "de-DE"). */
export function numbersFor(locale: string): Numbers {
  return {
    count: (value) => value.toLocaleString(locale, { maximumFractionDigits: 2 }),
    price: (amount, currency) => {
      const digits = Number.isInteger(amount) ? 0 : 2;
      try {
        return amount.toLocaleString(locale, {
          style: 'currency',
          currency: currency ?? 'EUR',
          minimumFractionDigits: digits,
          maximumFractionDigits: 2,
        });
      } catch {
        return `${amount.toFixed(digits)} ${currency ?? ''}`.trim();
      }
    },
  };
}

/**
 * About how many trainings like the reference one (REFERENCE_TRAINING) a plan's compute holds
 * per month, rounded down to two significant digits ("≈ 480"); null without a limit.
 */
export function trainingsPerMonth(plan: Pick<Plan, 'cpu_hours_per_month'>): number | null {
  const hours = plan.cpu_hours_per_month;
  if (hours === null) {
    return null;
  }
  const exact = Math.floor((hours * 60) / REFERENCE_TRAINING.cpuMinutes);
  const digits = Math.max(0, String(exact).length - 2);
  return Math.floor(exact / 10 ** digits) * 10 ** digits;
}

function perRun(
  plan: PlanAllowances,
  where: 'features' | 'short',
  t: Translate,
  n: Numbers
): { text: string; amount: string } | null {
  const minutes = plan.cpu_minutes_per_run;
  if (minutes === null) {
    return null;
  }
  if (minutes >= 60 && minutes % 60 === 0) {
    const value = n.count(minutes / 60);
    return {
      text: t(`plans.${where}.perRunHours`, { count: minutes / 60, value }),
      amount: t('plans.short.hours', { value }),
    };
  }
  const value = n.count(minutes);
  return { text: t(`plans.${where}.perRunMinutes`, { value }), amount: `${value} min` };
}

/**
 * What a plan includes, one line each. `overage`: the server bills compute beyond the
 * allowance; `brief`: compute and storage without what they are for, and how many trainings
 * like the reference one fit (the cards of the pricing pages, which say the rest once).
 */
export function planLinesWith(
  plan: PlanAllowances,
  { overage = false, brief = false }: { overage?: boolean; brief?: boolean },
  t: Translate,
  n: Numbers
): PlanLine[] {
  const lines: PlanLine[] = [];
  const hours = plan.cpu_hours_per_month;
  const words = brief ? 'plans.pricing.card' : 'plans.features';
  lines.push({
    key: 'compute',
    text:
      hours !== null
        ? t(`${words}.compute`, { count: hours, value: n.count(hours) })
        : t(`${words}.computeUnlimited`),
    amount: hours !== null ? n.count(hours) : null,
  });
  lines.push({
    key: 'storage',
    text:
      plan.storage_gb !== null
        ? t(`${words}.storage`, { value: n.count(plan.storage_gb) })
        : t(`${words}.storageUnlimited`),
    amount: plan.storage_gb !== null ? `${n.count(plan.storage_gb)} GB` : null,
  });
  const run = perRun(plan, 'features', t, n);
  if (run) {
    lines.push({ key: 'perRun', ...run });
  }
  if (plan.concurrent_trainings !== null) {
    lines.push({
      key: 'concurrent',
      text: t('plans.features.concurrent', { count: plan.concurrent_trainings }),
      amount: String(plan.concurrent_trainings),
    });
  }
  const trainings = brief ? trainingsPerMonth(plan) : null;
  if (trainings !== null && trainings > 0) {
    lines.push({
      key: 'trainings',
      text: t('plans.pricing.card.trainings', { count: trainings, value: n.count(trainings) }),
      amount: n.count(trainings),
    });
  }
  if (overage && plan.overage_price_per_cpu_hour !== null) {
    lines.push({
      key: 'overage',
      text: t('plans.features.overage', {
        price: n.price(plan.overage_price_per_cpu_hour, plan.currency),
      }),
      amount: null,
    });
  }
  return lines;
}

/** A plan of the facts (planData.ts) as the app's plans are. */
export function factsAsPlan(facts: PlanFacts): PlanAllowances & Pick<Plan, 'key' | 'name'> {
  return {
    key: facts.key,
    name: facts.name,
    currency: 'EUR',
    cpu_hours_per_month: facts.cpuHoursPerMonth,
    storage_gb: facts.storageGb,
    cpu_minutes_per_run: facts.cpuMinutesPerRun,
    concurrent_trainings: facts.concurrentTrainings,
    overage_price_per_cpu_hour: facts.overagePrice,
  };
}

/** The facts of a plan by its key. */
export function planFacts(key: string): PlanFacts | undefined {
  return PLANS.find((plan) => plan.key === key);
}

type Texts = { [key: string]: string | Texts };

/**
 * `t` over the app's texts without i18next (for the website's build): `{{name}}` is replaced
 * by its value; with a `count`, the key gets the plural suffix of the language (`_one`,
 * `_other`).
 */
export function translator(texts: Texts, locale: string): Translate {
  const plural = new Intl.PluralRules(locale);
  const lookup = (key: string): string | undefined => {
    let node: string | Texts | undefined = texts;
    for (const part of key.split('.')) {
      node = typeof node === 'object' ? node[part] : undefined;
    }
    return typeof node === 'string' ? node : undefined;
  };
  return (key, values = {}) => {
    const count = values.count;
    const text =
      (typeof count === 'number' ? lookup(`${key}_${plural.select(count)}`) : undefined) ??
      lookup(key);
    if (text === undefined) {
      throw new Error(`No text ${key}`);
    }
    return text.replace(/\{\{(\w+)\}\}/g, (_, name: string) => String(values[name] ?? ''));
  };
}
