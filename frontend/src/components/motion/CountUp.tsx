/**
 * A figure that counts up from 0 to its value when it first comes into view (design concept
 * 7.3: the main figure „zählt beim ersten Erscheinen von 0 auf den Wert“, 520 ms, easing out).
 * It takes the figure as written ("98.6%", "0,0604", "1,290 rows") and counts the first number
 * in it, written the same way. Screen readers get the value at once. With less motion, without
 * IntersectionObserver (and in tests) the value stands at once; later changes of the value
 * show at once too.
 */
import { useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from '@mantine/core';
import { currentLocale } from '@/i18n';
import { DURATION } from '@/motion';

interface NumberPart {
  before: string;
  after: string;
  value: number;
  decimals: number;
  decimal: string;
  group: string;
}

/** The first number of a figure written in `locale`, with how it is written; null without one. */
export function numberPart(text: string, locale: string): NumberPart | null {
  const parts = new Intl.NumberFormat(locale).formatToParts(12345.6);
  const decimal = parts.find((part) => part.type === 'decimal')?.value ?? '.';
  const group = parts.find((part) => part.type === 'group')?.value ?? ',';
  const match = /\d(?:[\d.,\u00a0\u202f]*\d)?/.exec(text);
  if (!match) {
    return null;
  }
  const raw = match[0];
  const [whole, fraction = '', ...rest] = raw.split(decimal);
  const value = Number(`${whole.split(group).join('')}.${fraction || '0'}`);
  if (rest.length > 0 || !Number.isFinite(value) || /\D/.test(fraction)) {
    return null;
  }
  return {
    before: text.slice(0, match.index),
    after: text.slice(match.index + raw.length),
    value,
    decimals: fraction.length,
    decimal,
    group: whole.includes(group) ? group : '',
  };
}

/** The figure of `part` with the number `value`, written like the original. */
export function writeNumber(part: NumberPart, value: number): string {
  const [whole, fraction] = value.toFixed(part.decimals).split('.');
  const grouped = part.group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, part.group) : whole;
  const number = fraction !== undefined ? `${grouped}${part.decimal}${fraction}` : grouped;
  return `${part.before}${number}${part.after}`;
}

/** Ease out (cubic), close to `--bd-ease`: fast at first, settling on the value. */
const easeOut = (t: number) => 1 - (1 - t) ** 3;

function canCount(): boolean {
  return (
    typeof IntersectionObserver === 'function' &&
    typeof requestAnimationFrame === 'function' &&
    !(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );
}

export function CountUp({ value }: { value: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  // Counted once, when it first comes into view; the start is 0 written like the value.
  const [counting] = useState(() => canCount() && numberPart(value, currentLocale()) !== null);
  const [shown, setShown] = useState<string | null>(() => {
    const part = counting ? numberPart(value, currentLocale()) : null;
    return part ? writeNumber(part, 0) : null;
  });
  const valueRef = useRef(value);
  valueRef.current = value;

  useEffect(() => {
    const element = ref.current;
    if (!counting || !element) {
      return undefined;
    }
    let frame = 0;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) {
        return;
      }
      observer.disconnect();
      const part = numberPart(valueRef.current, currentLocale());
      if (!part) {
        setShown(null);
        return;
      }
      const begin = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - begin) / DURATION.t4);
        if (t >= 1) {
          setShown(null);
          return;
        }
        setShown(writeNumber(part, part.value * easeOut(t)));
        frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [counting]);

  if (shown === null) {
    return <span ref={ref}>{value}</span>;
  }
  return (
    <span ref={ref}>
      <span aria-hidden>{shown}</span>
      <VisuallyHidden>{value}</VisuallyHidden>
    </span>
  );
}
