/** The Data page with its hooks; the API and the editor/result components are stubbed. */
import { act, fireEvent, render, screen, userEvent, waitFor, within } from '@test-utils';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, vi } from 'vitest';
import { ModalsProvider } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  ApiError,
  type Dataset,
  type DataSource,
  type ExportedDataset,
  type PreviewResult,
  type User,
} from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { downloadBlob } from '@/builder/download';
import { PHONE_QUERY } from '@/components/layout/usePhone';
import { formatDate } from '@/training/format';
import type { AnalysisPanelProps } from './analysis/AnalysisPanel';
import { DataPage } from './DataPage';
import { CATALOG, DATA_STATUS, OTHER_SOURCE, PREP, PREVIEW, READINESS, SOURCE } from './fixtures';
import { EXAMPLE_LINK } from './ImportDialog';
import type { PipelineEditorProps } from './pipeline/PipelineEditor';
import type { ReadinessPanelProps } from './readiness/ReadinessPanel';
import type { DataTableProps } from './table/DataTable';

vi.mock('@/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/api')>();
  return {
    ...actual,
    api: {
      // The group “Images” of the sidebar (labeling): none here.
      labeling: { sets: { list: vi.fn(() => Promise.resolve([])) } },
      training: { datasets: { list: vi.fn(() => Promise.resolve([])), remove: vi.fn() } },
      data: {
        status: vi.fn(),
        steps: vi.fn(),
        sources: {
          list: vi.fn(),
          get: vi.fn(),
          upload: vi.fn(),
          importUrl: vi.fn(),
          rename: vi.fn(),
          remove: vi.fn(),
        },
        preps: {
          list: vi.fn(),
          get: vi.fn(),
          create: vi.fn(),
          update: vi.fn(),
          remove: vi.fn(),
          preview: vi.fn(),
          export: vi.fn(),
          download: vi.fn(),
        },
      },
      exampleData: {
        sources: { list: vi.fn(), get: vi.fn() },
        preps: { list: vi.fn(), get: vi.fn(), preview: vi.fn(), rows: vi.fn(), similar: vi.fn() },
      },
    },
  };
});
vi.mock('@/auth/AuthContext', () => ({ useAuth: vi.fn() }));
vi.mock('@/builder/download', () => ({ downloadBlob: vi.fn(), downloadText: vi.fn() }));

// The editor and the result views have their own tests; these stubs expose their callbacks.
vi.mock('./pipeline/PipelineEditor', () => ({
  PipelineEditor: ({ steps, onStepsChange, settings, onSettingsChange }: PipelineEditorProps) => (
    <div>
      <p>Steps: {steps.map((step) => step.id).join(',')}</p>
      <p>Target: {String(settings.target)}</p>
      <button type="button" onClick={() => onStepsChange(steps.slice(1))}>
        Remove first step
      </button>
      <button type="button" onClick={() => onSettingsChange({ ...settings, target: 'plan' })}>
        Predict plan
      </button>
    </div>
  ),
}));
vi.mock('./table/DataTable', () => ({
  DataTable: ({ sample, onAddStep, onSetTarget, onShowColumn }: DataTableProps) => (
    <div>
      <p>Table of {sample.rows} rows</p>
      <button
        type="button"
        onClick={() => onAddStep({ type: 'drop_columns', params: { columns: ['notes'] } })}
      >
        Drop notes
      </button>
      <button type="button" onClick={() => onSetTarget('age')}>
        Use age as target
      </button>
      <button type="button" onClick={() => onShowColumn?.('income')}>
        Analyse income
      </button>
    </div>
  ),
}));
vi.mock('./analysis/AnalysisPanel', () => ({
  AnalysisPanel: ({ column, onRequestCompare }: AnalysisPanelProps) => (
    <div>
      <p>Analysis of {column ?? 'everything'}</p>
      <button type="button" onClick={onRequestCompare}>
        Compare
      </button>
    </div>
  ),
}));
vi.mock('./readiness/ReadinessPanel', () => ({
  ReadinessPanel: ({
    readiness,
    exportBlocked,
    fixesDisabled,
    onTrain,
    datasets = [],
    onTrainDataset,
  }: ReadinessPanelProps) => (
    <>
      <p>{readiness.ready ? 'Ready to train' : 'Not ready'}</p>
      {exportBlocked && <p>Export blocked: {exportBlocked}</p>}
      {fixesDisabled && <p>Fixes wait for the preview</p>}
      <button type="button" onClick={onTrain}>
        Readiness: train
      </button>
      {datasets.map((dataset) => (
        <button key={dataset.id} type="button" onClick={() => onTrainDataset?.(dataset)}>
          Readiness: train with {dataset.name}
        </button>
      ))}
    </>
  ),
}));

const USER: User = { id: 1, username: 'ada', email: '', date_joined: '2026-01-01T00:00:00Z' };

const READY: PreviewResult = { ...PREVIEW, readiness: { ...READINESS, ready: true, issues: [] } };

