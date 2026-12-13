import { render, screen, userEvent, within } from '@test-utils';
import { vi } from 'vitest';
import type { Readiness } from '@/api/types';
import { i18n } from '@/i18n';
import { READINESS, SANITY_ISSUES } from '../fixtures';
import { PrepAccessContext } from '../prepAccess';
import { ReadinessPanel, type ReadinessPanelProps } from './ReadinessPanel';
import classes from './ReadinessPanel.module.css';

function setup(
  readiness: Readiness = READINESS,
  exporting = false,
  extra: Partial<ReadinessPanelProps> = {}
) {
  const onAddStep = vi.fn();
  const onExport = vi.fn();
  const view = render(
    <ReadinessPanel
      readiness={readiness}
      onAddStep={onAddStep}
      onExport={onExport}
      exporting={exporting}
      {...extra}
    />
  );
  return { onAddStep, onExport, view };
}

const READY: Readiness = {
  ...READINESS,
  ready: true,
  issues: READINESS.issues.filter((issue) => issue.severity === 'warning'),
};

describe('ReadinessPanel', () => {
  it('summarises the data and lists the problems', () => {
    setup();
    expect(screen.getByText('Not ready for training yet')).toBeInTheDocument();
    expect(screen.getByText(/4 problems must be fixed first/)).toBeInTheDocument();
    expect(screen.getByTitle('churn')).toBeInTheDocument();
    expect(screen.getByText('Classification')).toBeInTheDocument();
    expect(screen.getByText('840 / 180 / 180')).toBeInTheDocument();
    expect(screen.getByText('0: no')).toBeInTheDocument();
    expect(screen.getByText('1: yes')).toBeInTheDocument();

    const errors = screen.getByRole('heading', { name: 'Must be fixed' }).parentElement!;
    expect(within(errors).getAllByRole('listitem')).toHaveLength(4);
    const warnings = screen.getByRole('heading', { name: 'Worth a look' }).parentElement!;
    expect(within(warnings).getByText('The classes are imbalanced (2.7 : 1).')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create training dataset/ })).toBeDisabled();
  });

  it('applies the split settings of a fix with its step', async () => {
    const onChangeSplit = vi.fn();
    const twins: Readiness = {
      ...READY,
      issues: [
        {
          code: 'near_twins',
          severity: 'warning',
          column: null,
          columns: [],
          message: '820 rows (68 %) have a near twin.',
          fix: {
            type: 'find_groups',
            params: { features: 'auto', columns: [], threshold: null, name: 'group' },
            label: 'Find near-duplicate groups and split by them',
            settings: { split: { group_by: 'group' } },
          },
        },
      ],
    };
    const { onAddStep } = setup(twins, false, { onChangeSplit });
    await userEvent.click(
      screen.getByRole('button', { name: 'Find near-duplicate groups and split by them' })
    );
    expect(onAddStep).toHaveBeenCalledWith({
      type: 'find_groups',
      params: { features: 'auto', columns: [], threshold: null, name: 'group' },
    });
    expect(onChangeSplit).toHaveBeenCalledWith({ group_by: 'group' });
  });

  it('adds the fix of one problem as a step', async () => {
    const { onAddStep } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Impute 2 columns (median)' }));
    expect(onAddStep).toHaveBeenCalledTimes(1);
    expect(onAddStep).toHaveBeenCalledWith({
      type: 'impute',
      params: { columns: ['age', 'income'], strategy: 'median' },
    });
    // Not twice while the preview is updating.
    expect(screen.getAllByRole('button', { name: 'Step added' })[0]).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fix all (3)' })).toBeInTheDocument();
  });

  it('offers to label rows without a target value instead of dropping them', async () => {
    const onLabelRows = vi.fn();
    const readiness: Readiness = {
      ...READINESS,
      issues: [
        {
          code: 'target_missing',
          severity: 'error',
          column: 'churn',
          columns: ['churn'],
          message: '10 rows have no target value (churn).',
          fix: {
            type: 'drop_missing',
            params: { columns: ['churn'], how: 'any' },
            label: 'Drop 10 rows without a target',
          },
        },
      ],
    };
    setup(readiness, false, { onLabelRows });
    expect(screen.getByRole('button', { name: 'Drop 10 rows without a target' })).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: 'Label rows' }));
    expect(onLabelRows).toHaveBeenCalledTimes(1);
  });

  it('fixes all errors at once, in order, and resets after a new check', async () => {
    const { onAddStep, view } = setup();
    await userEvent.click(screen.getByRole('button', { name: 'Fix all (4)' }));
    expect(onAddStep.mock.calls.map(([step]) => step.type)).toEqual([
      'impute',
      'encode',
      'drop_columns',
      'datetime_features',
    ]);
    expect(screen.queryByRole('button', { name: /Fix all/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Step added' })).toHaveLength(4);

    view.rerender(
      <ReadinessPanel
        readiness={{ ...READINESS }}
        onAddStep={onAddStep}
        onExport={() => {}}
        exporting={false}
      />
    );
    expect(screen.getByRole('button', { name: 'Fix all (4)' })).toBeInTheDocument();
  });

  it('exports ready data', async () => {
    const { onExport } = setup(READY);
    expect(screen.getByText('Ready for training')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Fix all/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /Create training dataset/ }));
    expect(onExport).toHaveBeenCalled();
  });

  it('leads on to training ready data: the builder opens with it', async () => {
    const onTrain = vi.fn();
    setup(READY, false, { onTrain });
    expect(screen.getByText(/Next: train a model on it\. The editor opens/)).toBeInTheDocument();
    const train = screen.getByRole('button', { name: 'Train with this data' });
    // The toolbar's "Train with this data" is the page's main button; this one is secondary.
    expect(train).toHaveAttribute('data-variant', 'default');
    expect(screen.getByRole('button', { name: /Create training dataset/ })).toHaveAttribute(
      'data-variant',
      'default'
    );
    await userEvent.click(train);
    expect(onTrain).toHaveBeenCalled();
  });

  it('trains only ready data', () => {
    setup(READINESS, false, { onTrain: vi.fn() });
    expect(screen.getByRole('button', { name: 'Train with this data' })).toBeDisabled();
    expect(screen.queryByText(/Next: train a model/)).not.toBeInTheDocument();
  });

  it('trains with a dataset made before, without making it again', async () => {
    const onTrainDataset = vi.fn();
    const datasets = [4, 3, 2, 1].map((id) => ({
      id,
      name: `Churn v${id}`,
      created_at: `2026-11-0${id}T10:00:00Z`,
    }));
    // Also while the current steps are not ready: those datasets were.
    setup(READINESS, false, { onTrain: vi.fn(), datasets, onTrainDataset });
    const list = screen.getByRole('heading', {
      name: 'Training datasets made from it',
    }).parentElement!;
    // The newest three; the training panel lists the others.
    expect(within(list).getAllByRole('listitem')).toHaveLength(3);
    expect(
      within(list).getByText('+1 more in the training panel under “Your data”.')
    ).toBeVisible();
    await userEvent.click(
      within(list).getByRole('button', { name: /^Train with this dataset: “Churn v3”/ })
    );
    expect(onTrainDataset).toHaveBeenCalledWith(datasets[1]);
  });

  it('offers viewers of a shared preparation no training', () => {
    render(
      <PrepAccessContext.Provider value={{ readOnly: true, sharedBy: 'grace' }}>
        <ReadinessPanel
          readiness={READY}
          onAddStep={vi.fn()}
          onExport={vi.fn()}
          exporting={false}
          onTrain={vi.fn()}
          datasets={[{ id: 1, name: 'Churn', created_at: '2026-11-01T10:00:00Z' }]}
          onTrainDataset={vi.fn()}
        />
      </PrepAccessContext.Provider>
    );
    expect(screen.queryByRole('button', { name: /Train/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Next: train a model/)).not.toBeInTheDocument();
  });

  it('shows the export in progress', () => {
    setup(READY, true);
    expect(screen.getByRole('button', { name: /Create training dataset/ })).toHaveAttribute(
      'data-loading'
    );
  });

  it('lists a failed step, which has no fix and no column', () => {
    setup({
      ...READY,
      ready: false,
      issues: [
        {
          code: 'step_failed',
          severity: 'error',
          column: null,
          columns: [],
          message: "Step 2 (Clip values) failed: 'city' is a categorical column.",
          fix: null,
        },
        ...READY.issues,
      ],
    });
    expect(screen.getByText(/^1 problem must be fixed first\.$/)).toBeInTheDocument();
    const errors = screen.getByRole('heading', { name: 'Must be fixed' }).parentElement!;
    const item = within(errors).getByRole('listitem');
    expect(item).toHaveTextContent("Error: Step 2 (Clip values) failed: 'city' is a categorical");
    expect(within(item).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Fix all/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create training dataset/ })).toBeDisabled();
  });

  it('blocks the export while a step failed, even if an older check says ready', () => {
    setup(READY, false, { exportBlocked: 'Step 2 “Clip values” failed.' });
    expect(screen.queryByText('Ready for training')).not.toBeInTheDocument();
    expect(screen.getByText('Not ready for training yet')).toBeInTheDocument();
    expect(screen.getByText('Step 2 “Clip values” failed.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create training dataset/ })).toBeDisabled();
    expect(screen.getByText(/Available once it is fixed/)).toBeInTheDocument();
  });

  it('waits with fixes while a new preview is loading', () => {
    const { onAddStep } = setup(READINESS, false, { fixesDisabled: true });
    expect(screen.getByRole('button', { name: 'Impute 2 columns (median)' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Fix all (4)' })).toBeDisabled();
    expect(onAddStep).not.toHaveBeenCalled();
  });

  it('lets long fix labels wrap on narrow screens', () => {
    setup();
    const button = screen.getByRole('button', { name: 'Split signup into year, month, weekday' });
    expect(classes.fix).toBeTruthy();
    expect(button).toHaveClass(classes.fix);
    expect(button.querySelector('.mantine-Button-label')).toHaveClass(classes.fixLabel);
  });

  it('names the notes below with the article and plural form of the language', async () => {
    const warning = SANITY_ISSUES.find((issue) => issue.severity === 'warning')!;
    const suggestion = SANITY_ISSUES.find((issue) => issue.severity === 'info')!;
    const note = (issues: Readiness['issues']) => {
      const { view } = setup({ ...READY, issues });
      const text = screen.getByRole('alert').textContent;
      view.unmount();
      return text;
    };
    expect(note([suggestion])).toContain('Have a look at the suggestion below.');
    expect(note([warning, suggestion, suggestion])).toContain(
      'Have a look at the warning and the 2 suggestions below.'
    );

    await i18n.changeLanguage('de');
    expect(note([suggestion])).toContain('Sehen Sie sich den Vorschlag unten an.');
    expect(note([suggestion, suggestion, suggestion])).toContain(
      'Sehen Sie sich die 3 Vorschläge unten an.'
    );
    expect(note([warning])).toContain('Sehen Sie sich die Warnung unten an.');
    expect(note([warning, warning, suggestion])).toContain(
      'Sehen Sie sich die 2 Warnungen und den Vorschlag unten an.'
    );
    expect(note([])).not.toContain('Sehen Sie sich');
  });

  it('lists warnings and suggestions of the sanity checks with their kind and columns', () => {
    setup({ ...READY, issues: [...READY.issues, ...SANITY_ISSUES] });
    expect(
      screen.getByText('Have a look at the 3 warnings and the 4 suggestions below.')
    ).toBeInTheDocument();
    const warnings = screen.getByRole('heading', { name: 'Worth a look' }).parentElement!;
    const leak = within(warnings).getAllByRole('listitem')[1];
    expect(leak).toHaveTextContent(/^Warning: Possible target leakage/);
    expect(within(leak).getByText('Target leakage')).toBeInTheDocument();
    expect(within(leak).getByText('churn_label')).toBeInTheDocument();
    expect(within(leak).getByRole('button', { name: 'Drop churn_label' })).toBeInTheDocument();
    const overlap = within(warnings).getAllByRole('listitem')[2];
    expect(within(overlap).getByText('Train/test overlap')).toBeInTheDocument();

    // Suggestions: the first three, the rest on request; many columns are counted.
    const hints = screen.getByRole('heading', { name: 'Suggestions' }).parentElement!;
    expect(within(hints).getAllByRole('listitem')).toHaveLength(3);
    const redundant = within(hints).getAllByRole('listitem')[1];
    expect(redundant).toHaveAttribute('data-severity', 'info');
    expect(redundant).toHaveTextContent(/^Suggestion: 8 features are almost copies/);
    expect(
      within(redundant).getByText('age_months, income_eur, p1, p2, p3, p4 +2 more')
    ).toBeInTheDocument();
    expect(screen.queryByText('Scales')).not.toBeInTheDocument();
  });

  it('shows long lists of suggestions on request and adds their fixes', async () => {
    const { onAddStep } = setup({ ...READY, issues: SANITY_ISSUES });
    const hints = screen.getByRole('heading', { name: 'Suggestions' }).parentElement!;
    const more = within(hints).getByRole('button', { name: 'Show 1 more' });
    expect(more).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(more);
    expect(within(hints).getAllByRole('listitem')).toHaveLength(4);
    expect(within(hints).getByText('Scales')).toBeInTheDocument();
    await userEvent.click(within(hints).getByRole('button', { name: 'Standardise 2 columns' }));
    expect(onAddStep).toHaveBeenCalledWith({
      type: 'scale',
      params: { columns: ['income', 'age'], method: 'standard' },
    });
    // Only errors are fixed all at once.
    expect(screen.queryByRole('button', { name: /Fix all/ })).not.toBeInTheDocument();
    await userEvent.click(within(hints).getByRole('button', { name: 'Show fewer' }));
    expect(within(hints).getAllByRole('listitem')).toHaveLength(3);
  });

  it('handles data without problems and without a target', () => {
    setup({
      ...READINESS,
      ready: false,
      target: null,
      task: null,
      num_classes: null,
      class_names: null,
      split_counts: null,
      issues: [],
    });
    expect(screen.getByText('Not set')).toBeInTheDocument();
    expect(screen.getByText('No problems found.')).toBeInTheDocument();
  });
});
