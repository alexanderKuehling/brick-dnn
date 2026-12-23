/**
 * "Plan & usage" in the settings (design concept 5.7): the plan and when its month resets,
 * compute and storage as figures with a meter, how many more runs like the last one fit into
 * the month, and the own monthly budget in the foot. "Compare plans" is the section's one
 * primary action where plans are sold. Below: billing (the subscription, Paddle's customer
 * portal), compute beyond the allowance, and this month's runs with the compute they used.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Anchor, Button, Progress, Table, Text } from '@mantine/core';
import { api, type RunSummary, type Usage } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { PlanSection } from '@/billing/PlanSection';
import { useBillingInfo } from '@/billing/useBillingInfo';
import { RowSkeletons, SectionCard, type PageAction } from '@/components/layout';
import { StatusGlyph } from '@/components/status';
import { currentLocale, i18n, Trans, useTranslation } from '@/i18n';
import { formatBytes, formatDate } from '@/training/format';
import { RunStatusLabel } from '@/training/runActions';
import { BudgetEditor } from '@/usage/BudgetEditor';
import { formatCpu, formatMoney, formatResetDate, usageColor, usagePercent } from '@/usage/format';
import { breakdown, OverageForm, PlanInfo } from '@/usage/OverageForm';
import { sectionLabel, settingsPath } from './sections';
import { LeadCard, SettingsSection, useSettingsPhone } from './SettingsSection';
import classes from './PlanSettings.module.css';

/** From two hours on, compute is shown in hours (as in the header's usage line). */
const HOURS_FROM = 120;

/** A number and the rest of its line: "10" and "of 60 CPU min". */
interface Figure {
  value: string;
  rest: string;
}

/** "9.6 MB" → ["9.6", "MB"]. */
function splitUnit(text: string): [string, string] {
  const at = text.lastIndexOf(' ');
  return at > 0 ? [text.slice(0, at), text.slice(at + 1)] : [text, ''];
}

/** This month's compute: "10" "of 60 CPU min (€0.75 of €3.00)", in hours for large limits. */
export function computeFigure(usage: Usage): Figure {
  const { compute, prices } = usage;
  const cost = formatMoney(prices.compute_cost, prices.currency);
  const limitCost = formatMoney(prices.compute_limit_cost, prices.currency);
  const money = cost && (limitCost && compute.limit !== null ? `${cost} / ${limitCost}` : cost);
  const withMoney = (rest: string) => (money ? `${rest} (${money})` : rest);
  if (compute.limit === null) {
    return {
      value: formatCpu(compute.used, ''),
      rest: withMoney(`${i18n.t('ui.usage.format.cpuMin')} · ${i18n.t('settings.plan.noLimit')}`),
    };
  }
  if (compute.limit >= HOURS_FROM) {
    const hours = (minutes: number) =>
      (minutes / 60).toLocaleString(currentLocale(), { maximumFractionDigits: 1 });
    return {
      value: hours(compute.used),
      rest: withMoney(
        i18n.t('settings.plan.of', {
          limit: i18n.t('plans.short.hours', { value: hours(compute.limit) }),
        })
      ),
    };
  }
  return {
    value: formatCpu(compute.used, ''),
    rest: withMoney(i18n.t('settings.plan.of', { limit: formatCpu(compute.limit) })),
  };
}

/** The storage in use: "9.6" "of 512 MB", or "512" "KB of 1.0 GB" when the units differ. */
export function storageFigure(usage: Usage): Figure {
  const { storage } = usage;
  const [value, unit] = splitUnit(formatBytes(storage.used_bytes));
  if (storage.limit_bytes === null) {
    return { value, rest: `${unit} · ${i18n.t('settings.plan.noLimit')}` };
  }
  const limit = formatBytes(storage.limit_bytes);
  const of = i18n.t('settings.plan.of', { limit });
  return { value, rest: unit === splitUnit(limit)[1] ? of : `${unit} ${of}` };
}

/** "Free plan · resets on 1 January 2027". */
function planSentence(usage: Usage): string {
  const date = formatResetDate(usage.period.resets_at);
  const { plan } = usage;
  if (plan && plan.key !== 'default' && !usage.unlimited) {
    return i18n.t('settings.plan.planResets', {
      plan: i18n.t('ui.usage.UsageSection.plan', { name: plan.name }),
      date,
    });
  }
  return i18n.t('settings.plan.usageResets', { date });
}

/** The user's own runs that started this month, newest first. */
export function runsThisMonth(runs: RunSummary[], usage: Usage, username: string): RunSummary[] {
  const start = Date.parse(`${usage.period.start}T00:00:00Z`);
  return runs.filter(
    (run) => run.started_by === username && Date.parse(run.created_at) >= (start || 0)
  );
}

/**
 * How many more runs like the user's newest finished one fit into what is left of the month,
 * by the compute it used (so "about"); null without a limit, a finished run or room for one.
 */
