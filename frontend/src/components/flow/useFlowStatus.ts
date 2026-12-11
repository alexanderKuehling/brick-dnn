/**
 * The way through the app, Data → Network → Training → Results (docs/design/wireframe.md, 1.1
 * and 3; design concept 5.1), for the open network: where each step stands and where it leads.
 * The step bar in the header and the bottom navigation of phones show it.
 *
 * - Data is done once data is chosen for the network (a built-in dataset, such as the one that
 *   fits it, or one of the user's own); random test data does not count.
 * - Network is done when the network is valid, blocked with the number of its problems.
 * - Training runs (with its epoch) while a training of the user or of the network is active, on
 *   every page; done once the network has a finished training.
 * - Results counts the network's finished trainings, "1 new" after one finished that the user
 *   has not looked at yet.
 *
 * In the editor the state comes from the editor itself (editorStatus.ts); on the other pages
 * from what it published last, or, after a reload there, from the working copy in the browser
 * (the draft), the server's check of it and the list of runs (runsFeed.ts).
 *
 * Visitors without an account see the same steps with the guest demo (wireframe 1.5): Data and
 * Network as for an account (the sample dataset that fits the network counts as chosen),
 * Training done once the server has finished examples, Results the number of examples, leading
 * to the example of the network on the canvas if there is one (exampleRuns.ts).
 */
import { useEffect, useMemo, useState } from 'react';
import { useLocation, type To } from 'react-router-dom';
import { api, type RunSummary, type TrainingStatus } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { loadDraft, type Draft } from '@/builder/draft';
import { semanticKey } from '@/builder/graph';
import { isClassicalRun, isHybridRun } from '@/training/classical';
import { isActive, progressLabel, runShare } from '@/training/format';
import { loadNetworkSource, matchingBuiltin, networkSourceKey } from '@/training/settings';
import { EDITOR_PATH } from '../RedirectToEditor';
import {
  useEditorStatus,
  useLastEditorStatus,
  type EditorStatus,
  type NetworkCheck,
} from './editorStatus';
import { useExampleRuns } from './exampleRuns';
import { offerRuns, resetRunsFeed, useRunsFeed } from './runsFeed';

export type StepKey = 'data' | 'network' | 'training' | 'results';

export const STEP_KEYS: StepKey[] = ['data', 'network', 'training', 'results'];

export type StepState =
  /** Nothing yet (a numeral in a ring). */
  | 'open'
  | 'done'
  /** Training: a training is active (the arc of its progress). */
  | 'running'
  /** Network: problems to fix (a ring with "!"). */
  | 'blocked';

export interface FlowStep {
  key: StepKey;
  /** 1 to 4, shown in the ring while the step is open or current. */
  number: number;
  state: StepState;
  /** Training: the share of the active training that is done (0 to 1), if known. */
  progress?: number | null;
  /** Training: queued, not running yet. */
  queued?: boolean;
  /** Running: the epoch it is in, of the planned ones. */
  epoch?: { done: number; total: number } | null;
  /** Running, without epochs to count (a search, a classical model): how far it is. */
  progressText?: string | null;
  /** Network: the number of problems. */
  problems?: number;
  /** Results: finished trainings of the network, and how many of them are new. */
  count?: number;
  fresh?: number;
  /** Results of a visitor: the count is of the examples of the guest demo. */
  examples?: boolean;
  to: To;
  /** Navigation state of the link (Training opens the panel in the editor). */
  linkState?: unknown;
}

export interface FlowStatus {
  /** On a page of the app, signed in or as a visitor: the step bar is shown. */
  visible: boolean;
  /** A visitor without an account: the steps show the guest demo. */
  guest: boolean;
  /** The step of the page that is open, if it is one of the four. */
  active: StepKey | null;
  steps: FlowStep[];
  /** The open network (null while unknown). */
  network: { name: string; projectId: number | null } | null;
  /** The editor is on the screen (its actions can be used). */
  editor: EditorStatus | null;
}

/** Pages of signing in and up and of connecting an app: no way to show there. */
const WITHOUT_STEPS = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/oauth/',
];

