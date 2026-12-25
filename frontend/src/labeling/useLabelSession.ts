import { useCallback, useEffect, useRef, useState } from 'react';
import {
  api,
  type Label,
  type LabelAction,
  type LabelCounts,
  type LabelItem,
  type LabelItemsQuery,
  type LabelSet,
} from '@/api';

/** Steps of a session that Ctrl+Z / Ctrl+Shift+Z undo and redo (concept 5.6). */
export const UNDO_STEPS = 50;
const PAGE = 100;

export type SaveState = 'saved' | 'saving' | 'failed';

interface Change {
  item: string;
  before: Label | null;
  after: Label | null;
}

export interface LabelSession {
  items: LabelItem[];
  total: number;
  counts: LabelCounts | null;
  index: number;
  current: LabelItem | null;
  loading: boolean;
  error: string | null;
  save: SaveState;
  saveError: string | null;
  /** What the last action did, for the live region. */
  announcement: string;
  canUndo: boolean;
  canRedo: boolean;
  setIndex: (index: number) => void;
  next: () => void;
  previous: () => void;
  /** Set a value for `items` (default: the current item) and go on to the next one. */
  setValue: (value: string, items?: string[]) => void;
  confirm: (items?: string[]) => void;
  skip: () => void;
  clear: (items?: string[]) => void;
  undo: () => void;
  redo: () => void;
  reload: () => void;
}

/** A label as it is after a person set ``value`` (the server answers with the same). */
function confirmedLabel(before: Label | null, value: string): Label {
  const keeps = before !== null && before.value === value && before.source !== 'human';
  return {
    value,
    state: 'confirmed',
    source: keeps ? before.source : 'human',
    confidence: keeps ? before.confidence : null,
    margin: keeps ? before.margin : null,
    run: keeps ? before.run : null,
    origin: keeps ? before.origin : '',
    note: keeps ? before.note : '',
    suggested_value:
      before?.state === 'suggested' && before.value !== value
        ? before.value
        : (before?.suggested_value ?? null),
    has_mask: before?.has_mask ?? false,
    updated_at: new Date().toISOString(),
  };
}

function stateOf(item: LabelItem, label: Label | null): LabelItem['state'] {
  if (label) {
    return label.state;
  }
  return item.state === 'given' ? 'given' : 'open';
}

/**
 * Labeling one item after the other: a list of items (loaded page by page), the current one,
 * labels saved right away (optimistically, with the save state of the toolbar), and undo /
 * redo of the last 50 changes of the session.
 */
