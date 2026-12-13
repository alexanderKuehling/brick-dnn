import { useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  NumberInput,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import {
  api,
  type LabelGroups,
  type LabelJob,
  type LabelRule,
  type LabelSet,
  type RuleReport,
} from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import classes from './ImageLabeling.module.css';

/**
 * Phase C of labeling (concept 4): groups of similar items (L8) are jobs of the queue, like
 * the suggestions of a training, and so is the search for labels a model disagrees with (L10)
 * and semi-supervised suggestions (L11);
 * rules for table rows (L9) are worked out at once.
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
  pretrained = false,
}: MoreProps & {
  groups: LabelGroups | null;
  current: number | null;
  onShow: (group: number | null) => void;
  /** The server has the pretrained model for photos (phase E). */
  pretrained?: boolean;
}) {
  useTranslation();
  const [count, setCount] = useState<number | string>('');
  const [embedding, setEmbedding] = useState<'pretrained' | 'pixels'>('pretrained');
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setError(null);
    api.labeling.sets
      .startJob(labelSet.id, {
        kind: 'groups',
        count: typeof count === 'number' ? count : undefined,
        ...(pretrained ? { embedding } : {}),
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
      <NumberInput
        size="xs"
        label={i18n.t('labeling.groups.count')}
        placeholder={i18n.t('labeling.groups.auto')}
        min={2}
        max={50}
        value={count}
        onChange={setCount}
        allowDecimal={false}
      />
      {pretrained && (
        <Select
          size="xs"
          label={i18n.t('labeling.groups.by')}
          value={embedding}
          onChange={(value) => setEmbedding((value ?? 'pretrained') as typeof embedding)}
          allowDeselect={false}
          data={[
            { value: 'pretrained', label: i18n.t('labeling.groups.byPretrained') },
            { value: 'pixels', label: i18n.t('labeling.groups.byPixels') },
          ]}
        />
      )}
      <Button size="sm" variant="default" onClick={start} loading={busy}>
        {i18n.t('labeling.groups.make')}
      </Button>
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

/** “Wrong labels?”: labels a model fitted on the others disagrees with (cross-validated). */
export function ErrorSearchPanel({
  labelSet,
  onStarted,
  busy,
  flagged,
  showing,
  onShow,
}: MoreProps & { flagged: number | null; showing: boolean; onShow: (on: boolean) => void }) {
  useTranslation();
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setError(null);
    api.labeling.sets
      .startJob(labelSet.id, { kind: 'errors' })
      .then(onStarted)
      .catch((reason: Error) => setError(reason.message));
  };
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {i18n.t('labeling.errorsearch.title')}
      </Text>
      <Text size="xs" c="dimmed">
        {i18n.t('labeling.errorsearch.text')}
      </Text>
      <Group gap="xs">
        <Button size="sm" variant="default" onClick={start} loading={busy}>
          {i18n.t('labeling.errorsearch.start')}
        </Button>
        {flagged !== null && flagged > 0 && (
          <Switch
            size="sm"
            checked={showing}
            onChange={(event) => onShow(event.currentTarget.checked)}
            label={i18n.t('labeling.errorsearch.show', { count: flagged })}
          />
        )}
      </Group>
      {flagged === 0 && (
        <Text size="xs" c="dimmed">
          {i18n.t('labeling.errorsearch.none')}
        </Text>
      )}
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
    </Stack>
  );
}

/** “Spread labels”: semi-supervised suggestions from the confirmed labels. */
export function SpreadPanel({ labelSet, onStarted, busy }: MoreProps) {
  useTranslation();
  const [method, setMethod] = useState<'spreading' | 'self_training'>('spreading');
  const [error, setError] = useState<string | null>(null);
  const start = () => {
    setError(null);
    api.labeling.sets
      .startJob(labelSet.id, { kind: 'semi', method })
      .then(onStarted)
      .catch((reason: Error) => setError(reason.message));
  };
  return (
    <Stack gap="xs">
      <Text size="sm" fw={600}>
        {i18n.t('labeling.semi.title')}
      </Text>
      <Text size="xs" c="dimmed">
        {i18n.t('labeling.semi.text')}
      </Text>
      <SegmentedControl
        size="xs"
        aria-label={i18n.t('labeling.semi.method')}
        value={method}
        onChange={(value) => setMethod(value as typeof method)}
        data={[
          { value: 'spreading', label: i18n.t('labeling.semi.spreading') },
          { value: 'self_training', label: i18n.t('labeling.semi.selfTraining') },
        ]}
      />
      <Button size="sm" variant="default" onClick={start} loading={busy}>
        {i18n.t('labeling.semi.start')}
      </Button>
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
    </Stack>
  );
}

const OPS = ['==', '!=', '>', '>=', '<', '<=', 'contains', 'empty', 'not_empty'] as const;

/** Rules for table rows (L9): conditions → a value, in order; coverage and contradictions. */
export function RulesEditor({
  labelSet,
  columns,
  onApplied,
}: {
  labelSet: LabelSet;
  columns: string[];
  onApplied: () => void;
}) {
  useTranslation();
  const [rules, setRules] = useState<LabelRule[]>(labelSet.rules ?? []);
  const [report, setReport] = useState<RuleReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (rules.length === 0) {
      setReport(null);
      return undefined;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      api.labeling.sets
        .rules(labelSet.id, { rules, apply: false }, controller.signal)
        .then((answer) => {
          setReport(answer);
          setError(null);
        })
        .catch((reason: Error) => reason.name !== 'AbortError' && setError(reason.message));
    }, 400);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [labelSet.id, rules]);

  const update = (index: number, change: Partial<LabelRule>) =>
    setRules((list) => list.map((rule, i) => (i === index ? { ...rule, ...change } : rule)));
  const apply = () => {
    setBusy(true);
    api.labeling.sets
      .rules(labelSet.id, { rules, apply: true })
      .then((answer) => {
        setReport(answer);
        onApplied();
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setBusy(false));
  };
  const byId = new Map((report?.rules ?? []).map((entry) => [entry.id, entry]));
  return (
    <Stack gap="sm">
      <Text size="sm" c="dimmed">
        {i18n.t('labeling.rules.text')}
      </Text>
      {rules.map((rule, index) => {
        const stats = byId.get(rule.id ?? '');
        return (
          <Stack key={rule.id ?? index} gap={6} className={classes.rule}>
            <Group gap="xs" wrap="nowrap" align="flex-end">
              <Switch
                size="sm"
                checked={rule.enabled !== false}
                onChange={(event) => update(index, { enabled: event.currentTarget.checked })}
                aria-label={i18n.t('labeling.rules.enabled')}
              />
              <TextInput
                size="xs"
                label={i18n.t('labeling.rules.name')}
                value={rule.name ?? ''}
                onChange={(event) => update(index, { name: event.currentTarget.value })}
                style={{ flex: 1 }}
              />
              <TextInput
                size="xs"
                label={i18n.t('labeling.rules.then', { target: labelSet.target })}
                value={rule.value}
                onChange={(event) => update(index, { value: event.currentTarget.value })}
                w={120}
              />
              <Tooltip label={i18n.t('labeling.rules.remove')}>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  aria-label={i18n.t('labeling.rules.remove')}
                  onClick={() => setRules((list) => list.filter((_, i) => i !== index))}
                >
                  <IconTrash size={16} />
                </ActionIcon>
              </Tooltip>
            </Group>
            {rule.conditions.map((condition, at) => (
              <Group key={at} gap="xs" wrap="nowrap">
                <Text size="xs" c="dimmed" w={40}>
                  {at === 0 ? i18n.t('labeling.rules.if') : i18n.t('labeling.rules.and')}
                </Text>
                <Select
                  size="xs"
                  aria-label={i18n.t('labeling.rules.column')}
                  data={columns}
                  value={condition.column}
                  searchable
                  onChange={(value) =>
                    update(index, {
                      conditions: rule.conditions.map((c, i) =>
                        i === at ? { ...c, column: value ?? c.column } : c
                      ),
                    })
                  }
                  style={{ flex: 1 }}
                />
                <Select
                  size="xs"
                  aria-label={i18n.t('labeling.rules.operator')}
                  data={OPS.map((op) => ({ value: op, label: i18n.t(`labeling.rules.ops.${op}`) }))}
                  value={condition.op}
                  onChange={(value) =>
                    update(index, {
                      conditions: rule.conditions.map((c, i) =>
                        i === at
                          ? { ...c, op: (value ?? c.op) as LabelRule['conditions'][0]['op'] }
                          : c
                      ),
                    })
                  }
                  w={130}
                />
                {condition.op !== 'empty' && condition.op !== 'not_empty' && (
                  <TextInput
                    size="xs"
                    aria-label={i18n.t('labeling.rules.compare')}
                    value={String(condition.value ?? '')}
                    onChange={(event) =>
                      update(index, {
                        conditions: rule.conditions.map((c, i) =>
                          i === at ? { ...c, value: event.currentTarget.value } : c
                        ),
                      })
                    }
                    w={110}
                  />
                )}
              </Group>
            ))}
            <Group gap="xs" justify="space-between">
              <Button
                size="compact-sm"
                variant="subtle"
                leftSection={<IconPlus size={14} />}
                onClick={() =>
                  update(index, {
                    conditions: [...rule.conditions, { column: columns[0], op: '==', value: '' }],
                  })
                }
              >
                {i18n.t('labeling.rules.addCondition')}
              </Button>
              {stats && (
                <Text size="xs" c="dimmed">
                  {i18n.t('labeling.rules.stats', {
                    matches: stats.matches,
                    agrees: stats.agrees,
                    checked: stats.checked,
                  })}
                </Text>
              )}
            </Group>
          </Stack>
        );
      })}
      <Group gap="xs">
        <Button
          size="sm"
          variant="subtle"
          leftSection={<IconPlus size={16} />}
          onClick={() =>
            setRules((list) => [
              ...list,
              {
                id: `r${Date.now().toString(36)}`,
                name: '',
                value: labelSet.classes[0]?.name ?? '',
                conditions: [{ column: columns[0], op: '==', value: '' }],
                enabled: true,
              },
            ])
          }
        >
          {i18n.t('labeling.rules.add')}
        </Button>
      </Group>
      {report && (
        <Table withRowBorders={false} fz="sm" aria-label={i18n.t('labeling.rules.summary')}>
          <Table.Tbody>
            <Table.Tr>
              <Table.Td>{i18n.t('labeling.rules.covered')}</Table.Td>
              <Table.Td ta="right">{report.covered}</Table.Td>
            </Table.Tr>
            <Table.Tr>
              <Table.Td>{i18n.t('labeling.rules.contradictions')}</Table.Td>
              <Table.Td ta="right">{report.contradictions}</Table.Td>
            </Table.Tr>
          </Table.Tbody>
        </Table>
      )}
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
      <Group justify="flex-end">
        <Button
          size="sm"
          variant="default"
          onClick={apply}
          loading={busy}
          disabled={!report || report.covered === 0}
        >
          {i18n.t('labeling.rules.apply', { count: report?.covered ?? 0 })}
        </Button>
      </Group>
    </Stack>
  );
}
