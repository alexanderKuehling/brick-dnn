import { useState } from 'react';
import { Alert, Button, Group, NumberInput, Stack, Text, UnstyledButton } from '@mantine/core';
import { api, type LabelGroups, type LabelJob, type LabelSet } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import classes from './ImageLabeling.module.css';

/**
 * Phase C of labeling (concept 4): groups of similar items (L8) are jobs of the queue, like
 * the suggestions of a training.
 */

export interface MoreProps {
  labelSet: LabelSet;
  /** The newest job of the set (to show what runs, and the results of the last one). */
  onStarted: (job: LabelJob) => void;
  busy: boolean;
}

/** “Groups”: start them, then a list of groups, each a filter of the grid. */
export function GroupsPanel({
  labelSet,
  onStarted,
  busy,
  groups,
  current,
  onShow,
}: MoreProps & {
  groups: LabelGroups | null;
  current: number | null;
  onShow: (group: number | null) => void;
}) {
  useTranslation();
  const [count, setCount] = useState<number | string>('');
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setError(null);
    api.labeling.sets
      .startJob(labelSet.id, {
        kind: 'groups',
        count: typeof count === 'number' ? count : undefined,
      })
      .then(onStarted)
      .catch((reason: Error) => setError(reason.message));
  };
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {i18n.t('labeling.groups.title')}
      </Text>
      <Text size="xs" c="dimmed">
        {i18n.t('labeling.groups.text')}
      </Text>
      <Group gap="xs" align="flex-end" wrap="nowrap">
        <NumberInput
          size="xs"
          label={i18n.t('labeling.groups.count')}
          placeholder={i18n.t('labeling.groups.auto')}
          min={2}
          max={50}
          value={count}
          onChange={setCount}
          allowDecimal={false}
          w={110}
        />
        <Button size="sm" variant="default" onClick={start} loading={busy}>
          {i18n.t('labeling.groups.make')}
        </Button>
      </Group>
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
      {groups && (
        <ul className={classes.filters} aria-label={i18n.t('labeling.groups.list')}>
          <li>
            <UnstyledButton
              className={classes.filter}
              aria-current={current === null ? 'true' : undefined}
              onClick={() => onShow(null)}
            >
              <span>{i18n.t('labeling.groups.none')}</span>
            </UnstyledButton>
          </li>
          {groups.summary.map((entry) => (
            <li key={entry.group}>
              <UnstyledButton
                className={classes.filter}
                aria-current={current === entry.group ? 'true' : undefined}
                onClick={() => onShow(entry.group)}
              >
                <span>
                  {i18n.t('labeling.groups.group', { number: entry.group + 1 })}
                  {entry.majority
                    ? ` · ${i18n.t('labeling.groups.mostly', { value: entry.majority })}`
                    : ''}
                </span>
                <span className={classes.filterCount}>{entry.size}</span>
              </UnstyledButton>
            </li>
          ))}
        </ul>
      )}
      {groups && (
        <Text size="xs" c="dimmed">
          {i18n.t(`labeling.groups.from.${groups.embedding}`)}
        </Text>
      )}
    </Stack>
  );
}
