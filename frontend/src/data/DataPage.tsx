import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  IconAlertTriangle,
  IconDatabaseOff,
  IconFileImport,
  IconPlugConnectedX,
  IconPlus,
  IconTableImport,
  IconTag,
} from '@tabler/icons-react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Box,
  Button,
  Center,
  Code,
  Drawer,
  Group,
  List,
  Loader,
  Modal,
  SegmentedControl,
  Stack,
  Tabs,
  Text,
  TextInput,
  ThemeIcon,
  Title,
  useMantineTheme,
  VisuallyHidden,
} from '@mantine/core';
import { useDisclosure, useHotkeys, useMediaQuery } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  ApiError,
  type ColumnKind,
  type DataPrep,
  type Dataset,
  type DataSource,
  type DataStatus,
  type ExportedDataset,
  type LabelSet,
  type NewStep,
  type PipelineStep,
  type PrepDownloadFormat,
  type PreviewResult,
} from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { downloadBlob } from '@/builder/download';
import { PAGE_HEIGHT } from '@/components/AppHeader';
import { usePhone } from '@/components/layout/usePhone';
import { EDITOR_PATH } from '@/components/RedirectToEditor';
import { StatusGlyph } from '@/components/status';
import { RegisterList } from '@/components/theme/RegisterList';
import { currentLocale, i18n, Trans, useTranslation } from '@/i18n';
import labelingClasses from '@/labeling/Phone.module.css';
import { TableLabeling } from '@/labeling/TableLabeling';
import { ShareInNetworkDialog } from '@/sharing/ShareInNetworkDialog';
import { formatDate } from '@/training/format';
import { loadSource, saveSource } from '@/training/settings';
import { AnalysisPanel } from './analysis/AnalysisPanel';
import type { RowsSource } from './analysis/rows/RowsView';
import { describeReport, ImportDialog, tableSize } from './ImportDialog';
import { PipelineEditor } from './pipeline/PipelineEditor';
import { accessOf, PrepAccessContext, prepRole } from './prepAccess';
import { PrepSidebar } from './PrepSidebar';
import { PrepToolbar, type SharedPrep, type ToolbarAction } from './PrepToolbar';
import { ReadinessPanel } from './readiness/ReadinessPanel';
import { firstFailedStep, stepSpec } from './steps';
import { DataTable } from './table/DataTable';
import { formatCount } from './table/format';
import { useDataPrep, type DataPrepController } from './useDataPrep';
import { useDataResources, type DataResources } from './useDataResources';
import classes from './DataPage.module.css';

type View = 'steps' | 'data' | 'analysis' | 'readiness';
type RowsView = 'all' | 'open';

/** The layout is chosen before the first paint, so it does not jump. */
const MEDIA_OPTIONS = { getInitialValueInEffect: false };
const LAST_PREP_KEY = 'brickdnn:data-prep';