export function activeStep(pathname: string, trainingOpen: boolean): StepKey | null {
  if (pathname === '/data' || pathname.startsWith('/data/')) {
    return 'data';
  }
  if (pathname === EDITOR_PATH) {
    return trainingOpen ? 'training' : 'network';
  }
  if (pathname === '/runs' || pathname.startsWith('/runs/')) {
    return 'results';
  }
  return null;
}

export function showsSteps(pathname: string): boolean {
  return !WITHOUT_STEPS.some((page) => pathname === page || pathname.startsWith(page));
}

// ---------------------------------------------------------------- the network outside the editor

/** Server checks of networks seen outside the editor, by their content (one per page load). */
const checks = new Map<string, NetworkCheck>();
/** The last known check and data choice of each network (by `networkSourceKey`). */
const knownChecks = new Map<string, NetworkCheck>();
const knownData = new Map<string, boolean>();
let trainingStatus: Promise<TrainingStatus | null> | null = null;

function loadTrainingStatus(): Promise<TrainingStatus | null> {
  trainingStatus ??= Promise.resolve()
    .then(() => api.training.status())
    .catch(() => null);
  return trainingStatus;
}

/** For tests. */
export function resetFlowCaches(): void {
  checks.clear();
  knownChecks.clear();
  knownData.clear();
  trainingStatus = null;
  firstExample = null;
}

interface DraftNetwork {
  name: string;
  projectId: number | null;
  check: NetworkCheck;
  dataChosen: boolean;
}

/** The network a visitor's editor opens first (BuilderPage), until they opened it. */
const FIRST_EXAMPLE = 'cnn_mnist';
let firstExample: Promise<Draft | null> | null = null;

function loadFirstExample(): Promise<Draft | null> {
  firstExample ??= Promise.resolve()
    .then(() => api.examples())
    .then((examples) => {
      const found = examples.find((example) => example.id === FIRST_EXAMPLE) ?? examples[0];
      return found ? { doc: found.graph, name: found.name, projectId: null } : null;
    })
    .catch(() => {
      firstExample = null;
      return null;
    });
  return firstExample;
}

/**
 * A visitor who has not opened the editor yet (e.g. came from the website to the results):
 * the example network the editor will open, so that the steps show the demo as it is.
 */
function useFirstExample(enabled: boolean): Draft | null {
  const [example, setExample] = useState<Draft | null>(null);
  useEffect(() => {
    if (!enabled) {
      return undefined;
    }
    let current = true;
    void loadFirstExample().then((found) => current && setExample(found));
    return () => {
      current = false;
    };
  }, [enabled]);
  return enabled ? example : null;
}

