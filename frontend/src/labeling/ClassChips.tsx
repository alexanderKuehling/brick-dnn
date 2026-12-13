import { useRef, type KeyboardEvent } from 'react';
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
}: ClassChipsProps) {
  useTranslation();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const selected = list.findIndex((c) => c.name === value);
  const focusable = selected >= 0 ? selected : 0;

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
    <div role="radiogroup" aria-label={label} className={classes.chips}>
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
          {entry.name}
        </UnstyledButton>
      ))}
    </div>
  );
}
