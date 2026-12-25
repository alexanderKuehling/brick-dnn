import { useState, type ReactNode } from 'react';
import {
  IconArrowBackUp,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconX,
} from '@tabler/icons-react';
import { ActionIcon, Alert, Button, Drawer, Stack, Text, TextInput, Title } from '@mantine/core';
import type { Label, LabelClass, LabelCounts } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { formatPercent } from '@/training/format';
import { ClassChips } from './ClassChips';
import { sourceText } from './parts';
import type { SaveState } from './useLabelSession';
import classes from './Phone.module.css';

/*
 * Labeling on phones (docs/design/wireframe.md 2.2): one narrow row at the top, the item as
 * large as possible, and everything a thumb needs in a dock at the bottom that never scrolls
 * away: the suggestion, the classes, back, undo, skip and next.
 */

/** Everything a finger taps here is at least this high. */
export const TOUCH = 44;

export interface PhoneTopProps {
  title: string;
  counts: LabelCounts;
  /** What is still missing before a training, instead of the counts' second part. */
  note?: string | null;
  save: SaveState;
  onClose?: () => void;
  /** Buttons at the end of the row (the primary action once it is possible, ⋯). */
  children?: ReactNode;
}

/** Name, progress and save state in one row, with a thin bar of the progress below. */
export function PhoneTop({ title, counts, note, save, onClose, children }: PhoneTopProps) {
  useTranslation();
  const done = counts.confirmed + counts.given;
  return (
    <header className={classes.top}>
      <div className={classes.topRow}>
        {onClose && (
          <ActionIcon
            size={TOUCH}
            variant="subtle"
            color="gray"
            aria-label={i18n.t('labeling.phone.close')}
            onClick={onClose}
          >
            <IconX size={20} />
          </ActionIcon>
        )}
        <div className={classes.topText}>
          <Title order={2} size="sm" className={classes.topTitle}>
            {title}
          </Title>
          <Text size="xs" c="dimmed" truncate>
            {save !== 'saved' && (
              <>
                <StatusGlyph kind={save === 'failed' ? 'failed' : 'running'} size={12} />{' '}
                {i18n.t(`labeling.save.${save}`)}
                {' · '}
              </>
            )}
            {note
              ? `${i18n.t('labeling.nav.position', { position: done, total: counts.total })} · ${note}`
              : i18n.t('labeling.counts.confirmed', { confirmed: done, total: counts.total })}
          </Text>
        </div>
        {children}
      </div>
      <div className={classes.progress} aria-hidden>
        <span style={{ width: `${counts.total ? (100 * done) / counts.total : 0}%` }} />
      </div>
    </header>
  );
}

/** The row under the top: what is shown (opens the sheet with filter and view), and where. */
export function PhoneBar({
  shown,
  onOpen,
  children,
}: {
  shown: string;
  onOpen: () => void;
  children?: ReactNode;
}) {
  useTranslation();
  return (
    <div className={classes.bar}>
      <Button
        variant="subtle"
        color="gray"
        size="compact-md"
        h={TOUCH}
        px={8}
        rightSection={<IconChevronDown size={14} />}
        aria-label={i18n.t('labeling.phone.viewOf', { filter: shown })}
        aria-haspopup="dialog"
        onClick={onOpen}
      >
        {shown}
      </Button>
      {children}
    </div>
  );
}

/** Why the last change was not saved: on phones there is no tooltip to read it in. */
export function PhoneSaveError({ message }: { message: string | null }) {
  useTranslation();
  return message ? (
    <Alert
      color="red"
      mx="sm"
      my={6}
      icon={<StatusGlyph kind="failed" />}
      title={i18n.t('labeling.errors.save')}
    >
      <Text size="sm">{message}</Text>
    </Alert>
  ) : null;
}

/** The dock at the bottom: within reach of the thumb, always at the same place. */
export function PhoneDock({ children }: { children: ReactNode }) {
  return <div className={classes.dock}>{children}</div>;
}

