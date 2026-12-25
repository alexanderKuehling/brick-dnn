import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  IconArrowBackUp,
  IconArrowForwardUp,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconDownload,
  IconKeyboard,
  IconPlus,
  IconSearch,
  IconSparkles,
  IconUpload,
  IconWand,
  IconX,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Box,
  Button,
  Center,
  Group,
  Loader,
  Modal,
  NumberInput,
  Popover,
  SegmentedControl,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Title,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  api,
  type ColumnInfo,
  type DataPrep,
  type Label,
  type LabelFilter,
  type LabelInsights,
  type LabelItem,
  type LabelSet,
  type PrepSettings,
} from '@/api';
import { ActionBar, type PageAction } from '@/components/layout';
import { usePhone } from '@/components/layout/usePhone';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { AcceptSuggestions, SuggestionsIntoTraining, type TrainingUse } from './BulkSuggestions';
import { ClassChips, dockColumns } from './ClassChips';
import { downloadLabels, ExportMenu, ImportLabelsDialog } from './Exchange';
import { JobNote } from './JobNote';
import { ErrorSearchPanel, GroupsPanel, RulesEditor, SpreadPanel } from './MorePanels';
import { countsText, KeysHint, SaveStatus, ShortcutsDialog, SuggestionNote } from './parts';
import {
  ClassSheet,
  PhoneBar,
  PhoneDock,
  PhoneNav,
  PhoneSaveError,
  PhoneSheet,
  PhoneSuggestion,
  PhoneTop,
  TOUCH,
} from './PhoneParts';
import { SuggestDialog } from './SuggestDialog';
import { TeamDialog } from './TeamDialog';
import { useLabelJob } from './useLabelJob';
import { useLabelSession } from './useLabelSession';
import { useLabelShortcuts, useShortcutSetting } from './useLabelShortcuts';
import { useSwipe } from './useSwipe';
import classes from './Labeling.module.css';
import phoneClasses from './Phone.module.css';

/** Columns shown in the list of rows besides the target (the form shows all). */
const LIST_COLUMNS = 4;

export interface TableLabelingProps {
  prep: DataPrep;
  settings: PrepSettings;
  /** Columns of the imported table. */
  columns: ColumnInfo[];
  /** A label set was made: add the step "Apply labels" (and the target, if it is new). */
  onStarted: (labelSet: LabelSet) => void;
  /** Labels changed: the preview should run again. */
  onChanged?: () => void;
  /** “Suggestions into training”: the settings of the step “Apply labels”. */
  trainingUse?: TrainingUse;
  onTrainingUseChange?: (value: TrainingUse) => void;
  /** Phones: labeling fills the screen; this closes it. */
  onClose?: () => void;
}

/**
 * Labeling the rows of a table without a target value (concept 5.4): the rows on the left,
 * the chosen row as a form on the right, with the classes as chips or a number field.
 */
export function TableLabeling({
  prep,
  settings,
  columns,
  onStarted,
  onChanged,
  trainingUse,
  onTrainingUseChange,
  onClose,
}: TableLabelingProps) {
  useTranslation();
  const [sets, setSets] = useState<LabelSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloads, setReloads] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api.labeling.sets
      .list({ prep: prep.id }, controller.signal)
      .then(setSets)
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') {
          setError(reason.message);
        }
      });
    return () => controller.abort();
  }, [prep.id, reloads]);

  // Phones: also what comes before the rows (loading, starting) can be closed.
  const framed = (content: ReactNode) =>
    onClose ? (
      <div className={phoneClasses.frame}>
        <div className={phoneClasses.topRow}>
          <ActionIcon
            size={TOUCH}
            variant="subtle"
            color="gray"
            aria-label={i18n.t('labeling.phone.close')}
            onClick={onClose}
          >
            <IconX size={20} />
          </ActionIcon>
        </div>
        <Box style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>{content}</Box>
      </div>
    ) : (
      <>{content}</>
    );

  if (error) {
    return framed(
      <Box p="md">
        <Alert
          color="red"
          icon={<StatusGlyph kind="failed" />}
          title={i18n.t('labeling.errors.load')}
        >
          <Text size="sm">{error}</Text>
          <Button size="sm" variant="default" mt="xs" onClick={() => setReloads((n) => n + 1)}>
            {i18n.t('labeling.errors.retry')}
          </Button>
        </Alert>
      </Box>
    );
  }
  if (sets === null) {
    return framed(
      <Center py={60}>
        <Loader size="sm" />
      </Center>
    );
  }
  const current = sets.find((candidate) => candidate.target === settings.target) ?? sets[0] ?? null;
  if (!current) {
    return framed(
      <StartLabeling
        prep={prep}
        settings={settings}
        columns={columns}
        onStarted={(created) => {
          setSets([created]);
          onStarted(created);
        }}
      />
    );
  }
  return (
    <RowLabeling
      labelSet={current}
      columns={columns}
      onChanged={onChanged}
      trainingUse={trainingUse}
      onTrainingUseChange={onTrainingUseChange}
      onClose={onClose}
    />
  );
}