export function useLabelSession(
  labelSet: LabelSet | null,
  query: LabelItemsQuery,
  describe: (item: LabelItem, label: Label | null) => string
): LabelSession {
  const [items, setItems] = useState<LabelItem[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<LabelCounts | null>(labelSet?.counts ?? null);
  const [index, setIndexState] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>('saved');
  const [saveError, setSaveError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [history, setHistory] = useState<{ done: Change[]; undone: Change[] }>({
    done: [],
    undone: [],
  });
  const [reloads, setReloads] = useState(0);
  const next = useRef<number | null>(null);
  const fetching = useRef(false);
  const setId = labelSet?.id ?? null;
  const key = JSON.stringify(query);

  useEffect(() => {
    if (setId === null) {
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    api.labeling.sets
      .items(setId, { ...JSON.parse(key), cursor: 0, limit: PAGE }, controller.signal)
      .then((page) => {
        setItems(page.items);
        setTotal(page.total);
        setCounts(page.counts);
        setIndexState(0);
        next.current = page.next_cursor;
      })
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') {
          setError(reason.message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [setId, key, reloads]);

  const loadMore = useCallback(() => {
    if (setId === null || next.current === null || fetching.current) {
      return;
    }
    fetching.current = true;
    api.labeling.sets
      .items(setId, { ...JSON.parse(key), cursor: next.current, limit: PAGE })
      .then((page) => {
        setItems((before) => [...before, ...page.items]);
        next.current = page.next_cursor;
      })
      .catch(() => undefined)
      .finally(() => {
        fetching.current = false;
      });
  }, [setId, key]);

  const setIndex = useCallback(
    (value: number) => {
      const bounded = Math.max(0, Math.min(value, Math.max(0, items.length - 1)));
      setIndexState(bounded);
      if (bounded >= items.length - 10) {
        loadMore();
      }
    },
    [items.length, loadMore]
  );

  const write = useCallback(
    (actions: LabelAction[], changes: Change[], message: string, record = true) => {
      if (setId === null || actions.length === 0) {
        return;
      }
      const after = new Map(changes.map((change) => [change.item, change.after]));
      setItems((list) =>
        list.map((entry) =>
          after.has(entry.item)
            ? {
                ...entry,
                label: after.get(entry.item) ?? null,
                state: stateOf(entry, after.get(entry.item) ?? null),
              }
            : entry
        )
      );
      if (record) {
        setHistory((h) => ({ done: [...h.done, ...changes].slice(-UNDO_STEPS), undone: [] }));
      }
      setAnnouncement(message);
      setSave('saving');
      setSaveError(null);
      api.labeling.sets
        .labels(setId, actions)
        .then((result) => {
          setCounts(result.counts);
          setSave('saved');
        })
        .catch((reason: Error) => {
          // Put the labels back as they were and say why.
          const before = new Map(changes.map((change) => [change.item, change.before]));
          setItems((list) =>
            list.map((entry) =>
              before.has(entry.item)
                ? {
                    ...entry,
                    label: before.get(entry.item) ?? null,
                    state: stateOf(entry, before.get(entry.item) ?? null),
                  }
                : entry
            )
          );
          setSave('failed');
          setSaveError(reason.message);
        });
    },
    [setId]
  );

  const targets = useCallback(
    (wanted?: string[]) => {
      if (wanted) {
        return items.filter((entry) => wanted.includes(entry.item));
      }
      return items[index] ? [items[index]] : [];
    },
    [items, index]
  );

  const advance = useCallback(
    (wanted?: string[]) => {
      if (!wanted) {
        setIndex(index + 1);
      }
    },
    [index, setIndex]
  );

  const setValue = useCallback(
    (value: string, wanted?: string[]) => {
      const chosen = targets(wanted);
      const changes = chosen.map((entry) => ({
        item: entry.item,
        before: entry.label,
        after: confirmedLabel(entry.label, value),
      }));
      const message = chosen.length === 1 ? describe(chosen[0], changes[0].after) : '';
      write(
        chosen.map((entry) => ({ item: entry.item, action: 'set', value })),
        changes,
        message
      );
      advance(wanted);
    },
    [targets, write, advance, describe]
  );

  const confirm = useCallback(
    (wanted?: string[]) => {
      const chosen = targets(wanted).filter(
        // A suggested mask has no value of its own: its classes are in the pixels.
        (entry) =>
          entry.label?.state === 'suggested' && (entry.label.value !== null || entry.label.has_mask)
      );
      const changes = chosen.map((entry) => ({
        item: entry.item,
        before: entry.label,
        after: { ...entry.label!, state: 'confirmed' as const },
      }));
      write(
        chosen.map((entry) => ({ item: entry.item, action: 'confirm' })),
        changes,
        chosen.length === 1 ? describe(chosen[0], changes[0].after) : ''
      );
      advance(wanted);
    },
    [targets, write, advance, describe]
  );

  const skip = useCallback(() => {
    const entry = items[index];
    if (!entry) {
      return;
    }
    const after: Label = {
      ...(entry.label ?? {
        value: null,
        source: 'human',
        confidence: null,
        margin: null,
        run: null,
        origin: '',
        note: '',
        suggested_value: null,
        has_mask: false,
        updated_at: null,
      }),
      state: 'skipped',
    };
    if (entry.label?.state === 'confirmed') {
      after.value = null;
    }
    write(
      [{ item: entry.item, action: 'skip' }],
      [{ item: entry.item, before: entry.label, after }],
      describe(entry, after)
    );
    setIndex(index + 1);
  }, [items, index, write, setIndex, describe]);

  const clear = useCallback(
    (wanted?: string[]) => {
      const chosen = targets(wanted).filter((entry) => entry.label !== null);
      write(
        chosen.map((entry) => ({ item: entry.item, action: 'clear' })),
        chosen.map((entry) => ({ item: entry.item, before: entry.label, after: null })),
        chosen.length === 1 ? describe(chosen[0], null) : ''
      );
    },
    [targets, write, describe]
  );

  const replay = useCallback(
    (change: Change, to: Label | null) => {
      const entry = items.find((candidate) => candidate.item === change.item);
      write(
        [{ item: change.item, action: 'restore', label: to }],
        [{ ...change, after: to }],
        entry ? describe(entry, to) : '',
        false
      );
      const position = items.findIndex((candidate) => candidate.item === change.item);
      if (position >= 0) {
        setIndexState(position);
      }
    },
    [items, write, describe]
  );

  const undo = useCallback(() => {
    const change = history.done.at(-1);
    if (!change) {
      return;
    }
    setHistory((h) => ({ done: h.done.slice(0, -1), undone: [...h.undone, change] }));
    replay(change, change.before);
  }, [history, replay]);

  const redo = useCallback(() => {
    const change = history.undone.at(-1);
    if (!change) {
      return;
    }
    setHistory((h) => ({ done: [...h.done, change], undone: h.undone.slice(0, -1) }));
    replay(change, change.after);
  }, [history, replay]);

  return {
    items,
    total,
    counts,
    index,
    current: items[index] ?? null,
    loading,
    error,
    save,
    saveError,
    announcement,
    canUndo: history.done.length > 0,
    canRedo: history.undone.length > 0,
    setIndex,
    next: () => setIndex(index + 1),
    previous: () => setIndex(index - 1),
    setValue,
    confirm,
    skip,
    clear,
    undo,
    redo,
    reload: () => setReloads((n) => n + 1),
  };
}
