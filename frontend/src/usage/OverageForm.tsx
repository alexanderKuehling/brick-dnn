/**
 * Parts of "Plan & usage" in the settings that other places use too: compute beyond the plan's
 * allowance (also offered where a limit stops a training), what the plan includes, and where
 * this month's compute went.
 */
import { useState } from 'react';
import { Badge, Button, Group, NumberInput, Stack, Switch, Text } from '@mantine/core';
import { api, type Plan, type Usage } from '@/api';
import { planIncludes, planLimits } from '@/billing/format';
import { i18n, useTranslation } from '@/i18n';
import { formatCpu, formatMoney } from './format';

/** "Trainings 12 CPU min · predictions 0.5 CPU min · via “agent” 10 CPU min". */
export function breakdown(usage: Usage): string {
  const { by_kind: kind, by_source: sources } = usage.compute;
  const parts = [
    i18n.t('plans.usage.trainings', { value: formatCpu(kind.training) }),
    i18n.t('plans.usage.predictions', { value: formatCpu(kind.prediction) }),
  ];
  const agents = sources.filter((source) => source.source !== 'web');
  for (const agent of agents.slice(0, 3)) {
    parts.push(`“${agent.name}” ${formatCpu(agent.used_cpu_minutes)}`);
  }
  if (agents.length > 3) {
    parts.push(i18n.t('plans.usage.moreSources', { count: agents.length - 3 }));
  }
  return parts.join(' · ');
}

function planPrice(plan: Plan): string {
  if (plan.price === null) {
    return '';
  }
  return plan.price === 0
    ? i18n.t('plans.short.noCharge')
    : i18n.t('ui.usage.UsageSection.perMonth', { price: formatMoney(plan.price, plan.currency) });
}

/** "Starter (€5.00 per month): 10 CPU hours per month, 5 GB of storage and …". */
function otherPlan(plan: Plan): string {
  const price = planPrice(plan);
  return i18n.t('ui.usage.UsageSection.text', {
    name: plan.name,
    value: price ? ` (${price})` : '',
    limits: planIncludes(plan),
  });
}

/**
 * What the plan includes ("0.5 CPU h per month · 1 GB · …", with its price) and, on a server
 * that has plans but does not sell them, the other plans in words. Where plans are sold, the
 * settings lead to the pricing page instead (their primary action). Unlimited accounts say so.
 */
export function PlanInfo({ usage }: { usage: Usage }) {
  useTranslation();
  const { plan, unlimited } = usage;
  if (unlimited) {
    return (
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Badge style={{ flex: 'none' }}>{i18n.t('ui.usage.UsageSection.unlimited')}</Badge>
        <Text size="xs" c="dimmed">
          {i18n.t('ui.usage.UsageSection.noLimitsApplyToYour')}
        </Text>
      </Group>
    );
  }
  if (!plan || plan.key === 'default') {
    return null; // a server without plans: the limits above say it all
  }
  const others = usage.upgrade_url
    ? []
    : (usage.plans ?? []).filter((other) => other.key !== plan.key);
  const price = planPrice(plan);
  return (
    <div>
      <Text size="xs" c="dimmed">
        {i18n.t('ui.usage.UsageSection.text', {
          name: i18n.t('ui.usage.UsageSection.plan', { name: plan.name }),
          value: price ? ` (${price})` : '',
          limits: planLimits(plan),
        })}
      </Text>
      {others.length > 0 && (
        <Text size="xs" c="dimmed" mt={2}>
          {i18n.t('ui.usage.UsageSection.otherPlans', { map: others.map(otherPlan).join(' · ') })}
        </Text>
      )}
    </div>
  );
}

/**
 * Compute beyond the plan's allowance: off until the user switches it on, with a limit of
 * their own. `startEnabled`: opened where the allowance ran out (the switch is set, saving
 * is still the user's step).
 */
export function OverageForm({
  usage,
  onSaved,
  startEnabled = false,
}: {
  usage: Usage;
  onSaved: (usage: Usage) => void;
  startEnabled?: boolean;
}) {
  useTranslation();
  const overage = usage.overage!;
  const [enabled, setEnabled] = useState(overage.enabled || startEnabled);
  const [cap, setCap] = useState<string | number>(overage.cap_cpu_hours ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const changed =
    enabled !== overage.enabled || (cap === '' ? null : Number(cap)) !== overage.cap_cpu_hours;
  const price = formatMoney(overage.price_per_cpu_hour, overage.currency);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.account.setOverage(enabled, cap === '' ? null : Number(cap)));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save}>
      <Stack gap="xs">
        <Switch
          label={i18n.t('ui.usage.UsageSection.allowComputeBeyondTheMonthly')}
          description={i18n.t('ui.usage.UsageSection.billedAtPerCpuHour', { price })}
          checked={enabled}
          onChange={(event) => setEnabled(event.currentTarget.checked)}
        />
        {enabled && (
          <NumberInput
            label={i18n.t('ui.usage.UsageSection.mostBeyondTheAllowance')}
            description={i18n.t('ui.usage.UsageSection.cpuHoursPerMonthEmpty')}
            placeholder={i18n.t('ui.usage.UsageSection.noCap')}
            min={0}
            decimalScale={2}
            suffix=" CPU h"
            value={cap}
            onChange={setCap}
            maw="16rem"
          />
        )}
        {overage.used_cpu_minutes > 0 && (
          <Text size="xs" c="dimmed">
            {i18n.t('ui.usage.UsageSection.beyondTheAllowanceThisMonth')}{' '}
            {formatCpu(overage.used_cpu_minutes)}
            {overage.cost !== null && ` (${formatMoney(overage.cost, overage.currency)})`}
          </Text>
        )}
        {error && (
          <Text size="xs" c="red">
            {error}
          </Text>
        )}
        {changed && (
          <Group justify="flex-end">
            <Button type="submit" size="sm" loading={busy}>
              {i18n.t('ui.usage.UsageSection.save')}
            </Button>
          </Group>
        )}
      </Stack>
    </form>
  );
}
