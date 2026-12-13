/** Die deutschen Texte: dieselben Schlüssel wie `../en` (Sie-Form, übliche ML-Fachbegriffe). */
import type { en } from '../en';
import type { Messages } from '../types';
import { a11y } from './a11y';
import { auth, legal } from './auth';
import { brand } from './brand';
import { builder } from './builder';
import { common } from './common';
import { data } from './data';
import { experiments } from './experiments';
import { guest } from './guest';
import { huggingface } from './huggingface';
import { labeling } from './labeling';
import { nav } from './nav';
import { plans } from './plans';
import { projects } from './projects';
import { settings } from './settings';
import { training } from './training';
import { tutorial } from './tutorial';
import { ui } from './ui';

export const de: Messages<typeof en> = {
  common,
  nav,
  auth,
  legal,
  builder,
  training,
  projects,
  ui,
  data,
  experiments,
  guest,
  huggingface,
  labeling,
  a11y,
  brand,
  plans,
  tutorial,
  settings,
};
