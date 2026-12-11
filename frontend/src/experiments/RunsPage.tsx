import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  IconAdjustmentsHorizontal,
  IconLogin2,
  IconPlayerPlay,
  IconSearch,
  IconShare,
} from '@tabler/icons-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ActionIcon,
  Alert,
  Button,
  Checkbox,
  Drawer,
  Group,
  Indicator,
  Kbd,
  Pagination,
  Select,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  api,
  type ComparisonOptions,
  type RunCurve,
  type RunRow,
  type RunStatus,
  type RunTable,
  type RunTableQuery,
} from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { GuestNote, SIGN_IN_TO_TRAIN } from '@/components/GuestNote';
import {
  ActionButton,
  EmptyState,
  PageHeader,
  PageShell,
  RowSkeletons,
  SectionCard,
  usePhone,
  useSearchShortcut,
  type PageAction,
} from '@/components/layout';
import { EDITOR_PATH } from '@/components/RedirectToEditor';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { isActive, STATUS_LABELS } from '@/training/format';
import { AnnotateDialog } from './AnnotateDialog';
import { ColumnPicker } from './ColumnPicker';
import { availableColumns, lowerIsBetter, shownColumns } from './columns';
import { CompareView } from './CompareView';
import { headlineKey, headlineLabel } from './headline';
import { RunsTable } from './RunsTable';
import { ShareComparisonDialog } from './ShareComparisonDialog';
import classes from './Experiments.module.css';

/** How often active runs (their rows and curves) are read again. */
export const POLL_MS = 5000;
const PAGE_SIZE = 50;
const STATUSES: RunStatus[] = ['queued', 'running', 'completed', 'stopped', 'failed'];
const FAMILIES = ['neural', 'classical', 'hybrid', 'ensemble', 'external'] as const;

/** The filters, sorting and page of the table, as they are in the address. */
function queryFrom(params: URLSearchParams): RunTableQuery {
  const number = (name: string) => {
    const value = params.get(name);
    return value && /^\d+$/.test(value) ? Number(value) : undefined;
  };
  return {
    project: number('project'),
    dataset: params.get('dataset') || undefined,
    status: (params.get('status') as RunStatus) || undefined,
    family: (params.get('family') as RunTableQuery['family']) || undefined,
    tag: params.get('tag') || undefined,
    starred: params.get('starred') === 'true' || undefined,
    mine: params.get('mine') === 'true' || undefined,
    q: params.get('q') || undefined,
    sort: params.get('sort') || undefined,
    order: (params.get('order') as 'asc' | 'desc') || undefined,
    page: number('page'),
  };
}

/**
 * The orders a phone offers in its filter sheet, where the table has no headers to sort by:
 * newest and oldest first, by name, and the best result first by the runs' headline metric.
 */
function phoneSorts(rows: RunRow[]): { value: string; label: string }[] {
  const key = rows.map((row) => headlineKey(row.metrics)).find((found) => found !== null);
  return [
    { value: 'created_at:desc', label: i18n.t('experiments.sort.newest') },
    { value: 'created_at:asc', label: i18n.t('experiments.sort.oldest') },
    { value: 'name:asc', label: i18n.t('experiments.sort.name') },
    ...(key
      ? [
          {
            value: `metric:${key}:${lowerIsBetter(key) ? 'asc' : 'desc'}`,
            label: i18n.t('experiments.sort.best', { metric: headlineLabel(key) }),
          },
        ]
      : []),
  ];
}

/**
 * The runs page (`/runs`, wireframe 2.1, design concept 5.3): every run of the user and of
 * their shared networks in one table on the list template, filtered and sorted on the server,
 * with chosen columns; on a phone stacked rows, the filters and the order in a sheet. The
 * selected runs are compared below it (settings against results and parallel coordinates of
 * all of them, the curves of the first 10) and the first 10 can be shared. The page's primary
 * action starts a new training in the editor; without any run, the empty state leads there.
 *
 * Visitors without an account see the examples of the guest demo here (docs/design/
 * wireframe.md 1.5): the same table and comparison, read only, with the note of the demo; the
 * primary action is "Sign in to train".
 */