const DATASET: Dataset = {
  id: 42,
  name: 'Churn model data',
  kind: 'csv',
  size_bytes: 51_200,
  created_at: '2026-11-07T11:00:00Z',
  info: {
    kind: 'csv',
    name: 'Churn model data',
    num_samples: 1200,
    builtin: null,
    sample_shape: null,
    train_size: null,
    test_size: null,
    num_features: 14,
    columns: [],
    has_header: true,
    delimiter: ',',
    target_kind: 'text',
    target_range: null,
    class_names: ['no', 'yes'],
    class_counts: null,
    subdir: null,
    num_classes: 2,
    predefined_split: [840, 180, 180],
  },
  prepared_from: { id: 10, name: 'Churn model data' },
  owner: 'ada',
  mine: true,
  shared_in: [],
};
/** The answers of an export: a new dataset, or the one made before (nothing changed). */
const EXPORTED: ExportedDataset = { ...DATASET, reused: false };
const REUSED: ExportedDataset = { ...DATASET, reused: true };
const EXPORTED_AGAIN: ExportedDataset = {
  ...DATASET,
  id: 43,
  created_at: '2026-12-10T09:30:00Z',
  reused: false,
};

/** The last notification shown with `title`, its message rendered (buttons work). */
function shownNotification(title: string) {
  const shown = vi
    .mocked(notifications.show)
    .mock.calls.map(([notification]) => notification)
    .filter((notification) => notification.title === title)
    .pop();
  expect(shown).toBeDefined();
  const { container } = render(<>{shown!.message}</>);
  return { notification: shown!, message: within(container) };
}

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname}
      {location.state ? ` ${JSON.stringify(location.state)}` : ''}
    </output>
  );
}

function renderPage(path = '/data/10') {
  return render(
    <ModalsProvider>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/data/:prepId?" element={<DataPage />} />
          <Route path="*" element={<p>Another page</p>} />
        </Routes>
        <LocationProbe />
      </MemoryRouter>
    </ModalsProvider>
  );
}

const location = () => screen.getByTestId('location');

const originalMatchMedia = window.matchMedia;
/** Desktop: every `min-width` query matches; phone: none does. */
function setScreen(size: 'desktop' | 'phone') {
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: size === 'desktop' && query.includes('min-width'),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

/** Waits until the preparation is open and previewed (the stubs show steps and rows). */
async function opened() {
  const steps = await screen.findByText('Steps: s1,s2,s3');
  await screen.findByText('Table of 60 rows');
  return steps;
}

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  setScreen('desktop');
  vi.spyOn(notifications, 'show').mockImplementation(() => 'id');
  vi.mocked(useAuth).mockReturnValue({
    user: USER,
    ready: true,
    login: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
  });
  vi.mocked(api.data.status).mockResolvedValue(DATA_STATUS);
  vi.mocked(api.data.steps).mockResolvedValue(CATALOG);
  vi.mocked(api.data.sources.list).mockResolvedValue([SOURCE, OTHER_SOURCE]);
  vi.mocked(api.data.preps.list).mockResolvedValue([PREP]);
  vi.mocked(api.data.preps.get).mockResolvedValue(PREP);
  vi.mocked(api.data.preps.update).mockImplementation(async (_id, data) => ({ ...PREP, ...data }));
  vi.mocked(api.data.preps.preview).mockResolvedValue(PREVIEW);
});

afterEach(() => {
  window.matchMedia = originalMatchMedia;
});

/** "Create training dataset" is in the Export menu of the toolbar. */
async function createDataset() {
  await userEvent.click(screen.getByRole('button', { name: 'Export' }));
  await userEvent.click(await screen.findByRole('menuitem', { name: /^Create training dataset/ }));
}

