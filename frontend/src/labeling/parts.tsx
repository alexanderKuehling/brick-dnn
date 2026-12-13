import { Button, Group, Modal, Stack, Switch, Text } from '@mantine/core';
import type { Label, LabelCounts } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { formatPercent } from '@/training/format';
import type { SaveState } from './useLabelSession';
import classes from './Labeling.module.css';

/** Where a label came from, for people: "Training “Small CNN”", "Assistant" … */
export function sourceText(label: Label): string {
  if (label.source === 'model') {
    if (label.run) {
      return i18n.t('labeling.sources.model', { name: label.run.name });
    }
    // Self-training on the confirmed labels (phase C) has no training of its own.
    return label.origin
      ? i18n.t('labeling.sources.modelOf', { name: label.origin })
      : i18n.t('labeling.sources.modelGone');
  }
  return i18n.t(`labeling.sources.${label.source}`);
}

/** The suggestion of an item: its value, confidence and source, and “Accept”. */
export function SuggestionNote({ label, onAccept }: { label: Label; onAccept?: () => void }) {
  useTranslation();
  if (label.state !== 'suggested' || label.value === null) {
    return null;
  }
  return (
    <div>
      <Text size="xs" c="dimmed" fw={550}>
        {i18n.t('labeling.suggestion.title')}
      </Text>
      <Group gap="xs" justify="space-between" wrap="nowrap">
        <div>
          <Text size="sm" fw={600}>
            {label.confidence !== null
              ? i18n.t('labeling.suggestion.line', {
                  value: label.value,
                  confidence: formatPercent(label.confidence, 0),
                })
              : label.value}
          </Text>
          <Text size="xs" c="dimmed">
            {i18n.t('labeling.suggestion.from', { source: sourceText(label) })}
          </Text>
          {label.note && (
            <Text size="xs" c="dimmed">
              {label.note}
            </Text>
          )}
          {label.run?.with_suggestions && (
            <Text size="xs" c="dimmed">
              {i18n.t('labeling.suggestion.withSuggestions')}
            </Text>
          )}
        </div>
        {onAccept && (
          <Button size="compact-sm" variant="default" onClick={onAccept}>
            {i18n.t('labeling.suggestion.accept')}
          </Button>
        )}
      </Group>
    </div>
  );
}

/** The three most important keys, under the work area (concept 5.3). */
export function KeysHint({ numbers = false }: { numbers?: boolean }) {
  useTranslation();
  const t = (key: 'class' | 'accept' | 'move' | 'skip' | 'setNext') =>
    i18n.t(`labeling.keys.hint.${key}`);
  return (
    <Text className={classes.keys} aria-hidden>
      {numbers ? (
        <>
          <kbd>Enter</kbd> {t('setNext')} · <kbd>←</kbd> <kbd>→</kbd> {t('move')} · <kbd>S</kbd>{' '}
          {t('skip')}
        </>
      ) : (
        <>
          <kbd>1</kbd>–<kbd>9</kbd> {t('class')} · <kbd>Enter</kbd> {t('accept')} · <kbd>←</kbd>{' '}
          <kbd>→</kbd> {t('move')} · <kbd>S</kbd> {t('skip')}
        </>
      )}
    </Text>
  );
}

const SHORTCUTS: { keys: string; text: Parameters<typeof shortcutText>[0] }[] = [
  { keys: '1 … 9, 0', text: 'class' },
  { keys: '/', text: 'search' },
  { keys: 'Enter, ␣', text: 'accept' },
  { keys: '→ ← (J K)', text: 'move' },
  { keys: 'S', text: 'skip' },
  { keys: 'Del', text: 'clear' },
  { keys: 'Ctrl+Z, Ctrl+Shift+Z', text: 'undo' },
  { keys: 'G', text: 'view' },
  { keys: '?', text: 'help' },
];

function shortcutText(
  key: 'class' | 'search' | 'accept' | 'move' | 'skip' | 'clear' | 'undo' | 'view' | 'help'
): string {
  return i18n.t(`labeling.keys.${key}`);
}

export interface ShortcutsDialogProps {
  opened: boolean;
  onClose: () => void;
  singleKeys: boolean;
  onSingleKeysChange: (on: boolean) => void;
  /** The grid and class search exist for images only. */
  images?: boolean;
}

/** All keys of labeling, and the switch that turns the single-key shortcuts off (5.7). */
export function ShortcutsDialog({
  opened,
  onClose,
  singleKeys,
  onSingleKeysChange,
  images = false,
}: ShortcutsDialogProps) {
  useTranslation();
  const shown = SHORTCUTS.filter(
    (entry) => images || (entry.text !== 'view' && entry.text !== 'search')
  );
  return (
    <Modal opened={opened} onClose={onClose} title={i18n.t('labeling.keys.title')}>
      <Stack gap="sm">
        <dl className={classes.fields}>
          {shown.map((entry) => (
            <div key={entry.text} style={{ display: 'contents' }}>
              <dt>
                <kbd>{entry.keys}</kbd>
              </dt>
              <dd>{shortcutText(entry.text)}</dd>
            </div>
          ))}
        </dl>
        <Switch
          checked={singleKeys}
          onChange={(event) => onSingleKeysChange(event.currentTarget.checked)}
          label={i18n.t('labeling.keys.singleKeys')}
          description={i18n.t('labeling.keys.singleKeysHelp')}
        />
      </Stack>
    </Modal>
  );
}

/** Saved / saving / not saved, like the save state of the editor's toolbar. */
export function SaveStatus({ state, error }: { state: SaveState; error: string | null }) {
  useTranslation();
  return (
    <Group gap={6} wrap="nowrap" title={error ?? undefined}>
      <StatusGlyph
        kind={state === 'failed' ? 'failed' : state === 'saving' ? 'running' : 'done'}
        size={14}
      />
      <Text size="xs" c={state === 'failed' ? 'red' : 'dimmed'}>
        {i18n.t(`labeling.save.${state}`)}
      </Text>
    </Group>
  );
}

/** "132 of 500 confirmed · 41 suggestions · 327 open". */
export function countsText(counts: LabelCounts): string {
  const parts = [
    i18n.t('labeling.counts.confirmed', {
      confirmed: counts.confirmed + counts.given,
      total: counts.total,
    }),
  ];
  if (counts.suggested > 0) {
    parts.push(i18n.t('labeling.counts.suggestions', { count: counts.suggested }));
  }
  parts.push(i18n.t('labeling.counts.open', { count: counts.open }));
  return parts.join(' · ');
}
