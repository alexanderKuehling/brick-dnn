import { useEffect, useRef, type CSSProperties, type KeyboardEvent } from 'react';
import { UnstyledButton } from '@mantine/core';
import type { LabelClass } from '@/api';
import { i18n, useTranslation } from '@/i18n';
import classes from './Labeling.module.css';

export interface ClassChipsProps {
  classes: LabelClass[];
  /** The value set now (confirmed), and the suggested one (dashed). */
  value: string | null;
  suggested?: string | null;
  onChoose: (name: string) => void;
  /** The accessible name of the group, e.g. the target column. */
  label: string;
  disabled?: boolean;
  /**
   * Phones (the dock): the chips in columns of equal width, at places that stay the same from
   * item to item. `dock` works out how many fit; more than three rows become two that scroll
   * sideways. A number sets the columns.
   */
  columns?: 'dock' | number;
}

/** The columns of the dock for these names; null: two rows that scroll sideways. */
export function dockColumns(names: string[]): number | null {
  const longest = Math.max(0, ...names.map((name) => name.length));
  const fit = longest <= 3 ? 5 : longest <= 9 ? 3 : 2;
  const columns = names.length === 4 && fit === 3 ? 2 : Math.min(fit, Math.max(1, names.length));
  return Math.ceil(names.length / columns) <= 3 ? columns : null;
}

/**
 * The classes as selection chips with their number key (concept 5.2: no primary action, a
 * `radiogroup` for screen readers, 5.7). Arrow keys move between the chips; the number keys
 * of the work area choose one from anywhere.
 */
export function ClassChips({
  classes: list,
  value,
  suggested = null,
  onChoose,
  label,
  disabled = false,
  columns,
}: ClassChipsProps) {
  useTranslation();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = list.findIndex((c) => c.name === value);
  const focusable = selected >= 0 ? selected : 0;
  const fixed = columns === 'dock' ? dockColumns(list.map((entry) => entry.name)) : columns;
  const scrolls = fixed === null;
  const shown = list.findIndex((c) => c.name === (value ?? suggested));

  // Two rows that scroll: the chip set or suggested now is in view.
  useEffect(() => {
    if (scrolls && shown >= 0) {
      refs.current[shown]?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }, [scrolls, shown]);

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const step =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? -1
          : 0;
    if (step === 0) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    const next = (index + step + list.length) % list.length;
    refs.current[next]?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={classes.chips}
      data-dock={columns === undefined ? undefined : scrolls ? 'scroll' : 'grid'}
      style={fixed ? ({ '--chip-columns': fixed } as CSSProperties) : undefined}
    >
      {list.map((entry, index) => (
        <UnstyledButton
          key={entry.name}
          ref={(element) => {
            refs.current[index] = element;
          }}
          role="radio"
          aria-checked={entry.name === value}
          aria-keyshortcuts={entry.key ?? undefined}
          aria-description={
            entry.name === suggested && entry.name !== value
              ? i18n.t('labeling.chips.suggested')
              : undefined
          }
          tabIndex={index === focusable ? 0 : -1}
          className={classes.chip}
          data-suggested={entry.name === suggested && entry.name !== value ? '' : undefined}
          disabled={disabled}
          onClick={() => onChoose(entry.name)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >
          {entry.key !== null && (
            <span className={classes.key} aria-hidden>
              {entry.key}
            </span>
          )}
          <span className={classes.swatch} style={{ background: entry.color }} aria-hidden />
          <span className={classes.chipName}>{entry.name}</span>
        </UnstyledButton>
      ))}
    </div>
  );
}
