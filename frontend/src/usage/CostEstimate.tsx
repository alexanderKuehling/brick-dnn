import { IconGauge, IconInfoCircle } from '@tabler/icons-react';
import { Alert, Anchor, Group, Paper, Stack, Text, Tooltip } from '@mantine/core';
import { LimitNotice, limitOf, limitText, limitTitle, UpgradeHint } from '@/billing/LimitNotice';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { settingsPath } from '@/settings/sections';
import { CoresHint } from './CoresHint';
import { formatCpu, formatMoney, formatResetDate } from './format';
import type { CostEstimateState } from './useCostEstimate';

/**
 * Settings › Plan & usage with the usage and budgets, in a new tab: the training panel keeps
 * its network and settings (it is also shown outside of the router in tests).
 */
export function AccountLink() {
  useTranslation();
  return (
    <Anchor href={settingsPath('plan')} target="_blank" rel="noopener" size="sm">
      {i18n.t('ui.usage.CostEstimate.usageBudget')}
    </Anchor>
  );
}

/** "≈ 2.1 CPU min (0.7–6.3) · €0.02". */
export function estimateText(state: Pick<CostEstimateState, 'estimate'>): string | null {
  const { estimate } = state;
  if (!estimate) {
    return null;
  }
  const range = `${formatCpu(estimate.low_cpu_minutes, '')}–${formatCpu(estimate.high_cpu_minutes, '')}`;
  const money = formatMoney(estimate.cost, estimate.currency);
  return `≈ ${formatCpu(estimate.cpu_minutes)} (${range})${money ? ` · ${money}` : ''}`;
}

/** "Uses 4 cores: 1 minute of training = 4 CPU minutes."; null if the server did not say. */
export function coresText(state: Pick<CostEstimateState, 'estimate'>): string | null {
  const cores = state.estimate?.cores;
  return typeof cores === 'number' && cores > 0
    ? i18n.t('plans.cores.estimate', { count: cores })
    : null;
}

/** The budget check of a planned training and, if there is one, its estimate. */
type Planned = Pick<CostEstimateState, 'budget'> & { estimate?: CostEstimateState['estimate'] };

/**
 * How many trainings like the planned one fit into what is left of the month (by its
 * estimate, so "about"); null without an estimate or a budget.
 */
export function trainingsThatFit(state: Planned): number | null {
  const remaining = state.budget?.remaining_cpu_minutes;
  const needed = state.estimate?.cpu_minutes;
  if (typeof remaining !== 'number' || typeof needed !== 'number' || needed <= 0) {
    return null;
  }
  return Math.floor(remaining / needed);
}

/**
 * "It may use up to 15 CPU min (the limit per training). 30 CPU min left this month, until
 * 1 December 2026. About 27 trainings like this one fit into what is left."
 */
export function budgetText(state: Planned): string | null {
  const { budget } = state;
  if (!budget || !budget.allowed) {
    return null;
  }
  const parts: string[] = [];
  if (budget.run_limit_cpu_minutes !== null) {
    parts.push(
      i18n.t(
        budget.limit_reason === 'run_limit'
          ? 'plans.estimate.mayUseRunLimit'
          : 'plans.estimate.mayUseBudget',
        { limit: formatCpu(budget.run_limit_cpu_minutes) }
      )
    );
  }
  if (budget.remaining_cpu_minutes != null) {
    parts.push(
      i18n.t('plans.estimate.left', {
        remaining: formatCpu(budget.remaining_cpu_minutes),
        date: formatResetDate(budget.resets_at),
      })
    );
    const fits = trainingsThatFit(state);
    if (fits !== null && fits >= 1) {
      parts.push(i18n.t('plans.usage.fits', { count: fits }));
    }
  }
  return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * The training panel's estimate of the planned run: its CPU time (a rough range), what it may
 * use within the budgets, and why a start would be refused or probably be stopped. A refusal
 * or warning by a limit of the plan names the plan that lifts it (LimitNotice).
 */
export function CostEstimate({
  state,
  onChanged,
}: {
  state: CostEstimateState;
  /** The user changed what the account may use (extra compute): check again. */
  onChanged?: () => void;
}) {
  useTranslation();
  const { estimate, budget, loading } = state;
  if (!estimate && !budget) {
    return null;
  }
  const text = estimateText(state);
  const limits = budgetText(state);
  const cores = coresText(state);
  const limit = limitOf(budget);
  const needed = estimate?.cpu_minutes ?? null;
  return (
    <Stack gap="xs" style={{ opacity: loading ? 0.6 : 1, transition: 'opacity 150ms' }}>
      {estimate && (
        <Paper
          component="section"
          withBorder
          p="sm"
          radius="lg"
          aria-label={i18n.t('ui.usage.CostEstimate.estimatedCompute')}
        >
          <Group justify="space-between" gap="xs" wrap="wrap">
            <Group gap={6} wrap="nowrap">
              <IconGauge size={16} color="var(--mantine-color-dimmed)" aria-hidden />
              <Text size="sm" fw={600}>
                {i18n.t('ui.usage.CostEstimate.estimatedCompute')}
              </Text>
              <Tooltip label={`${estimate.basis}. ${estimate.note}`} multiline w={280} withArrow>
                <IconInfoCircle
                  size={14}
                  color="var(--mantine-color-dimmed)"
                  aria-label={i18n.t('ui.usage.CostEstimate.howTheEstimateIsMade')}
                />
              </Tooltip>
            </Group>
            <Text size="sm">{text}</Text>
          </Group>
          {(cores || limits) && (
            <Text size="xs" c="dimmed" mt={4}>
              {cores && (
                <>
                  {cores} <CoresHint cores={estimate.cores ?? 1} />
                </>
              )}
              {cores && limits ? ' ' : null}
              {limits}
            </Text>
          )}
        </Paper>
      )}
      {budget && !budget.allowed && budget.reason && (
        <Alert
          color="red"
          icon={<StatusGlyph kind="failed" />}
          title={
            (limit && limitTitle(limit)) ??
            (budget.code === 'storage_quota_exceeded'
              ? i18n.t('ui.usage.CostEstimate.theStorageOfYourAccount')
              : budget.code === 'estimate_too_high'
                ? i18n.t('ui.usage.CostEstimate.tooMuchComputeForYour')
                : i18n.t('ui.usage.CostEstimate.notEnoughComputeBudget'))
          }
        >
          {limit ? (
            <>
              <LimitNotice
                info={limit}
                fallback={budget.reason}
                estimate={budget.code === 'estimate_too_high' ? needed : null}
                newTab
                onChanged={onChanged}
              />
              {budget.code === 'estimate_too_high' && (
                <Text size="sm" mt={limit.upgrade ? 'xs' : 0}>
                  {i18n.t('plans.limit.fewerEpochs')}
                </Text>
              )}
            </>
          ) : (
            <>
              <Text size="sm">{budget.reason}</Text>
              <AccountLink />
            </>
          )}
        </Alert>
      )}
      {budget?.allowed && budget.warning && (
        <Alert color="yellow" icon={<StatusGlyph kind="info" />}>
          {limit ? (
            <>
              <Text size="sm">
                {limitText(limit, { estimate: needed }) ?? budget.warning}{' '}
                {i18n.t('plans.limit.probablyStopped')}
              </Text>
              <UpgradeHint info={limit} newTab onChanged={onChanged} />
            </>
          ) : (
            <Text size="sm">{budget.warning}</Text>
          )}
        </Alert>
      )}
    </Stack>
  );
}
