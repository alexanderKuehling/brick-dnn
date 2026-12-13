/** Label sets for the tests of labeling. */
import type { LabelSet } from '@/api';

export const COUNTS = { total: 3, open: 2, suggested: 1, confirmed: 0, skipped: 0, given: 0 };

export const IMAGE_SET: LabelSet = {
  id: 5,
  name: 'Parts',
  kind: 'images',
  prep: null,
  prep_name: null,
  key_column: '',
  target: '',
  task: 'classification',
  classes: [
    { id: 0, name: 'good', color: '#2f9e44', key: '1' },
    { id: 1, name: 'scratch', color: '#e8590c', key: '2' },
    { id: 2, name: 'dent', color: '#1c7ed6', key: '3' },
  ],
  guidelines: '',
  n_items: 3,
  size_bytes: 3000,
  version: 1,
  datasets: [],
  created_at: null,
  updated_at: null,
  last_used_at: null,
  counts: COUNTS,
  class_counts: {},
  suggested_class_counts: { scratch: 1 },
};
