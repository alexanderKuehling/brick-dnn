/**
 * The training panel of the first-steps tutorial: the built-in dataset is picked, "Train
 * (demo)" plays back a recorded run (demoRun.ts) in the real run view. Clearly labelled as a
 * demo; it never calls the training API.
 */
import { IconFlask, IconPlayerPlay } from '@tabler/icons-react';
import { Alert, Badge, Button, Group, Radio, ScrollArea, Stack, Text, Title } from '@mantine/core';
import type { GraphDocument, RunDetail } from '@/api/types';
import { StatusGlyph } from '@/components/status';
import { useTranslation } from '@/i18n';
import { RunView } from '@/training/RunView';
import recorded from './demoRun.json';
import classes from './FirstSteps.module.css';

export type DemoDataset = 'random' | 'mnist';

const noop = () => undefined;

export function DemoTraining({
  dataset,
  onPick,
  onStart,
  run,
  doc,
  bottomSpace,
  titleId,
}: {
  dataset: DemoDataset | null;
  onPick: (dataset: DemoDataset) => void;
  onStart: () => void;
  /** The played-back run; null before "Train (demo)". */
  run: RunDetail | null;
  doc: GraphDocument;
  /** Room for the tutorial's card below the content (phones). */
  bottomSpace: number;
  titleId: string;
}) {
  const { t } = useTranslation();
  return (
    <section className={classes.panel} aria-labelledby={titleId} data-testid="demo-training">
      <ScrollArea h="100%" type="auto" offsetScrollbars>
        <Stack gap="md" p="md" pb={bottomSpace + 16}>
          <Group justify="space-between" gap="xs" wrap="wrap">
            <Title order={3} id={titleId} size="h4">
              {t('tutorial.demo.title')}
            </Title>
            <Badge leftSection={<IconFlask size={12} />}>{t('tutorial.demo.badge')}</Badge>
          </Group>
          <Alert icon={<StatusGlyph kind="warning" />} color="orange" variant="light">
            <Text size="sm">{t('tutorial.demo.note')}</Text>
          </Alert>
          {run ? (
            // Shown, not used: nothing in it reaches the server.
            <div inert>
              <RunView
                run={run}
                doc={doc}
                demo
                onBack={noop}
                onNewTraining={noop}
                onUpdate={noop}
                onDeleted={noop}
                onLoadNetwork={noop}
              />
            </div>
          ) : (
            <>
              <Radio.Group
                label={t('tutorial.demo.dataset')}
                value={dataset ?? ''}
                onChange={(value) => onPick(value as DemoDataset)}
                data-tour="demo-dataset"
              >
                <Stack gap="xs" mt="xs">
                  {/* As in the training panel: random test data last. */}
                  <Radio value="mnist" label={t('tutorial.demo.mnist')} />
                  <Radio
                    value="upload"
                    disabled
                    label={t('tutorial.demo.upload')}
                    description={t('tutorial.demo.uploadHint')}
                  />
                  <Radio value="random" label={t('tutorial.demo.random')} />
                </Stack>
              </Radio.Group>
              <Text size="sm" c="dimmed">
                {t('tutorial.demo.settings', {
                  epochs: recorded.state.history.length,
                  batch: recorded.config.batch_size,
                })}
              </Text>
              <Group>
                <Button
                  leftSection={<IconPlayerPlay size={16} />}
                  disabled={dataset !== 'mnist'}
                  onClick={onStart}
                  data-tour="demo-start"
                >
                  {t('tutorial.demo.start')}
                </Button>
              </Group>
            </>
          )}
        </Stack>
      </ScrollArea>
    </section>
  );
}