// --------------------------------------------------------------------------------- start

interface StartProps {
  prep: DataPrep;
  settings: PrepSettings;
  columns: ColumnInfo[];
  onStarted: (labelSet: LabelSet) => void;
}

function StartLabeling({ prep, settings, columns, onStarted }: StartProps) {
  useTranslation();
  const hasTarget = !!settings.target;
  const [target, setTarget] = useState(settings.target ?? '');
  const [task, setTask] = useState<'classification' | 'regression'>('classification');
  const [keyColumn, setKeyColumn] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const keyOptions = [
    { value: '', label: i18n.t('labeling.table.rowNumber') },
    ...columns
      .filter((column) => column.name !== target)
      .map((column) => ({ value: column.name, label: column.name })),
  ];
  const start = () => {
    setBusy(true);
    setError(null);
    api.labeling.sets
      .createForTable({
        prep_id: prep.id,
        target: target.trim() || undefined,
        key_column: keyColumn || undefined,
        task: hasTarget ? undefined : task,
      })
      .then(onStarted)
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setBusy(false));
  };
  return (
    <Box p="md" maw={620}>
      <Stack gap="sm">
        <Title order={2} size="h4">
          {i18n.t('labeling.table.startTitle')}
        </Title>
        <Text size="sm" c="dimmed">
          {i18n.t('labeling.table.startText')}
        </Text>
        {hasTarget ? (
          <Text size="sm">
            {i18n.t('labeling.table.target')}: <strong>{settings.target}</strong>
          </Text>
        ) : (
          <>
            <TextInput
              label={i18n.t('labeling.table.newTarget')}
              description={i18n.t('labeling.table.newTargetHelp')}
              value={target}
              onChange={(event) => setTarget(event.currentTarget.value)}
              required
            />
            <SegmentedControl
              aria-label={i18n.t('labeling.table.task')}
              value={task}
              onChange={(value) => setTask(value as typeof task)}
              data={[
                { value: 'classification', label: i18n.t('labeling.table.taskClasses') },
                { value: 'regression', label: i18n.t('labeling.table.taskNumbers') },
              ]}
            />
          </>
        )}
        <Select
          label={i18n.t('labeling.table.keyColumn')}
          description={i18n.t('labeling.table.keyColumnHelp')}
          data={keyOptions}
          value={keyColumn ?? ''}
          onChange={(value) => setKeyColumn(value || null)}
          allowDeselect={false}
          searchable
        />
        {error && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            <Text size="sm">{error}</Text>
          </Alert>
        )}
        <Group>
          <Button variant="default" onClick={start} loading={busy} disabled={!target.trim()}>
            {i18n.t('labeling.table.start')}
          </Button>
        </Group>
      </Stack>
    </Box>
  );
}

// --------------------------------------------------------------------------------- labeling

