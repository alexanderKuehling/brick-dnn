/**
 * Where a limit leads. The server says which limit stopped a request (`LimitInfo`: the kind,
 * what is used of it, the account's plan) and, where plans are sold, the next plan that lifts
 * it. Here that becomes one sentence about the limit in the language of the app, one about
 * the plan with its price and what it includes, and one button to the pricing page with that
 * plan preselected. On a server that sells no plans there is no offer and nothing of this
 * shows a price.
 */
import { useEffect, useState } from 'react';
import { IconExternalLink } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { Anchor, Button, Group, Loader, Modal, Stack, Text, VisuallyHidden } from '@mantine/core';
import { api, type PlanOffer, type Usage } from '@/api';
import { currentLocale, i18n, useTranslation } from '@/i18n';
import { useOpenedAfterMount } from '@/motion';
import { sectionLabel, settingsPath } from '@/settings/sections';
import { formatBytes } from '@/training/format';
import { formatCpu, formatResetDate } from '@/usage/format';
import { OverageForm } from '@/usage/OverageForm';
import { formatPrice, planIncludes } from './format';
import { limitOf, pricingPath, type Limit } from './limits';

export { type Limit, limitOf, pricingPath };

function amount(value: number | null | undefined, unit: Limit['limit']['unit']): string {
  if (typeof value !== 'number') {
    return '–';
  }
  if (unit === 'bytes') {
    return formatBytes(value);
  }
  return unit === 'cpu_minutes' ? formatCpu(value) : String(value);
}

/**
 * The limit in one sentence. `estimate`: the CPU minutes a planned training is expected to
 * need; `stopped`: the limit ended a run. Null: the server's own message says it better (a
 * kind this version does not know, or the budget of a token or app).
 */
export function limitText(
  info: Limit,
  { estimate, stopped = false }: { estimate?: number | null; stopped?: boolean } = {}
): string | null {
  const { kind, used, limit, unit, resets_at: resets } = info.limit;
  const plan = info.plan?.name;
  const values = {
    plan,
    used: amount(used, unit),
    limit: amount(limit, unit),
    date: resets ? formatResetDate(resets) : '–',
    estimate: typeof estimate === 'number' ? formatCpu(estimate) : '–',
    count: typeof limit === 'number' ? limit : 1,
  };
  switch (kind) {
    case 'cpu_time':
      if (info.reserved) {
        return i18n.t('plans.limit.reserved');
      }
      if (info.confirm_email) {
        return i18n.t('plans.limit.confirmEmail', {
          ...values,
          full: formatCpu(info.confirm_email.cpu_minutes),
        });
      }
      if (typeof estimate === 'number') {
        return i18n.t('plans.limit.leftThisMonth', {
          ...values,
          limit: formatCpu(Math.max(0, (limit ?? 0) - (used ?? 0))),
        });
      }
      return i18n.t(plan ? 'plans.limit.cpuTimePlan' : 'plans.limit.cpuTime', values);
    case 'overage_cap':
      return i18n.t('plans.limit.overageCap', values);
    case 'own_budget':
      return i18n.t('plans.limit.ownBudget', values);
    case 'run_time':
      if (stopped) {
        return i18n.t(
          plan ? 'plans.limit.runTimeStoppedPlan' : 'plans.limit.runTimeStopped',
          values
        );
      }
      return i18n.t(plan ? 'plans.limit.runTimePlan' : 'plans.limit.runTime', values);
    case 'storage':
      return i18n.t(plan ? 'plans.limit.storagePlan' : 'plans.limit.storage', values);
    case 'concurrent_trainings':
      return i18n.t(plan ? 'plans.limit.concurrentPlan' : 'plans.limit.concurrent', values);
    case 'queued_trainings':
      return i18n.t('plans.limit.queued', values);
    case 'search_trials':
    case 'predict_file_rows':
    case 'external_runs_per_month':
    case 'collaborators': {
      const gate = { ...values, limit: count(limit), wanted: count(used), count: limit ?? 0 };
      const name = kind as
        'search_trials' | 'predict_file_rows' | 'external_runs_per_month' | 'collaborators';
      return i18n.t(`plans.limit.${name}`, gate);
    }
    case 'feature': {
      const feature = info.limit.feature;
      return feature === 'share_comparisons' || feature === 'agent_write'
        ? i18n.t(`plans.limit.feature.${feature}`, values)
        : null;
    }
    default:
      return null;
  }
}

function count(value: number | null | undefined): string {
  return typeof value === 'number' ? value.toLocaleString(currentLocale()) : '–';
}

/** A short title for the limit; null for kinds without one. */
export function limitTitle(info: Limit): string | null {
  switch (info.limit.kind) {
    case 'cpu_time':
      return i18n.t('plans.limit.titles.cpuTime');
    case 'overage_cap':
    case 'own_budget':
    case 'token_budget':
    case 'app_budget':
      return i18n.t('plans.limit.titles.budget');
    case 'run_time':
      return i18n.t('plans.limit.titles.runTime');
    case 'storage':
      return i18n.t('plans.limit.titles.storage');
    case 'concurrent_trainings':
      return i18n.t('plans.limit.titles.concurrent');
    case 'queued_trainings':
      return i18n.t('plans.limit.titles.queued');
    case 'search_trials':
    case 'predict_file_rows':
    case 'external_runs_per_month':
    case 'collaborators':
    case 'feature':
      return i18n.t('plans.limit.titles.plan');
    default:
      return null;
  }
}

/** "The Starter plan includes 10 CPU hours per month … for €5 per month." */
export function offerText(offer: PlanOffer, key: 'upgrade' | 'usage' = 'upgrade'): string {
  return i18n.t(`plans.${key}.offer`, {
    name: offer.name,
    includes: planIncludes(offer),
    price: formatPrice(offer.price ?? 0, offer.currency),
  });
}

