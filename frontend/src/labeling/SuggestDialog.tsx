import { useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NumberInput,
  Radio,
  Stack,
  Text,
} from '@mantine/core';
import { api, ApiError, type LabelJob, type LabelSet, type SuggestOptions } from '@/api';
import { LimitNotice } from '@/billing/LimitNotice';
import { limitOf, type Limit } from '@/billing/limits';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { formatDate } from '@/training/format';

export interface SuggestDialogProps {
  opened: boolean;
  onClose: () => void;
  labelSet: LabelSet;
  /** The job was queued or started. */
  onStarted: (job: LabelJob) => void;
  /** A training to preselect (from its results page). */
  runId?: string | null;
}

/**
 * “Get suggestions” (concept 4, 5.2, L5): a finished training of the user predicts the items
 * without a confirmed label. Says how many, what the plan allows and what it costs first.
 */
export function SuggestDialog({ opened, onClose, labelSet, onStarted, runId }: SuggestDialogProps) {
  useTranslation();
  const [options, setOptions] = useState<SuggestOptions | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<Limit | null>(null);
  const [run, setRun] = useState<string | null>(runId ?? null);
  const [count, setCount] = useState<number | string>('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!opened) {
      return;
    }
    const controller = new AbortController();
    setOptions(null);
    setError(null);
    setLimitError(null);
    api.labeling.sets
      .suggestOptions(labelSet.id, controller.signal)
      .then((loaded) => {
        setOptions(loaded);
        setRun((current) => current ?? loaded.runs[0]?.id ?? null);
        const cap = loaded.estimate.plan_limit;
        setCount(cap !== null ? Math.min(cap, loaded.estimate.waiting) : loaded.estimate.waiting);
      })
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') {
          setError(reason.message);
        }
      });
    return () => controller.abort();
  }, [opened, labelSet.id]);

  const start = () => {
    if (!run) {
      return;
    }
    setBusy(true);
    setError(null);
    setLimitError(null);
    api.labeling.sets
      .suggest(labelSet.id, run, typeof count === 'number' ? count : undefined)
      .then((job) => {
        onStarted(job);
        onClose();
      })
      .catch((reason: Error) => {
        setLimitError(reason instanceof ApiError ? limitOf(reason) : null);
        setError(reason.message);
      })
      .finally(() => setBusy(false));
  };

  const perMinute = options && options.estimate.items > 0;
  return (
    <Modal opened={opened} onClose={onClose} title={i18n.t('labeling.suggest.title')} size="lg">
      {!options && !error ? (
        <Center py="lg">
          <Loader size="sm" />
        </Center>
      ) : (
        <Stack gap="sm">
          <Text size="sm" c="dimmed">
            {i18n.t('labeling.suggest.text')}
          </Text>
          {options && options.runs.length === 0 && (
            <Alert
              color="gray"
              icon={<StatusGlyph kind="info" />}
              title={i18n.t('labeling.suggest.noRunsTitle')}
            >
              <Text size="sm">
                {labelSet.kind === 'table'
                  ? i18n.t('labeling.suggest.noRunsTable')
                  : i18n.t('labeling.suggest.noRunsImages')}
              </Text>
            </Alert>
          )}
          {options && options.runs.length > 0 && (
            <Radio.Group label={i18n.t('labeling.suggest.run')} value={run} onChange={setRun}>
              <Stack gap={6} mt={6}>
                {options.runs.map((candidate) => (
                  <Radio
                    key={candidate.id}
                    value={candidate.id}
                    label={candidate.name}
                    description={[
                      candidate.dataset,
                      candidate.finished_at ? formatDate(candidate.finished_at) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  />
                ))}
              </Stack>
            </Radio.Group>
          )}
          {options && options.runs.length > 0 && (
            <NumberInput
              label={i18n.t('labeling.suggest.count')}
              description={
                options.estimate.plan_limit !== null
                  ? i18n.t('labeling.suggest.countHelpPlan', {
                      waiting: options.estimate.waiting,
                      limit: options.estimate.plan_limit,
                    })
                  : i18n.t('labeling.suggest.countHelp', { waiting: options.estimate.waiting })
              }
              min={1}
              max={options.estimate.waiting}
              value={count}
              onChange={setCount}
              allowDecimal={false}
            />
          )}
          {perMinute && (
            <Text size="sm">
              {i18n.t('labeling.suggest.cost', {
                minutes: Math.max(0.1, options!.estimate.cpu_minutes).toLocaleString(i18n.language),
              })}
            </Text>
          )}
          {limitError ? (
            <Alert
              color="red"
              icon={<StatusGlyph kind="failed" />}
              title={i18n.t('labeling.suggest.failed')}
            >
              <LimitNotice info={limitError} fallback={error} newTab />
            </Alert>
          ) : (
            error && (
              <Alert
                color="red"
                icon={<StatusGlyph kind="failed" />}
                title={i18n.t('labeling.suggest.failed')}
              >
                <Text size="sm">{error}</Text>
              </Alert>
            )
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {i18n.t('labeling.images.cancel')}
            </Button>
            <Button onClick={start} loading={busy} disabled={!run || !options?.runs.length}>
              {i18n.t('labeling.suggest.start')}
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