export function runsLikeLast(
  runs: RunSummary[],
  usage: Usage,
  username: string
): { name: string; cpu: number; count: number } | null {
  const left = usage.compute.available ?? usage.compute.remaining;
  if (usage.unlimited || left === null || left <= 0) {
    return null;
  }
  const last = runs.find(
    (run) =>
      run.started_by === username && run.status === 'completed' && (run.usage?.cpu_minutes ?? 0) > 0
  );
  if (!last?.usage) {
    return null;
  }
  const count = Math.floor(left / last.usage.cpu_minutes);
  return count >= 1 ? { name: last.name, cpu: last.usage.cpu_minutes, count } : null;
}

function UsageFigure({
  label,
  figure,
  percent,
  detail,
}: {
  label: string;
  figure: Figure;
  /** Share of the limit; null: no limit, no meter. */
  percent: number | null;
  detail?: React.ReactNode;
}) {
  useTranslation();
  return (
    <div className={classes.figure}>
      <Text className={classes.figureLabel}>{label}</Text>
      <p className={classes.figureLine}>
        <span className={classes.figureValue}>{figure.value}</span>{' '}
        <span className={classes.figureRest}>{figure.rest}</span>
      </p>
      {percent !== null && (
        <Progress
          value={percent}
          color={usageColor(percent)}
          size={8}
          className={classes.meter}
          aria-label={i18n.t('ui.usage.UsageSection.used', {
            label,
            round: Math.round(percent),
          })}
        />
      )}
      {detail && (
        <Text size="xs" c="dimmed" className={classes.figureDetail}>
          {detail}
        </Text>
      )}
    </div>
  );
}

/** Compute and storage this month, the runs that still fit, and what the plan includes. */
function UsageOverview({ usage, runs }: { usage: Usage; runs: RunSummary[] | null }) {
  useTranslation();
  const { user } = useAuth();
  const { compute, storage } = usage;
  // CPU time counts every core: say how many a training uses (missing on older servers).
  const cores = compute.cores_per_training ?? 0;
  // The limit per training, unless the plan's line below says it.
  const planSaysIt = Boolean(usage.plan && usage.plan.key !== 'default');
  const runLimit =
    compute.run_limit !== null && !planSaysIt
      ? i18n.t('plans.short.perRunMinutes', { value: formatCpu(compute.run_limit, '') })
      : null;
  const fits = runs && user ? runsLikeLast(runs, usage, user.username) : null;
  // "Trainings 12 CPU min · predictions …" on a line of its own.
  const spent = breakdown(usage);
  const sources = spent.charAt(0).toLocaleUpperCase(currentLocale()) + spent.slice(1);
  return (
    <div className={classes.overview}>
      <div className={classes.figures}>
        <UsageFigure
          label={i18n.t('settings.plan.compute')}
          figure={computeFigure(usage)}
          percent={compute.limit !== null ? usagePercent(compute.used, compute.limit) : null}
          detail={
            <>
              {sources}
              {runLimit && ` · ${runLimit}`}
              {cores > 0 && (
                <>
                  <br />
                  {i18n.t('plans.cores.usage', { count: cores })}
                </>
              )}
            </>
          }
        />
        <UsageFigure
          label={i18n.t('settings.plan.storage')}
          figure={storageFigure(usage)}
          percent={
            storage.limit_bytes !== null
              ? usagePercent(storage.used_bytes, storage.limit_bytes)
              : null
          }
          detail={storageDetail(storage.by_kind)}
        />
      </div>
      {fits && (
        <Alert
          color="gray"
          icon={<StatusGlyph kind="info" />}
          title={i18n.t('settings.plan.fits', { count: fits.count })}
          className={classes.fits}
        >
          {i18n.t('settings.plan.fitsLike', { name: fits.name, cpu: formatCpu(fits.cpu) })}
        </Alert>
      )}
      <PlanInfo usage={usage} />
    </div>
  );
}

/** The foot: the own monthly budget of the account, and where tokens and apps get theirs. */
function BudgetFoot({ usage, onSaved }: { usage: Usage; onSaved: (usage: Usage) => void }) {
  useTranslation();
  const budget = usage.compute.own_budget;
  return (
    <>
      <Text size="xs" c="dimmed" className={classes.footText}>
        {budget !== null
          ? i18n.t('settings.plan.budget', { budget: formatCpu(budget) })
          : i18n.t('settings.plan.noBudget')}{' '}
        <Trans
          i18nKey="settings.plan.agentBudgets"
          components={[<Anchor component={Link} to={settingsPath('agents')} size="xs" />]}
        />
      </Text>
      <BudgetEditor
        budget={budget}
        label={i18n.t('ui.usage.UsageSection.yourAccount')}
        onSave={async (next) => onSaved(await api.account.setBudget(next))}
        description={i18n.t('ui.usage.UsageSection.cpuMinutesPerMonthFor')}
      />
    </>
  );
}