function RowLabeling({
  labelSet: initial,
  columns,
  onChanged,
  trainingUse,
  onTrainingUseChange,
  onClose,
}: {
  labelSet: LabelSet;
  /** The columns of the table (for rules). */
  columns: ColumnInfo[];
  onChanged?: () => void;
  trainingUse?: TrainingUse;
  onTrainingUseChange?: (value: TrainingUse) => void;
  onClose?: () => void;
}) {
  const [labelSet, setLabelSet] = useState(initial);
  const refreshSet = useCallback(() => {
    api.labeling.sets
      .get(labelSet.id)
      .then(setLabelSet)
      .catch(() => undefined);
  }, [labelSet.id]);
  useTranslation();
  const [filter, setFilter] = useState<LabelFilter>('open');
  const describe = useCallback((item: LabelItem, label: Label | null) => {
    const name = i18n.t('labeling.table.row', { item: item.item });
    if (!label) {
      return i18n.t('labeling.announce.cleared', { item: name });
    }
    if (label.state === 'skipped') {
      return i18n.t('labeling.announce.skipped', { item: name });
    }
    if (label.state === 'suggested') {
      return i18n.t('labeling.announce.suggested', { item: name, value: label.value });
    }
    return i18n.t('labeling.announce.set', { item: name, value: label.value });
  }, []);
  // Phase C: the newest groups of similar rows, and the one shown (null: all).
  const [insights, setInsights] = useState<LabelInsights | null>(null);
  const [group, setGroup] = useState<number | null>(null);
  const [flagged, setFlagged] = useState(false);
  // Labeling together (phase E): only the rows given to me; second opinions on others' labels.
  const [mine, setMine] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const canEdit = (labelSet.role ?? 'owner') !== 'viewer';
  const [teamOpen, setTeamOpen] = useState(false);
  const refreshInsights = useCallback(() => {
    api.labeling.sets
      .insights(labelSet.id)
      .then(setInsights)
      .catch(() => undefined);
  }, [labelSet.id]);
  useEffect(refreshInsights, [refreshInsights]);
  const query = useMemo(
    () => ({
      state: filter,
      ...(group !== null ? { group } : {}),
      ...(flagged ? { flagged: 1 as const } : {}),
      ...(mine ? { assigned: 'me' as const } : {}),
      ...(reviewing ? { review: 'pending' as const, state: 'all' as const } : {}),
    }),
    [filter, group, flagged, mine, reviewing]
  );
  const session = useLabelSession(labelSet, query, describe);
  const [classList, setClassList] = useState(labelSet.classes);
  const [helpOpen, setHelpOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [fasterOpen, setFasterOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  // Phones: the sheets with the rows, the suggestions and all classes; typing a new value.
  const phone = usePhone();
  const [rowsOpen, setRowsOpen] = useState(false);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const typed = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (adding) {
      typed.current?.focus();
    }
  }, [adding]);
  const [suggestOpen, setSuggestOpen] = useState(() =>
    new URLSearchParams(window.location.search).has('suggest')
  );
  const presetRun = new URLSearchParams(window.location.search).get('run');
  const [singleKeys, setSingleKeys] = useShortcutSetting();
  const [newValue, setNewValue] = useState('');
  const [number, setNumber] = useState<string | number>('');
  const area = useRef<HTMLDivElement>(null);
  const regression = labelSet.task === 'regression';
  // Suggestions come from the owner's trainings: only the owner gets them.
  const isOwner = (labelSet.role ?? 'owner') === 'owner';
  const labelJob = useLabelJob(labelSet.active_job ?? null, (job) => {
    if (job.status !== 'completed') {
      return;
    }
    if (job.kind === 'suggest' || job.kind === 'semi') {
      session.reload();
      onChanged?.();
    } else {
      refreshInsights();
    }
  });
  const current = session.current;
  const swipe = useSwipe(session.next, session.previous);
  const listRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    if (session.counts) {
      refreshSet();
    }
  }, [session.counts, refreshSet]);
  // Saved labels change what an export would contain: the preview runs again.
  const firstCounts = useRef(session.counts);
  useEffect(() => {
    if (session.counts && firstCounts.current && session.counts !== firstCounts.current) {
      onChanged?.();
    }
    firstCounts.current ??= session.counts;
  }, [session.counts, onChanged]);

  useEffect(() => {
    setNumber(current?.label?.value ?? '');
    setNewValue('');
    listRef.current
      ?.querySelector(`[data-position="${session.index}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  }, [current, session.index]);

  /** A second opinion: the value this person sees, without having seen the label. */
  const review = (value: string) => {
    if (!current) {
      return;
    }
    api.labeling.sets
      .review(labelSet.id, current.item, value)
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
  };

  const choose = (value: string) => {
    if (reviewing) {
      review(value);
      return;
    }
    if (!classList.some((entry) => entry.name === value)) {
      setClassList((list) => [
        ...list,
        {
          id: list.length,
          name: value,
          color: '#868e96',
          key: list.length < 10 ? String((list.length + 1) % 10) : null,
        },
      ]);
    }
    session.setValue(value);
  };

  useLabelShortcuts(
    area,
    useMemo(
      () => ({
        onClass: regression
          ? undefined
          : (position: number) => {
              const entry = classList[position];
              if (entry && current) {
                choose(entry.name);
              }
            },
        onAccept: () => {
          if (!reviewing && current?.label?.state === 'suggested') {
            session.confirm();
          }
        },
        onNext: session.next,
        onPrevious: session.previous,
        onSkip: session.skip,
        onClear: () => session.clear(),
        onUndo: session.undo,
        onRedo: session.redo,
        onHelp: () => setHelpOpen(true),
      }),
      [regression, classList, current, session]
    ),
    singleKeys
  );

  const columnNames = useMemo(() => {
    const first = session.items[0]?.values ?? {};
    return Object.keys(first)
      .filter((name) => name !== labelSet.target)
      .slice(0, LIST_COLUMNS);
  }, [session.items, labelSet.target]);

  const filters: LabelFilter[] = ['open', 'suggested', 'confirmed', 'skipped', 'all'];
  const filterOptions = filters.map((value) => ({
    value,
    label: i18n.t(`labeling.states.${value}`),
  }));
  const hasSuggestions = Object.keys(labelSet.suggested_class_counts).length > 0;

  const suggestionTools = (
    <Stack gap="md">
      {isOwner && (
        <Button
          size="sm"
          variant="default"
          onClick={() => {
            setSuggestionsOpen(false);
            setSuggestOpen(true);
          }}
          loading={labelJob.active}
        >
          {i18n.t('labeling.suggest.action')}
        </Button>
      )}
      {hasSuggestions && (
        <AcceptSuggestions
          labelSet={labelSet}
          onDone={() => {
            refreshSet();
            session.reload();
            onChanged?.();
          }}
        />
      )}
      {trainingUse && onTrainingUseChange && (
        <SuggestionsIntoTraining
          labelSet={labelSet}
          value={trainingUse}
          onChange={onTrainingUseChange}
        />
      )}
    </Stack>
  );
  const fasterTools = (
    <Stack gap="md">
      <Button
        size="sm"
        variant="default"
        onClick={() => {
          setFasterOpen(false);
          setRulesOpen(true);
        }}
      >
        {i18n.t('labeling.rules.open')}
      </Button>
      <Button
        size="sm"
        variant="default"
        onClick={() => {
          setFasterOpen(false);
          setTeamOpen(true);
        }}
      >
        {i18n.t('labeling.team.action')}
      </Button>
      {(labelSet.shared_in?.length ?? 0) > 0 && (
        <Switch
          size="sm"
          checked={mine}
          onChange={(event) => setMine(event.currentTarget.checked)}
          label={i18n.t('labeling.team.mine')}
        />
      )}
      {(labelSet.shared_in?.length ?? 0) > 0 && canEdit && (
        <Switch
          size="sm"
          checked={reviewing}
          onChange={(event) => setReviewing(event.currentTarget.checked)}
          label={i18n.t('labeling.team.secondOpinion')}
          description={i18n.t('labeling.team.secondOpinionRowsHelp')}
        />
      )}
      <GroupsPanel
        labelSet={labelSet}
        onStarted={labelJob.follow}
        busy={labelJob.active}
        groups={insights?.groups ?? null}
        current={group}
        onShow={setGroup}
      />
      {!regression && (
        <ErrorSearchPanel
          labelSet={labelSet}
          onStarted={labelJob.follow}
          busy={labelJob.active}
          flagged={insights?.errors?.count ?? null}
          showing={flagged}
          onShow={(on) => {
            setFlagged(on);
            if (on) {
              setFilter('all');
            }
          }}
        />
      )}
      {!regression && (
        <SpreadPanel labelSet={labelSet} onStarted={labelJob.follow} busy={labelJob.active} />
      )}
    </Stack>
  );
  const rowTable = (
    <table className={classes.rowTable} aria-label={i18n.t('labeling.table.rowList')}>
      <thead>
        <tr>
          <th scope="col">{labelSet.key_column || '#'}</th>
          {columnNames
            .filter((name) => name !== labelSet.key_column)
            .map((name) => (
              <th key={name} scope="col">
                {name}
              </th>
            ))}
          <th scope="col">{labelSet.target}</th>
        </tr>
      </thead>
      <tbody ref={listRef}>
        {session.items.map((entry, position) => (
          <tr
            key={entry.item}
            data-position={position}
            aria-selected={position === session.index}
            onClick={() => {
              session.setIndex(position);
              setRowsOpen(false);
            }}
          >
            <td>{entry.item}</td>
            {columnNames
              .filter((name) => name !== labelSet.key_column)
              .map((name) => (
                <td key={name}>{cellText(entry.values?.[name])}</td>
              ))}
            <td>
              {reviewing ? (
                <span aria-hidden>–</span>
              ) : (
                <TargetCell entry={entry} target={labelSet.target} />
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  const dialogs = (
    <>
      <Modal
        opened={rulesOpen}
        onClose={() => setRulesOpen(false)}
        title={i18n.t('labeling.rules.title')}
        size="xl"
      >
        <RulesEditor
          labelSet={labelSet}
          columns={columns.map((column) => column.name).filter((name) => name !== labelSet.target)}
          onApplied={() => {
            session.reload();
            onChanged?.();
          }}
        />
      </Modal>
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
          session.reload();
          onChanged?.();
        }}
      />
      <ShortcutsDialog
        opened={helpOpen}
        onClose={() => setHelpOpen(false)}
        singleKeys={singleKeys}
        onSingleKeysChange={setSingleKeys}
      />
    </>
  );

  // Loading, an error or an empty list, instead of the rows.
  const listState =
    session.loading && session.items.length === 0 ? (
      <Center py={60}>
        <Loader size="sm" />
      </Center>
    ) : session.error ? (
      <Box p="md">
        <Alert
          color="red"
          icon={<StatusGlyph kind="failed" />}
          title={i18n.t('labeling.errors.load')}
        >
          <Text size="sm">{session.error}</Text>
          <Button size="sm" variant="default" mt="xs" onClick={session.reload}>
            {i18n.t('labeling.errors.retry')}
          </Button>
        </Alert>
      </Box>
    ) : session.items.length === 0 ? (
      <Box p="md">
        <Text size="sm" c="dimmed">
          {filter === 'open' ? i18n.t('labeling.table.allDone') : i18n.t('labeling.table.none')}
        </Text>
      </Box>
    ) : null;
  const jobNote = labelJob.job && (
    <JobNote
      job={labelJob.job}
      onShow={() => {
        setFilter('suggested');
        labelJob.dismiss();
      }}
      onClose={labelJob.dismiss}
    />
  );

  if (phone) {
    const label = reviewing ? null : (current?.label ?? null);
    const value = label?.state === 'confirmed' ? label.value : null;
    const typing = !regression && (adding || classList.length === 0) && !reviewing;
    const setTyped = () => {
      const text = regression ? String(number).trim().replace(',', '.') : newValue.trim();
      if (!text) {
        return;
      }
      setAdding(false);
      if (reviewing) {
        review(text);
      } else {
        choose(text);
      }
    };
    const more: PageAction[] = [
      ...(isOwner || hasSuggestions || trainingUse?.include
        ? [
            {
              label: i18n.t('labeling.bulk.menu'),
              icon: <IconSparkles size={16} />,
              onClick: () => setSuggestionsOpen(true),
            },
          ]
        : []),
      {
        label: i18n.t('labeling.more.menu'),
        icon: <IconWand size={16} />,
        onClick: () => setFasterOpen(true),
      },
      {
        label: i18n.t('labeling.exchange.csv'),
        icon: <IconDownload size={16} />,
        onClick: () => void downloadLabels(labelSet, 'csv'),
      },
      {
        label: i18n.t('labeling.exchange.importMenu'),
        icon: <IconUpload size={16} />,
        onClick: () => setImportOpen(true),
      },
      {
        label: i18n.t('labeling.nav.redo'),
        icon: <IconArrowForwardUp size={16} />,
        onClick: session.redo,
        disabled: !session.canRedo,
      },
    ];
    return (
      <div className={phoneClasses.frame} ref={area}>
        <PhoneTop
          title={i18n.t('labeling.table.labelsOf', { target: labelSet.target })}
          counts={session.counts ?? labelSet.counts}
          save={session.save}
          onClose={onClose}
        >
          <ActionBar className={phoneClasses.actions} more={more} />
        </PhoneTop>
        <PhoneBar shown={i18n.t(`labeling.states.${filter}`)} onOpen={() => setRowsOpen(true)}>
          {current && (
            <Text component="span" className={phoneClasses.where} truncate>
              {value !== null && <StatusGlyph kind="done" size={12} />}{' '}
              {i18n.t('labeling.nav.position', {
                position: session.index + 1,
                total: session.total,
              })}{' '}
              · {i18n.t('labeling.table.row', { item: current.item })}
            </Text>
          )}
        </PhoneBar>
        <PhoneSaveError message={session.saveError} />
        {jobNote}
        <VisuallyHidden aria-live="polite">{session.announcement}</VisuallyHidden>
        {listState ??
          (current && (
            <>
              {/* Scrolls on its own: focusable, so that keyboards can scroll it too. */}
              <section
                key={current.item}
                className={phoneClasses.row}
                aria-label={i18n.t('labeling.table.row', { item: current.item })}
                // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                tabIndex={0}
                {...swipe}
              >
                <dl className={phoneClasses.fields}>
                  {Object.entries(current.values ?? {})
                    .filter(([name]) => name !== labelSet.target)
                    .map(([name, cell]) => (
                      <div key={name}>
                        <dt>{name}</dt>
                        <dd>{cellText(cell)}</dd>
                      </div>
                    ))}
                </dl>
              </section>
              <PhoneDock>
                {label && <PhoneSuggestion label={label} onAccept={() => session.confirm()} />}
                {regression || typing ? (
                  <form
                    className={phoneClasses.entry}
                    onSubmit={(event) => {
                      event.preventDefault();
                      setTyped();
                    }}
                  >
                    {regression ? (
                      <NumberInput
                        label={i18n.t('labeling.table.number', { target: labelSet.target })}
                        value={number}
                        onChange={setNumber}
                        decimalSeparator={i18n.language === 'de' ? ',' : '.'}
                        hideControls
                        size="md"
                        style={{ flex: 1 }}
                      />
                    ) : (
                      <TextInput
                        label={i18n.t('labeling.table.newValue')}
                        value={newValue}
                        onChange={(event) => setNewValue(event.currentTarget.value)}
                        ref={typed}
                        size="md"
                        style={{ flex: 1 }}
                      />
                    )}
                    <Button
                      type="submit"
                      variant="default"
                      size="md"
                      // The keyboard stays open from row to row.
                      onPointerDown={(event) => event.preventDefault()}
                      disabled={!(regression ? String(number).trim() : newValue.trim())}
                    >
                      {i18n.t('labeling.phone.set')}
                    </Button>
                  </form>
                ) : (
                  <ClassChips
                    classes={classList}
                    value={value}
                    suggested={label?.state === 'suggested' ? label.value : null}
                    onChoose={choose}
                    label={labelSet.target}
                    columns="dock"
                  />
                )}
                <PhoneNav
                  onPrevious={session.previous}
                  onNext={session.next}
                  onSkip={session.skip}
                  onUndo={session.undo}
                  canUndo={session.canUndo}
                  atStart={session.index === 0}
                  atEnd={session.index >= session.items.length - 1}
                >
                  {!regression && dockColumns(classList.map((entry) => entry.name)) === null && (
                    <ActionIcon
                      size={TOUCH}
                      variant="default"
                      aria-label={i18n.t('labeling.phone.findClass')}
                      onClick={() => setFindOpen(true)}
                    >
                      <IconSearch size={20} />
                    </ActionIcon>
                  )}
                  {!regression && !reviewing && classList.length > 0 && (
                    <ActionIcon
                      size={TOUCH}
                      variant="default"
                      aria-label={i18n.t('labeling.table.newValue')}
                      aria-pressed={adding}
                      onClick={() => setAdding((open) => !open)}
                    >
                      <IconPlus size={20} />
                    </ActionIcon>
                  )}
                </PhoneNav>
              </PhoneDock>
            </>
          ))}
        <PhoneSheet
          opened={rowsOpen}
          onClose={() => setRowsOpen(false)}
          title={i18n.t('labeling.phone.rowsAndFilter')}
        >
          <Stack gap="sm">
            <Select
              label={i18n.t('labeling.table.shown')}
              value={filter}
              onChange={(next) => next && setFilter(next as LabelFilter)}
              allowDeselect={false}
              data={filterOptions}
            />
            <div
              className={phoneClasses.rows}
              role="region"
              aria-label={i18n.t('labeling.table.rowList')}
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              tabIndex={0}
            >
              {rowTable}
            </div>
          </Stack>
        </PhoneSheet>
        <PhoneSheet
          opened={suggestionsOpen}
          onClose={() => setSuggestionsOpen(false)}
          title={i18n.t('labeling.bulk.menu')}
        >
          {suggestionTools}
        </PhoneSheet>
        <PhoneSheet
          opened={fasterOpen}
          onClose={() => setFasterOpen(false)}
          title={i18n.t('labeling.more.menu')}
        >
          {fasterTools}
        </PhoneSheet>
        <ClassSheet
          opened={findOpen}
          onClose={() => setFindOpen(false)}
          list={classList}
          value={value}
          onChoose={choose}
          label={labelSet.target}
        />
        {dialogs}
      </div>
    );
  }

  return (
    <div
      className={classes.workArea}
      ref={area}
      style={{ display: 'flex', flexDirection: 'column', height: '100%' }}
    >
      <div className={classes.bar}>
        <Text size="sm" fw={550}>
          {i18n.t('labeling.table.labelsOf', { target: labelSet.target })}
        </Text>
        {session.counts && (
          <Text size="sm" c="dimmed">
            {countsText(session.counts)}
          </Text>
        )}
        <Select
          aria-label={i18n.t('labeling.table.shown')}
          size="xs"
          w={150}
          value={filter}
          onChange={(value) => value && setFilter(value as LabelFilter)}
          allowDeselect={false}
          data={filterOptions}
        />
        <Group gap={4} ml="auto" wrap="nowrap">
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
        <Group gap={4} wrap="wrap">
          {(isOwner || hasSuggestions || trainingUse?.include) && (
            <Popover position="bottom-start" width={300} withinPortal shadow="md">
              <Popover.Target>
                <Button size="sm" variant="default" rightSection={<IconChevronDown size={14} />}>
                  {i18n.t('labeling.bulk.menu')}
                </Button>
              </Popover.Target>
              <Popover.Dropdown>{suggestionTools}</Popover.Dropdown>
            </Popover>
          )}
          <Popover
            position="bottom-end"
            width={320}
            withinPortal
            shadow="md"
            opened={fasterOpen}
            onChange={setFasterOpen}
          >
            <Popover.Target>
              <Button
                size="sm"
                variant="subtle"
                rightSection={<IconChevronDown size={14} />}
                onClick={() => setFasterOpen((open) => !open)}
              >
                {i18n.t('labeling.more.menu')}
              </Button>
            </Popover.Target>
            <Popover.Dropdown>{fasterTools}</Popover.Dropdown>
          </Popover>
          <ExportMenu labelSet={labelSet} onImport={() => setImportOpen(true)} />
        </Group>
      </div>
      {session.saveError && (
        <Alert
          color="red"
          icon={<StatusGlyph kind="failed" />}
          title={i18n.t('labeling.errors.save')}
          mx="md"
          mt="xs"
        >
          <Text size="sm">{session.saveError}</Text>
        </Alert>
      )}
      {jobNote}
      <VisuallyHidden aria-live="polite">{session.announcement}</VisuallyHidden>
      {listState ?? (
        <div className={classes.tableWork} style={{ flex: 1 }}>
          {/* Scrolls on its own: focusable, so that keyboards can scroll it too. */}
          <div
            className={classes.rowList}
            role="region"
            aria-label={i18n.t('labeling.table.rowList')}
            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
            tabIndex={0}
          >
            {rowTable}
          </div>
          {current && (
            <section
              className={classes.rowForm}
              aria-label={i18n.t('labeling.table.row', { item: current.item })}
            >
              <Group justify="space-between" wrap="nowrap">
                <Title order={3} size="h5">
                  {i18n.t('labeling.table.row', { item: current.item })}
                </Title>
                <Text size="xs" c="dimmed">
                  {i18n.t('labeling.nav.position', {
                    position: session.index + 1,
                    total: session.total,
                  })}
                </Text>
              </Group>
              <dl className={classes.fields}>
                {Object.entries(current.values ?? {})
                  .filter(([name]) => name !== labelSet.target)
                  .map(([name, value]) => (
                    <div key={name} style={{ display: 'contents' }}>
                      <dt>{name}</dt>
                      <dd>{cellText(value)}</dd>
                    </div>
                  ))}
              </dl>
              {current.label && !reviewing && (
                <SuggestionNote label={current.label} onAccept={() => session.confirm()} />
              )}
              {regression ? (
                <NumberInput
                  label={i18n.t('labeling.table.number', { target: labelSet.target })}
                  description={i18n.t('labeling.table.numberHelp')}
                  value={number}
                  onChange={setNumber}
                  decimalSeparator={i18n.language === 'de' ? ',' : '.'}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && String(number).trim() !== '') {
                      event.preventDefault();
                      const text = String(number).replace(',', '.');
                      if (reviewing) {
                        review(text);
                      } else {
                        session.setValue(text);
                      }
                    }
                  }}
                />
              ) : (
                <>
                  <ClassChips
                    classes={classList}
                    value={
                      !reviewing && current.label?.state === 'confirmed'
                        ? current.label.value
                        : null
                    }
                    suggested={
                      !reviewing && current.label?.state === 'suggested'
                        ? current.label.value
                        : null
                    }
                    onChoose={choose}
                    label={labelSet.target}
                  />
                  {!reviewing && (
                    <TextInput
                      size="xs"
                      label={i18n.t('labeling.table.newValue')}
                      description={i18n.t('labeling.table.newValueHelp')}
                      value={newValue}
                      onChange={(event) => setNewValue(event.currentTarget.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' && newValue.trim()) {
                          event.preventDefault();
                          choose(newValue.trim());
                        }
                      }}
                    />
                  )}
                </>
              )}
              <Group gap="xs" justify="space-between">
                <Button
                  size="sm"
                  variant="subtle"
                  leftSection={<IconChevronLeft size={16} />}
                  onClick={session.previous}
                  disabled={session.index === 0}
                >
                  {i18n.t('labeling.nav.previous')}
                </Button>
                <Button size="sm" variant="subtle" onClick={session.skip}>
                  {i18n.t('labeling.nav.skip')}
                </Button>
                <Button
                  size="sm"
                  variant="subtle"
                  rightSection={<IconChevronRight size={16} />}
                  onClick={session.next}
                  disabled={session.index >= session.items.length - 1}
                >
                  {i18n.t('labeling.nav.next')}
                </Button>
              </Group>
              <KeysHint numbers={regression} />
            </section>
          )}
        </div>
      )}
      {dialogs}
    </div>
  );
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return '–';
  }
  return String(value);
}

/** The target of a row in the list: its value, "–" when open, a suggestion dimmed with "?". */
function TargetCell({ entry, target }: { entry: LabelItem; target: string }) {
  const label = entry.label;
  if (label?.state === 'confirmed') {
    return <span className={classes.targetCell}>{label.value}</span>;
  }
  if (label?.state === 'suggested' && label.value !== null) {
    return (
      <span className={classes.suggestedCell}>
        – {label.value}?{' '}
        {label.confidence !== null ? `${Math.round(label.confidence * 100)} %` : ''}
      </span>
    );
  }
  if (entry.state === 'given') {
    return <span>{cellText(entry.values?.[target])}</span>;
  }
  return <span>–</span>;
}