describe('DataPage', () => {
  it('shows visitors the example table of the guest demo, read only', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      ready: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });
    const example = { ...PREP, owner: '', role: 'viewer' as const, example: true };
    vi.mocked(api.exampleData.sources.list).mockResolvedValue([SOURCE]);
    vi.mocked(api.exampleData.preps.list).mockResolvedValue([example]);
    vi.mocked(api.exampleData.preps.get).mockResolvedValue(example);
    vi.mocked(api.exampleData.preps.preview).mockResolvedValue(PREVIEW);
    renderPage('/data');
    // Straight to the example, from the examples (never the visitor's own data: none).
    expect(await screen.findByRole('textbox', { name: 'Preparation name' })).toHaveValue(
      'Churn model data'
    );
    expect(location()).toHaveTextContent('/data/10');
    expect(api.data.preps.list).not.toHaveBeenCalled();
    expect(api.data.preps.get).not.toHaveBeenCalled();
    await waitFor(() => expect(api.exampleData.preps.preview).toHaveBeenCalled());
    expect(screen.getByText('You are looking at examples.')).toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Examples' })).toHaveTextContent(
      'Churn model data'
    );
    // Nothing to import, export, download, share or delete; training needs an account.
    expect(screen.queryByRole('button', { name: 'Import data' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Actions for/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Shared by/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Sign in to train' }));
    expect(location()).toHaveTextContent(
      '/login {"from":"/app","returnState":{"openTraining":true}}'
    );
  });

  describe('the training datasets', () => {
    const PHOTOS: Dataset = {
      ...DATASET,
      id: 50,
      name: 'Leaf photos',
      kind: 'images',
      info: { ...DATASET.info, num_samples: 300, num_classes: 3, predefined_split: null },
      prepared_from: null,
    };
    const SHARED: Dataset = { ...PHOTOS, id: 51, name: 'Bark', owner: 'grace', mine: false };
    const section = () => screen.findByRole('region', { name: 'Your datasets' });
    const open = async (name: string) => {
      const button = `Actions for the dataset ${name}`;
      await userEvent.click(within(await section()).getByRole('button', { name: button }));
    };

    it('lists uploads, exports and shared ones, and trains with one', async () => {
      vi.mocked(api.training.datasets.list).mockResolvedValueOnce([PHOTOS, DATASET, SHARED]);
      renderPage();
      await opened();
      const rows = within(await section()).getAllByRole('listitem');
      expect(rows.map((row) => row.textContent)).toEqual([
        expect.stringMatching(/^Leaf photos300 images · 3 classes.*Uploaded, /),
        expect.stringMatching(/^Churn model data.*“Churn model data”/),
        expect.stringMatching(/^Barkby grace · 300 images/),
      ]);
      // Only their owner deletes them.
      await open('Bark');
      expect(await screen.findByRole('menuitem', { name: 'Train with it' })).toBeInTheDocument();
      expect(screen.queryByRole('menuitem', { name: 'Delete' })).not.toBeInTheDocument();
      await userEvent.click(screen.getByRole('menuitem', { name: 'Train with it' }));
      expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":51}');
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Training data selected' })
      );
    });

    it('deletes one, also from the datasets of its preparation', async () => {
      const made = { id: DATASET.id, name: DATASET.name, created_at: DATASET.created_at };
      vi.mocked(api.data.preps.list).mockResolvedValue([{ ...PREP, datasets: [made] }]);
      vi.mocked(api.data.preps.get).mockResolvedValue({ ...PREP, datasets: [made] });
      vi.mocked(api.training.datasets.list).mockResolvedValueOnce([DATASET]);
      vi.mocked(api.training.datasets.remove).mockResolvedValue(undefined);
      renderPage();
      await opened();
      const preparations = screen.getByRole('navigation', { name: 'Preparations' });
      expect(preparations).toHaveTextContent('exported');
      await open(DATASET.name);
      await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
      const dialog = await screen.findByRole('dialog');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Delete' }));
      expect(await screen.findByText(/^No datasets yet\./)).toBeInTheDocument();
      expect(api.training.datasets.remove).toHaveBeenCalledWith(DATASET.id);
      expect(preparations).not.toHaveTextContent('exported');
    });

    it('adds the one that is made on this page', async () => {
      vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
      vi.mocked(api.data.preps.export).mockResolvedValue(EXPORTED);
      renderPage();
      await opened();
      expect(await screen.findByText(/^No datasets yet\./)).toBeInTheDocument();
      await createDataset();
      await waitFor(async () =>
        expect(within(await section()).getByText('Churn model data')).toBeInTheDocument()
      );
    });

    it('says when they cannot be loaded; the preparations work all the same', async () => {
      vi.mocked(api.training.datasets.list)
        .mockRejectedValueOnce(new Error('Out of reach'))
        .mockResolvedValueOnce([PHOTOS]);
      renderPage();
      await opened();
      expect(await within(await section()).findByText('Out of reach')).toBeInTheDocument();
      await userEvent.click(within(await section()).getByRole('button', { name: 'Try again' }));
      expect(await within(await section()).findByText('Leaf photos')).toBeInTheDocument();
      expect(api.data.preps.list).toHaveBeenCalledTimes(1);
    });
  });

  it('tells visitors when the server has no example table', async () => {
    vi.mocked(useAuth).mockReturnValue({
      user: null,
      ready: true,
      login: vi.fn(),
      register: vi.fn(),
      logout: vi.fn(),
    });
    vi.mocked(api.exampleData.sources.list).mockResolvedValue([]);
    vi.mocked(api.exampleData.preps.list).mockResolvedValue([]);
    renderPage('/data');
    expect(await screen.findByText('No example data yet')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Import data' })).not.toBeInTheDocument();
  });

  it('explains why data preparation is not available', async () => {
    vi.mocked(api.data.status).mockResolvedValue({
      ...DATA_STATUS,
      available: false,
      reason: 'pandas is not installed on the server.',
    });
    renderPage();
    expect(await screen.findByText('Data preparation is not available')).toBeInTheDocument();
    expect(screen.getByText('pandas is not installed on the server.')).toBeInTheDocument();
    expect(screen.getByText('pip install -r requirements.txt')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Check again' }));
    expect(api.data.status).toHaveBeenCalledTimes(2);
    expect(api.data.preps.get).not.toHaveBeenCalled();
  });

  it('imports a CSV file and opens a new preparation for it', async () => {
    vi.mocked(api.data.sources.list).mockResolvedValue([]);
    vi.mocked(api.data.preps.list).mockResolvedValue([]);
    vi.mocked(api.data.sources.upload).mockResolvedValue(SOURCE);
    vi.mocked(api.data.preps.create).mockResolvedValue(PREP);
    renderPage('/data');
    expect(await screen.findByText('Prepare data for training')).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole('button', { name: 'Import data' })[0]);
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const file = new File(['id;age\n1;34\n'], 'customers.csv', { type: 'text/csv' });
    await userEvent.upload(dialog.querySelector('input[type=file]') as HTMLInputElement, file);
    expect(within(dialog).getByText('customers.csv')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveValue('customers');

    await userEvent.click(within(dialog).getByRole('button', { name: 'Import options' }));
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Separator' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Semicolon ( ; )' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));

    expect(api.data.sources.upload).toHaveBeenCalledWith(
      file,
      { delimiter: ';', name: 'customers' },
      { signal: expect.any(AbortSignal), onUploadProgress: expect.any(Function) }
    );
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({ name: 'customers', source: 1 })
    );
    await waitFor(() => expect(location()).toHaveTextContent('/data/10'));
    expect(await opened()).toBeInTheDocument();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Imported “customers”' })
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.data.preps.preview).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ steps: PREP.steps }),
      expect.any(AbortSignal)
    );
  });

  it('shows what the reader noticed, and can only add the table', async () => {
    vi.mocked(api.data.sources.upload).mockResolvedValue({
      ...OTHER_SOURCE,
      id: 3,
      name: 'orders',
      report: { ...OTHER_SOURCE.report, warnings: ['Line 17 has 4 cells instead of 3.'] },
    });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const file = new File(['a,b,c\n'], 'orders.csv', { type: 'text/csv' });
    await userEvent.upload(dialog.querySelector('input[type=file]') as HTMLInputElement, file);
    // Offered while a preparation is open: add the table to join it there.
    await userEvent.click(
      within(dialog).getByRole('checkbox', { name: /Start a new preparation/ })
    );
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));

    expect(
      await within(dialog).findByText('Line 17 has 4 cells instead of 3.')
    ).toBeInTheDocument();
    expect(api.data.preps.create).not.toHaveBeenCalled();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('list', { name: 'Imported tables' })).toHaveTextContent('orders');
    expect(location()).toHaveTextContent('/data/10');
  });

  /** Starts an import whose upload only finishes when `finish` is called. */
  async function startSlowImport() {
    const upload: {
      finish?: (source: DataSource) => void;
      fail?: (error: Error) => void;
      signal?: AbortSignal;
      progress?: (sent: number, total: number) => void;
    } = {};
    vi.mocked(api.data.sources.upload).mockImplementation((_file, _options, transfer) => {
      upload.signal = transfer?.signal;
      upload.progress = transfer?.onUploadProgress;
      return new Promise((resolve, reject) => {
        upload.finish = resolve;
        upload.fail = reject;
      });
    });
    vi.mocked(api.data.preps.create).mockResolvedValue({ ...PREP, id: 13, name: 'orders' });
    const view = renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const file = new File(['a;b\n1;2\n'], 'orders.csv', { type: 'text/csv' });
    await userEvent.upload(dialog.querySelector('input[type=file]') as HTMLInputElement, file);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(await within(dialog).findByText('Uploading “orders.csv” …')).toBeInTheDocument();
    return { dialog, upload, view };
  }

  const ORDERS: DataSource = { ...OTHER_SOURCE, id: 3, name: 'orders' };
  const MB = 1024 * 1024;

  it('shows the progress of the upload, then that the server reads the file', async () => {
    const { dialog, upload } = await startSlowImport();
    const bar = within(dialog).getByRole('progressbar', { name: 'Upload of “orders.csv”' });
    expect(bar).toHaveAttribute('aria-valuenow', '0');

    act(() => upload.progress?.(12.3 * MB, 48 * MB));
    await waitFor(() => expect(bar).toHaveAttribute('aria-valuenow', '25'));
    expect(within(dialog).getByText('12.3 MB of 48.0 MB')).toBeInTheDocument();
    expect(within(dialog).getByText('25%')).toBeInTheDocument();
    expect(bar).toHaveAttribute('aria-valuetext', '25%, 12.3 MB of 48.0 MB');

    // Everything sent: the bar has no value while the server reads the file.
    act(() => upload.progress?.(48 * MB, 48 * MB));
    expect(within(dialog).getByRole('status')).toHaveTextContent('Reading and checking the file …');
    expect(bar).not.toHaveAttribute('aria-valuenow');
    expect(bar).toHaveAttribute('aria-valuetext', 'Reading and checking the file …');
    expect(within(dialog).queryByText('25%')).not.toBeInTheDocument();

    await act(async () => upload.finish?.(ORDERS));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('hides the progress when the import fails', async () => {
    const { dialog, upload } = await startSlowImport();
    await act(async () => upload.fail?.(new ApiError(0, null, 'Cannot reach the server.')));
    expect(await within(dialog).findByText('Cannot reach the server.')).toBeInTheDocument();
    expect(within(dialog).queryByRole('progressbar')).not.toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeEnabled();
  });

  it('cancels a running import and ignores its late answer', async () => {
    const { dialog, upload } = await startSlowImport();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(upload.signal?.aborted).toBe(true);

    await act(async () => upload.finish?.(ORDERS));
    expect(api.data.preps.create).not.toHaveBeenCalled();
    expect(location()).toHaveTextContent('/data/10');
  });

  it('cancels a running import with Escape', async () => {
    const { upload } = await startSlowImport();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(upload.signal?.aborted).toBe(true);
  });

  it('stops a running import when the page is left', async () => {
    const { upload, view } = await startSlowImport();
    view.unmount();
    expect(upload.signal?.aborted).toBe(true);
    await act(async () => upload.finish?.(ORDERS));
    expect(api.data.preps.create).not.toHaveBeenCalled();
    expect(notifications.show).not.toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Imported “orders”' })
    );
  });

  it('imports a file dropped on the page', async () => {
    renderPage();
    const target = await opened();
    const file = new File(['a;b\n1;2\n'], 'orders.csv', { type: 'text/csv' });
    const dataTransfer = { types: ['Files'], files: [file], dropEffect: 'none' };
    fireEvent.dragEnter(target, { dataTransfer });
    expect(screen.getByText('Drop the file to import it')).toBeInTheDocument();
    fireEvent.drop(target, { dataTransfer });
    expect(screen.queryByText('Drop the file to import it')).not.toBeInTheDocument();
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    expect(within(dialog).getByText('orders.csv')).toBeInTheDocument();
    expect(within(dialog).getByLabelText('Name')).toHaveValue('orders');
  });

  it('refuses files of other types', async () => {
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const input = dialog.querySelector('input[type=file]') as HTMLInputElement;
    await userEvent.upload(input, new File(['x'], 'photo.png', { type: 'image/png' }), {
      applyAccept: false,
    });
    expect(within(dialog).getByText(/cannot be imported/)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeDisabled();
  });

  it('accepts Excel, JSON and Parquet files and offers only the options that apply', async () => {
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const input = dialog.querySelector('input[type=file]') as HTMLInputElement;
    expect(input.accept).toContain('.xlsx');
    expect(input.accept).toContain('.parquet');
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import options' }));

    await userEvent.upload(input, new File(['PK'], 'Sales 2024.xlsx'));
    expect(within(dialog).getByLabelText('Name')).toHaveValue('Sales 2024');
    expect(within(dialog).getByRole('combobox', { name: 'Header row' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('combobox', { name: 'Separator' })).not.toBeInTheDocument();

    await userEvent.upload(input, new File(['PAR1'], 'events.parquet'));
    expect(within(dialog).queryByRole('combobox', { name: 'Header row' })).not.toBeInTheDocument();
    await userEvent.upload(input, new File(['a;b'], 'orders.csv.gz'));
    expect(within(dialog).getByLabelText('Name')).toHaveValue('orders');
    expect(within(dialog).getByRole('combobox', { name: 'Separator' })).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeEnabled();
    // Without links on this server, there is no tab for them.
    expect(within(dialog).queryByRole('tab', { name: 'From a link' })).not.toBeInTheDocument();
  });

  const BOOK: DataSource = {
    ...OTHER_SOURCE,
    id: 5,
    name: 'book',
    filename: 'book.xlsx',
    report: {
      ...OTHER_SOURCE.report,
      format: 'xlsx',
      delimiter: null,
      encoding: null,
      sheet: 'Notes',
      sheets: ['Notes', 'Data'],
    },
  };

  /** Imports book.xlsx, whose report lists two sheets: the dialog asks which one. */
  async function importWorkbook() {
    vi.mocked(api.data.sources.remove).mockResolvedValue(undefined);
    vi.mocked(api.data.preps.create).mockResolvedValue({ ...PREP, id: 13, name: 'book' });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const form = await screen.findByRole('dialog', { name: 'Import data' });
    const file = new File(['PK'], 'book.xlsx');
    await userEvent.upload(form.querySelector('input[type=file]') as HTMLInputElement, file);
    await userEvent.click(within(form).getByRole('button', { name: 'Import' }));
    const dialog = await screen.findByRole('dialog', { name: 'Choose the sheet' });
    return { dialog, file };
  }

  it('lets the user choose another sheet of a workbook', async () => {
    const data = { ...BOOK, id: 6, report: { ...BOOK.report, sheet: 'Data' } };
    vi.mocked(api.data.sources.upload).mockResolvedValueOnce(BOOK).mockResolvedValueOnce(data);
    const { dialog, file } = await importWorkbook();
    expect(within(dialog).getByText(/has 2 sheets/)).toBeInTheDocument();
    expect(within(dialog).getByRole('radio', { name: 'Notes' })).toBeChecked();
    expect(within(dialog).getByText('Read: 5 rows × 3 columns')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Continue' })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole('radio', { name: 'Data' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import this sheet' }));
    expect(api.data.sources.upload).toHaveBeenLastCalledWith(
      file,
      { sheet: 'Data', name: 'book' },
      { signal: expect.any(AbortSignal), onUploadProgress: expect.any(Function) }
    );
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({ name: 'book', source: 6 })
    );
    // The table of the first sheet was only read to choose: it is removed again.
    expect(api.data.sources.remove).toHaveBeenCalledWith(5);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the sheet that was read, or removes it when cancelled', async () => {
    vi.mocked(api.data.sources.upload).mockResolvedValue(BOOK);
    const first = await importWorkbook();
    await userEvent.click(within(first.dialog).getByRole('button', { name: 'Continue' }));
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({ name: 'book', source: 5 })
    );
    expect(api.data.sources.upload).toHaveBeenCalledTimes(1);
    expect(api.data.sources.remove).not.toHaveBeenCalled();
  });

  it('removes the table read to choose a sheet when the import is cancelled', async () => {
    vi.mocked(api.data.sources.upload).mockResolvedValue(BOOK);
    const { dialog } = await importWorkbook();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.data.sources.remove).toHaveBeenCalledWith(5);
    expect(api.data.preps.create).not.toHaveBeenCalled();
  });

  it('offers the sheets when a sheet cannot be imported', async () => {
    const message = 'The sheet “Notes” is empty.';
    vi.mocked(api.data.sources.upload)
      .mockRejectedValueOnce(
        new ApiError(400, { detail: message, sheets: ['Notes', 'Data'] }, message)
      )
      .mockResolvedValueOnce({ ...BOOK, report: { ...BOOK.report, sheet: 'Data' } });
    vi.mocked(api.data.preps.create).mockResolvedValue({ ...PREP, id: 13, name: 'book' });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    const file = new File(['PK'], 'book.xlsx');
    await userEvent.upload(dialog.querySelector('input[type=file]') as HTMLInputElement, file);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));

    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('combobox', { name: 'Sheet' }));
    await userEvent.click(await screen.findByRole('option', { name: 'Data' }));
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(api.data.sources.upload).toHaveBeenLastCalledWith(
      file,
      { sheet: 'Data', name: 'book' },
      expect.anything()
    );
    // A sheet was chosen: no need to ask again.
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({ name: 'book', source: 5 })
    );
  });

  it('imports a file from a link', async () => {
    vi.mocked(api.data.status).mockResolvedValue({ ...DATA_STATUS, url_import: true });
    const download: { finish?: (source: DataSource) => void; signal?: AbortSignal } = {};
    vi.mocked(api.data.sources.importUrl).mockImplementation((_url, _options, signal) => {
      download.signal = signal;
      return new Promise((resolve) => {
        download.finish = resolve;
      });
    });
    vi.mocked(api.data.preps.create).mockResolvedValue({ ...PREP, id: 13, name: 'iris' });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Import data' }));
    const dialog = await screen.findByRole('dialog', { name: 'Import data' });
    await userEvent.click(within(dialog).getByRole('tab', { name: 'From a link' }));
    const field = within(dialog).getByRole('textbox', { name: 'Link to the file' });
    await userEvent.type(field, 'example.org/data.csv');
    expect(within(dialog).getByText(/starts with https:\/\//)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Import' })).toBeDisabled();

    await userEvent.click(within(dialog).getByRole('button', { name: /Try the iris flowers/ }));
    expect(field).toHaveValue(EXAMPLE_LINK);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Import' }));
    expect(api.data.sources.importUrl).toHaveBeenCalledWith(EXAMPLE_LINK, {}, download.signal);
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      'Downloading and reading the file …'
    );
    const bar = within(dialog).getByRole('progressbar', { name: 'Import from the link' });
    expect(bar).not.toHaveAttribute('aria-valuenow');

    await act(async () => download.finish?.({ ...SOURCE, id: 7, name: 'iris' }));
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({ name: 'iris', source: 7 })
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('opens the last used preparation', async () => {
    const second = { ...PREP, id: 12, name: 'Second try' };
    vi.mocked(api.data.preps.list).mockResolvedValue([PREP, second]);
    vi.mocked(api.data.preps.get).mockResolvedValue(second);
    localStorage.setItem('brickdnn:data-prep', '12');
    renderPage('/data');
    await waitFor(() => expect(location()).toHaveTextContent('/data/12'));
    expect(await screen.findByRole('textbox', { name: 'Preparation name' })).toHaveValue(
      'Second try'
    );
    expect(screen.getByRole('link', { name: /Second try/ })).toHaveAttribute(
      'aria-current',
      'page'
    );
  });

  it('previews an edit after a short pause and saves it', async () => {
    renderPage();
    await opened();
    expect(screen.getByText('Table of 60 rows')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove first step' }));
    expect(screen.getByText('Steps: s2,s3')).toBeInTheDocument();
    // The last result stays visible while the new one is computed.
    expect(screen.getByText('Table of 60 rows')).toBeInTheDocument();
    expect(screen.getByText('Saving…')).toBeInTheDocument();

    await waitFor(() =>
      expect(api.data.preps.preview).toHaveBeenLastCalledWith(
        10,
        { steps: PREP.steps.slice(1), settings: PREP.settings, upto: null },
        expect.any(AbortSignal)
      )
    );
    await waitFor(
      () =>
        expect(api.data.preps.update).toHaveBeenCalledWith(10, {
          name: 'Churn model data',
          steps: PREP.steps.slice(1),
          settings: PREP.settings,
        }),
      { timeout: 2000 }
    );
    expect(await screen.findByText('Saved')).toBeInTheDocument();
  });

  it('adds steps, sets the target and opens columns from the result views', async () => {
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Drop notes' }));
    // Step 2 failed in the preview, so the new step goes in front of it, where it runs.
    expect(screen.getByText('Steps: s1,s4,s2,s3')).toBeInTheDocument();
    // Clicked twice before a preview ran it: added once.
    await userEvent.click(screen.getByRole('button', { name: 'Drop notes' }));
    expect(screen.getByText('Steps: s1,s4,s2,s3')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Use age as target' }));
    expect(screen.getByText('Target: age')).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Analyse income' }));
    expect(screen.getByRole('tab', { name: 'Analysis' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Analysis of income')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() =>
      expect(api.data.preps.preview).toHaveBeenLastCalledWith(
        10,
        expect.objectContaining({ compare: true }),
        expect.any(AbortSignal)
      )
    );
  });

  it('shows the readiness problems instead of exporting data that is not ready', async () => {
    renderPage();
    await opened();
    const tab = screen.getByRole('tab', { name: 'Readiness, 4 problems' });
    await createDataset();
    expect(api.data.preps.export).not.toHaveBeenCalled();
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Not ready for training yet' })
    );
  });

  it('blocks the export in the Readiness tab while a step failed', async () => {
    // An older check says ready, but step 2 failed in the preview.
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('tab', { name: 'Readiness' }));
    expect(screen.getByText('Ready to train')).toBeInTheDocument();
    expect(screen.getByText('Export blocked: Step 2 “Clip values” failed.')).toBeInTheDocument();
    expect(screen.queryByText('Fixes wait for the preview')).not.toBeInTheDocument();

    // While the next preview is on its way, the fixes wait for it.
    await userEvent.click(screen.getByRole('button', { name: 'Remove first step' }));
    expect(screen.getByText('Fixes wait for the preview')).toBeInTheDocument();
  });

  it('creates a training dataset', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export).mockResolvedValue(EXPORTED);
    renderPage();
    await opened();
    await createDataset();
    await waitFor(() => expect(api.data.preps.export).toHaveBeenCalledWith(10, { force: false }));
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({ title: 'Training dataset created', color: 'green' })
    );
    expect(location()).toHaveTextContent('/data/10');
  });

  it('saves pending changes, creates the dataset and opens the training panel', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export).mockResolvedValue(EXPORTED);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Remove first step' }));
    await userEvent.click(screen.getByRole('button', { name: 'Train with this data' }));

    await waitFor(() =>
      expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":42}')
    );
    const update = vi.mocked(api.data.preps.update);
    expect(update).toHaveBeenCalledWith(
      10,
      expect.objectContaining({ steps: PREP.steps.slice(1) })
    );
    expect(update.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(api.data.preps.export).mock.invocationCallOrder[0]
    );
    expect(JSON.parse(localStorage.getItem('brickdnn:training-source')!)).toEqual({
      tab: 'upload',
      builtin: null,
      upload: 42,
    });
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        message: '“Churn model data” is selected in the training panel (14 features, 2 classes).',
      })
    );
  });

  it('trains with a dataset made before: the builder opens with it, nothing is exported', async () => {
    const made = { id: 42, name: 'Churn model data', created_at: '2026-11-07T11:00:00Z' };
    vi.mocked(api.data.preps.get).mockResolvedValue({ ...PREP, datasets: [made] });
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('tab', { name: /Readiness/ }));
    await userEvent.click(
      await screen.findByRole('button', { name: 'Readiness: train with Churn model data' })
    );

    expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":42}');
    // Remembered for a builder that opens now.
    expect(JSON.parse(localStorage.getItem('brickdnn:training-source')!)).toEqual({
      tab: 'upload',
      builtin: null,
      upload: 42,
    });
    expect(api.data.preps.export).not.toHaveBeenCalled();
    expect(notifications.show).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Training data selected',
        message: '“Churn model data” is selected in the training panel.',
      })
    );
  });

  it('trains from the readiness view like from the toolbar', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export).mockResolvedValue(EXPORTED);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('tab', { name: /Readiness/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Readiness: train' }));
    await waitFor(() =>
      expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":42}')
    );
    expect(api.data.preps.export).toHaveBeenCalledWith(10, { force: false });
  });

  it('says when nothing changed since the last dataset, and exports again on request', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export)
      .mockResolvedValueOnce(REUSED)
      .mockResolvedValueOnce(EXPORTED_AGAIN);
    const hide = vi.spyOn(notifications, 'hide');
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('tab', { name: /Readiness/ }));
    await createDataset();
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Training dataset unchanged', color: 'green' })
      )
    );
    expect(api.data.preps.export).toHaveBeenCalledWith(10, { force: false });
    const { notification, message } = shownNotification('Training dataset unchanged');
    const created = formatDate(DATASET.created_at);
    expect(message.getByText(/^Using the dataset from/)).toHaveTextContent(
      `Using the dataset from ${created} — nothing changed since. “Churn model data” is listed ` +
        'under “Your datasets”, here and in the training panel.'
    );
    expect(message.getByRole('button', { name: 'Train with it' })).toBeInTheDocument();
    // Not made now: the list of datasets made from the preparation stays as it is.
    expect(screen.queryByRole('button', { name: /Readiness: train with/ })).not.toBeInTheDocument();

    // "Export again" makes a new one all the same.
    await userEvent.click(message.getByRole('button', { name: 'Export again' }));
    expect(hide).toHaveBeenCalledWith(notification.id);
    await waitFor(() =>
      expect(api.data.preps.export).toHaveBeenLastCalledWith(10, { force: true })
    );
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'dataset-43', title: 'Training dataset created' })
      )
    );
    expect(
      screen.getByRole('button', { name: 'Readiness: train with Churn model data' })
    ).toBeInTheDocument();
    expect(location()).toHaveTextContent('/data/10');
  });

  it('trains with the unchanged dataset made before and can export again from there', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export)
      .mockResolvedValueOnce(REUSED)
      .mockResolvedValueOnce(EXPORTED_AGAIN);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Train with this data' }));
    await waitFor(() =>
      expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":42}')
    );
    const { message } = shownNotification('Training data selected');
    expect(message.getByText(/^Using the dataset from/)).toHaveTextContent(
      `Using the dataset from ${formatDate(DATASET.created_at)} — nothing changed since. ` +
        '“Churn model data” is selected in the training panel (14 features, 2 classes).'
    );
    expect(message.queryByRole('button', { name: 'Train with it' })).not.toBeInTheDocument();

    // From the builder: a new dataset, selected in its place.
    await userEvent.click(message.getByRole('button', { name: 'Export again' }));
    await waitFor(() =>
      expect(location()).toHaveTextContent('/ {"openTraining":true,"dataset":43}')
    );
    expect(api.data.preps.export).toHaveBeenLastCalledWith(10, { force: true });
    expect(JSON.parse(localStorage.getItem('brickdnn:training-source')!)).toMatchObject({
      upload: 43,
    });
  });

  it('reports problems the server finds on export', async () => {
    vi.mocked(api.data.preps.preview).mockResolvedValue(READY);
    vi.mocked(api.data.preps.export).mockRejectedValue(
      new ApiError(
        400,
        { detail: 'The target column is missing.', issues: [] },
        'The target column is missing.'
      )
    );
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Train with this data' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Not ready for training',
          message: 'The target column is missing.',
        })
      )
    );
    expect(screen.getByRole('tab', { name: /Readiness/ })).toHaveAttribute('aria-selected', 'true');
    expect(location()).toHaveTextContent('/data/10');
  });

  it('downloads the pandas script', async () => {
    const blob = new Blob(['import pandas as pd\n']);
    vi.mocked(api.data.preps.download).mockResolvedValue({ blob, filename: null });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Export' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: /Python script \(\.py\)/ }));
    await waitFor(() =>
      expect(downloadBlob).toHaveBeenCalledWith('churn_model_data_prepare.py', blob)
    );
    expect(api.data.preps.download).toHaveBeenCalledWith(10, 'python');
  });

  it('explains why a table that is in use cannot be deleted', async () => {
    vi.mocked(api.data.sources.remove).mockRejectedValue(
      new ApiError(409, null, 'Used by the preparations “Churn model data”; delete them first.')
    );
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for customers' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete “customers”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() =>
      expect(notifications.show).toHaveBeenCalledWith(
        expect.objectContaining({
          title: 'Cannot delete “customers”',
          message: 'Used by the preparations “Churn model data”; delete them first.',
        })
      )
    );
    expect(screen.getByRole('list', { name: 'Imported tables' })).toHaveTextContent('customers');
  });

  it('deletes the open preparation', async () => {
    vi.mocked(api.data.preps.remove).mockResolvedValue(undefined);
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Churn model data' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    const confirm = await screen.findByRole('dialog', { name: 'Delete “Churn model data”?' });
    await userEvent.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(location()).toHaveTextContent(/^\/data$/));
    expect(api.data.preps.remove).toHaveBeenCalledWith(10);
    expect(await screen.findByText('Prepare data for training')).toBeInTheDocument();
    expect(api.data.preps.update).not.toHaveBeenCalled();
  });

  it('leads to the builder when there is no data of the own yet', async () => {
    vi.mocked(api.data.sources.list).mockResolvedValue([]);
    vi.mocked(api.data.preps.list).mockResolvedValue([]);
    renderPage('/data');
    expect(await screen.findByText('Prepare data for training')).toBeInTheDocument();
    expect(
      screen.getByRole('link', {
        name: 'Build and train a network on a sample dataset such as MNIST in the editor.',
      })
    ).toHaveAttribute('href', '/app');
  });

  it('duplicates a preparation with its steps', async () => {
    vi.mocked(api.data.preps.create).mockResolvedValue({ ...PREP, id: 13, name: 'Copy' });
    renderPage();
    await opened();
    await userEvent.click(screen.getByRole('button', { name: 'Actions for Churn model data' }));
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Duplicate' }));
    await waitFor(() =>
      expect(api.data.preps.create).toHaveBeenCalledWith({
        name: 'Churn model data (copy)',
        source: 1,
        steps: PREP.steps,
        settings: PREP.settings,
      })
    );
    await waitFor(() => expect(location()).toHaveTextContent('/data/13'));
  });

  it('says when a preparation does not exist', async () => {
    vi.mocked(api.data.preps.get).mockRejectedValue(new ApiError(404, null, 'Not found.'));
    renderPage('/data/77');
    expect(await screen.findByText('Preparation not found')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('link', { name: 'Show my preparations' }));
    await waitFor(() => expect(location()).toHaveTextContent('/data/10'));
  });

  it('describes the save state and the tables for keyboard and screen reader users', async () => {
    renderPage();
    await opened();
    // Below `sm` the save state is only an icon; its label is there for screen readers.
    expect(screen.getByRole('img', { name: 'Saved' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Remove first step' }));
    expect(screen.getByRole('img', { name: 'Saving…' })).toBeInTheDocument();

    // The details of a table (shown as a tooltip) can be reached with the keyboard.
    const tables = screen.getByRole('list', { name: 'Imported tables' });
    const row = within(tables).getByText('customers').closest('[tabindex]');
    expect(row).toHaveAttribute('tabindex', '0');
    expect(row).toHaveAccessibleDescription(
      /^customers\.csv, semicolon-separated · decimal comma · UTF-8 · header row, imported /
    );
  });

  it('labels rows on the full screen on phones', async () => {
    vi.mocked(window.matchMedia).mockImplementation(
      (query: string) =>
        ({
          matches: query === PHONE_QUERY,
          media: query,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList
    );
    vi.mocked(api.data.preps.get).mockResolvedValue({
      ...PREP,
      settings: { ...PREP.settings, target: null },
    });
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: 'Label rows' }));
    const dialog = await screen.findByRole('dialog', { name: 'Label rows' });
    expect(await within(dialog).findByLabelText(/Name of a new target column/)).toBeInTheDocument();
    // The table stays below, and is there again once labeling is closed.
    await userEvent.click(within(dialog).getByRole('button', { name: 'Stop labeling' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByText('Table of 60 rows')).toBeInTheDocument();
  });

  it('shows the steps and the results as tabs on small screens', async () => {
    setScreen('phone');
    renderPage();
    const steps = await screen.findByRole('tab', { name: /Steps/ });
    expect(await screen.findByText('Table of 60 rows')).toBeInTheDocument();
    expect(screen.queryByText('Steps: s1,s2,s3')).not.toBeInTheDocument();
    await userEvent.click(steps);
    expect(await opened()).toBeInTheDocument();

    // The preparations and tables are in a drawer.
    expect(screen.queryByRole('list', { name: 'Imported tables' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Show preparations and tables' }));
    expect(await screen.findByRole('list', { name: 'Imported tables' })).toBeInTheDocument();
  });
});