/**
 * The button to the pricing page with the plan preselected. `newTab`: inside the training
 * panel, which keeps its network and settings that way.
 */
export function UpgradeButton({
  offer,
  newTab = false,
  variant = 'light',
  label,
}: {
  offer: Pick<PlanOffer, 'key' | 'name'>;
  newTab?: boolean;
  variant?: 'light' | 'filled' | 'default';
  label?: string;
}) {
  useTranslation();
  const text = label ?? i18n.t('plans.upgrade.button', { name: offer.name });
  if (!newTab) {
    return (
      <Button component={Link} to={pricingPath(offer.key)} size="compact-sm" variant={variant}>
        {text}
      </Button>
    );
  }
  return (
    <Button
      component="a"
      href={pricingPath(offer.key)}
      target="_blank"
      rel="noopener"
      size="compact-sm"
      variant={variant}
      rightSection={<IconExternalLink size={14} aria-hidden />}
    >
      {text}
      <VisuallyHidden> {i18n.t('plans.upgrade.newTab')}</VisuallyHidden>
    </Button>
  );
}

/**
 * Settings › Plan & usage, where own budgets and the overage limit are set, or Settings ›
 * Profile, where an e-mail address is confirmed. In the colour of the text around it (the link
 * is underlined): the link colour is too faint on the orange of a stopped run in the dark scheme
 * (WCAG 1.4.3).
 */
function AccountAnchor({ newTab, confirm }: { newTab: boolean; confirm: boolean }) {
  useTranslation();
  const to = settingsPath(confirm ? 'profile' : 'plan');
  const label = confirm ? sectionLabel('profile') : i18n.t('plans.upgrade.usageAndBudget');
  return newTab ? (
    <Anchor href={to} target="_blank" rel="noopener" size="sm" c="inherit">
      {label}
      <VisuallyHidden> {i18n.t('plans.upgrade.newTab')}</VisuallyHidden>
    </Anchor>
  ) : (
    <Anchor component={Link} to={to} size="sm" c="inherit">
      {label}
    </Anchor>
  );
}

/**
 * Switching on compute beyond the plan where the limit was hit: the same form as in the
 * settings (off until the user decides, with a limit of their own).
 */
function OverageDialog({ onClose, onSaved }: { onClose: () => void; onSaved?: () => void }) {
  // Mounted when it opens: it comes in all the same (motion.ts).
  const shown = useOpenedAfterMount(true);
  useTranslation();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.account
      .usage(controller.signal)
      .then(setUsage)
      .catch((err: Error) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, []);
  return (
    <Modal opened={shown} onClose={onClose} title={i18n.t('plans.upgrade.overageTitle')} centered>
      {error ? (
        <Text size="sm" c="red" role="alert">
          {error}
        </Text>
      ) : !usage ? (
        <Loader size="sm" />
      ) : (
        <OverageForm
          key={String(usage.overage?.enabled)}
          usage={usage}
          startEnabled
          onSaved={(saved) => {
            setUsage(saved);
            if (saved.overage?.enabled) {
              onSaved?.();
              onClose();
            }
          }}
        />
      )}
    </Modal>
  );
}

/**
 * What can be done about a limit: the plan that lifts it with one button, for a paid plan
 * that ran out the switch for compute beyond it, else the way to the account page where the
 * own budgets are. Nothing where neither helps.
 */
export function UpgradeHint({
  info,
  newTab = false,
  onChanged,
}: {
  info: Limit;
  newTab?: boolean;
  /** The user allowed compute beyond the plan: the limit may be gone. */
  onChanged?: () => void;
}) {
  useTranslation();
  const [overageOpen, setOverageOpen] = useState(false);
  const offer = info.reserved ? null : (info.upgrade ?? null);
  const overage = info.reserved ? null : (info.overage ?? null);
  // Budgets the user set, and an e-mail address to confirm, are in the settings.
  const own =
    ['own_budget', 'overage_cap'].includes(info.limit.kind) || Boolean(info.confirm_email);
  if (!offer && !overage && !own) {
    return null;
  }
  return (
    <Stack gap={6} mt="xs" align="flex-start">
      {offer && <Text size="sm">{offerText(offer)}</Text>}
      {overage && !offer && (
        <Text size="sm">
          {i18n.t('plans.upgrade.overage', {
            price: formatPrice(overage.price_per_cpu_hour, overage.currency),
          })}
        </Text>
      )}
      <Group gap="xs">
        {offer && <UpgradeButton offer={offer} newTab={newTab} />}
        {overage && (
          <Button
            size="compact-sm"
            variant={offer ? 'default' : 'light'}
            onClick={() => setOverageOpen(true)}
          >
            {i18n.t('plans.upgrade.overageButton')}
          </Button>
        )}
        {own && <AccountAnchor newTab={newTab} confirm={Boolean(info.confirm_email)} />}
      </Group>
      {overageOpen && <OverageDialog onClose={() => setOverageOpen(false)} onSaved={onChanged} />}
    </Stack>
  );
}

/**
 * The body of a message at a limit: the limit in one sentence (the server's own text where
 * this version has none), then where it leads.
 */
export function LimitNotice({
  info,
  fallback,
  estimate,
  stopped,
  newTab = false,
  onChanged,
}: {
  info: Limit;
  /** The server's message, shown for limits this version has no sentence for. */
  fallback?: string | null;
  estimate?: number | null;
  stopped?: boolean;
  newTab?: boolean;
  onChanged?: () => void;
}) {
  useTranslation();
  return (
    <>
      <Text size="sm">{limitText(info, { estimate, stopped }) ?? fallback}</Text>
      <UpgradeHint info={info} newTab={newTab} onChanged={onChanged} />
    </>
  );
}
