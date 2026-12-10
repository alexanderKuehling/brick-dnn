/**
 * What the editor tells the app's header about the network on its canvas: its name and the
 * state of each step of the way (docs/design/wireframe.md, 1.1), and what the header can ask it
 * to do (rename the network, open another one, open the training panel). The editor publishes
 * it while it is on the screen (BuilderPage); the step bar and the network switcher read it.
 * Once the editor is left, the last state stays known, so that the other pages show the same
 * steps without asking the server again.
 */
import { useSyncExternalStore } from 'react';
import type { Example, Project, RunSummary } from '@/api';

/** The network on the canvas, as far as the step "Network" is concerned. */
export type NetworkCheck =
  | { state: 'empty' }
  /** Not checked yet, or the server could not be asked. */
  | { state: 'unknown' }
  | { state: 'valid' }
  | { state: 'invalid'; problems: number };

export interface EditorActions {
  /** Renames the network; null for viewers of a shared network. */
  rename: ((name: string) => void) | null;
  newNetwork: () => void;
  /** Opens the file dialog for a network as JSON. */
  importJson: () => void;
  loadExample: (example: Example) => void;
  /** Opens a saved network (from the list of the switcher). */
  openProject: (project: Project) => void;
  openTraining: () => void;
  closeTraining: () => void;
  /** The guide to the editor (visitors) or the first-steps tutorial (accounts). */
  showGuide: () => void;
}

export interface EditorStatus {
  name: string;
  /** The saved network on the canvas; null when it is not saved. */
  projectId: number | null;
  /** Viewers of a shared network cannot rename or train it. */
  readOnly: boolean;
  check: NetworkCheck;
  /** Saved: no changes since the last save (live editing: all of them confirmed). */
  saved: boolean;
  /**
   * Data is chosen for the network: a built-in dataset or one of the user's own; null while
   * the editor does not know yet (the server's datasets are loading).
   */
  dataChosen: boolean | null;
  /** The training panel is open. */
  trainingOpen: boolean;
  /** The runs the editor follows (null while unknown), and the active one of them. */
  runs: RunSummary[] | null;
  activeRun: RunSummary | null;
  /** Examples to start from (the switcher's list). */
  examples: Example[];
  actions: EditorActions;
}

let current: EditorStatus | null = null;
let last: EditorStatus | null = null;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The editor is on the screen and its network is in this state. */
export function publishEditorStatus(status: EditorStatus): void {
  current = status;
  last = status;
  emit();
}

/** The editor left the screen. */
export function clearEditorStatus(): void {
  if (current !== null) {
    current = null;
    emit();
  }
}

/** For tests: nothing published, nothing remembered. */
export function resetEditorStatus(): void {
  current = null;
  last = null;
  emit();
}

/** The editor's state while it is on the screen, else null. */
export function useEditorStatus(): EditorStatus | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null
  );
}

/** The state the editor published last, also after it was left (null: never opened). */
export function useLastEditorStatus(): EditorStatus | null {
  return useSyncExternalStore(
    subscribe,
    () => last,
    () => null
  );
}
