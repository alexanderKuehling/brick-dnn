import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconDots,
  IconDownload,
  IconKeyboard,
  IconPhotoPlus,
  IconPlayerPlay,
  IconPlus,
  IconSparkles,
  IconTag,
  IconTrash,
  IconUpload,
  IconUsers,
} from '@tabler/icons-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Center,
  Collapse,
  Drawer,
  Group,
  Loader,
  Menu,
  Radio,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  Textarea,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { useDisclosure, useMediaQuery } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  ApiError,
  type Label,
  type LabelFilter,
  type LabelInsights,
  type LabelItem,
  type LabelOrder,
  type LabelSet,
} from '@/api';
import { PAGE_HEIGHT } from '@/components/AppHeader';
import { ActionBar, type PageAction } from '@/components/layout';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { loadSource, saveSource } from '@/training/settings';
import { AcceptSuggestions, SuggestionsIntoTraining, type TrainingUse } from './BulkSuggestions';
import { ClassChips } from './ClassChips';
import { downloadLabels, ExportMenu, ImportLabelsDialog } from './Exchange';
import { JobNote } from './JobNote';
import { MaskEditor } from './MaskEditor';
import { ErrorSearchPanel, GroupsPanel, SpreadPanel } from './MorePanels';
import { countsText, KeysHint, SaveStatus, ShortcutsDialog, SuggestionNote } from './parts';
import { SuggestDialog } from './SuggestDialog';
import { TeamDialog } from './TeamDialog';
import { AddImagesDialog } from './UploadImagesDialog';
import { useLabelJob } from './useLabelJob';
import { useLabelSession } from './useLabelSession';
import { useLabelShortcuts, useShortcutSetting } from './useLabelShortcuts';
import classes from './ImageLabeling.module.css';

/** Confirmed images per class before a dataset can be made (labeling_images.MIN_PER_CLASS). */
export const MIN_PER_CLASS = 5;
const FILTERS: LabelFilter[] = ['open', 'suggested', 'confirmed', 'skipped', 'all'];
type Layout = 'single' | 'grid';

/** What a dataset still needs: none, two classes, or this many more images per class. */
export function blockedReason(labelSet: LabelSet): string | null {
  if (labelSet.classes.length < 2) {
    return i18n.t('labeling.images.needClasses');
  }
  if (labelSet.kind === 'segmentation') {
    // A dataset of masks needs two confirmed ones; the classes are counted in the pixels.
    return labelSet.counts.confirmed >= 2 ? null : i18n.t('labeling.masks.needMasks');
  }
  const counts = labelSet.classes
    .map((entry) => labelSet.class_counts[entry.name] ?? 0)
    .filter((count) => count > 0);
  if (counts.length < 2) {
    return i18n.t('labeling.images.needLabels', { count: MIN_PER_CLASS });
  }
  const missing = MIN_PER_CLASS - Math.min(...counts);
  return missing > 0 ? i18n.t('labeling.images.needLabels', { count: missing }) : null;
}

/** `/data/labels/:id`: labeling images (concept 5.3), in the editor template. */
export function ImageLabelingPage() {
  useTranslation();
  const params = useParams();
  const id = Number(params.id);
  const [labelSet, setLabelSet] = useState<LabelSet | null>(null);
  const [error, setError] = useState<{ status: number; message: string } | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    if (!Number.isInteger(id)) {
      setError({ status: 404, message: '' });
      return;
    }
    const controller = new AbortController();
    setError(null);
    api.labeling.sets
      .get(id, controller.signal)
      .then(setLabelSet)
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') {
          setError({
            status: reason instanceof ApiError ? reason.status : 0,
            message: reason.message,
          });
        }
      });
    return () => controller.abort();
  }, [id, reloads]);

  if (error) {
    return (
      <Center style={{ height: PAGE_HEIGHT }} p="md">
        <Stack align="center" gap="sm" maw={420}>
          <StatusGlyph kind="failed" size={26} />
          <Title order={1} size="h3">
            {error.status === 404
              ? i18n.t('labeling.images.notFound')
              : i18n.t('labeling.errors.load')}
          </Title>
          {error.status !== 404 && <Text size="sm">{error.message}</Text>}
          <Group>
            <Button variant="default" component={Link} to="/data">
              {i18n.t('labeling.images.backToData')}
            </Button>
            {error.status !== 404 && (
              <Button variant="default" onClick={() => setReloads((n) => n + 1)}>
                {i18n.t('labeling.errors.retry')}
              </Button>
            )}
          </Group>
        </Stack>
      </Center>
    );
  }
  if (!labelSet) {
    return (
      <Center style={{ height: PAGE_HEIGHT }}>
        <Loader />
      </Center>
    );
  }
  return <Workspace key={labelSet.id} initial={labelSet} />;
}

