/**
 * "Train", the main action of the builder: in the toolbar from tablets on, in a bar under the
 * canvas on phones. It says whether the network can be trained and what comes next: why not
 * yet (no layers, problems to fix), that the data is chosen next, or how far the running
 * training is (it opens that run then).
 */
import { IconAdjustmentsHorizontal, IconPlayerPlay, IconPlus } from '@tabler/icons-react';
import { ActionIcon, Button, Tooltip } from '@mantine/core';
import type { Analysis, RunSummary } from '@/api/types';
import { StatusGlyph } from '@/components/status';
import { currentLocale, useTranslation } from '@/i18n';
import { progressLabel, queueText, runShare } from '@/training/format';
import classes from './TrainButton.module.css';

export type TrainState =
  /** A training of the user or of the open network is queued or running. */
  | { kind: 'running'; run: RunSummary }
  /** Nothing on the canvas. */
  | { kind: 'empty' }
  /** The network has problems: training is possible once they are fixed. */
  | { kind: 'problems'; count: number }
  /** The network checks out, but the training data is still to be chosen (demo data). */
  | { kind: 'chooseData' }
  /** Ready, or not known yet (being checked, server unreachable): the panel tells more. */
  | { kind: 'ready' };

export interface TrainStateInput {
  run: RunSummary | null;
  empty: boolean;
  analysis: Analysis | null;
  /** The training data is chosen (not the demo data). */
  dataChosen: boolean;
}

export function trainState({ run, empty, analysis, dataChosen }: TrainStateInput): TrainState {
  // A running training is shown (and opened) whatever happened to the network since.
  if (run) {
    return { kind: 'running', run };
  }
  if (empty) {
    return { kind: 'empty' };
  }
  if (analysis && !analysis.valid) {
    return { kind: 'problems', count: Math.max(1, analysis.errors.length) };
  }
  if (analysis?.valid && !dataChosen) {
    return { kind: 'chooseData' };
  }
  return { kind: 'ready' };
}

/** The label, the line below it and the tooltip of the button for a state. */
function useTrainTexts(state: TrainState) {
  const { t } = useTranslation();
  switch (state.kind) {
    case 'running': {
      const { run } = state;
      if (run.status === 'queued') {
        return {
          label: progressLabel(run),
          detail: null,
          tooltip: `“${run.name}”: ${queueText(run.queue)}`,
        };
      }
      const share = runShare(run);
      const percent =
        share === null
          ? null
          : share.toLocaleString(currentLocale(), { style: 'percent', maximumFractionDigits: 0 });
      return {
        label: percent
          ? t('builder.toolbar.trainingPercent', { percent })
          : t('builder.toolbar.trainingBusy'),
        detail: progressLabel(run),
        tooltip: t('builder.toolbar.trainingRun', { name: run.name, progress: progressLabel(run) }),
      };
    }
    case 'empty':
      return {
        label: t('builder.toolbar.train'),
        detail: t('builder.toolbar.trainNeedsLayers'),
        tooltip: null,
      };
    case 'problems':
      return {
        label: t('builder.toolbar.train'),
        detail: t('builder.toolbar.trainNeedsFixes', { count: state.count }),
        tooltip: null,
      };
    case 'chooseData':
      return {
        label: t('builder.toolbar.train'),
        detail: t('builder.toolbar.trainChooseData'),
        tooltip: t('builder.toolbar.trainChooseDataTooltip'),
      };
    default:
      return { label: t('builder.toolbar.train'), detail: null, tooltip: null };
  }
}

interface TrainButtonProps {
  state: TrainState;
  onClick: () => void;
  /** The bar on phones: as wide as the screen. */
  fullWidth?: boolean;
  /** Where the guides point (`data-tour`). */
  tour: string;
}

