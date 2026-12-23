import { useEffect, useState } from 'react';
import { Button, NumberInput, Select, Stack, Switch, Text } from '@mantine/core';
import { api, type LabelSet } from '@/api';
import { i18n, useTranslation } from '@/i18n';

const DEFAULT_PERCENT = 95;

/**
 * “Accept suggestions from … %” (concept L6): confirm every suggestion of one class (or all)
 * at or above a confidence at once. Says how many first; people only.
 */
export function AcceptSuggestions({
  labelSet,
  onDone,
}: {
  labelSet: LabelSet;
  onDone: () => void;
}) {
  useTranslation();
  const [percent, setPercent] = useState<number | string>(DEFAULT_PERCENT);
  const [value, setValue] = useState<string | null>(null);
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const threshold = typeof percent === 'number' ? percent / 100 : DEFAULT_PERCENT / 100;
  const suggested = Object.values(labelSet.suggested_class_counts).reduce((a, b) => a + b, 0);

  useEffect(() => {
    if (suggested === 0) {
      return undefined;
    }
    const controller = new AbortController();
    api.labeling.sets
      .acceptSuggestions(labelSet.id, { min_confidence: threshold, value, dry_run: true })
      .then((result) => {
        if (!controller.signal.aborted) {
          setCount(result.confirmed);
        }
      })
      .catch(() => setCount(null));
    return () => controller.abort();
  }, [labelSet.id, threshold, value, suggested, labelSet.version]);

  if (suggested === 0) {
    return null;
  }
  const accept = () => {
    setBusy(true);
    api.labeling.sets
      .acceptSuggestions(labelSet.id, { min_confidence: threshold, value })
      .then(onDone)
      .finally(() => setBusy(false));
  };
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {i18n.t('labeling.bulk.title')}
      </Text>
      <Select
        size="xs"
        label={i18n.t('labeling.bulk.class')}
        data={[
          { value: '', label: i18n.t('labeling.bulk.allClasses') },
          ...labelSet.classes
            .filter((entry) => labelSet.suggested_class_counts[entry.name])
            .map((entry) => ({
              value: entry.name,
              label: `${entry.name} (${labelSet.suggested_class_counts[entry.name]})`,
            })),
        ]}
        value={value ?? ''}
        onChange={(next) => setValue(next || null)}
        allowDeselect={false}
      />
      <NumberInput
        size="xs"
        label={i18n.t('labeling.bulk.from')}
        suffix=" %"
        min={50}
        max={100}
        value={percent}
        onChange={setPercent}
        allowDecimal={false}
      />
      <Button size="sm" variant="default" onClick={accept} loading={busy} disabled={!count}>
        {i18n.t('labeling.bulk.accept', { count: count ?? 0 })}
      </Button>
      <Text size="xs" c="dimmed">
        {i18n.t('labeling.bulk.help')}
      </Text>
    </Stack>
  );
}

export interface TrainingUse {
  include: boolean;
  percent: number;
}

/**
 * “Suggestions into training” (concept 6.4, rule 2): off by default; with a threshold; they only
 * go into training rows. Says how many would come in.
 */
export function SuggestionsIntoTraining({
  labelSet,
  value,
  onChange,
}: {
  labelSet: LabelSet;
  value: TrainingUse;
  onChange: (value: TrainingUse) => void;
}) {
  useTranslation();
  const [count, setCount] = useState<number | null>(null);
  const suggested = Object.values(labelSet.suggested_class_counts).reduce((a, b) => a + b, 0);
  useEffect(() => {
    if (!value.include) {
      return undefined;
    }
    const controller = new AbortController();
    api.labeling.sets
      .acceptSuggestions(labelSet.id, {
        min_confidence: value.percent / 100,
        value: null,
        dry_run: true,
      })
      .then((result) => !controller.signal.aborted && setCount(result.confirmed))
      .catch(() => setCount(null));
    return () => controller.abort();
  }, [labelSet.id, value.include, value.percent, labelSet.version]);
  if (suggested === 0 && !value.include) {
    return null;
  }
  return (
    <Stack gap={6}>
      <Switch
        size="sm"
        checked={value.include}
        onChange={(event) => onChange({ ...value, include: event.currentTarget.checked })}
        label={i18n.t('labeling.bulk.intoTraining')}
        description={i18n.t('labeling.bulk.intoTrainingHelp')}
      />
      {value.include && (
        <NumberInput
          size="xs"
          label={i18n.t('labeling.bulk.from')}
          suffix=" %"
          min={50}
          max={100}
          value={value.percent}
          onChange={(next) =>
            onChange({ ...value, percent: typeof next === 'number' ? next : DEFAULT_PERCENT })
          }
          allowDecimal={false}
          description={count !== null ? i18n.t('labeling.bulk.wouldAdd', { count }) : undefined}
        />
      )}
    </Stack>
  );
}