function Workspace({ initial }: { initial: LabelSet }) {
  useTranslation();
  const navigate = useNavigate();
  const [labelSet, setLabelSet] = useState(initial);
  const [filter, setFilter] = useState<LabelFilter>('open');
  const [order, setOrder] = useState<LabelOrder>('name');
  // Phase C: the newest groups of similar images, and the one shown (null: all).
  const [insights, setInsights] = useState<LabelInsights | null>(null);
  const [group, setGroup] = useState<number | null>(null);
  const [flagged, setFlagged] = useState(false);
  // Labeling together (phase E): only the items given to me; second opinions on others'.
  const [mine, setMine] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [teamOpen, setTeamOpen] = useState(false);
  const canEdit = (labelSet.role ?? 'owner') !== 'viewer';
  // Suggestions come from the owner's trainings: only the owner gets them.
  const isOwner = (labelSet.role ?? 'owner') === 'owner';
  const together = (labelSet.shared_in?.length ?? 0) > 0;
  const [layout, setLayout] = useState<Layout>('single');
  // A label set of masks: the single view is the mask editor (L12).
  const masks = labelSet.kind === 'segmentation';
  const [selected, setSelected] = useState<ReadonlySet<string>>(() => new Set());
  const [helpOpen, setHelpOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('suggest')
  );
  const presetRun = new URLSearchParams(window.location.search).get('run');
  const [exporting, setExporting] = useState(false);
  const [trainingUse, setTrainingUse] = useState<TrainingUse>({ include: false, percent: 95 });
  const [singleKeys, setSingleKeys] = useShortcutSetting();
  const [classesOpen, classesDrawer] = useDisclosure(false);
  const wide = useMediaQuery('(min-width: 62em)', true, { getInitialValueInEffect: false });
  // Up to 1408 px "Get suggestions" is an icon with its name as tooltip: the bar keeps room.
  const roomy = useMediaQuery('(min-width: 88em)', true, { getInitialValueInEffect: false });
  const phone = useMediaQuery('(max-width: 47.99em)', false, { getInitialValueInEffect: false });
  const area = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState('');

  const describe = useCallback((item: LabelItem, label: Label | null) => {
    const name = item.item.split('/').at(-1) ?? item.item;
    if (!label) {
      return i18n.t('labeling.announce.cleared', { item: name });
    }
    if (label.state === 'skipped') {
      return i18n.t('labeling.announce.skipped', { item: name });
    }
    return i18n.t('labeling.announce.set', { item: name, value: label.value });
  }, []);
  const query = useMemo(
    () => ({
      state: filter,
      order,
      ...(group !== null ? { group } : {}),
      ...(flagged ? { flagged: 1 as const } : {}),
      ...(mine ? { assigned: 'me' as const } : {}),
      ...(reviewing ? { review: 'pending' as const, state: 'all' as const } : {}),
    }),
    [filter, order, group, flagged, mine, reviewing]
  );
  const session = useLabelSession(labelSet, query, describe);
  const current = session.current;

  // The counts per class follow the labels (for the panel and the readiness of the export).
  const refreshSet = useCallback(() => {
    api.labeling.sets
      .get(labelSet.id)
      .then(setLabelSet)
      .catch(() => undefined);
  }, [labelSet.id]);
  const refreshInsights = useCallback(() => {
    api.labeling.sets
      .insights(labelSet.id)
      .then(setInsights)
      .catch(() => undefined);
  }, [labelSet.id]);
  useEffect(refreshInsights, [refreshInsights]);
  const labelJob = useLabelJob(labelSet.active_job ?? null, (job) => {
    if (job.status !== 'completed') {
      return;
    }
    if (job.kind === 'suggest' || job.kind === 'semi') {
      refreshSet();
      session.reload();
    } else {
      refreshInsights();
    }
  });
  const showFlagged = (on: boolean) => {
    setFlagged(on);
    if (on) {
      setFilter('all');
    }
  };
  const showGroup = (next: number | null) => {
    setGroup(next);
    if (next !== null) {
      setLayout('grid');
    }
  };
  const showSuggestions = () => {
    setFilter('suggested');
    setOrder('uncertain');
    labelJob.dismiss();
  };
  const lastCounts = useRef(session.counts);
  useEffect(() => {
    if (session.counts && lastCounts.current && session.counts !== lastCounts.current) {
      refreshSet();
    }
    lastCounts.current = session.counts ?? lastCounts.current;
  }, [session.counts, refreshSet]);

  const chosenItems = layout === 'grid' && selected.size > 0 ? [...selected] : undefined;
  const choose = (name: string) => {
    if (reviewing && current) {
      api.labeling.sets
        .review(labelSet.id, current.item, name)
        .then(() => {
          notifications.show({ color: 'green', message: i18n.t('labeling.team.reviewed') });
          session.reload();
        })
        .catch((reason: Error) =>
          notifications.show({
            color: 'red',
            title: i18n.t('labeling.errors.save'),
            message: reason.message,
          })
        );
      return;
    }
    if (!canEdit) {
      return;
    }
    session.setValue(name, chosenItems);
    if (chosenItems) {
      setSelected(new Set());
    }
  };

  const searchHits = search
    ? labelSet.classes.filter((entry) => entry.name.toLowerCase().includes(search.toLowerCase()))
    : [];

  useLabelShortcuts(
    area,
    useMemo(
      () => ({
        // Masks: the editor takes the number keys (the class to paint with) and Ctrl+Z.
        onClass: masks
          ? undefined
          : (position: number) => {
              const entry = labelSet.classes[position];
              if (entry && (current || chosenItems)) {
                choose(entry.name);
              }
            },
        onAccept: () => {
          if (layout === 'single' && current?.label?.state === 'suggested') {
            session.confirm();
          }
        },
        onNext: layout === 'single' ? session.next : undefined,
        onPrevious: layout === 'single' ? session.previous : undefined,
        onSkip: layout === 'single' ? session.skip : undefined,
        onClear: masks ? undefined : () => session.clear(chosenItems),
        onUndo: masks ? undefined : session.undo,
        onRedo: masks ? undefined : session.redo,
        onToggleView: () => setLayout((value) => (value === 'single' ? 'grid' : 'single')),
        onSearch: labelSet.classes.length > 10 ? () => searchRef.current?.focus() : undefined,
        onHelp: () => setHelpOpen(true),
      }),
      // `choose` reads the same values as the dependencies.
      [labelSet.classes, current, chosenItems, layout, session, masks]
    ),
    singleKeys
  );

  const blocked = blockedReason(labelSet);
  const train = async () => {
    setExporting(true);
    try {
      const dataset = await api.labeling.sets.export(
        labelSet.id,
        trainingUse.include
          ? { include_suggestions: true, min_confidence: trainingUse.percent / 100 }
          : {}
      );
      saveSource({ ...loadSource(), tab: 'upload', upload: dataset.id });
      navigate('/', { state: { openTraining: true, dataset: dataset.id } });
      notifications.show({
        color: 'green',
        title: i18n.t('ui.data.DataPage.trainingDataSelected'),
        message: i18n.t('labeling.images.selected', { name: dataset.name }),
      });
    } catch (reason) {
      notifications.show({
        color: 'red',
        title: i18n.t('labeling.images.exportFailed'),
        message: (reason as Error).message,
      });
    } finally {
      setExporting(false);
    }
  };

  const remove = () =>
    modals.openConfirmModal({
      title: i18n.t('labeling.images.deleteTitle', { name: labelSet.name }),
      children: <Text size="sm">{i18n.t('labeling.images.deleteText')}</Text>,
      labels: {
        confirm: i18n.t('labeling.images.deleteConfirm', { name: labelSet.name }),
        cancel: i18n.t('labeling.images.cancel'),
      },
      confirmProps: { color: 'red' },
      onConfirm: () =>
        api.labeling.sets
          .remove(labelSet.id)
          .then(() => navigate('/data'))
          .catch((reason: Error) =>
            notifications.show({
              color: 'red',
              title: i18n.t('labeling.images.deleteFailed'),
              message: reason.message,
            })
          ),
    });

  const primary: PageAction =
    labelSet.classes.length < 2
      ? {
          label: i18n.t('labeling.images.addClasses'),
          icon: <IconTag size={16} />,
          onClick: () =>
            wide ? document.getElementById('new-class')?.focus() : classesDrawer.open(),
        }
      : {
          label: i18n.t('labeling.images.train'),
          icon: <IconPlayerPlay size={16} />,
          onClick: () => void train(),
          disabled: blocked !== null,
          loading: exporting,
        };
  const more: PageAction[] = [
    {
      label: i18n.t('labeling.team.action'),
      icon: <IconUsers size={16} />,
      onClick: () => setTeamOpen(true),
    },
    {
      label: i18n.t('labeling.images.editClasses'),
      icon: <IconTag size={16} />,
      onClick: () => (wide ? document.getElementById('new-class')?.focus() : classesDrawer.open()),
    },
    {
      label: i18n.t('labeling.images.addImages'),
      icon: <IconPhotoPlus size={16} />,
      onClick: () => setAddOpen(true),
    },
    {
      label: i18n.t('labeling.exchange.importMenu'),
      icon: <IconUpload size={16} />,
      onClick: () => setImportOpen(true),
    },
    ...(phone && labelSet.kind === 'images' && isOwner
      ? [
          {
            label: i18n.t('labeling.suggest.action'),
            icon: <IconSparkles size={16} />,
            onClick: () => setSuggestOpen(true),
          },
        ]
      : []),
    ...(phone
      ? [
          {
            label: i18n.t('labeling.exchange.csv'),
            icon: <IconDownload size={16} />,
            onClick: () => void downloadLabels(labelSet, 'csv'),
          },
          {
            label: i18n.t('labeling.exchange.folders'),
            onClick: () => void downloadLabels(labelSet, 'folders'),
          },
        ]
      : []),
    {
      label: i18n.t('labeling.images.delete'),
      icon: <IconTrash size={16} />,
      onClick: remove,
      danger: true,
    },
  ];

  const classesPanel = (
    <Stack gap="lg">
      <ClassesPanel
        labelSet={labelSet}
        onChange={setLabelSet}
        current={layout === 'single' ? current : null}
        onAccept={() => session.confirm()}
      />
      <AcceptSuggestions
        labelSet={labelSet}
        onDone={() => {
          refreshSet();
          session.reload();
        }}
      />
      <SuggestionsIntoTraining labelSet={labelSet} value={trainingUse} onChange={setTrainingUse} />
    </Stack>
  );

  return (
    <div className={classes.page} style={{ height: PAGE_HEIGHT }}>
      {!phone && (
        <aside className={classes.left} aria-label={i18n.t('labeling.images.filters')}>
          <Text fw={650} truncate title={labelSet.name}>
            {labelSet.name}
          </Text>
          <Text size="xs" c="dimmed">
            {i18n.t('labeling.images.imageCount', { count: labelSet.n_items })}
          </Text>
          <FilterList
            value={filter}
            onChange={setFilter}
            counts={session.counts ?? labelSet.counts}
          />
          <Radio.Group
            label={i18n.t('labeling.images.order')}
            value={order}
            onChange={(value) => setOrder(value as LabelOrder)}
            size="xs"
          >
            <Stack gap={6} mt={6}>
              <Radio value="uncertain" label={i18n.t('labeling.images.uncertainFirst')} />
              <Radio value="confidence" label={i18n.t('labeling.images.certainFirst')} />
              <Radio value="name" label={i18n.t('labeling.images.byName')} />
              {insights?.groups && (
                <Radio value="diversity" label={i18n.t('labeling.groups.diversity')} />
              )}
            </Stack>
          </Radio.Group>
          <SegmentedControl
            aria-label={i18n.t('labeling.images.layout')}
            value={layout}
            onChange={(value) => setLayout(value as Layout)}
            data={[
              { value: 'single', label: i18n.t('labeling.images.single') },
              { value: 'grid', label: i18n.t('labeling.images.grid') },
            ]}
            fullWidth
          />
          {together && (
            <Stack gap={6}>
              <Switch
                size="sm"
                checked={mine}
                onChange={(event) => setMine(event.currentTarget.checked)}
                label={i18n.t('labeling.team.mine')}
              />
              {labelSet.kind === 'images' && canEdit && (
                <Switch
                  size="sm"
                  checked={reviewing}
                  onChange={(event) => {
                    setReviewing(event.currentTarget.checked);
                    setLayout('single');
                  }}
                  label={i18n.t('labeling.team.secondOpinion')}
                  description={i18n.t('labeling.team.secondOpinionHelp')}
                />
              )}
              {!canEdit && (
                <Text size="xs" c="dimmed">
                  {i18n.t('labeling.team.viewerNote')}
                </Text>
              )}
            </Stack>
          )}
          {labelSet.kind === 'images' && (
            <GroupsPanel
              labelSet={labelSet}
              onStarted={labelJob.follow}
              busy={labelJob.active}
              groups={insights?.groups ?? null}
              current={group}
              onShow={showGroup}
              pretrained={insights?.pretrained ?? false}
            />
          )}
          {labelSet.kind === 'images' && (
            <ErrorSearchPanel
              labelSet={labelSet}
              onStarted={labelJob.follow}
              busy={labelJob.active}
              flagged={insights?.errors?.count ?? null}
              showing={flagged}
              onShow={showFlagged}
            />
          )}
          {labelSet.kind === 'images' && (
            <SpreadPanel labelSet={labelSet} onStarted={labelJob.follow} busy={labelJob.active} />
          )}
        </aside>
      )}

      <main className={classes.center} aria-label={labelSet.name}>
        <div className={classes.toolbar}>
          <Text size="sm" c="dimmed" className={classes.toolbarStatus}>
            {countsText(session.counts ?? labelSet.counts)}
          </Text>
          <Group gap={4} wrap="nowrap">
            <SaveStatus state={session.save} error={session.saveError} />
            <Tooltip label={i18n.t('labeling.nav.undo')}>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={i18n.t('labeling.nav.undo')}
                disabled={!session.canUndo}
                onClick={session.undo}
              >
                <IconArrowBackUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={i18n.t('labeling.nav.redo')}>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={i18n.t('labeling.nav.redo')}
                disabled={!session.canRedo}
                onClick={session.redo}
              >
                <IconArrowForwardUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={i18n.t('labeling.keys.show')}>
              <ActionIcon
                variant="subtle"
                color="gray"
                aria-label={i18n.t('labeling.keys.show')}
                onClick={() => setHelpOpen(true)}
              >
                <IconKeyboard size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>
          {!phone && (
            <div className={classes.toolbarActions}>
              <Group gap="xs" wrap="nowrap">
                {labelSet.kind === 'images' &&
                  isOwner &&
                  (roomy ? (
                    <Button
                      variant="default"
                      leftSection={<IconSparkles size={16} />}
                      onClick={() => setSuggestOpen(true)}
                      loading={labelJob.active}
                    >
                      {i18n.t('labeling.suggest.action')}
                    </Button>
                  ) : (
                    <Tooltip label={i18n.t('labeling.suggest.action')}>
                      <ActionIcon
                        variant="default"
                        size={36}
                        aria-label={i18n.t('labeling.suggest.action')}
                        onClick={() => setSuggestOpen(true)}
                        loading={labelJob.active}
                      >
                        <IconSparkles size={18} />
                      </ActionIcon>
                    </Tooltip>
                  ))}
                <ExportMenu labelSet={labelSet} size="md" />
                <ActionBar primary={primary} more={more} />
              </Group>
              {blocked && labelSet.classes.length >= 2 && (
                <Text size="xs" c="dimmed">
                  {blocked}
                </Text>
              )}
            </div>
          )}
        </div>
        {phone && (
          <Group gap="xs" px="sm" py={6} wrap="nowrap">
            <Select
              size="xs"
              aria-label={i18n.t('labeling.images.filters')}
              value={filter}
              onChange={(value) => value && setFilter(value as LabelFilter)}
              allowDeselect={false}
              data={FILTERS.map((value) => ({
                value,
                label: i18n.t(`labeling.states.${value}`),
              }))}
              style={{ flex: 1 }}
            />
            <Button size="sm" variant="default" onClick={classesDrawer.open}>
              {i18n.t('labeling.images.classes')}
            </Button>
          </Group>
        )}

        {labelJob.job && (
          <JobNote job={labelJob.job} onShow={showSuggestions} onClose={labelJob.dismiss} />
        )}
        <div
          ref={area}
          tabIndex={-1}
          className={classes.work}
          aria-label={i18n.t('labeling.images.workArea')}
        >
          <VisuallyHidden aria-live="polite">{session.announcement}</VisuallyHidden>
          {labelSet.classes.length > 10 && (
            <Box px="md" pt="xs">
              <TextInput
                ref={searchRef}
                size="xs"
                label={i18n.t('labeling.images.findClass')}
                value={search}
                onChange={(event) => setSearch(event.currentTarget.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && searchHits[0]) {
                    event.preventDefault();
                    choose(searchHits[0].name);
                    setSearch('');
                    area.current?.focus();
                  }
                }}
              />
            </Box>
          )}
          {session.error ? (
            <Box p="md">
              <Alert
                color="red"
                icon={<StatusGlyph kind="failed" />}
                title={i18n.t('labeling.errors.load')}
              >
                <Text size="sm">{session.error}</Text>
              </Alert>
            </Box>
          ) : session.loading && session.items.length === 0 ? (
            <Center py={60}>
              <Loader size="sm" />
            </Center>
          ) : session.items.length === 0 ? (
            <Center py={60} px="md">
              <Text size="sm" c="dimmed" ta="center">
                {filter === 'open'
                  ? i18n.t('labeling.images.allDone')
                  : i18n.t('labeling.images.none')}
              </Text>
            </Center>
          ) : layout === 'grid' ? (
            <ImageGrid
              items={session.items}
              selected={selected}
              onSelect={setSelected}
              focus={session.index}
              onFocus={session.setIndex}
              classes={labelSet.classes.map((entry) => entry.name)}
            />
          ) : masks ? (
            current && (
              <MaskEditor
                labelSet={labelSet}
                item={current}
                readOnly={phone}
                onSaved={() => {
                  refreshSet();
                  session.reload();
                }}
                onAccept={() => session.confirm()}
              />
            )
          ) : (
            current && (
              <SingleImage
                // A second opinion is given without seeing the label (phase E).
                item={reviewing ? { ...current, label: null } : current}
                position={session.index}
                total={session.total}
                labelSet={labelSet}
                onChoose={choose}
                onPrevious={session.previous}
                onNext={session.next}
                onSkip={session.skip}
                phone={phone}
                showSuggestion={!wide}
                onAccept={() => session.confirm()}
              />
            )
          )}
          {layout === 'grid' && !masks && session.items.length > 0 && (
            <Box px="md" pb="md">
              <ClassChips
                classes={labelSet.classes}
                value={null}
                onChoose={choose}
                label={i18n.t('labeling.images.classForSelection', { count: selected.size })}
                disabled={selected.size === 0}
              />
              <Text size="xs" c="dimmed" mt={6}>
                {i18n.t('labeling.images.gridHint')}
              </Text>
            </Box>
          )}
        </div>
        {phone && <ActionBar primary={primary} more={more} sticky />}
      </main>

      {wide ? (
        <aside className={classes.right} aria-label={i18n.t('labeling.images.classes')}>
          {classesPanel}
        </aside>
      ) : (
        <Drawer
          opened={classesOpen}
          onClose={classesDrawer.close}
          position={phone ? 'bottom' : 'right'}
          title={i18n.t('labeling.images.classes')}
          size={phone ? '80%' : 360}
        >
          {classesPanel}
        </Drawer>
      )}

      <ShortcutsDialog
        opened={helpOpen}
        onClose={() => setHelpOpen(false)}
        singleKeys={singleKeys}
        onSingleKeysChange={setSingleKeys}
        images
      />
      <TeamDialog
        opened={teamOpen}
        onClose={() => setTeamOpen(false)}
        labelSet={labelSet}
        onChanged={refreshSet}
      />
      <SuggestDialog
        opened={suggestOpen}
        onClose={() => setSuggestOpen(false)}
        labelSet={labelSet}
        runId={presetRun}
        onStarted={labelJob.follow}
      />
      <ImportLabelsDialog
        opened={importOpen}
        onClose={() => setImportOpen(false)}
        labelSet={labelSet}
        onImported={() => {
          refreshSet();
          session.reload();
        }}
      />
      <AddImagesDialog
        opened={addOpen}
        onClose={() => setAddOpen(false)}
        labelSet={labelSet}
        onAdded={(updated) => {
          setLabelSet(updated);
          session.reload();
        }}
      />
    </div>
  );
}

