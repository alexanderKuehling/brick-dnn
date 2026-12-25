import { useCallback, useEffect, useState, type RefObject } from 'react';

const STORAGE_KEY = 'brickdnn:label-shortcuts';

export interface LabelShortcutHandlers {
  /** A number key: the class at this position (0 … 9; the key 0 is the tenth). */
  onClass?: (position: number) => void;
  onAccept?: () => void;
  onNext?: () => void;
  onPrevious?: () => void;
  onSkip?: () => void;
  onClear?: () => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onToggleView?: () => void;
  onSearch?: () => void;
  onHelp?: () => void;
}

/** Whether the single-key shortcuts are on (WCAG 2.1.4: they can be switched off). */
export function useShortcutSetting(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== 'off';
    } catch {
      return true;
    }
  });
  const change = useCallback((value: boolean) => {
    setOn(value);
    try {
      localStorage.setItem(STORAGE_KEY, value ? 'on' : 'off');
    } catch {
      // Private mode: the setting holds for this page only.
    }
  }, []);
  return [on, change];
}

function typing(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  const tag = target.tagName;
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable ||
    target.closest('[data-label-keys="off"]') !== null
  );
}

/**
 * The keyboard of labeling (concept 5.6). The keys only work while the focus is in the work
 * area (``area``) and not in a field; single keys can be switched off (``singleKeys``), the
 * combinations with Ctrl stay.
 */
export function useLabelShortcuts(
  area: RefObject<HTMLElement | null>,
  handlers: LabelShortcutHandlers,
  singleKeys: boolean
): void {
  useEffect(() => {
    const element = area.current;
    if (!element) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typing(event.target) || event.altKey || event.metaKey) {
        return;
      }
      const key = event.key;
      if (event.ctrlKey) {
        if (key.toLowerCase() === 'z' && (event.shiftKey ? handlers.onRedo : handlers.onUndo)) {
          event.preventDefault();
          (event.shiftKey ? handlers.onRedo : handlers.onUndo)!();
        } else if (key.toLowerCase() === 'y' && handlers.onRedo) {
          event.preventDefault();
          handlers.onRedo();
        }
        return;
      }
      // Arrow keys in a radio group (the class chips) move between its options.
      const inGroup =
        event.target instanceof HTMLElement &&
        event.target.closest('[role="radiogroup"], [role="listbox"], [role="grid"]') !== null;
      if (inGroup && key.startsWith('Arrow')) {
        return;
      }
      const onButton =
        event.target instanceof HTMLElement &&
        event.target.closest('button, [role="radio"], [role="checkbox"], a') !== null;
      // The mask editor has letters of its own: K is a tool there, not the previous item.
      const letters =
        singleKeys &&
        !(event.target instanceof HTMLElement && event.target.closest('[data-label-keys="tools"]'));
      let handler: (() => void) | undefined;
      if (/^[0-9]$/.test(key) && singleKeys && handlers.onClass) {
        const position = key === '0' ? 9 : Number(key) - 1;
        handler = () => handlers.onClass!(position);
      } else if ((key === 'Enter' || key === ' ') && !onButton) {
        handler = handlers.onAccept;
      } else if (key === 'ArrowRight' || (letters && key.toLowerCase() === 'j')) {
        handler = handlers.onNext;
      } else if (key === 'ArrowLeft' || (letters && key.toLowerCase() === 'k')) {
        handler = handlers.onPrevious;
      } else if (singleKeys && key.toLowerCase() === 's' && !event.shiftKey) {
        handler = handlers.onSkip;
      } else if (key === 'Delete' || key === 'Backspace') {
        handler = handlers.onClear;
      } else if (singleKeys && key.toLowerCase() === 'g') {
        handler = handlers.onToggleView;
      } else if (singleKeys && key === '/') {
        handler = handlers.onSearch;
      } else if (singleKeys && key === '?') {
        handler = handlers.onHelp;
      }
      if (handler) {
        event.preventDefault();
        handler();
      }
    };
    element.addEventListener('keydown', onKeyDown);
    return () => element.removeEventListener('keydown', onKeyDown);
  }, [area, handlers, singleKeys]);
}
