/**
 * The demo run of the first-steps tutorial: a real training of the `cnn_mnist` example on
 * MNIST, recorded once (demoRun.json, see its `_comment`) and played back here. Nothing is
 * trained and nothing is sent to the server: the run only exists in the browser.
 */
import type {
  BestEpoch,
  GraphDocument,
  HistoryEntry,
  RunDetail,
  RunState,
  TrainingConfig,
} from '@/api/types';
import { i18n } from '@/i18n';
import recorded from './demoRun.json';

/** The id of the demo run: never one of the server's (those are UUIDs). */
export const DEMO_RUN_ID = 'tutorial-demo';

/** How long the playback takes (the recording took about 40 seconds). */
export const DEMO_DURATION_MS = 12_000;

const STATE = recorded.state as unknown as RunState;
const HISTORY: HistoryEntry[] = STATE.history;
export const DEMO_EPOCHS = HISTORY.length;
/** The share of the playback before the first epoch starts ("preparing"). */
const PREPARING = 0.08;

function bestOf(history: HistoryEntry[]): BestEpoch | null {
  let best: HistoryEntry | null = null;
  for (const entry of history) {
    if (entry.val_loss !== null && (best?.val_loss == null || entry.val_loss < best.val_loss)) {
      best = entry;
    }
  }
  return (
    best && { epoch: best.epoch, val_loss: best.val_loss, val_accuracy: best.val_accuracy ?? null }
  );
}

/**
 * The demo run as the run view shows it, `share` (0 to 1) of the way through the playback.
 * `startedAt`: when the playback started (ms), for the elapsed time while it runs.
 */
export function demoRun(
  share: number,
  { graph, name, startedAt }: { graph: GraphDocument; name: string; startedAt: number }
): RunDetail {
  const progress = Math.min(1, Math.max(0, share));
  const finished = progress >= 1;
  const training = Math.max(0, (progress - PREPARING) / (1 - PREPARING));
  const epochsDone = finished
    ? DEMO_EPOCHS
    : Math.min(DEMO_EPOCHS - 1, Math.floor(training * DEMO_EPOCHS));
  const history = HISTORY.slice(0, epochsDone);
  const last = history.at(-1) ?? null;
  const status = finished ? 'completed' : progress < PREPARING ? 'preparing' : 'running';
  const steps = STATE.steps_per_epoch ?? 100;
  const within = training * DEMO_EPOCHS - epochsDone;
  const best = finished ? STATE.best : bestOf(history);
  const test = finished ? STATE.test : null;
  const startSeconds = startedAt / 1000;
  const message = finished
    ? i18n.t('tutorial.demo.message', { epochs: DEMO_EPOCHS, best: STATE.weights_epoch ?? '' })
    : '';
  const config = { weight_decay: 0, ...recorded.config } as unknown as TrainingConfig;
  return {
    id: DEMO_RUN_ID,
    name,
    status,
    message,
    dataset: { kind: 'builtin', id: 'mnist', name: 'MNIST' },
    config,
    task: 'classification',
    epochs: DEMO_EPOCHS,
    epochs_done: epochsDone,
    metrics: last && {
      train_loss: last.train_loss,
      train_accuracy: last.train_accuracy ?? null,
      val_loss: last.val_loss,
      val_accuracy: last.val_accuracy ?? null,
      val_rmse: null,
      test_loss: test?.loss ?? null,
      test_accuracy: test?.accuracy ?? null,
      test_rmse: null,
    },
    best,
    tuning: null,
    trials_done: 0,
    best_trial: null,
    has_weights: finished,
    stop_requested: false,
    total_params: STATE.total_params,
    created_at: new Date(startedAt).toISOString(),
    finished_at: finished ? new Date(startedAt + recorded.wall_seconds * 1000).toISOString() : null,
    project: null,
    started_by: '',
    family: 'neural',
    usage: {
      // What the recorded training used: shown as it was, counted nowhere.
      cpu_minutes: (recorded.cpu_seconds / 60) * progress,
      limit_cpu_minutes: null,
      estimated_cpu_minutes: null,
      cores: recorded.cores,
      stop_reason: null,
    },
    graph,
    plan: null,
    state: {
      ...STATE,
      status,
      message,
      started_at: startSeconds,
      updated_at: Date.now() / 1000,
      finished_at: finished ? startSeconds + recorded.wall_seconds : null,
      history,
      best,
      test,
      progress:
        status === 'running'
          ? {
              epoch: epochsDone + 1,
              step: Math.round(within * steps),
              steps,
              loss: HISTORY[epochsDone]?.train_loss ?? null,
              samples_per_second: null,
            }
          : null,
      weights: finished,
      weights_epoch: finished ? STATE.weights_epoch : null,
      evaluation: finished ? STATE.evaluation : null,
      log: finished ? STATE.log : STATE.log.slice(0, 1),
    } as RunState,
  };
}