/** The network of the working copy, checked by the server once (pages other than the editor). */
function useDraftNetwork(enabled: boolean, page: string, guest: boolean): DraftNetwork | null {
  const saved = useMemo(() => (enabled ? loadDraft() : null), [enabled, page]);
  const fallback = useFirstExample(enabled && guest && saved === null);
  const draft = saved ?? fallback;
  const key = useMemo(() => (draft ? semanticKey(draft.doc) : null), [draft]);
  const [, setChecked] = useState(0);
  const [builtinChosen, setBuiltinChosen] = useState<string | null>(null);

  useEffect(() => {
    if (!draft || key === null || checks.has(key)) {
      return undefined;
    }
    if (draft.doc.nodes.length === 0) {
      checks.set(key, { state: 'empty' });
      setChecked((n) => n + 1);
      return undefined;
    }
    const controller = new AbortController();
    Promise.resolve()
      .then(() => api.analyze(draft.doc, controller.signal))
      .then((analysis) => {
        checks.set(
          key,
          analysis.valid
            ? { state: 'valid' }
            : { state: 'invalid', problems: analysis.errors.length }
        );
        setChecked((n) => n + 1);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [draft, key]);

  // Without a choice of its own, the network gets the built-in dataset that fits it (as the
  // training panel does).
  const stored = useMemo(
    () => (draft ? loadNetworkSource(networkSourceKey(draft.projectId, draft.name)) : null),
    [draft]
  );
  useEffect(() => {
    if (!draft || stored) {
      return undefined;
    }
    let cancelled = false;
    void loadTrainingStatus().then((status) => {
      if (!cancelled && status) {
        setBuiltinChosen(matchingBuiltin(draft.doc, draft.name, status.builtin_datasets));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [draft, stored]);

  if (!draft || key === null) {
    return null;
  }
  return {
    name: draft.name,
    projectId: draft.projectId,
    check: checks.get(key) ?? { state: 'unknown' },
    dataChosen: stored ? stored.tab !== 'random' : builtinChosen !== null,
  };
}

// ---------------------------------------------------------------- new results

const SEEN_KEY = 'brickdnn:results-seen';

interface Seen {
  /** When the step bar first counted results in this browser: older ones are not new. */
  since: string;
  networks: Record<string, string>;
}

function readSeen(): Seen {
  try {
    const seen = JSON.parse(localStorage.getItem(SEEN_KEY) ?? 'null') as Seen | null;
    if (seen && typeof seen.since === 'string' && typeof seen.networks === 'object') {
      return seen;
    }
  } catch {
    // Unreadable: start anew.
  }
  const fresh = { since: new Date().toISOString(), networks: {} };
  writeSeen(fresh);
  return fresh;
}

function writeSeen(seen: Seen): void {
  try {
    // The latest 50 networks are enough.
    const entries = Object.entries(seen.networks).slice(-50);
    localStorage.setItem(
      SEEN_KEY,
      JSON.stringify({ ...seen, networks: Object.fromEntries(entries) })
    );
  } catch {
    // Nowhere to remember it: results count as seen with the page.
  }
}

/** When the user last looked at the results of a network. */
export function resultsSeenAt(network: string): string {
  const seen = readSeen();
  return seen.networks[network] ?? seen.since;
}

export function markResultsSeen(network: string): void {
  const seen = readSeen();
  delete seen.networks[network];
  seen.networks[network] = new Date().toISOString();
  writeSeen(seen);
}

// ---------------------------------------------------------------- the steps

/** The runs that belong to a network: by its id, or (not saved) by its name. */
export function networkRuns(
  runs: RunSummary[],
  network: { name: string; projectId: number | null }
): RunSummary[] {
  return network.projectId !== null
    ? runs.filter((run) => run.project === network.projectId)
    : runs.filter((run) => run.project === null && run.name.trim() === network.name.trim());
}

/** A neural network training epoch by epoch (not a search, a classical or hybrid model). */
function plainEpochs(run: RunSummary): boolean {
  return (
    run.status === 'running' &&
    run.epochs > 1 &&
    !(run.tuning && run.tuning.trials > 0) &&
    !isClassicalRun(run) &&
    !isHybridRun(run)
  );
}

/** The active run the step bar shows: one that trains, else the queued one that starts first. */
function followedRun(
  runs: RunSummary[],
  username: string | null,
  network: { name: string; projectId: number | null } | null
): RunSummary | null {
  const ownOrNetwork = (run: RunSummary) =>
    run.started_by === username ||
    !run.started_by ||
    (network?.projectId != null && run.project === network.projectId);
  const active = runs.filter((run) => isActive(run.status) && ownOrNetwork(run));
  return (
    active.find((run) => run.status !== 'queued') ??
    active.reduceRight<RunSummary | null>(
      (first, run) =>
        first === null || (run.queue?.position ?? Infinity) < (first.queue?.position ?? Infinity)
          ? run
          : first,
      null
    )
  );
}

export function useFlowStatus(): FlowStatus {
  const { user, ready } = useAuth();
  const location = useLocation();
  const editor = useEditorStatus();
  const lastEditor = useLastEditorStatus();
  const guest = ready && !user;
  const visible = (Boolean(user) || guest) && showsSteps(location.pathname);
  const active = visible ? activeStep(location.pathname, Boolean(editor?.trainingOpen)) : null;

  useEffect(() => {
    if (!user) {
      resetRunsFeed();
    }
  }, [user]);

  // Outside the editor: what it published last if that is the working copy still, else the
  // working copy itself.
  const page = location.key;
  const draftNetwork = useDraftNetwork(visible && !editor && !lastEditor, page, guest);
  const outside = editor
    ? null
    : lastEditor
      ? {
          name: lastEditor.name,
          projectId: lastEditor.projectId,
          check: lastEditor.check,
          dataChosen: lastEditor.dataChosen,
        }
      : draftNetwork;
  const network = editor
    ? { name: editor.name, projectId: editor.projectId }
    : outside && { name: outside.name, projectId: outside.projectId };

  const [polling, setPolling] = useState(false);
  const feed = useRunsFeed(visible && !guest && !editor, page, polling);
  const examples = useExampleRuns(visible && guest);
  // Until the editor has its list (it was just opened), the last known one. Visitors have the
  // examples instead.
  const runs = visible ? (guest ? examples : (editor?.runs ?? feed)) : null;
  // The editor's list is the fresher one: the other pages start from it.
  const editorRuns = editor?.runs ?? null;
  useEffect(() => {
    if (editorRuns) {
      offerRuns(editorRuns);
    }
  }, [editorRuns]);
  const username = user?.username ?? null;
  const followed = guest
    ? null
    : editor?.runs != null
      ? editor.activeRun
      : runs && followedRun(runs, username, network);
  useEffect(() => setPolling(Boolean(followed)), [followed]);

  const own = runs && network ? networkRuns(runs, network) : [];
  const finished = own.filter((run) => !isActive(run.status));
  const finishedCount = finished.length;

  // Looking at results (the list, or a run's page) counts as having seen the new ones, also
  // those that finish while it is open.
  const networkKey = network && networkSourceKey(network.projectId, network.name);
  const [seenAt, setSeenAt] = useState<string | null>(null);
  useEffect(() => {
    if (!networkKey || !visible || guest) {
      return;
    }
    if (active === 'results') {
      markResultsSeen(networkKey);
    }
    setSeenAt(resultsSeenAt(networkKey));
  }, [networkKey, active, visible, guest, page, finishedCount]);

  // What the editor does not know yet in its first moments (the check, the data), the steps
  // keep from before for the same network, so that they do not flicker when it opens.
  const current: NetworkCheck = editor?.check ?? outside?.check ?? { state: 'unknown' };
  const currentData = editor ? editor.dataChosen : (outside?.dataChosen ?? null);
  if (networkKey && current.state !== 'unknown') {
    knownChecks.set(networkKey, current);
  }
  if (networkKey && currentData !== null) {
    knownData.set(networkKey, currentData);
  }
  const check: NetworkCheck =
    current.state === 'unknown' && networkKey ? (knownChecks.get(networkKey) ?? current) : current;
  const dataChosen = currentData ?? (networkKey ? knownData.get(networkKey) : null) ?? false;
  const completed = finished.filter((run) => run.status === 'completed');
  const fresh =
    guest || seenAt === null || active === 'results'
      ? 0
      : completed.filter((run) => run.finished_at !== null && run.finished_at > seenAt).length;
  const latest = completed[0] ?? finished[0] ?? null;
  // A visitor's results are the examples (all finished): all of them count, and the one of the
  // network on the canvas is where the step leads.
  const exampleCount = guest ? (runs?.length ?? 0) : 0;

  const steps: FlowStep[] = [
    { key: 'data', number: 1, state: dataChosen ? 'done' : 'open', to: '/data' },
    {
      key: 'network',
      number: 2,
      state: check.state === 'valid' ? 'done' : check.state === 'invalid' ? 'blocked' : 'open',
      problems: check.state === 'invalid' ? check.problems : undefined,
      to: EDITOR_PATH,
    },
    {
      key: 'training',
      number: 3,
      state: followed ? 'running' : completed.length > 0 || exampleCount > 0 ? 'done' : 'open',
      queued: followed?.status === 'queued',
      progress: followed && runShare(followed),
      // The epoch it is in, as the training panel counts it; other kinds of training (a
      // search, a classical model) say how far they are in their own words.
      epoch:
        followed && plainEpochs(followed)
          ? { done: Math.min(followed.epochs_done + 1, followed.epochs), total: followed.epochs }
          : null,
      progressText: followed && !plainEpochs(followed) ? progressLabel(followed) : null,
      to: EDITOR_PATH,
      linkState: { openTraining: true },
    },
    {
      key: 'results',
      number: 4,
      state: 'open',
      count: guest ? exampleCount : finished.length,
      fresh,
      examples: guest || undefined,
      to: latest
        ? `/runs/${latest.id}`
        : network?.projectId != null
          ? `/runs?project=${network.projectId}`
          : '/runs',
    },
  ];

  return { visible, guest, active, steps, network, editor };
}
