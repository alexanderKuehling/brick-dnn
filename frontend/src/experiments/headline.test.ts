import { afterEach } from 'vitest';
import { i18n } from '@/i18n';
import { bestRun, headline, HEADLINE_KEYS, headlineKey, headlineLabel } from './headline';

afterEach(async () => {
  await i18n.changeLanguage('en');
});

describe('the headline of a run', () => {
  it('is the most telling metric it has: test before validation before training', () => {
    expect(headlineKey({ val_accuracy: 0.9, test_accuracy: 0.8 })).toBe('test_accuracy');
    expect(headlineKey({ val_loss: 0.4, val_iou: 0.7 })).toBe('val_iou');
    // The IoU without the background says more than the one with it.
    expect(headlineKey({ val_iou: 0.7, val_fg_iou: 0.5 })).toBe('val_fg_iou');
    expect(headlineKey({ val_iou: 0.7, val_fg_iou: null })).toBe('val_iou');
    expect(headlineKey({ train_loss: 0.1, val_accuracy: null })).toBe('train_loss');
    expect(headlineKey({ test_accuracy: Number.NaN })).toBeNull();
    expect(headline({ test_r2: 0.91234 })).toEqual({
      key: 'test_r2',
      value: 0.91234,
      text: '0.912',
      label: 'R² (test)',
    });
  });

  it('names every metric under its figure, in English and German', async () => {
    expect(headlineLabel('test_accuracy')).toBe('Test accuracy');
    expect(headlineLabel('val_iou')).toBe('Mean IoU (validation)');
    await i18n.changeLanguage('de');
    expect(headlineLabel('test_accuracy')).toBe('Testgenauigkeit');
    expect(headlineLabel('test_iou')).toBe('Mittlere IoU (Test)');
    expect(headlineLabel('test_fg_iou')).toBe('IoU ohne Hintergrund (Test)');
    expect(headlineLabel('val_r2')).toBe('R² (Validierung)');
    expect(headlineLabel('val_loss')).toBe('Validierungsverlust');
    for (const key of HEADLINE_KEYS) {
      expect(headlineLabel(key)).not.toMatch(/^experiments\./);
    }
  });

  it('finds the best run: the highest accuracy, the lowest error', () => {
    const runs = [
      { id: 'a', metrics: { val_rmse: 4.2 } },
      { id: 'b', metrics: { val_rmse: 3.1 } },
      { id: 'c', metrics: { test_accuracy: 0.7 } },
      { id: 'd', metrics: { test_accuracy: 0.9 } },
    ];
    expect(bestRun(runs, (run) => run.metrics)?.run.id).toBe('d');
    expect(bestRun(runs.slice(0, 2), (run) => run.metrics)?.headline.label).toBe(
      'RMSE (validation)'
    );
    expect(bestRun(runs.slice(0, 2), (run) => run.metrics)?.run.id).toBe('b');
    expect(bestRun([{ metrics: null }], (run) => run.metrics)).toBeNull();
  });
});