// ----------------------------------------------------------------------------- left panel

function FilterList({
  value,
  onChange,
  counts,
}: {
  value: LabelFilter;
  onChange: (value: LabelFilter) => void;
  counts: LabelSet['counts'];
}) {
  useTranslation();
  const number = (filter: LabelFilter) =>
    filter === 'all' ? counts.total : filter === 'given' ? counts.given : counts[filter];
  return (
    <nav aria-label={i18n.t('labeling.images.filters')}>
      <ul className={classes.filters}>
        {FILTERS.map((filter) => (
          <li key={filter}>
            <UnstyledButton
              className={classes.filter}
              aria-current={filter === value ? 'true' : undefined}
              onClick={() => onChange(filter)}
            >
              <span>{i18n.t(`labeling.states.${filter}`)}</span>
              <span className={classes.filterCount}>{number(filter)}</span>
            </UnstyledButton>
          </li>
        ))}
      </ul>
    </nav>
  );
}

// ----------------------------------------------------------------------------- one image

interface SingleImageProps {
  item: LabelItem;
  position: number;
  total: number;
  labelSet: LabelSet;
  onChoose: (name: string) => void;
  onPrevious: () => void;
  onNext: () => void;
  onSkip: () => void;
  onAccept: () => void;
  phone: boolean;
  /** Without the right panel (below lg) the suggestion stands under the image. */
  showSuggestion: boolean;
}