function readLastPrep(): number | null {
  try {
    const value = Number(localStorage.getItem(LAST_PREP_KEY));
    return Number.isInteger(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeLastPrep(id: number | null): void {
  try {
    if (id === null) {
      localStorage.removeItem(LAST_PREP_KEY);
    } else {
      localStorage.setItem(LAST_PREP_KEY, String(id));
    }
  } catch {
    // Storage unavailable: the page simply opens the first preparation next time.
  }
}

function parseId(value: string | undefined): number | null {
  if (value === undefined || !/^\d+$/.test(value)) {
    return null;
  }
  return Number(value);
}

/** `base`, or "base 2", "base 3" … if a preparation has that name already. */
function uniqueName(base: string, preps: DataPrep[]): string {
  const taken = new Set(preps.map((prep) => prep.name.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n += 1) {
    name = `${base} ${n}`;
  }
  return name;
}

function slug(text: string): string {
  return (
    text
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 60) || 'prepared_data'
  );
}

const DOWNLOAD_NAMES: Record<PrepDownloadFormat, (base: string) => string> = {
  csv: (base) => `${base}.csv`,
  recipe: (base) => `${base}.recipe.json`,
  python: (base) => `${base}_prepare.py`,
};

/** "14 features, 2 classes" for an exported dataset. */
function datasetSummary(dataset: Dataset): string {
  const { num_features: features, num_classes: classes_, target_kind: kind } = dataset.info;
  const parts: string[] = [];
  if (typeof features === 'number') {
    parts.push(
      i18n.t('ui.training.format.features', {
        count: features,
        n: features.toLocaleString(currentLocale()),
      })
    );
  }
  if (kind === 'number') {
    parts.push(i18n.t('ui.training.format.numericTarget'));
  } else if (typeof classes_ === 'number') {
    parts.push(
      i18n.t('ui.training.format.classes', {
        count: classes_,
        n: classes_.toLocaleString(currentLocale()),
      })
    );
  }
  return parts.join(', ');
}

interface ReusedDatasetProps {
  /** When the dataset was made. */
  created: string;
  /** What the notification says besides (where the dataset is listed, that it is selected). */
  text: ReactNode;
  /** "Train with it", if offered. */
  train?: ReactNode;
  onExportAgain: () => void;
}

/**
 * The message of an export that returned the dataset made before, as nothing that decides
 * its files changed since; "Export again" makes a new one all the same.
 */
function ReusedDataset({ created, text, train, onExportAgain }: ReusedDatasetProps) {
  return (
    <>
      <Text size="sm">
        {i18n.t('ui.data.DataPage.usingTheDatasetFrom', { date: formatDate(created) })} {text}
      </Text>
      <Group gap="xs" mt={6}>
        {train}
        <Button size="compact-sm" variant="subtle" onClick={onExportAgain}>
          {i18n.t('ui.data.DataPage.exportAgain')}
        </Button>
      </Group>
    </>
  );
}

/**
 * The Data tab: import data files, prepare them step by step with a live preview and analysis,
 * and turn the result into a training dataset. Visitors without an account look at the example
 * table of the guest demo and its preparation, read only (docs/design/wireframe.md 1.5).
 */
export function DataPage() {
  useTranslation();
  const { user, ready } = useAuth();
  const resources = useDataResources(Boolean(user), ready && !user);
  const { status } = resources;

  if (!status) {
    return (
      <Center h={PAGE_HEIGHT} px="md">
        {resources.statusError ? (
          <Message
            icon={<IconPlugConnectedX size={24} />}
            color="red"
            title={i18n.t('ui.data.DataPage.cannotReachTheBackend')}
            actions={
              <Button onClick={resources.reloadStatus}>
                {i18n.t('ui.data.DataPage.tryAgain')}
              </Button>
            }
          >
            {resources.statusError}
          </Message>
        ) : (
          <Loader />
        )}
      </Center>
    );
  }
  if (!status.available) {
    return <Unavailable status={status} onRetry={resources.reloadStatus} />;
  }
  if (!ready) {
    return (
      <Center h={PAGE_HEIGHT}>
        <Loader />
      </Center>
    );
  }
  return <Workspace resources={resources} status={status} guest={!user} />;
}

// --------------------------------------------------------------------------
// States without a workspace
// --------------------------------------------------------------------------

function Message({
  icon,
  color,
  title,
  children,
  actions,
}: {
  icon: ReactNode;
  color?: string;
  title: string;
  children: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Stack align="center" ta="center" gap="sm" maw={480} mx="auto">
      <ThemeIcon size={48} radius="xl" variant="transparent" color={color}>
        {icon}
      </ThemeIcon>
      <Title order={3}>{title}</Title>
      <Text size="sm" c="dimmed" component="div">
        {children}
      </Text>
      {actions && (
        <Group justify="center" gap="xs" mt="xs">
          {actions}
        </Group>
      )}
    </Stack>
  );
}

function Unavailable({ status, onRetry }: { status: DataStatus; onRetry: () => void }) {
  useTranslation();
  const missingPackages = status.enabled;
  return (
    <Center h={PAGE_HEIGHT} px="md">
      <Message
        icon={<IconDatabaseOff size={24} />}
        color={missingPackages ? 'yellow' : 'gray'}
        title={i18n.t('ui.data.DataPage.dataPreparationIsNotAvailable')}
        actions={
          missingPackages ? (
            <Button variant="default" onClick={onRetry}>
              {i18n.t('ui.data.DataPage.checkAgain')}
            </Button>
          ) : undefined
        }
      >
        <Text size="sm">
          {status.reason ??
            (status.enabled
              ? i18n.t('ui.data.DataPage.pandasIsNotInstalledOn')
              : i18n.t('ui.data.DataPage.dataPreparationIsSwitchedOff'))}
        </Text>
        {missingPackages && (
          <Stack gap={6} mt="md" ta="left">
            <Text size="sm">
              <Trans i18nKey="ui.data.DataPage.itNeedsPandasInThe" components={[<Code />]} />
            </Text>
            <Code block>{i18n.t('ui.data.DataPage.pipInstallRRequirementsTxt')}</Code>
            <Text size="sm">{i18n.t('ui.data.DataPage.thenRestartTheBackendAnd')}</Text>
          </Stack>
        )}
      </Message>
    </Center>
  );
}

// --------------------------------------------------------------------------
// Workspace
// --------------------------------------------------------------------------

interface WorkspaceProps {
  resources: DataResources;
  status: DataStatus;
  /** A visitor without an account: the examples of the guest demo, read only. */
  guest?: boolean;
}

function Workspace({ resources, status, guest = false }: WorkspaceProps) {
  useTranslation();
  const params = useParams();
  const navigate = useNavigate();
  const theme = useMantineTheme();
  const wide = useMediaQuery(`(min-width: ${theme.breakpoints.lg})`, true, MEDIA_OPTIONS);
  const split = useMediaQuery(`(min-width: ${theme.breakpoints.md})`, true, MEDIA_OPTIONS);
  const prepId = parseId(params.prepId);
  const invalidId = params.prepId !== undefined && prepId === null;
  const { catalog, preps, sources, putPrep, dropPrep, putSource, dropSource } = resources;
  const { putDataset, dropDataset } = resources;
  const prep = useDataPrep(prepId, { catalog, onSaved: putPrep, examples: guest });

  const [drawerOpened, drawer] = useDisclosure(false);
  const [importing, setImporting] = useState<{ key: number; file: File | null } | null>(null);
  const [dragging, setDragging] = useState(false);
  const dragDepth = useRef(0);
  const [busy, setBusy] = useState<ToolbarAction | null>(null);
  const busyRef = useRef(false);
  const [view, setView] = useState<View>('data');
  const [visited, setVisited] = useState<ReadonlySet<View>>(() => new Set<View>(['data']));
  const [column, setColumn] = useState<string | null>(null);
  // Data tab: all rows of the preview, or the rows without a target value to label them.
  const [rowsView, setRowsView] = useState<RowsView>(() =>
    // From the results page of a training: "Suggest open data" (?label=open&suggest=1).
    new URLSearchParams(window.location.search).get('label') === 'open' ? 'open' : 'all'
  );
  // Work that finishes after the page was left (an import, a new preparation) does not
  // navigate any more.
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const loaded = prep.prep;
  const [sharingPrep, setSharingPrep] = useState<DataPrep | null>(null);
  // The source of a preparation shared with the user is not in their own list.
  const sourceId = loaded?.source ?? null;
  const listedSource = useMemo(
    () => sources?.find((s) => s.id === sourceId) ?? null,
    [sources, sourceId]
  );
  const foreign = loaded !== null && prepRole(loaded) !== 'owner';
  const [foreignSource, setForeignSource] = useState<DataSource | null>(null);
  useEffect(() => {
    if (!foreign || sourceId === null || listedSource) {
      return undefined;
    }
    const controller = new AbortController();
    (guest ? api.exampleData.sources : api.data.sources)
      .get(sourceId, controller.signal)
      .then((result) => !controller.signal.aborted && setForeignSource(result))
      .catch(() => undefined); // The table details (rows, columns) are missing then.
    return () => controller.abort();
  }, [foreign, sourceId, listedSource, guest]);
  const source = listedSource ?? (foreignSource?.id === sourceId ? foreignSource : null);
  const access = useMemo(() => accessOf(loaded), [loaded?.role, loaded?.owner]);
  // The examples of the guest demo are nobody's to share: the toolbar has the note instead.
  const shared: SharedPrep | null =
    loaded && prepRole(loaded) !== 'owner' && !loaded.example
      ? {
          owner: loaded.owner,
          role: prepRole(loaded) === 'editor' ? 'editor' : 'viewer',
          projects: loaded.shared_in,
        }
      : null;

  // ---------------------------------------------------------------- navigation state
  useEffect(() => {
    if (loaded) {
      writeLastPrep(loaded.id);
    }
  }, [loaded?.id]);

  useEffect(() => {
    if (prep.notFound && prepId !== null) {
      if (readLastPrep() === prepId) {
        writeLastPrep(null);
      }
      dropPrep(prepId);
    }
  }, [prep.notFound, prepId, dropPrep]);

  useEffect(() => setColumn(null), [prepId]);

  // Changes are saved automatically; Ctrl+S saves at once (also while typing in a field)
  // instead of opening the browser's "Save page" dialog.
  useHotkeys([['mod+S', () => prep.flush().catch(() => undefined)]], []);

  const showView = useCallback((next: View) => {
    setView(next);
    setVisited((current) => (current.has(next) ? current : new Set([...current, next])));
  }, []);

  // ---------------------------------------------------------------- import
  const openImport = (file: File | null = null) => {
    drawer.close();
    setImporting({ key: Date.now(), file });
  };

  /** `signal`: do not open the new preparation if it is aborted meanwhile. */
  const createPrep = async (
    from: { id: number; name: string },
    copy?: Pick<DataPrep, 'name' | 'steps' | 'settings'>,
    signal?: AbortSignal
  ) => {
    const name = uniqueName(
      copy ? i18n.t('ui.data.DataPage.copyOf', { name: copy.name }) : from.name,
      preps ?? []
    );
    try {
      const created = await api.data.preps.create({
        name,
        source: from.id,
        ...(copy ? { steps: copy.steps, settings: copy.settings } : {}),
      });
      putPrep(created);
      if (!mounted.current || signal?.aborted) {
        return;
      }
      drawer.close();
      navigate(`/data/${created.id}`);
    } catch (error) {
      notifications.show({
        color: 'red',
        title: i18n.t('ui.data.DataPage.cannotCreateThePreparation'),
        message: (error as Error).message,
      });
    }
  };

  const onImported = async (imported: DataSource, openNew: boolean, signal: AbortSignal) => {
    putSource(imported);
    if (imported.report.warnings.length === 0) {
      notifications.show({
        color: 'green',
        title: i18n.t('ui.data.DataPage.imported', { name: imported.name }),
        message: i18n.t('ui.data.DataPage.readAs', {
          tableSize: tableSize(imported.n_rows, imported.n_columns),
          describeReport: describeReport(imported.report),
        }),
      });
    }
    if (openNew) {
      await createPrep(imported, undefined, signal);
    }
  };

  // Visitors cannot import: dropping a file does nothing for them.
  const hasFiles = (event: React.DragEvent) =>
    !guest && Array.from(event.dataTransfer.types).includes('Files');
  const dropHandlers = {
    onDragEnter: (event: React.DragEvent) => {
      if (!hasFiles(event) || importing) {
        return;
      }
      event.preventDefault();
      dragDepth.current += 1;
      setDragging(true);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!hasFiles(event) || importing) {
        return;
      }
      dragDepth.current -= 1;
      if (dragDepth.current <= 0) {
        dragDepth.current = 0;
        setDragging(false);
      }
    },
    onDragOver: (event: React.DragEvent) => {
      if (hasFiles(event) && !importing) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    },
    onDrop: (event: React.DragEvent) => {
      if (!hasFiles(event) || importing) {
        return;
      }
      event.preventDefault();
      dragDepth.current = 0;
      setDragging(false);
      const file = event.dataTransfer.files[0];
      if (file) {
        openImport(file);
      }
    },
  };

  // ---------------------------------------------------------------- preparations
  const renamePrep = (target: DataPrep) => {
    const current = target.id === prepId;
    let value = current ? prep.name : target.name;
    modals.openConfirmModal({
      title: i18n.t('ui.data.DataPage.renamePreparation'),
      children: (
        <TextInput
          data-autofocus
          label={i18n.t('ui.data.DataPage.name')}
          defaultValue={value}
          maxLength={120}
          onChange={(event) => {
            value = event.currentTarget.value;
          }}
        />
      ),
      labels: {
        confirm: i18n.t('ui.data.DataPage.save'),
        cancel: i18n.t('ui.data.DataPage.cancel'),
      },
      onConfirm: async () => {
        const name = value.trim();
        if (!name) {
          return;
        }
        if (current) {
          prep.setName(name);
          return;
        }
        try {
          putPrep(await api.data.preps.update(target.id, { name }));
        } catch (error) {
          notifications.show({
            color: 'red',
            title: i18n.t('ui.data.DataPage.cannotRenameThePreparation'),
            message: (error as Error).message,
          });
        }
      },
    });
  };

  const duplicatePrep = (target: DataPrep) => {
    const from = { id: target.source, name: target.source_name };
    if (target.id === prepId && prep.settings) {
      void createPrep(from, { name: prep.name, steps: prep.steps, settings: prep.settings });
    } else {
      void createPrep(from, target);
    }
  };

  const deletePrep = (target: DataPrep) => {
    const current = target.id === prepId;
    const name = current ? prep.name : target.name;
    modals.openConfirmModal({
      title: i18n.t('ui.data.DataPage.delete', { name }),
      children: <Text size="sm">{i18n.t('ui.data.DataPage.itsStepsAndSettingsAre')}</Text>,
      labels: {
        confirm: i18n.t('ui.data.DataPage.delete2'),
        cancel: i18n.t('ui.data.DataPage.cancel'),
      },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          if (current) {
            // Keep the changes if deleting fails.
            await prep.flush().catch(() => undefined);
          }
          await api.data.preps.remove(target.id);
        } catch (error) {
          if (!(error instanceof ApiError && error.status === 404)) {
            notifications.show({
              color: 'red',
              title: i18n.t('ui.data.DataPage.cannotDeleteThePreparation'),
              message: (error as Error).message,
            });
            return;
          }
        }
        dropPrep(target.id);
        if (current) {
          prep.discard();
          writeLastPrep(null);
          navigate('/data', { replace: true });
        }
      },
    });
  };

  const sourceRenamed = (renamed: DataSource) => {
    putSource(renamed);
    preps
      ?.filter((p) => p.source === renamed.id)
      .forEach((p) => putPrep({ ...p, source_name: renamed.name }));
  };

  // ---------------------------------------------------------------- export & downloads
  /** The readiness of the full pipeline, if the preview is up to date. */
  const freshReadiness =
    prep.preview && !prep.previewing && !prep.previewError && prep.upto === null
      ? prep.preview.readiness
      : null;

  const run = async (action: ToolbarAction, task: () => Promise<void>) => {
    if (busyRef.current || prepId === null) {
      return;
    }
    busyRef.current = true;
    setBusy(action);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  const saveFirst = async (): Promise<boolean> => {
    try {
      await prep.flush();
      return true;
    } catch (error) {
      notifications.show({
        color: 'red',
        title: i18n.t('ui.data.DataPage.cannotSaveThePreparation'),
        message: (error as Error).message,
      });
      return false;
    }
  };

  /**
   * Opens the training panel in the builder with the dataset selected. `exportAgain`: the
   * export returned the dataset made before (nothing changed); the notification says so and
   * offers a new export all the same.
   */
  const trainWith = (
    dataset: Pick<Dataset, 'id' | 'name' | 'created_at'> & Partial<Pick<Dataset, 'info'>>,
    exportAgain?: () => void
  ) => {
    // Remembered for a builder that is opened now; one that is open already (the
    // notification outlives this page) gets the dataset with the navigation state.
    saveSource({ ...loadSource(), tab: 'upload', upload: dataset.id });
    navigate('/', { state: { openTraining: true, dataset: dataset.id } });
    const summary = dataset.info ? datasetSummary(dataset as Dataset) : '';
    const selected = i18n.t('ui.data.DataPage.isSelectedInTheTraining', {
      name: dataset.name,
      value: summary ? ` (${summary})` : '',
    });
    const id = `selected-${dataset.id}`;
    notifications.hide(id); // a new one replaces it
    notifications.show({
      id,
      color: 'green',
      title: i18n.t('ui.data.DataPage.trainingDataSelected'),
      ...(exportAgain
        ? {
            autoClose: 10000,
            message: (
              <ReusedDataset
                created={dataset.created_at}
                text={selected}
                onExportAgain={() => {
                  notifications.hide(id);
                  exportAgain();
                }}
              />
            ),
          }
        : { message: selected }),
    });
  };

  /** `force`: a new dataset even if nothing changed since the last one ("Export again"). */
  const exportDataset = (then: 'notify' | 'train', force = false) =>
    run(then === 'train' ? 'train' : 'export', async () => {
      if (freshReadiness && !freshReadiness.ready) {
        const errors = freshReadiness.issues.filter((issue) => issue.severity === 'error').length;
        showView('readiness');
        notifications.show({
          color: 'orange',
          title: i18n.t('ui.data.DataPage.notReadyForTrainingYet'),
          message:
            errors === 1
              ? i18n.t('ui.data.DataPage.fixTheProblemListedUnder')
              : i18n.t('ui.data.DataPage.fixTheProblemsListedUnder', { errors }),
        });
        return;
      }
      if (!(await saveFirst())) {
        return;
      }
      let dataset: ExportedDataset;
      try {
        dataset = await api.data.preps.export(prepId!, { force });
      } catch (error) {
        // The server checks the readiness again and lists the problems.
        const notReady =
          error instanceof ApiError &&
          error.status === 400 &&
          Array.isArray((error.data as { issues?: unknown } | null)?.issues);
        if (notReady) {
          showView('readiness');
        }
        notifications.show({
          color: 'red',
          title: notReady
            ? i18n.t('ui.data.DataPage.notReadyForTraining')
            : i18n.t('ui.data.DataPage.cannotCreateTheTrainingDataset'),
          message: (error as Error).message,
        });
        return;
      }
      // A reused dataset is listed already (where it was, by its date).
      if (!dataset.reused) {
        putDataset(dataset);
        prep.addDataset(dataset);
        if (loaded) {
          const listed = preps?.find((p) => p.id === loaded.id) ?? loaded;
          putPrep({
            ...listed,
            datasets: [
              { id: dataset.id, name: dataset.name, created_at: dataset.created_at },
              ...listed.datasets.filter((d) => d.id !== dataset.id),
            ],
          });
        }
      }
      const exportAgain = dataset.reused ? () => void exportDataset(then, true) : undefined;
      if (then === 'train') {
        trainWith(dataset, exportAgain);
        return;
      }
      const id = `dataset-${dataset.id}`;
      const listed = (
        <>
          {i18n.t('ui.data.DataPage.isListedUnderYourData', { name: dataset.name })}
          {dataset.mine === false &&
            i18n.t('ui.data.DataPage.sharedWithYouItBelongs', { owner: dataset.owner })}
          .
        </>
      );
      const trainButton = (
        <Anchor
          component="button"
          type="button"
          size="sm"
          fw={550}
          onClick={() => {
            notifications.hide(id);
            trainWith(dataset);
          }}
        >
          {i18n.t('ui.data.DataPage.trainWithIt')}
        </Anchor>
      );
      notifications.hide(id); // a new one replaces it
      notifications.show({
        id,
        color: 'green',
        title: dataset.reused
          ? i18n.t('ui.data.DataPage.trainingDatasetUnchanged')
          : i18n.t('ui.data.DataPage.trainingDatasetCreated'),
        autoClose: 10000,
        message: exportAgain ? (
          <ReusedDataset
            created={dataset.created_at}
            text={listed}
            train={trainButton}
            onExportAgain={() => {
              notifications.hide(id);
              exportAgain();
            }}
          />
        ) : (
          <>
            <Text size="sm">{listed}</Text>
            <Group mt={6}>{trainButton}</Group>
          </>
        ),
      });
    });

  const download = (format: PrepDownloadFormat) =>
    run(format, async () => {
      if (!(await saveFirst())) {
        return;
      }
      try {
        const file = await api.data.preps.download(prepId!, format);
        downloadBlob(file.filename ?? DOWNLOAD_NAMES[format](slug(prep.name)), file.blob);
      } catch (error) {
        notifications.show({
          color: 'red',
          title: i18n.t('ui.data.DataPage.downloadFailed'),
          message: (error as Error).message,
        });
      }
    });

  // ---------------------------------------------------------------- editing from the panels
  // On small screens the step list is on another tab, so added steps are confirmed (once
  // for all steps added together, e.g. by "Fix all").
  const added = useRef<string[]>([]);
  const addStep = (step: NewStep) => {
    const id = prep.addStep(step);
    if (!id || !catalog || split) {
      return;
    }
    added.current.push(stepSpec(catalog, step.type)?.label ?? step.type);
    if (added.current.length === 1) {
      queueMicrotask(() => {
        const labels = added.current;
        added.current = [];
        notifications.show({
          message:
            labels.length === 1
              ? i18n.t('ui.data.DataPage.addedToTheSteps', { value: labels[0] })
              : i18n.t('ui.data.DataPage.addedSteps', { length: labels.length }),
          autoClose: 2500,
        });
      });
    }
  };

  const setTarget = (target: string) => {
    if (prep.settings) {
      prep.setSettings({ ...prep.settings, target });
    }
  };

  const showColumn = (name: string) => {
    setColumn(name);
    showView('analysis');
  };

  const labelRows = () => {
    setRowsView('open');
    showView('data');
  };

  // A label set was started: its step brings the labels into the data (and a new target).
  const labelingStarted = (labelSet: LabelSet) => {
    if (prep.settings && prep.settings.target !== labelSet.target) {
      prep.setSettings({ ...prep.settings, target: labelSet.target });
    }
    if (!prep.steps.some((step) => step.type === 'apply_labels')) {
      addStep({ type: 'apply_labels', params: { label_set: labelSet.id } });
    }
  };

  const datasetDeleted = (id: number) => {
    dropDataset(id);
    prep.removeDataset(id);
    for (const listed of preps ?? []) {
      if (listed.datasets.some((dataset) => dataset.id === id)) {
        putPrep({ ...listed, datasets: listed.datasets.filter((dataset) => dataset.id !== id) });
      }
    }
  };

  // ---------------------------------------------------------------- render
  const sidebar = (
    <PrepSidebar
      guest={guest}
      preps={preps}
      sources={sources}
      error={resources.listsError}
      onRetry={resources.retry}
      currentId={prepId}
      currentName={loaded ? prep.name : null}
      currentSourceId={loaded?.source ?? null}
      onNavigate={drawer.close}
      onImport={() => openImport()}
      onNewPrep={(s) => void createPrep(s)}
      onRenamePrep={renamePrep}
      onDuplicatePrep={duplicatePrep}
      onDeletePrep={deletePrep}
      onSharePrep={setSharingPrep}
      onSourceRenamed={sourceRenamed}
      onSourceDeleted={dropSource}
      datasets={resources.datasets}
      datasetsError={resources.datasetsError}
      onTrainDataset={trainWith}
      onDatasetDeleted={datasetDeleted}
    />
  );

  let main: ReactNode;
  if (invalidId || prep.notFound) {
    main = <NotFound />;
  } else if (prepId === null) {
    if (resources.listsError) {
      main = (
        <Center className={classes.empty}>
          <Message
            icon={<IconAlertTriangle size={24} />}
            color="red"
            title={i18n.t('ui.data.DataPage.cannotLoadYourData')}
            actions={
              <Button onClick={resources.retry}>{i18n.t('ui.data.DataPage.tryAgain')}</Button>
            }
          >
            {resources.listsError}
          </Message>
        </Center>
      );
    } else if (preps === null || sources === null) {
      main = (
        <Center className={classes.empty}>
          <Loader />
        </Center>
      );
    } else if (preps.length > 0) {
      const last = readLastPrep();
      const target =
        preps.find((p) => p.id === last) ?? preps.find((p) => prepRole(p) === 'owner') ?? preps[0];
      main = <Navigate replace to={`/data/${target.id}`} />;
    } else if (guest) {
      main = <GuestEmpty />;
    } else {
      main = (
        <Welcome
          sources={sources}
          maxUploadMb={status.max_upload_mb}
          onImport={() => openImport()}
          onNewPrep={(s) => void createPrep(s)}
        />
      );
    }
  } else if (prep.loadError) {
    main = (
      <Center className={classes.empty}>
        <Message
          icon={<IconAlertTriangle size={24} />}
          color="red"
          title={i18n.t('ui.data.DataPage.cannotLoadThePreparation')}
          actions={<Button onClick={prep.reload}>{i18n.t('ui.data.DataPage.tryAgain')}</Button>}
        >
          {prep.loadError}
        </Message>
      </Center>
    );
  } else if (!loaded || !prep.settings) {
    main = (
      <Center className={classes.empty}>
        <Loader />
      </Center>
    );
  } else {
    main = (
      <PrepAccessContext.Provider value={access}>
        <PrepToolbar
          guest={guest}
          shared={shared}
          name={prep.name}
          onNameChange={prep.setName}
          source={source}
          sourceName={source?.name ?? loaded.source_name}
          saveStatus={prep.saveStatus}
          saveError={prep.saveError}
          onRetrySave={prep.retrySave}
          busy={busy}
          onDownload={(format) => void download(format)}
          onExport={() => void exportDataset('notify')}
          onTrain={() => void exportDataset('train')}
          onOpenSidebar={wide ? null : drawer.open}
        />
        <PrepContent
          key={prepId}
          guest={guest}
          prep={prep}
          resources={resources}
          source={source}
          // Combine steps read the owner's tables: others only see the main one.
          editorSources={foreign ? (source ? [source] : []) : (sources ?? [])}
          split={split}
          view={view}
          visited={visited}
          onViewChange={showView}
          column={column}
          onColumnChange={setColumn}
          onAddStep={addStep}
          onSetTarget={setTarget}
          onShowColumn={showColumn}
          rowsView={rowsView}
          onRowsViewChange={setRowsView}
          onLabelRows={!guest && !foreign ? labelRows : undefined}
          onLabelingStarted={labelingStarted}
          onExport={() => void exportDataset('notify')}
          exporting={busy === 'export'}
          onTrain={() => void exportDataset('train')}
          training={busy === 'train'}
          onTrainDataset={trainWith}
        />
      </PrepAccessContext.Provider>
    );
  }

  return (
    <Box className={classes.page} style={{ height: PAGE_HEIGHT }} {...dropHandlers}>
      {wide && (
        <aside
          className={classes.sidebar}
          aria-label={i18n.t('ui.data.DataPage.preparationsAndTables')}
        >
          {sidebar}
        </aside>
      )}
      <div className={classes.main}>{main}</div>

      {!wide && (
        <Drawer
          opened={drawerOpened}
          onClose={drawer.close}
          title={i18n.t('ui.data.DataPage.data')}
          size={300}
          classNames={{ body: classes.drawerBody }}
        >
          {sidebar}
        </Drawer>
      )}
      {importing && (
        <ImportDialog
          key={importing.key}
          opened
          onClose={() => setImporting(null)}
          initialFile={importing.file}
          maxUploadMb={status.max_upload_mb}
          fileTypes={status.file_types}
          urlImport={status.url_import ?? false}
          hubImport={status.huggingface ?? false}
          currentPrepName={loaded ? prep.name : null}
          onImported={onImported}
        />
      )}
      {sharingPrep && (
        <ShareInNetworkDialog
          kind="prep"
          item={sharingPrep}
          datasets={sharingPrep.datasets}
          onClose={() => setSharingPrep(null)}
          onChange={(sharedIn) => {
            const listed = preps?.find((p) => p.id === sharingPrep.id) ?? sharingPrep;
            putPrep({ ...listed, shared_in: sharedIn });
          }}
        />
      )}
      {dragging && (
        <div className={classes.dropOverlay} aria-hidden>
          <Stack align="center" gap="xs">
            <IconTableImport size={36} color="var(--mantine-primary-color-filled)" />
            <Text fw={600}>{i18n.t('ui.data.DataPage.dropTheFileToImport')}</Text>
          </Stack>
        </div>
      )}
    </Box>
  );
}

function NotFound() {
  useTranslation();
  return (
    <Center className={classes.empty}>
      <Message
        icon={<IconAlertTriangle size={24} />}
        color="gray"
        title={i18n.t('ui.data.DataPage.preparationNotFound')}
        actions={
          <Button component={Link} to="/data" replace>
            {i18n.t('ui.data.DataPage.showMyPreparations')}
          </Button>
        }
      >
        {i18n.t('ui.data.DataPage.thisPreparationDoesNotExist')}
      </Message>
    </Center>
  );
}

/** A visitor on a server without the example table (not seeded, or data preparation off). */
function GuestEmpty() {
  useTranslation();
  return (
    <div className={classes.empty}>
      <Message
        icon={<IconTableImport size={24} />}
        title={i18n.t('guest.data.emptyTitle')}
        actions={
          <Button component={Link} to="/login" state={{ from: '/data' }}>
            {i18n.t('auth.logIn')}
          </Button>
        }
      >
        <Text size="sm" c="dimmed">
          {i18n.t('guest.data.empty')}
        </Text>
      </Message>
    </div>
  );
}

function Welcome({
  sources,
  maxUploadMb,
  onImport,
  onNewPrep,
}: {
  sources: DataSource[];
  maxUploadMb: number;
  onImport: () => void;
  onNewPrep: (source: DataSource) => void;
}) {
  useTranslation();
  return (
    <div className={classes.empty}>
      <Message
        icon={<IconTableImport size={24} />}
        title={i18n.t('ui.data.DataPage.prepareDataForTraining')}
        actions={
          <Button leftSection={<IconFileImport size={16} />} onClick={onImport}>
            {i18n.t('ui.data.DataPage.importData')}
          </Button>
        }
      >
        <Text size="sm" c="dimmed">
          {i18n.t('ui.data.DataPage.importACsvExcelJson', { maxUploadMb })}
        </Text>
        {sources.length > 0 && (
          <Stack gap={6} mt="lg" align="center">
            <Text size="sm">{i18n.t('ui.data.DataPage.orStartWithATable')}</Text>
            <Group gap="xs" justify="center">
              {sources.map((s) => (
                <Button
                  key={s.id}
                  size="sm"
                  variant="default"
                  leftSection={<IconPlus size={14} />}
                  onClick={() => onNewPrep(s)}
                >
                  {s.name}
                </Button>
              ))}
            </Group>
          </Stack>
        )}
        {/* The way on without own data: the built-in datasets are chosen in the builder. */}
        <Text size="sm" c="dimmed" mt="lg">
          {i18n.t('ui.data.DataPage.noDataYet')}{' '}
          <Anchor component={Link} to={EDITOR_PATH} size="sm">
            {i18n.t('ui.data.DataPage.startInTheBuilder')}
          </Anchor>
        </Text>
      </Message>
    </div>
  );
}

// --------------------------------------------------------------------------
// Editor and results
// --------------------------------------------------------------------------

interface PrepContentProps {
  /** The examples of the guest demo: their analysis comes from `/api/examples/data/`. */
  guest?: boolean;
  prep: DataPrepController;
  resources: DataResources;
  source: DataSource | null;
  /** The tables combine steps can choose from. */
  editorSources: DataSource[];
  /** Editor and results side by side (otherwise as tabs). */
  split: boolean;
  view: View;
  visited: ReadonlySet<View>;
  onViewChange: (view: View) => void;
  column: string | null;
  onColumnChange: (column: string | null) => void;
  onAddStep: (step: NewStep) => void;
  onSetTarget: (column: string) => void;
  onShowColumn: (column: string) => void;
  /** Data tab: all rows, or the rows without a target value (labeling, own data only). */
  rowsView: RowsView;
  onRowsViewChange: (view: RowsView) => void;
  /** Label the rows without a target value; missing for guests and shared preparations. */
  onLabelRows?: () => void;
  onLabelingStarted: (labelSet: LabelSet) => void;
  onExport: () => void;
  exporting: boolean;
  /** "Train with this data" (creates the dataset and opens the builder) and its progress. */
  onTrain: () => void;
  training: boolean;
  /** Train with a dataset made from the preparation before. */
  onTrainDataset: (dataset: DataPrep['datasets'][number]) => void;
}

function PrepContent(props: PrepContentProps) {
  useTranslation();
  const { prep, resources, source, split, view, visited, onViewChange } = props;
  const { catalog, catalogError } = resources;
  const result = prep.preview;
  const settings = prep.settings!;
  const sourceColumns = useMemo(
    () => source?.columns.map(({ name, kind }) => ({ name, kind })) ?? [],
    [source]
  );
  const tab: View = split && view === 'steps' ? 'data' : view;
  const errors = result?.readiness.issues.filter((issue) => issue.severity === 'error').length;
  // A failed step blocks the export even while the readiness shown is older than that.
  const failedIndex = firstFailedStep(prep.steps, prep.reports);
  const exportBlocked =
    failedIndex >= 0 && catalog
      ? i18n.t('ui.data.DataPage.stepNamedFailed', {
          number: failedIndex + 1,
          label:
            stepSpec(catalog, prep.steps[failedIndex].type)?.label ?? prep.steps[failedIndex].type,
        })
      : failedIndex >= 0
        ? i18n.t('ui.data.DataPage.stepFailed', { number: failedIndex + 1 })
        : null;
  // The last result stays visible while a new one is computed, slightly faded.
  const stale = (prep.previewing && result !== null) || undefined;
  // The Rows view analyses what the preview shows: the same steps, settings and step.
  const pipelineNow = useRef({ steps: prep.steps, settings, upto: prep.upto });
  pipelineNow.current = { steps: prep.steps, settings, upto: prep.upto };
  const prepId = prep.prep?.id ?? null;
  const changeSplit = prep.changeSplit;
  const preps = props.guest ? api.exampleData.preps : api.data.preps;
  const rowsSource = useMemo<RowsSource | undefined>(
    () =>
      prepId === null
        ? undefined
        : {
            revision: result,
            load: (body, signal) => preps.rows(prepId, { ...pipelineNow.current, ...body }, signal),
            similar: (body, signal) =>
              preps.similar(prepId, { ...pipelineNow.current, ...body }, signal),
            onChangeSplit: changeSplit,
          },
    [prepId, result, changeSplit, preps]
  );

  const editor = catalog ? (
    <PipelineEditor
      catalog={catalog}
      steps={prep.steps}
      onStepsChange={prep.setSteps}
      settings={settings}
      onSettingsChange={prep.setSettings}
      reports={prep.reports}
      sourceColumns={sourceColumns}
      sources={props.editorSources}
      currentSourceId={prep.prep!.source}
      upto={prep.upto}
      onUptoChange={prep.setUpto}
      previewing={prep.previewing}
      task={result?.task ?? null}
      splitCounts={result?.profile.split_counts ?? result?.readiness.split_counts ?? null}
      splitInfo={result?.split ?? null}
    />
  ) : catalogError ? (
    <Alert
      color="red"
      icon={<StatusGlyph kind="failed" />}
      title={i18n.t('ui.data.DataPage.cannotLoadTheStepTypes')}
    >
      <Text size="sm">{catalogError}</Text>
      <Button size="compact-sm" variant="default" mt="xs" onClick={resources.retry}>
        {i18n.t('ui.data.DataPage.tryAgain')}
      </Button>
    </Alert>
  ) : (
    <Center py="xl">
      <Loader size="sm" />
    </Center>
  );

  const body = (content: (preview: PreviewResult) => ReactNode, padded = true) => {
    if (!result) {
      return prep.previewError ? (
        <Box p="sm">
          <PreviewError message={prep.previewError} onRetry={prep.retryPreview} />
        </Box>
      ) : (
        <Center py={60}>
          <Stack align="center" gap="xs">
            <Loader />
            <Text size="sm" c="dimmed">
              {i18n.t('ui.data.DataPage.runningThePreparation')}
            </Text>
          </Stack>
        </Center>
      );
    }
    return padded ? <div className={classes.panelPadded}>{content(result)}</div> : content(result);
  };

  const tabs = (
    <Tabs
      value={tab}
      onChange={(value) => value && onViewChange(value as View)}
      keepMounted={false}
      className={classes.tabs}
    >
      <div className={classes.tabBar}>
        <RegisterList className={classes.tabList}>
          {!split && (
            <Tabs.Tab value="steps" rightSection={String(prep.steps.length)}>
              {i18n.t('ui.data.DataPage.steps')}
            </Tabs.Tab>
          )}
          <Tabs.Tab value="data">{i18n.t('ui.data.DataPage.data')}</Tabs.Tab>
          <Tabs.Tab value="analysis">{i18n.t('ui.data.DataPage.analysis')}</Tabs.Tab>
          <Tabs.Tab
            value="readiness"
            rightSection={
              errors ? (
                // The tab's name is its text and then the count: "Readiness, 2 problems". The
                // hidden text is one piece (names drop the spaces at the edges of elements).
                <span className={classes.problemCount}>
                  <span aria-hidden>{errors}</span>
                  <VisuallyHidden>
                    {`, ${errors} ${
                      errors === 1
                        ? i18n.t('ui.data.DataPage.problem')
                        : i18n.t('ui.data.DataPage.problems')
                    }`}
                  </VisuallyHidden>
                </span>
              ) : result?.readiness.ready && !exportBlocked ? (
                <StatusGlyph kind="done" size={12} />
              ) : undefined
            }
          >
            {i18n.t('ui.data.DataPage.readiness')}
          </Tabs.Tab>
        </RegisterList>
        <PreviewStatus prep={prep} />
      </div>

      {(split || tab !== 'steps') && <Notices {...props} />}

      {!split && (
        <Tabs.Panel value="steps" keepMounted={visited.has('steps')} className={classes.panel}>
          <div className={classes.editorInner}>{editor}</div>
        </Tabs.Panel>
      )}
      <Tabs.Panel
        value="data"
        keepMounted={visited.has('data')}
        className={classes.panel}
        data-stale={stale}
      >
        {body(
          (preview) => (
            <RowsPanel
              {...props}
              preview={preview}
              sourceColumns={sourceColumns}
              table={
                <DataTable
                  sample={preview.sample}
                  profile={preview.profile}
                  target={settings.target}
                  onAddStep={props.onAddStep}
                  onSetTarget={props.onSetTarget}
                  onShowColumn={props.onShowColumn}
                />
              }
            />
          ),
          false
        )}
      </Tabs.Panel>
      <Tabs.Panel
        value="analysis"
        keepMounted={visited.has('analysis')}
        className={classes.panel}
        data-stale={stale}
      >
        {body((preview) => (
          <AnalysisPanel
            profile={preview.profile}
            before={preview.before}
            sample={preview.sample}
            target={settings.target}
            onRequestCompare={prep.requestCompare}
            onAddStep={props.onAddStep}
            column={props.column}
            onColumnChange={props.onColumnChange}
            rows={rowsSource}
          />
        ))}
      </Tabs.Panel>
      <Tabs.Panel
        value="readiness"
        keepMounted={visited.has('readiness')}
        className={classes.panel}
        data-stale={stale}
      >
        {body((preview) => (
          <ReadinessPanel
            readiness={preview.readiness}
            onAddStep={props.onAddStep}
            onChangeSplit={prep.changeSplit}
            onExport={props.onExport}
            exporting={props.exporting}
            onTrain={props.onTrain}
            training={props.training}
            datasets={prep.prep?.datasets}
            onTrainDataset={props.onTrainDataset}
            onLabelRows={props.onLabelRows}
            fixesDisabled={prep.previewing}
            exportBlocked={exportBlocked}
          />
        ))}
      </Tabs.Panel>
    </Tabs>
  );

  if (!split) {
    return <div className={classes.results}>{tabs}</div>;
  }
  return (
    <div className={classes.split}>
      <section className={classes.editor} aria-label={i18n.t('ui.data.DataPage.steps')}>
        <div className={classes.editorInner}>{editor}</div>
      </section>
      <section className={classes.results} aria-label={i18n.t('ui.data.DataPage.preview')}>
        {tabs}
      </section>
    </div>
  );
}

type RowsPanelProps = PrepContentProps & {
  preview: PreviewResult;
  sourceColumns: { name: string; kind: ColumnKind }[];
  table: ReactNode;
};

/**
 * The Data tab: the table of the preview, or (filter “Without target value”) the rows of the
 * imported table that have none, to label them (docs/design/labeling-concept.md, 5.4).
 */
function RowsPanel({
  prep,
  preview,
  sourceColumns,
  table,
  rowsView,
  onRowsViewChange,
  onLabelRows,
  onLabelingStarted,
}: RowsPanelProps) {
  useTranslation();
  const phone = usePhone();
  const target = prep.settings?.target ?? null;
  const missing = target
    ? (preview.profile.columns.find((column) => column.name === target)?.missing ?? 0)
    : null;
  const labeled = prep.steps.some((step) => step.type === 'apply_labels');
  // Labeling is offered where rows lack a target value, the table has no target yet, or the
  // preparation applies labels already.
  if (!onLabelRows || (!labeled && missing === 0)) {
    return <>{table}</>;
  }
  const shown = rowsView === 'open' ? 'open' : 'all';
  const labeling = (onClose?: () => void) =>
    prep.prep &&
    prep.settings && (
      <TableLabeling
        prep={prep.prep}
        settings={prep.settings}
        columns={sourceColumns}
        onStarted={onLabelingStarted}
        onChanged={prep.retryPreview}
        trainingUse={trainingUseOf(prep.steps)}
        onTrainingUseChange={(value) => prep.setSteps(withTrainingUse(prep.steps, value))}
        onClose={onClose}
      />
    );
  if (phone) {
    // A phone has no room for the table and a row next to each other: labeling fills the screen.
    const close = () => onRowsViewChange('all');
    return (
      <div className={classes.rowsPanel}>
        <div className={classes.rowsBar}>
          <Button
            variant="default"
            fullWidth
            leftSection={<IconTag size={16} />}
            aria-haspopup="dialog"
            onClick={() => onRowsViewChange('open')}
          >
            {missing !== null && missing > 0
              ? i18n.t('labeling.phone.labelRowsCount', { count: formatCount(missing) })
              : i18n.t('labeling.phone.labelRows')}
          </Button>
        </div>
        <div className={classes.rowsBody}>{table}</div>
        {/* Escape closes the sheets and dialogs over it, one at a time, not this one with them. */}
        <Modal.Root opened={shown === 'open'} onClose={close} fullScreen closeOnEscape={false}>
          <Modal.Content aria-label={i18n.t('labeling.table.startTitle')}>
            <div className={labelingClasses.screen}>{labeling(close)}</div>
          </Modal.Content>
        </Modal.Root>
      </div>
    );
  }
  return (
    <div className={classes.rowsPanel}>
      <div className={classes.rowsBar}>
        <SegmentedControl
          size="xs"
          aria-label={i18n.t('labeling.table.viewLabel')}
          value={shown}
          onChange={(value) => onRowsViewChange(value as RowsView)}
          data={[
            { value: 'all', label: i18n.t('labeling.table.filterAll') },
            {
              value: 'open',
              label:
                missing !== null && missing > 0
                  ? i18n.t('labeling.table.filterOpenCount', { count: formatCount(missing) })
                  : i18n.t('labeling.table.filterOpen'),
            },
          ]}
        />
      </div>
      <div className={classes.rowsBody}>{(shown === 'open' && labeling()) || table}</div>
    </div>
  );
}

/** The suggestions setting of the step “Apply labels” (concept 6.4: off by default). */
function trainingUseOf(steps: PipelineStep[]): { include: boolean; percent: number } {
  const step = steps.find((candidate) => candidate.type === 'apply_labels');
  const params = (step?.params ?? {}) as { use?: string; min_confidence?: number };
  return {
    include: params.use === 'suggestions',
    percent: Math.round((params.min_confidence ?? 0.95) * 100),
  };
}

function withTrainingUse(
  steps: PipelineStep[],
  value: { include: boolean; percent: number }
): PipelineStep[] {
  return steps.map((step) =>
    step.type === 'apply_labels'
      ? {
          ...step,
          params: {
            ...step.params,
            use: value.include ? 'suggestions' : 'confirmed',
            min_confidence: value.percent / 100,
          },
        }
      : step
  );
}

function PreviewStatus({ prep }: { prep: DataPrepController }) {
  useTranslation();
  const result = prep.preview;
  if (prep.previewing && result) {
    return (
      <Group gap={6} wrap="nowrap" ml="auto" style={{ flexShrink: 0 }}>
        <Loader size={12} />
        <Text size="xs" c="dimmed" visibleFrom="xs">
          {i18n.t('ui.data.DataPage.updating')}
        </Text>
      </Group>
    );
  }
  // The size of the table is not repeated here: the table and the analysis show it.
  return null;
}

function PreviewError({ message, onRetry }: { message: string; onRetry: () => void }) {
  useTranslation();
  return (
    <Alert
      color="red"
      icon={<StatusGlyph kind="failed" />}
      title={i18n.t('ui.data.DataPage.thePreviewFailed')}
    >
      <Text size="sm">{message}</Text>
      <Button size="compact-sm" variant="default" mt="xs" onClick={onRetry}>
        {i18n.t('ui.data.DataPage.tryAgain')}
      </Button>
    </Alert>
  );
}

/** What the user should know about the shown preview. */
function Notices({ prep, resources, split, onViewChange }: PrepContentProps) {
  useTranslation();
  const result = prep.preview;
  if (!result) {
    return null;
  }
  const { catalog } = resources;
  const label = (type: string) => (catalog && stepSpec(catalog, type)?.label) || type;
  const uptoIndex = prep.upto === null ? -1 : prep.steps.findIndex((step) => step.id === prep.upto);
  // Steps after the previewed one did not run; their reports are older.
  const failedIndex = firstFailedStep(
    uptoIndex >= 0 ? prep.steps.slice(0, uptoIndex + 1) : prep.steps,
    prep.reports
  );
  const failed = failedIndex >= 0 ? prep.steps[failedIndex] : null;
  const showSteps = !split && (
    <Button size="compact-sm" variant="default" mt={6} onClick={() => onViewChange('steps')}>
      {i18n.t('ui.data.DataPage.showSteps')}
    </Button>
  );

  return (
    <div className={classes.notices}>
      {prep.previewError && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Group gap="xs" justify="space-between">
            <Text size="sm">
              {i18n.t('ui.data.DataPage.thePreviewCouldNotBe', { previewError: prep.previewError })}
            </Text>
            <Button size="compact-sm" variant="default" onClick={prep.retryPreview}>
              {i18n.t('ui.data.DataPage.tryAgain')}
            </Button>
          </Group>
        </Alert>
      )}
      {failed && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">
            {i18n.t('ui.data.DataPage.stepFailedSoTheSteps', {
              value: failedIndex + 1,
              label: label(failed.type),
            })}
          </Text>
          {showSteps}
        </Alert>
      )}
      {uptoIndex >= 0 && !failed && (
        <Alert icon={<StatusGlyph kind="info" />} color="blue">
          <Group gap="xs" justify="space-between">
            <Text size="sm">
              {i18n.t('ui.data.DataPage.showingTheDataAfterStep', {
                value: uptoIndex + 1,
                label: label(prep.steps[uptoIndex].type),
              })}
            </Text>
            <Button size="compact-sm" variant="default" onClick={() => prep.setUpto(null)}>
              {i18n.t('ui.data.DataPage.showTheResultOfAll')}
            </Button>
          </Group>
        </Alert>
      )}
      {result.warnings.length > 0 && (
        <Alert color="yellow" icon={<StatusGlyph kind="warning" />}>
          {result.warnings.length === 1 ? (
            <Text size="sm">{result.warnings[0]}</Text>
          ) : (
            <List size="sm" spacing={2}>
              {result.warnings.map((warning) => (
                <List.Item key={warning}>{warning}</List.Item>
              ))}
            </List>
          )}
        </Alert>
      )}
    </div>
  );
}
