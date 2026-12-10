/**
 * The steps of the first-steps tutorial, in three sections (Data, Build model, Train), and
 * where each one points: the `data-tour` names of elements of the app. The first visible
 * one of `targets` gets the spotlight and the card next to it (none visible: the card is
 * centred); the visible ones of `also` are highlighted too.
 */

/** Above drawers, modals and menus of the app (Mantine: 200 to 300). */
export const TUTORIAL_Z_INDEX = 1000;

/** The example network the tutorial loads (and whose training it plays back). */
export const TUTORIAL_EXAMPLE = 'cnn_mnist';

export type SectionId = 'data' | 'build' | 'train';

export const SECTIONS: SectionId[] = ['data', 'build', 'train'];

export type StepId =
  | 'welcome'
  | 'data'
  | 'example'
  | 'check'
  | 'code'
  | 'train'
  | 'results'
  | 'usage'
  | 'agents'
  | 'done';

export interface TutorialStep {
  id: StepId;
  section: SectionId;
  targets: string[];
  also?: string[];
  /** The target can be clicked (e.g. "Train"): the spotlight lets clicks through. */
  interactive?: boolean;
}

export const STEPS: TutorialStep[] = [
  { id: 'welcome', section: 'data', targets: [] },
  { id: 'data', section: 'data', targets: ['nav-data', 'nav-data-phone'] },
  { id: 'example', section: 'build', targets: ['canvas'] },
  { id: 'check', section: 'build', targets: ['status'] },
  { id: 'code', section: 'build', targets: ['code', 'export', 'export-icon'], also: ['export'] },
  { id: 'train', section: 'train', targets: ['train', 'train-icon'], interactive: true },
  {
    id: 'results',
    section: 'train',
    targets: ['run-metrics'],
    also: ['run-actions', 'run-curves', 'run-files'],
  },
  { id: 'usage', section: 'train', targets: ['account-menu'] },
  { id: 'agents', section: 'train', targets: ['account-menu'] },
  { id: 'done', section: 'train', targets: [] },
];

export const stepIndex = (id: StepId): number => STEPS.findIndex((step) => step.id === id);

/** The first step of the section after the one of step `index`; null after the last one. */
export function nextSectionStart(index: number): number | null {
  const section = SECTIONS.indexOf(STEPS[index].section);
  const next = SECTIONS[section + 1];
  return next ? STEPS.findIndex((step) => step.section === next) : null;
}

/** Where step `index` is within its section: 1-based number and the section's length. */
export function positionInSection(index: number): { step: number; steps: number } {
  const section = STEPS[index].section;
  const members = STEPS.map((step, i) => [step, i] as const).filter(
    ([step]) => step.section === section
  );
  return { step: members.findIndex(([, i]) => i === index) + 1, steps: members.length };
}

// ---------------------------------------------------------------------------- resuming

/** Where the tutorial was (per account): it goes on there after a reload. */
export interface SavedProgress {
  step: number;
  /** The example network was loaded (the step that asks for it is done). */
  example: boolean;
}

const key = (userId: number) => `brickdnn:tutorial:${userId}`;

export function loadProgress(userId: number): SavedProgress {
  try {
    const saved = JSON.parse(localStorage.getItem(key(userId)) ?? 'null') as SavedProgress | null;
    if (saved && Number.isInteger(saved.step) && saved.step >= 0 && saved.step < STEPS.length) {
      return { step: saved.step, example: Boolean(saved.example) };
    }
  } catch {
    // Unreadable: start from the beginning.
  }
  return { step: 0, example: false };
}

export function saveProgress(userId: number, progress: SavedProgress): void {
  try {
    localStorage.setItem(key(userId), JSON.stringify(progress));
  } catch {
    // Nothing to remember it in: a reload starts from the beginning.
  }
}

export function forgetProgress(userId: number): void {
  try {
    localStorage.removeItem(key(userId));
  } catch {
    // Nothing stored.
  }
}
