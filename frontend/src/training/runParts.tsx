import type { MouseEvent } from 'react';
import { IconChevronDown, IconChevronRight, IconHourglassHigh } from '@tabler/icons-react';
import { Alert, Button, Group, Paper, Stack, Text } from '@mantine/core';
import type { RunDetail } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { CoresHint } from '@/usage/CoresHint';
import { formatCpu } from '@/usage/format';
import { formatDuration, isActive, queueText } from './format';

/**
 * A plain click on a link follows it inside the app (`go`); a click with a modifier key or the
 * middle button is left to the browser, e.g. to open the page in a new tab.
 */
export function followLink(go: () => void) {
  return (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    go();
  };
}

/** A button that opens or closes a section below it. */
export function ToggleButton({
  opened,
  onClick,
  children,
}: {
  opened: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="subtle"
      color="gray"
      size="compact-sm"
      leftSection={opened ? <IconChevronDown size={14} /> : <IconChevronRight size={14} />}
      onClick={onClick}
      aria-expanded={opened}
      mb={4}
    >
      {children}
    </Button>
  );
}

/** "2.3 CPU min" used (of its limit while it runs); null before anything was counted. */
export function cpuUsage(run: RunDetail): string | null {
  const usage = run.usage;
  if (!usage || (usage.cpu_minutes <= 0 && usage.limit_cpu_minutes === null)) {
    return null;
  }
  return isActive(run.status) && usage.limit_cpu_minutes !== null
    ? i18n.t('ui.training.runParts.of', {
        cpu_minutes: formatCpu(usage.cpu_minutes, ''),
        limit_cpu_minutes: formatCpu(usage.limit_cpu_minutes),
      })
    : formatCpu(usage.cpu_minutes);
}

/** "4 cores"; null when the server did not say (not started yet, older servers). */
export function coresText(cores: number | null | undefined): string | null {
  return typeof cores === 'number' && cores > 0
    ? i18n.t('plans.cores.count', { count: cores })
    : null;
}

/**
 * The run's time and CPU time side by side, "4 cores · 2 min 30 s elapsed · 9.8 CPU min", with an
 * (i) that explains why CPU time grows faster than the clock: it counts every core.
 */
export function CpuTime({ run, elapsed }: { run: RunDetail; elapsed?: number }) {
  useTranslation();
  const cores = run.usage?.cores ?? null;
  const coreLabel = coresText(cores);
  const parts = [
    coreLabel,
    elapsed !== undefined &&
      (coreLabel
        ? i18n.t('plans.cores.elapsed', { duration: formatDuration(elapsed) })
        : formatDuration(elapsed)),
    cpuUsage(run),
  ].filter(Boolean);
  if (parts.length === 0) {
    return null;
  }
  const text = parts.join(' · ');
  return (
    <>
      {text}
      {cores !== null && coreLabel && (
        <>
          {' '}
          <CoresHint cores={cores} />
        </>
      )}
    </>
  );
}

/**
 * What the server writes into a run that waits in the queue, in both languages (the API
 * translates it, see backend/brick_dnn_core/messages.py): the notice below says the same.
 */
const QUEUED_MESSAGES = [
  'Waiting for a free training slot.',
  'Wartet auf einen freien Trainingsplatz.',
];

/**
 * A run that waits for a training worker: its position, when it probably starts (the
 * server's rough estimate, updated with every poll) and what holds it up.
 */
export function QueueNotice({ run }: { run: RunDetail }) {
  useTranslation();
  const queue = run.queue ?? null;
  const notes: string[] = [];
  if (run.message && !QUEUED_MESSAGES.includes(run.message)) {
    notes.push(run.message); // e.g. it starts again after the worker was restarted
  }
  if (queue?.blocked_by === 'account') {
    notes.push(i18n.t('ui.training.runParts.yourPlanLimits'));
  } else if (queue?.worker_online && queue.estimated_wait_seconds !== null) {
    notes.push(i18n.t('ui.training.runParts.theStartTimeIsARough'));
  }
  if (queue && queue.waiting > 1) {
    notes.push(i18n.t('ui.training.runParts.trainingsAreWaiting', { count: queue.waiting }));
  }
  if (queue?.hint) {
    notes.push(queue.hint);
  }
  notes.push(i18n.t('ui.training.runParts.youCanCloseThisPanel'));
  return (
    <Stack gap="xs">
      <Paper
        component="section"
        withBorder
        p="sm"
        radius="lg"
        aria-label={i18n.t('ui.training.runParts.queue')}
      >
        <Group gap="xs" wrap="nowrap" align="flex-start">
          <IconHourglassHigh
            size={18}
            color="var(--mantine-color-grape-6)"
            style={{ flexShrink: 0, marginTop: 2 }}
            aria-hidden
          />
          <div style={{ minWidth: 0 }}>
            <Text size="sm" fw={600}>
              {queueText(queue)}
            </Text>
            <Text size="xs" c="dimmed" mt={4}>
              {notes.join(' ')}
            </Text>
          </div>
        </Group>
      </Paper>
      {queue && !queue.worker_online && (
        <Alert
          color="yellow"
          icon={<StatusGlyph kind="warning" />}
          title={i18n.t('ui.training.runParts.noTrainingWorkerIsRunning')}
        >
          {i18n.t('ui.training.runParts.thisServerCannotTrainRight')}
        </Alert>
      )}
    </Stack>
  );
}