export function TrainButton({ state, onClick, fullWidth = false, tour }: TrainButtonProps) {
  const { t } = useTranslation();
  const { label, detail, tooltip } = useTrainTexts(state);
  // No layers or problems: not yet. The reason is on the button itself (tooltips are not
  // shown for disabled buttons, nor on phones).
  const blocked = state.kind === 'empty' || state.kind === 'problems';
  const button = (
    <Button
      variant="filled"
      onClick={onClick}
      disabled={blocked}
      fullWidth={fullWidth}
      size={fullWidth ? 'md' : 'sm'}
      leftSection={
        state.kind === 'running' ? (
          // The sign of the run in the button's colour: its progress as an arc (turning while
          // it starts or fits), or the clock while it waits in the queue.
          <StatusGlyph
            kind={state.run.status === 'queued' ? 'waiting' : 'running'}
            progress={runShare(state.run)}
            size={18}
            inverse
          />
        ) : (
          <IconPlayerPlay size={18} />
        )
      }
      className={classes.button}
      data-two-lines={detail ? true : undefined}
      data-tour={tour}
    >
      {/* One text with a space between the lines: the button's name reads as a sentence. */}
      <span className={classes.label}>
        <span className={classes.main}>{label}</span>
        {detail && (
          <>
            {' '}
            <span className={classes.detail}>{detail}</span>
          </>
        )}
      </span>
    </Button>
  );
  const help = tooltip ?? (blocked ? null : t('builder.toolbar.trainTooltip'));
  // Always wrapped (only switched off), so the button stays the same element as its state
  // changes and keeps the focus.
  return (
    <Tooltip label={help} disabled={!help || fullWidth} multiline maw={280}>
      {button}
    </Tooltip>
  );
}

interface PhoneActionBarProps {
  state: TrainState;
  onTrain: () => void;
  /** Opens the sheet of layers. */
  onAddLayer: () => void;
  /** Opens the sheet of the selected layer's properties. */
  onShowProperties: () => void;
  /** Whether the sheets are open (for screen readers). */
  layersOpen: boolean;
  propertiesOpen: boolean;
  /** View only: no layers to add, nothing to train; the properties are the only action. */
  readOnly?: boolean;
}

/**
 * Phones (docs/design/wireframe.md 2.3, design concept 6.6): the editor's actions in a bar under
 * the canvas, where the thumb reaches them: "Add a layer" and "Properties" as icon buttons, each
 * opening its sheet, and "Train" filling the rest.
 */
export function PhoneActionBar({
  state,
  onTrain,
  onAddLayer,
  onShowProperties,
  layersOpen,
  propertiesOpen,
  readOnly = false,
}: PhoneActionBarProps) {
  const { t } = useTranslation();
  if (readOnly) {
    return (
      <div className={classes.bar}>
        <Button
          variant="default"
          fullWidth
          size="md"
          leftSection={<IconAdjustmentsHorizontal size={18} />}
          onClick={onShowProperties}
          aria-expanded={propertiesOpen}
        >
          {t('builder.page.properties')}
        </Button>
      </div>
    );
  }
  return (
    <div className={classes.bar}>
      <Tooltip label={t('builder.toolbar.addLayer')}>
        <ActionIcon
          variant="default"
          size="input-md"
          onClick={onAddLayer}
          aria-label={t('builder.toolbar.addLayer')}
          aria-expanded={layersOpen}
          data-tour="palette-phone"
        >
          <IconPlus size={20} />
        </ActionIcon>
      </Tooltip>
      <Tooltip label={t('builder.toolbar.showProperties')}>
        <ActionIcon
          variant="default"
          size="input-md"
          onClick={onShowProperties}
          aria-label={t('builder.toolbar.showProperties')}
          aria-expanded={propertiesOpen}
        >
          <IconAdjustmentsHorizontal size={20} />
        </ActionIcon>
      </Tooltip>
      <div className={classes.barTrain}>
        <TrainButton state={state} onClick={onTrain} fullWidth tour="train-icon" />
      </div>
    </div>
  );
}
