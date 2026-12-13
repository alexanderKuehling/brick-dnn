import { useEffect, useState } from 'react';
import { IconSparkles } from '@tabler/icons-react';
import { api, type LabelSet, type RunSummary } from '@/api';
import type { PageAction } from '@/components/layout';
import { i18n } from '@/i18n';

/**
 * “Suggest open data” on the results page of a training (concept 5.1, L5): the user's label
 * set whose data the run learned from, if it still has open items. The action opens it with
 * the suggestion dialog and this run chosen.
 */
export function useSuggestTarget(
  run: Pick<RunSummary, 'id' | 'status' | 'has_weights'> | null,
  enabled: boolean
): PageAction | null {
  const [target, setTarget] = useState<LabelSet | null>(null);
  const id = run?.id ?? null;
  const ready = enabled && run !== null && run.status === 'completed' && run.has_weights;
  useEffect(() => {
    setTarget(null);
    if (!ready || id === null) {
      return undefined;
    }
    const controller = new AbortController();
    // Pages tested without the labeling API (or servers without it) simply show no action.
    Promise.resolve()
      .then(() => api.labeling.sets.list({ run: id }, controller.signal))
      .then((sets) =>
        setTarget(sets.find((set) => set.counts.open + set.counts.suggested > 0) ?? null)
      )
      .catch(() => undefined);
    return () => controller.abort();
  }, [id, ready]);
  if (!target || id === null) {
    return null;
  }
  const query = `suggest=1&run=${encodeURIComponent(id)}`;
  return {
    label: i18n.t('labeling.suggest.fromResults'),
    icon: <IconSparkles size={16} />,
    to:
      target.kind === 'table' && target.prep !== null
        ? `/data/${target.prep}?label=open&${query}`
        : `/data/labels/${target.id}?${query}`,
  };
}