/** This month's own runs and the compute each used: a table, stacked rows on phones. */
function RunsThisMonth({ runs }: { runs: RunSummary[] }) {
  useTranslation();
  const phone = useSettingsPhone();
  const cpu = (run: RunSummary) => (run.usage ? formatCpu(run.usage.cpu_minutes) : '–');
  const name = (run: RunSummary) => (
    <Anchor
      component={Link}
      to={`/runs/${encodeURIComponent(run.id)}`}
      size="sm"
      underline="hover"
      className={classes.runName}
    >
      {run.name}
    </Anchor>
  );
  if (phone) {
    return (
      <ul className={classes.stacked}>
        {runs.map((run) => (
          <li key={run.id} className={classes.stackedRow}>
            <div className={classes.stackedText}>
              {name(run)}
              <RunStatusLabel status={run.status} run={run} />
            </div>
            <span className={classes.number}>{cpu(run)}</span>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <Table className={classes.table} verticalSpacing="sm" horizontalSpacing={0}>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>{i18n.t('settings.plan.run')}</Table.Th>
          <Table.Th>{i18n.t('settings.plan.status')}</Table.Th>
          <Table.Th>{i18n.t('settings.plan.started')}</Table.Th>
          <Table.Th className={classes.number}>{i18n.t('settings.plan.compute')}</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {runs.map((run) => (
          <Table.Tr key={run.id}>
            <Table.Td>{name(run)}</Table.Td>
            <Table.Td>
              <RunStatusLabel status={run.status} run={run} />
            </Table.Td>
            <Table.Td className={classes.date}>{formatDate(run.created_at)}</Table.Td>
            <Table.Td className={classes.number}>{cpu(run)}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** How many of this month's runs the table shows. */
const RUNS_SHOWN = 5;

export function PlanSettings() {
  useTranslation();
  const { user } = useAuth();
  const billing = useBillingInfo();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunSummary[] | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.account
      .usage(controller.signal)
      .then(setUsage)
      .catch((err: Error) => !controller.signal.aborted && setError(err.message));
    return () => controller.abort();
  }, []);

  // The runs: how many more fit, and this month's in a table. Only shown, never needed.
  useEffect(() => {
    const controller = new AbortController();
    Promise.resolve()
      .then(() => api.training.runs.list(controller.signal))
      .then((list) => !controller.signal.aborted && setRuns(list))
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  // One primary action: the pricing page, where a server sells plans.
  const compare: PageAction | undefined =
    billing && !usage?.unlimited
      ? { label: i18n.t('settings.plan.compare'), to: '/pricing' }
      : undefined;
  const month = usage && runs && user ? runsThisMonth(runs, usage, user.username) : [];

  return (
    <SettingsSection
      title={sectionLabel('plan')}
      sentence={usage ? planSentence(usage) : undefined}
      primary={compare}
    >
      <LeadCard footer={usage && <BudgetFoot usage={usage} onSaved={setUsage} />}>
        {error ? (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            {error}
          </Alert>
        ) : usage ? (
          <UsageOverview usage={usage} runs={runs} />
        ) : (
          <RowSkeletons label={i18n.t('common.loading')} rows={2} bare />
        )}
      </LeadCard>

      {billing && (
        <SectionCard
          title={i18n.t('settings.plan.billing')}
          description={i18n.t('settings.plan.billingText')}
        >
          <PlanSection info={billing} />
        </SectionCard>
      )}

      {usage?.overage?.available && (
        <SectionCard
          title={i18n.t('settings.plan.overage')}
          description={i18n.t('settings.plan.overageText')}
        >
          <OverageForm key={String(usage.overage.enabled)} usage={usage} onSaved={setUsage} />
        </SectionCard>
      )}

      {month.length > 0 && (
        <SectionCard
          title={i18n.t('settings.plan.runs')}
          description={i18n.t('settings.plan.runsText')}
          action={
            <Button component={Link} to="/runs" variant="subtle" size="sm">
              {i18n.t('settings.plan.allRuns')}
            </Button>
          }
        >
          <RunsThisMonth runs={month.slice(0, RUNS_SHOWN)} />
        </SectionCard>
      )}
    </SettingsSection>
  );
}

/** Where the storage goes; images of labeling only when there are some. */
function storageDetail(kinds: Usage['storage']['by_kind']): string {
  const rest = i18n.t('ui.usage.UsageSection.importedTablesDatasetsTrainedWeights', {
    data_sources: formatBytes(kinds.data_sources),
    datasets: formatBytes(kinds.datasets),
    training_runs: formatBytes(kinds.training_runs),
  });
  return kinds.label_sets
    ? i18n.t('ui.usage.UsageSection.withImages', {
        rest,
        label_sets: formatBytes(kinds.label_sets),
      })
    : rest;
}