function SingleImage({
  item,
  position,
  total,
  labelSet,
  onChoose,
  onPrevious,
  onNext,
  onSkip,
  onAccept,
  phone,
  showSuggestion,
}: SingleImageProps) {
  useTranslation();
  const name = item.item;
  const label = item.label;
  return (
    <div className={classes.single}>
      <figure className={classes.figure}>
        <img src={item.image} alt={name} className={classes.image} />
        <figcaption className={classes.caption}>
          {name} · {i18n.t('labeling.nav.position', { position: position + 1, total })}
          {label?.state === 'confirmed' && (
            <>
              {' · '}
              <StatusGlyph kind="done" size={12} /> {label.value}
            </>
          )}
        </figcaption>
      </figure>
      {showSuggestion && label && <SuggestionNote label={label} onAccept={onAccept} />}
      <ClassChips
        classes={labelSet.classes}
        value={label?.state === 'confirmed' ? label.value : null}
        suggested={label?.state === 'suggested' ? label.value : null}
        onChoose={onChoose}
        label={i18n.t('labeling.images.classOf', { name })}
      />
      <Group gap="xs" justify="center">
        <Button
          size="sm"
          variant="subtle"
          leftSection={<IconChevronLeft size={16} />}
          onClick={onPrevious}
          disabled={position === 0}
        >
          {i18n.t('labeling.nav.previous')}
        </Button>
        <Button size="sm" variant="subtle" onClick={onSkip}>
          {i18n.t('labeling.nav.skip')}
        </Button>
        <Button
          size="sm"
          variant="subtle"
          rightSection={<IconChevronRight size={16} />}
          onClick={onNext}
          disabled={position >= total - 1}
        >
          {i18n.t('labeling.nav.next')}
        </Button>
      </Group>
      {!phone && <KeysHint />}
    </div>
  );
}

