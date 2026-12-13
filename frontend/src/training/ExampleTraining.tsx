/**
 * The guest demo in the training panel (docs/design/wireframe.md 1.5): "This is what a finished
 * training looks like", the curves of one of the server's example trainings and a link to its
 * results page. The example of the network on the canvas (found by its name, as the step bar
 * finds it), else the newest one; nothing while the server has none.
 */
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Anchor } from '@mantine/core';
import { api, type RunDetail } from '@/api';
import { useExampleRuns } from '@/components/flow/exampleRuns';
import { networkRuns } from '@/components/flow/useFlowStatus';
import { SectionCard } from '@/components/layout';
import { useTranslation } from '@/i18n';
import { RunCurves, useRunModel } from './RunView';

export function ExampleTraining({ networkName }: { networkName: string }) {
  const { t } = useTranslation();
  const examples = useExampleRuns(true);
  const pick =
    examples && examples.length > 0
      ? (networkRuns(examples, { name: networkName, projectId: null })[0] ?? examples[0])
      : null;
  const id = pick?.id ?? null;
  const [run, setRun] = useState<RunDetail | null>(null);

  useEffect(() => {
    if (id === null) {
      return undefined;
    }
    const controller = new AbortController();
    api.exampleRuns
      .get(id, controller.signal)
      .then(setRun)
      .catch(() => undefined); // No example to show: the panel works without it.
    return () => controller.abort();
  }, [id]);

  if (!run || run.id !== id) {
    return null;
  }
  return (
    <SectionCard
      title={t('guest.training.exampleTitle')}
      description={t('guest.training.exampleOf', {
        name: run.name,
        dataset: run.dataset.name,
      })}
      action={
        <Anchor component={Link} to={`/runs/${run.id}`} size="sm">
          {t('guest.training.viewResults')}
        </Anchor>
      }
    >
      <ExampleCurves run={run} />
    </SectionCard>
  );
}

function ExampleCurves({ run }: { run: RunDetail }) {
  // As the tutorial's recorded run: nothing of it can be changed or downloaded here.
  const model = useRunModel(run, { demo: true, onUpdate: () => undefined });
  return <RunCurves model={model} heading={false} />;
}
