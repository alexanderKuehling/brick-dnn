/**
 * The row of a register (Mantine's Tabs.List, which the theme styles with Tabs.module.css) with
 * the stroke of the active section as one element of its own, so that it glides to the section
 * that becomes active, and the content of the new section fades in (design concept 7.2). It
 * moves by `transform` only: placed with a translation and as wide as its word with a scale.
 * Use it in place of `Tabs.List` in registers (tabs of the default variant, horizontal);
 * without it a register shows the same stroke, only without the movement.
 */
import { useLayoutEffect, useRef } from 'react';
import { Tabs, type TabsListProps } from '@mantine/core';
import classes from './RegisterList.module.css';

export function RegisterList({ children, ...props }: TabsListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const strokeRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const list = listRef.current;
    const stroke = strokeRef.current;
    if (!list || !stroke) {
      return undefined;
    }
    let active: HTMLElement | null = null;
    let frame = 0;

    const place = () => {
      const tab = list.querySelector<HTMLElement>(':scope > [role="tab"][data-active]');
      if (!tab || tab.offsetWidth === 0) {
        stroke.removeAttribute('data-shown');
        return;
      }
      // After the first change of the section the panels fade in when they are shown.
      if (active && active !== tab) {
        list.setAttribute('data-switched', '');
      }
      active = tab;
      stroke.style.transform = `translate(${tab.offsetLeft}px, ${tab.offsetTop}px) scaleX(${tab.offsetWidth})`;
      stroke.setAttribute('data-shown', '');
    };

    // Placed before the first paint without a transition; only later changes glide.
    place();
    frame = requestAnimationFrame(() => stroke.setAttribute('data-ready', ''));

    // A tab's size changes with its text (a count, the language, the font arriving).
    const resize = new ResizeObserver(place);
    const observeTabs = () => {
      resize.disconnect();
      resize.observe(list);
      list.querySelectorAll(':scope > [role="tab"]').forEach((tab) => resize.observe(tab));
    };
    observeTabs();
    const mutations = new MutationObserver((records) => {
      if (records.some((record) => record.type === 'childList')) {
        observeTabs();
      }
      place();
    });
    mutations.observe(list, {
      childList: true,
      attributes: true,
      attributeFilter: ['data-active'],
      subtree: true,
    });

    return () => {
      cancelAnimationFrame(frame);
      resize.disconnect();
      mutations.disconnect();
    };
  }, []);

  return (
    <Tabs.List ref={listRef} {...props} mod={[{ glide: true }, props.mod]}>
      {children}
      <span ref={strokeRef} className={classes.stroke} aria-hidden />
    </Tabs.List>
  );
}