// ----------------------------------------------------------------------------- grid

interface ImageGridProps {
  items: LabelItem[];
  selected: ReadonlySet<string>;
  onSelect: (selected: ReadonlySet<string>) => void;
  focus: number;
  onFocus: (index: number) => void;
  classes: string[];
}

/**
 * Thumbnails as a multi-select list (concept 5.3, 5.7): click, Shift+click, the arrow keys and
 * Space select without dragging; a number key labels the selection.
 */
function ImageGrid({ items, selected, onSelect, focus, onFocus }: ImageGridProps) {
  useTranslation();
  const anchor = useRef<number | null>(null);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const columns = useRef(6);

  useEffect(() => {
    const element = refs.current[0]?.parentElement;
    if (element) {
      const width = element.clientWidth;
      columns.current = Math.max(1, Math.floor(width / 140));
    }
  });

  const toggle = (index: number, range: boolean) => {
    const next = new Set(selected);
    if (range && anchor.current !== null) {
      const [from, to] = [anchor.current, index].sort((a, b) => a - b);
      for (let i = from; i <= to; i += 1) {
        next.add(items[i].item);
      }
    } else if (next.has(items[index].item)) {
      next.delete(items[index].item);
    } else {
      next.add(items[index].item);
    }
    anchor.current = index;
    onSelect(next);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>, index: number) => {
    const moves: Record<string, number> = {
      ArrowRight: 1,
      ArrowLeft: -1,
      ArrowDown: columns.current,
      ArrowUp: -columns.current,
    };
    if (event.key in moves) {
      event.preventDefault();
      const next = Math.max(0, Math.min(items.length - 1, index + moves[event.key]));
      onFocus(next);
      refs.current[next]?.focus();
      if (event.shiftKey) {
        toggle(next, true);
      }
    } else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      toggle(index, event.shiftKey);
    }
  };

  return (
    <div
      role="listbox"
      aria-multiselectable="true"
      aria-label={i18n.t('labeling.images.gridLabel')}
      className={classes.grid}
    >
      {items.map((entry, index) => {
        const label = entry.label;
        return (
          <div
            key={entry.item}
            ref={(element) => {
              refs.current[index] = element;
            }}
            role="option"
            aria-selected={selected.has(entry.item)}
            tabIndex={index === focus ? 0 : -1}
            className={classes.tile}
            onClick={(event) => {
              onFocus(index);
              toggle(index, event.shiftKey);
            }}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <img src={entry.thumb} alt={entry.item} loading="lazy" className={classes.thumb} />
            <span className={classes.tileLabel}>
              {label?.state === 'confirmed' ? (
                <>
                  <StatusGlyph kind="done" size={11} /> {label.value}
                </>
              ) : label?.state === 'suggested' ? (
                <span className={classes.tileSuggested}>
                  {label.value}?{' '}
                  {label.confidence !== null ? `${Math.round(label.confidence * 100)} %` : ''}
                </span>
              ) : (
                i18n.t(`labeling.states.${entry.state}`)
              )}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ----------------------------------------------------------------------------- classes

interface ClassesPanelProps {
  labelSet: LabelSet;
  onChange: (labelSet: LabelSet) => void;
  current: LabelItem | null;
  onAccept: () => void;
}

function ClassesPanel({ labelSet, onChange, current, onAccept }: ClassesPanelProps) {
  useTranslation();
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [guidelinesOpen, setGuidelinesOpen] = useState(false);
  const [guidelines, setGuidelines] = useState(labelSet.guidelines);

  const change = (body: Parameters<typeof api.labeling.sets.update>[1]) => {
    setError(null);
    api.labeling.sets
      .update(labelSet.id, body)
      .then(onChange)
      .catch((reason: Error) => setError(reason.message));
  };
  const add = () => {
    const value = name.trim();
    if (!value) {
      return;
    }
    change({
      classes: [...labelSet.classes.map((c) => ({ name: c.name, id: c.id })), { name: value }],
    });
    setName('');
  };
  const rename = (from: string) => {
    let value = from;
    modals.openConfirmModal({
      title: i18n.t('labeling.images.renameTitle', { name: from }),
      children: (
        <TextInput
          data-autofocus
          label={i18n.t('labeling.images.newName')}
          defaultValue={from}
          onChange={(event) => {
            value = event.currentTarget.value;
          }}
        />
      ),
      labels: {
        confirm: i18n.t('labeling.images.rename'),
        cancel: i18n.t('labeling.images.cancel'),
      },
      onConfirm: () =>
        change({
          classes: labelSet.classes.map((c) =>
            c.name === from
              ? { name: value.trim() || from, renamed_from: from, id: c.id }
              : { name: c.name, id: c.id }
          ),
        }),
    });
  };
  const removeClass = (target: string) =>
    change({
      classes: labelSet.classes
        .filter((c) => c.name !== target)
        .map((c) => ({ name: c.name, id: c.id })),
    });

  return (
    <Stack gap="sm">
      <Title order={2} size="h5">
        {i18n.t('labeling.images.classes')}
      </Title>
      {labelSet.classes.length === 0 ? (
        <Text size="sm" c="dimmed">
          {i18n.t('labeling.images.noClasses')}
        </Text>
      ) : (
        <ul className={classes.classList}>
          {labelSet.classes.map((entry) => (
            <li key={entry.name} className={classes.classRow}>
              {entry.key !== null && (
                <span className={classes.classKey} aria-hidden>
                  {entry.key}
                </span>
              )}
              <span className={classes.swatch} style={{ background: entry.color }} aria-hidden />
              <Text size="sm" truncate style={{ flex: 1 }}>
                {entry.name}
              </Text>
              <Text size="sm" c="dimmed">
                {labelSet.class_counts[entry.name] ?? 0}
              </Text>
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    aria-label={i18n.t('labeling.images.classActions', { name: entry.name })}
                  >
                    <IconDots size={14} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item onClick={() => rename(entry.name)}>
                    {i18n.t('labeling.images.rename')}
                  </Menu.Item>
                  {labelSet.classes
                    .filter((other) => other.name !== entry.name)
                    .slice(0, 8)
                    .map((other) => (
                      <Menu.Item
                        key={other.name}
                        onClick={() => change({ merge: { from: entry.name, into: other.name } })}
                      >
                        {i18n.t('labeling.images.mergeInto', { name: other.name })}
                      </Menu.Item>
                    ))}
                  {!labelSet.class_counts[entry.name] &&
                    !labelSet.suggested_class_counts[entry.name] && (
                      <Menu.Item className="bd-menu-danger" onClick={() => removeClass(entry.name)}>
                        {i18n.t('labeling.images.removeClass')}
                      </Menu.Item>
                    )}
                </Menu.Dropdown>
              </Menu>
            </li>
          ))}
        </ul>
      )}
      <TextInput
        id="new-class"
        size="sm"
        label={i18n.t('labeling.images.newClass')}
        value={name}
        onChange={(event) => setName(event.currentTarget.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            add();
          }
        }}
        rightSection={
          <ActionIcon
            variant="subtle"
            color="gray"
            aria-label={i18n.t('labeling.images.addClass')}
            onClick={add}
            disabled={!name.trim()}
          >
            <IconPlus size={16} />
          </ActionIcon>
        }
      />
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
      {current?.label && <SuggestionNote label={current.label} onAccept={onAccept} />}
      <div>
        <Button
          variant="subtle"
          size="compact-sm"
          leftSection={
            <IconChevronDown
              size={14}
              style={{ transform: guidelinesOpen ? undefined : 'rotate(-90deg)' }}
            />
          }
          onClick={() => setGuidelinesOpen((open) => !open)}
          aria-expanded={guidelinesOpen}
        >
          {i18n.t('labeling.images.guidelines')}
        </Button>
        <Collapse expanded={guidelinesOpen}>
          <Textarea
            mt="xs"
            aria-label={i18n.t('labeling.images.guidelines')}
            description={i18n.t('labeling.images.guidelinesHelp')}
            autosize
            minRows={3}
            value={guidelines}
            onChange={(event) => setGuidelines(event.currentTarget.value)}
            onBlur={() => guidelines !== labelSet.guidelines && change({ guidelines })}
          />
        </Collapse>
      </div>
    </Stack>
  );
}