/** The suggestion of an item in one line, with a button that accepts it. */
export function PhoneSuggestion({ label, onAccept }: { label: Label; onAccept: () => void }) {
  useTranslation();
  if (label.state !== 'suggested' || label.value === null) {
    return null;
  }
  return (
    <div className={classes.suggestion}>
      <div className={classes.topText}>
        <Text size="sm" fw={600} truncate>
          {label.confidence !== null
            ? i18n.t('labeling.suggestion.line', {
                value: label.value,
                confidence: formatPercent(label.confidence, 0),
              })
            : label.value}
        </Text>
        <Text size="xs" c="dimmed" truncate>
          {i18n.t('labeling.suggestion.title')}{' '}
          {i18n.t('labeling.suggestion.from', { source: sourceText(label) })}
          {label.note ? ` · ${label.note}` : ''}
        </Text>
      </div>
      <Button variant="default" h={TOUCH} onClick={onAccept}>
        {i18n.t('labeling.suggestion.accept')}
      </Button>
    </div>
  );
}

export interface PhoneNavProps {
  onPrevious: () => void;
  onNext: () => void;
  onSkip?: () => void;
  onUndo?: () => void;
  atStart: boolean;
  atEnd: boolean;
  canUndo?: boolean;
  /** One more icon button before “Next” (find a class, a new value). */
  children?: ReactNode;
}

/** Back · undo · skip · next: 44 px each, “Next” under the thumb. */
export function PhoneNav({
  onPrevious,
  onNext,
  onSkip,
  onUndo,
  atStart,
  atEnd,
  canUndo = false,
  children,
}: PhoneNavProps) {
  useTranslation();
  return (
    <div className={classes.nav}>
      <ActionIcon
        size={TOUCH}
        variant="default"
        aria-label={i18n.t('labeling.nav.previous')}
        onClick={onPrevious}
        disabled={atStart}
      >
        <IconChevronLeft size={20} />
      </ActionIcon>
      {onUndo && (
        <ActionIcon
          size={TOUCH}
          variant="default"
          aria-label={i18n.t('labeling.nav.undo')}
          onClick={onUndo}
          disabled={!canUndo}
        >
          <IconArrowBackUp size={20} />
        </ActionIcon>
      )}
      <div className={classes.navMiddle}>
        {onSkip && (
          <Button variant="subtle" color="gray" h={TOUCH} px={0} fullWidth onClick={onSkip}>
            {i18n.t('labeling.nav.skip')}
          </Button>
        )}
      </div>
      {children}
      <ActionIcon
        size={TOUCH}
        variant="default"
        aria-label={i18n.t('labeling.nav.next')}
        onClick={onNext}
        disabled={atEnd}
      >
        <IconChevronRight size={20} />
      </ActionIcon>
    </div>
  );
}

/** A sheet from below, as high as its content (at most 85 % of the screen). */
export function PhoneSheet({
  opened,
  onClose,
  title,
  children,
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  return (
    <Drawer
      opened={opened}
      onClose={onClose}
      position="bottom"
      size="auto"
      title={title}
      classNames={{ header: classes.sheetHeader, content: classes.sheet }}
    >
      {children}
    </Drawer>
  );
}

/** All classes as a list with a search field, for sets with more than fit into the dock. */
export function ClassSheet({
  opened,
  onClose,
  list,
  value,
  onChoose,
  label,
}: {
  opened: boolean;
  onClose: () => void;
  list: LabelClass[];
  value: string | null;
  onChoose: (name: string) => void;
  label: string;
}) {
  useTranslation();
  const [search, setSearch] = useState('');
  const close = () => {
    setSearch('');
    onClose();
  };
  const wanted = search.trim().toLowerCase();
  return (
    <PhoneSheet opened={opened} onClose={close} title={i18n.t('labeling.images.classes')}>
      <Stack gap="sm">
        <TextInput
          label={i18n.t('labeling.phone.findClass')}
          value={search}
          onChange={(event) => setSearch(event.currentTarget.value)}
        />
        <ClassChips
          classes={list.filter((entry) => entry.name.toLowerCase().includes(wanted))}
          value={value}
          onChoose={(name) => {
            onChoose(name);
            close();
          }}
          label={label}
          columns={1}
        />
      </Stack>
    </PhoneSheet>
  );
}