export function RunsPage() {
  const { t } = useTranslation();
  const { user, ready } = useAuth();
  const guest = ready && !user;
  // Signed in, or known to be a visitor.
  const known = ready || Boolean(user);
  const runsApi = guest ? api.exampleRuns : api.training.runs;
  const navigate = useNavigate();
  const phone = usePhone();
  const searchRef = useRef<HTMLInputElement>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useSearchShortcut(searchRef);
  const [params, setParams] = useSearchParams();
  const query = useMemo(() => queryFrom(params), [params]);
  const [table, setTable] = useState<RunTable | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<string[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  // Rows of selected runs, also when they are on another page.
  const [selectedRows, setSelectedRows] = useState<Record<string, RunRow>>({});
  const [curves, setCurves] = useState<RunCurve[] | null>(null);
  const [curvesError, setCurvesError] = useState<string | null>(null);
  const [options, setOptions] = useState<ComparisonOptions>({});
  const [annotating, setAnnotating] = useState<RunRow | null>(null);
  const [sharing, setSharing] = useState(false);
  const [search, setSearch] = useState(query.q ?? '');
  const [debouncedSearch] = useDebouncedValue(search, 300);
  const [tick, setTick] = useState(0);

  const update = useCallback(
    (change: Record<string, string | null | undefined>, keepPage = false) => {
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          for (const [key, value] of Object.entries(change)) {
            if (value === null || value === undefined || value === '') {
              next.delete(key);
            } else {
              next.set(key, value);
            }
          }
          if (!keepPage) {
            next.delete('page');
          }
          return next;
        },
        { replace: true }
      );
    },
    [setParams]
  );

  useEffect(() => {
    if ((query.q ?? '') !== debouncedSearch) {
      update({ q: debouncedSearch || null });
    }
  }, [debouncedSearch, query.q, update]);

  // The table: again when the filters change, and every few seconds while runs are active.
  useEffect(() => {
    if (!known) {
      return undefined;
    }
    const controller = new AbortController();
    runsApi
      .table({ ...query, page_size: PAGE_SIZE }, controller.signal)
      .then((data) => {
        setTable(data);
        setError(null);
        setSelectedRows((rows) => {
          const next = { ...rows };
          data.results.forEach((row) => {
            if (row.id in next) {
              next[row.id] = row;
            }
          });
          return next;
        });
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setError(err.message);
        }
      });
    return () => controller.abort();
  }, [query, tick, known, runsApi]);

  // The columns the user chose (kept on the account; visitors keep theirs for the page).
  const loggedIn = Boolean(user);
  useEffect(() => {
    if (!loggedIn) {
      return undefined;
    }
    const controller = new AbortController();
    api.training.runs
      .columns(controller.signal)
      .then((data) => setChosen(data.columns))
      .catch(() => undefined);
    return () => controller.abort();
  }, [loggedIn]);

  // The curves of the selected runs: of the first ones, as many as one chart takes.
  const curveLimit = table?.limits.compare ?? 10;
  const curveKey = selected.slice(0, curveLimit).join(',');
  const lastCurves = useRef<string>('');
  useEffect(() => {
    if (curveKey === '') {
      setCurves(null);
      return;
    }
    const controller = new AbortController();
    if (lastCurves.current !== curveKey) {
      setCurves(null);
      lastCurves.current = curveKey;
    }
    runsApi
      .curves(curveKey.split(','), controller.signal)
      .then((data) => {
        setCurves(data.runs);
        setCurvesError(null);
      })
      .catch((err: Error) => {
        if (!controller.signal.aborted) {
          setCurvesError(err.message);
        }
      });
    return () => controller.abort();
  }, [curveKey, tick, runsApi]);

  const live =
    (table?.results ?? []).some((row) => isActive(row.status)) ||
    Object.values(selectedRows).some((row) => isActive(row.status));
  useEffect(() => {
    if (!live) {
      return;
    }
    const timer = window.setInterval(() => setTick((value) => value + 1), POLL_MS);
    return () => window.clearInterval(timer);
  }, [live]);

  const rows = table?.results ?? [];
  const columns = shownColumns(rows, chosen);
  const available = availableColumns(rows, chosen ?? []);
  const saveColumns = (next: string[] | null) => {
    setChosen(next);
    if (guest) {
      return;
    }
    api.training.runs.setColumns(next).catch((err: Error) =>
      notifications.show({
        color: 'red',
        title: t('experiments.columns.saveFailed'),
        message: err.message,
      })
    );
  };
  const toggle = (id: string) => {
    const row = rows.find((r) => r.id === id);
    setSelected((list) =>
      list.includes(id) ? list.filter((other) => other !== id) : [...list, id]
    );
    setSelectedRows((map) => {
      const next = { ...map };
      if (id in next) {
        delete next[id];
      } else if (row) {
        next[id] = row;
      }
      return next;
    });
  };
  // The header's checkbox: all runs of this page, after those selected before (or none of
  // them; runs selected on other pages stay).
  const toggleAll = (select: boolean) => {
    const ids = rows.map((row) => row.id);
    setSelected((list) =>
      select
        ? [...list, ...ids.filter((id) => !list.includes(id))]
        : list.filter((id) => !ids.includes(id))
    );
    setSelectedRows((map) => {
      const next = { ...map };
      rows.forEach((row) => {
        if (select) {
          next[row.id] = row;
        } else {
          delete next[row.id];
        }
      });
      return next;
    });
  };
  const replaceRow = (id: string, change: Partial<RunRow>) => {
    setTable((current) =>
      current
        ? {
            ...current,
            results: current.results.map((row) => (row.id === id ? { ...row, ...change } : row)),
          }
        : current
    );
    setSelectedRows((map) => (id in map ? { ...map, [id]: { ...map[id], ...change } } : map));
  };
  const star = async (row: RunRow) => {
    try {
      const saved = await api.training.runs.annotate(row.id, { starred: !row.starred });
      replaceRow(row.id, { starred: saved.starred });
    } catch (err) {
      notifications.show({ color: 'red', message: (err as Error).message });
    }
  };
  const compared = selected
    .map((id) => selectedRows[id])
    .filter((row): row is RunRow => row !== undefined);
  const sortBy = (sort: string) => {
    const current = table?.sort ?? 'created_at';
    const order = table?.order ?? 'desc';
    const next =
      current === sort
        ? order === 'asc'
          ? 'desc'
          : 'asc'
        : sort.startsWith('metric:')
          ? 'asc'
          : 'desc';
    update({ sort, order: next });
  };
  const facets = table?.facets;
  const filtered = Object.entries(query).some(
    ([key, value]) => value !== undefined && !['sort', 'order', 'page'].includes(key)
  );
  // No run at all yet: the empty state carries the page's one primary action instead.
  const noRuns = table !== null && table.count === 0 && !filtered;
  const newTraining: PageAction = guest
    ? {
        label: t('guest.signInToTrain'),
        icon: <IconLogin2 size={16} />,
        onClick: () => navigate(SIGN_IN_TO_TRAIN.to, { state: SIGN_IN_TO_TRAIN.state }),
      }
    : {
        label: t('experiments.page.newTraining'),
        icon: <IconPlayerPlay size={16} />,
        onClick: () => navigate(EDITOR_PATH, { state: { openTraining: true } }),
      };
  const resetFilters = () => {
    setSearch('');
    setParams(
      (current) => {
        const next = new URLSearchParams();
        for (const key of ['sort', 'order']) {
          const value = current.get(key);
          if (value) {
            next.set(key, value);
          }
        }
        return next;
      },
      { replace: true }
    );
  };
  const activeFilters = [
    query.project,
    query.dataset,
    query.family,
    query.status,
    query.tag,
    query.starred,
    query.mine,
  ].filter((value) => value !== undefined).length;

  const filterFields = (
    <>
      {!guest && (
        <Select
          size="sm"
          className={classes.filterWide}
          label={t('experiments.filters.network')}
          placeholder={t('experiments.filters.allNetworks')}
          data={(facets?.projects ?? []).map((p) => ({ value: String(p.id), label: p.name }))}
          value={query.project ? String(query.project) : null}
          onChange={(value) => update({ project: value })}
          clearable
          searchable
        />
      )}
      <Select
        size="sm"
        className={classes.filterWide}
        label={t('experiments.filters.dataset')}
        placeholder={t('experiments.filters.allDatasets')}
        data={(facets?.datasets ?? []).map((d) => ({ value: d.key, label: d.name || d.key }))}
        value={query.dataset ?? null}
        onChange={(value) => update({ dataset: value })}
        clearable
        searchable
      />
      <Select
        size="sm"
        className={classes.filterNarrow}
        label={t('experiments.filters.type')}
        placeholder={t('experiments.filters.allTypes')}
        data={FAMILIES.map((family) => ({
          value: family,
          label: t(`experiments.family.${family}`),
        }))}
        value={query.family ?? null}
        onChange={(value) => update({ family: value })}
        clearable
      />
      <Select
        size="sm"
        className={classes.filterNarrow}
        label={t('experiments.filters.status')}
        placeholder={t('experiments.filters.allStatuses')}
        data={STATUSES.map((status) => ({ value: status, label: STATUS_LABELS[status] }))}
        value={query.status ?? null}
        onChange={(value) => update({ status: value })}
        clearable
      />
      {!guest && (
        <Select
          size="sm"
          className={classes.filterNarrow}
          label={t('experiments.filters.tag')}
          placeholder={t('experiments.filters.allTags')}
          data={(facets?.tags ?? []).map((tag) => ({
            value: tag.name,
            label: `${tag.name} (${tag.count})`,
          }))}
          value={query.tag ?? null}
          onChange={(value) => update({ tag: value })}
          clearable
          searchable
        />
      )}
      {!guest && (
        <div className={classes.checks}>
          <Checkbox
            size="sm"
            label={t('experiments.filters.starred')}
            checked={query.starred === true}
            onChange={(event) => update({ starred: event.currentTarget.checked ? 'true' : null })}
          />
          <Checkbox
            size="sm"
            label={t('experiments.filters.mine')}
            checked={query.mine === true}
            onChange={(event) => update({ mine: event.currentTarget.checked ? 'true' : null })}
          />
        </div>
      )}
    </>
  );

  const searchField = (
    <TextInput
      ref={searchRef}
      size="sm"
      className={classes.search}
      label={phone ? undefined : t('experiments.filters.search')}
      aria-label={phone ? t('experiments.filters.search') : undefined}
      placeholder={phone ? t('experiments.filters.searchPlaceholder') : undefined}
      leftSection={<IconSearch size={16} />}
      rightSection={!phone && !search ? <Kbd className={classes.key}>/</Kbd> : undefined}
      value={search}
      onChange={(event) => setSearch(event.currentTarget.value)}
    />
  );

  // On a phone the filters and the order are in a sheet; the button says how many are set.
  const filterSheet = (
    <>
      <Tooltip label={t('experiments.filters.open')}>
        <Indicator
          disabled={activeFilters === 0}
          label={activeFilters}
          size={16}
          offset={4}
          className={classes.indicator}
        >
          <ActionIcon
            variant="default"
            size="input-sm"
            aria-label={
              activeFilters
                ? t('experiments.filters.openActive', { count: activeFilters })
                : t('experiments.filters.open')
            }
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen(true)}
          >
            <IconAdjustmentsHorizontal size={18} />
          </ActionIcon>
        </Indicator>
      </Tooltip>
      <Drawer
        opened={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        position="bottom"
        title={t('experiments.filters.label')}
        classNames={{ content: classes.sheetContent }}
      >
        <div className={classes.sheet}>
          <Select
            size="sm"
            label={t('experiments.filters.sort')}
            data={phoneSorts(rows)}
            value={`${table?.sort ?? 'created_at'}:${table?.order ?? 'desc'}`}
            onChange={(value) => {
              const at = (value ?? 'created_at:desc').lastIndexOf(':');
              update({ sort: value?.slice(0, at), order: value?.slice(at + 1) });
            }}
            allowDeselect={false}
          />
          {filterFields}
          <Group justify="space-between" mt="xs">
            <Button variant="subtle" onClick={resetFilters} disabled={activeFilters === 0}>
              {t('experiments.filters.reset')}
            </Button>
            <Button variant="default" onClick={() => setFiltersOpen(false)}>
              {t('experiments.filters.show', { count: table?.count ?? 0 })}
            </Button>
          </Group>
        </div>
      </Drawer>
    </>
  );

  return (
    <PageShell template="list">
      <PageHeader
        title={t('experiments.page.title')}
        sentence={guest ? t('guest.runs.intro') : t('experiments.page.intro')}
        primary={table && !noRuns ? newTraining : undefined}
      />
      {guest && <GuestNote mb="lg" />}

      {!noRuns && (
        <div className={classes.filters} role="search" aria-label={t('experiments.filters.label')}>
          {searchField}
          {phone ? filterSheet : filterFields}
        </div>
      )}

      {error &&
        (table ? (
          <Alert icon={<StatusGlyph kind="failed" />} color="red" mt="md">
            {error}{' '}
            <Button size="compact-sm" variant="default" onClick={() => setTick((v) => v + 1)}>
              {t('experiments.page.retry')}
            </Button>
          </Alert>
        ) : (
          <EmptyState
            art="error"
            withBorder
            title={t('experiments.page.loadFailed')}
            text={error}
            action={
              <Button variant="default" onClick={() => setTick((v) => v + 1)}>
                {t('experiments.page.retry')}
              </Button>
            }
          />
        ))}
      {!table && !error ? (
        <div className={classes.results}>
          <RowSkeletons label={t('experiments.page.loading')} rows={6} lead />
        </div>
      ) : noRuns ? (
        guest ? (
          <EmptyState
            title={t('guest.runs.emptyTitle')}
            text={t('guest.runs.empty')}
            action={<ActionButton action={newTraining} />}
          />
        ) : (
          <EmptyState
            title={t('experiments.page.emptyTitle')}
            text={t('experiments.page.empty')}
            action={
              <ActionButton
                action={{ ...newTraining, label: t('experiments.page.openAndTrain') }}
              />
            }
          />
        )
      ) : table && table.count === 0 ? (
        <div className={classes.noMatch}>
          <Text c="dimmed" size="sm">
            {t('experiments.page.noMatch')}
          </Text>
          <Button variant="subtle" size="compact-sm" onClick={resetFilters}>
            {t('experiments.filters.reset')}
          </Button>
        </div>
      ) : table ? (
        <div className={classes.results}>
          <div className={classes.tableTools}>
            <Group gap="xs" wrap="wrap">
              <Text size="sm" c="dimmed" aria-live="polite">
                {t('experiments.page.count', { count: table.count })}
                {selected.length > 0 &&
                  ` · ${t('experiments.page.selected', { count: selected.length })}`}
              </Text>
              {selected.length > 0 && (
                <Button
                  size="compact-sm"
                  variant="subtle"
                  aria-label={t('experiments.page.clearSelection')}
                  onClick={() => {
                    setSelected([]);
                    setSelectedRows({});
                  }}
                >
                  {t('experiments.page.clear')}
                </Button>
              )}
            </Group>
            <Group gap="xs" wrap="nowrap" className={classes.tableButtons}>
              {!phone && (
                <ColumnPicker
                  available={available}
                  shown={columns.map((c) => c.id)}
                  onChange={saveColumns}
                  onReset={() => saveColumns(null)}
                />
              )}
              {!guest && (
                <Button
                  variant="default"
                  size="sm"
                  leftSection={<IconShare size={16} />}
                  disabled={compared.length === 0}
                  onClick={() => setSharing(true)}
                >
                  {t('experiments.page.share')}
                </Button>
              )}
            </Group>
          </div>
          <RunsTable
            label={t('experiments.page.tableLabel')}
            rows={rows}
            columns={columns}
            sort={table.sort}
            order={table.order}
            onSort={sortBy}
            selected={selected}
            onToggle={toggle}
            onToggleAll={toggleAll}
            onOpen={(row) => navigate(`/runs/${row.id}`)}
            onAnnotate={setAnnotating}
            onStar={(row) => void star(row)}
            stacked={phone}
          />
          {table.pages > 1 && (
            <Group justify="center" mt="md">
              <Pagination
                size="sm"
                total={table.pages}
                value={table.page}
                onChange={(page) => update({ page: String(page) }, true)}
                getItemProps={(page) => ({ 'aria-label': t('experiments.page.page', { page }) })}
                getControlProps={(control) => ({
                  'aria-label': t(`experiments.page.${control}`),
                })}
              />
            </Group>
          )}
          {table.truncated && (
            <Text size="xs" c="dimmed" mt="xs">
              {t('experiments.page.truncated')}
            </Text>
          )}
        </div>
      ) : null}

      {!noRuns && (
        <SectionCard
          className={classes.compareCard}
          title={t('experiments.compare.title')}
          description={t('experiments.compare.sentence')}
        >
          <CompareView
            rows={compared}
            curves={curves}
            curveLimit={curveLimit}
            allRows={rows}
            options={options}
            onOptionsChange={setOptions}
            error={curvesError}
          />
        </SectionCard>
      )}

      {!guest && (
        <AnnotateDialog
          row={annotating}
          knownTags={(facets?.tags ?? []).map((tag) => tag.name)}
          maxTags={table?.limits.tags}
          maxNote={table?.limits.note}
          onClose={() => setAnnotating(null)}
          onSaved={(saved) => {
            replaceRow(saved.id, { tags: saved.tags, note: saved.note, starred: saved.starred });
            setTick((value) => value + 1); // the tags of the filter
          }}
        />
      )}
      {!guest && (
        <ShareComparisonDialog
          opened={sharing}
          onClose={() => setSharing(false)}
          rows={compared.slice(0, curveLimit)}
          selectedCount={compared.length}
          columns={columns.map((c) => c.id)}
          options={options}
        />
      )}
    </PageShell>
  );
}
