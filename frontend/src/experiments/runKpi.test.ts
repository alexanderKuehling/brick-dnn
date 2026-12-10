import { detail, regressionDetail, searchDetail } from '@/training/fixtures';
import { runKpi } from './runKpi';

const tested = {
  train_loss: 0.06,
  val_loss: 0.08,
  val_accuracy: 0.977,
  val_rmse: null,
  test_loss: 0.05,
  test_accuracy: 0.986,
  test_rmse: null,
};

describe('the main figure of a run', () => {
  it('is the test accuracy, with how many test samples were right', () => {
    const run = detail({ status: 'completed', metrics: tested });
    const kpi = runKpi({ ...run, state: { ...run.state!, test_size: 3000 } });
    expect(kpi).toEqual({
      value: '98.6%',
      label: 'Test accuracy',
      sentence: '2,958 of 3,000 test samples classified correctly.',
    });
  });

  it('is the validation result without test data, and says so', () => {
    const kpi = runKpi(detail({ status: 'completed' }));
    expect(kpi?.value).toBe('95.0%');
    expect(kpi?.label).toBe('Validation accuracy');
    expect(kpi?.sentence).toBe('On the validation data: this run had no test data.');
  });

  it('says when a stopped run did not get to its test data', () => {
    const run = detail({ status: 'stopped', config: { ...detail().config, test_split: 0.1 } });
    expect(runKpi(run)?.sentence).toMatch(/the test data was not measured/);
  });

  it('marks a result on the training data as optimistic', () => {
    const kpi = runKpi(
      detail({
        status: 'completed',
        metrics: {
          train_loss: 0.1,
          train_accuracy: 0.99,
          val_loss: null,
          val_accuracy: null,
          val_rmse: null,
        },
      })
    );
    expect(kpi?.label).toBe('Training accuracy (optimistic)');
    expect(kpi?.sentence).toMatch(/^On the training data the model learned from/);
  });

  it('is the R² of a regression', () => {
    const run = regressionDetail({ status: 'completed' });
    const kpi = runKpi({
      ...run,
      metrics: { ...run.metrics!, test_r2: 0.87, test_rmse: 1.2, test_loss: 1.44 },
      state: { ...run.state!, test_size: 120 },
    });
    expect(kpi?.label).toBe('R² (test)');
    expect(kpi?.sentence).toBe('Measured once on 120 test samples, after the training.');
  });

  it('names the best trial of a search', () => {
    const run = searchDetail({ status: 'completed' });
    expect(runKpi(run)?.sentence).toMatch(/Trial 3, the best of 4\.$/);
  });

  it('is not there while a run trains or after it failed', () => {
    expect(runKpi(detail())).toBeNull();
    expect(runKpi(detail({ status: 'failed' }))).toBeNull();
  });
});
