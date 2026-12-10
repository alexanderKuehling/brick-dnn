/**
 * My networks (`/networks`; wireframe 2.1, design concept 5.3): the networks the user saved
 * and those shared with them, on the list template. Each is a card with a small picture of
 * its layers, its facts and its best training; on a phone a stacked row. „Mine“ and „Shared
 * with me“ are the page's register, with the search ("/") and the order on its line. The
 * page's one primary action is „New network“; „Start from an example“ is the dashed last
 * card. Without a saved network the empty state leads to an example instead.
 */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  IconChartLine,
  IconCheck,
  IconChevronDown,
  IconCopyPlus,
  IconDatabase,
  IconDots,
  IconEdit,
  IconEye,
  IconLogout,
  IconPencil,
  IconPlus,
  IconSearch,
  IconSortDescending,
  IconSparkles,
  IconTrash,
  IconUsersPlus,
} from '@tabler/icons-react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import {
  ActionIcon,
  Badge,
  Button,
  CloseButton,
  Kbd,
  Menu,
  Modal,
  Paper,
  SimpleGrid,
  Tabs,
  Text,
  TextInput,
  Tooltip,
  UnstyledButton,
  VisuallyHidden,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { api, type Example, type Project, type RunSummary } from '@/api';
import { useAuth } from '@/auth/AuthContext';
import { projectDraft } from '@/builder/draft';
import { useCatalog } from '@/builder/useCatalog';
import { useOpenInBuilder } from '@/builder/useOpenInBuilder';
import { relativeTime } from '@/collab/time';
import {
  CardSkeletons,
  EmptyState,
  PageHeader,
  PageShell,
  RowSkeletons,
  usePhone,
  useSearchShortcut,
  type PageAction,
} from '@/components/layout';
import { layerCategories, NetworkPreview } from '@/components/NetworkPreview';
import { EDITOR_PATH } from '@/components/RedirectToEditor';
import { RegisterList } from '@/components/theme/RegisterList';
import { bestRun, type Headline } from '@/experiments/headline';
import { currentLocale, i18n, useTranslation } from '@/i18n';
import { leaveProject } from '@/sharing/roles';
import { ShareDialog, type ShareTab } from '@/sharing/ShareDialog';
import classes from './NetworksPage.module.css';

type Tab = 'mine' | 'shared';
type Sort = 'updated' | 'created' | 'name';
const SORTS: Sort[] = ['updated', 'created', 'name'];

/** The best finished training of a network. */
interface Best {
  run: RunSummary;
  headline: Headline;
}

/** The networks of a tab in the chosen order, those whose name or owner match the search. */
function shown(list: Project[], query: string, sort: Sort): Project[] {
  const needle = query.trim().toLocaleLowerCase();
  const found = needle
    ? list.filter((project) =>
        `${project.name} ${project.owner.username}`.toLocaleLowerCase().includes(needle)
      )
    : list;
  const time = (iso: string) => Date.parse(iso) || 0;
  return [...found].sort((a, b) =>
    sort === 'name'
      ? a.name.localeCompare(b.name, currentLocale(), { numeric: true, sensitivity: 'base' })
      : sort === 'created'
        ? time(b.created_at) - time(a.created_at)
        : time(b.updated_at) - time(a.updated_at)
  );
}

/** The best finished training of each network, from the list of the user's trainings. */
function bestTrainings(runs: RunSummary[]): Map<number, Best> {
  const byNetwork = new Map<number, RunSummary[]>();
  for (const run of runs) {
    if (run.project !== null && run.status === 'completed') {
      byNetwork.set(run.project, [...(byNetwork.get(run.project) ?? []), run]);
    }
  }
  const best = new Map<number, Best>();
  byNetwork.forEach((list, project) => {
    const found = bestRun(list, (run) => run.metrics);
    if (found) {
      best.set(project, found);
    }
  });
  return best;
}

/** The old address `/projects` (bookmarks, links): to `/networks`, with the tab. */
export function RedirectToNetworks() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/networks', search, hash }} replace />;
}

export function NetworksPage() {
  const { t } = useTranslation();
  const { user } = useAuth();
  const phone = usePhone();
  const openInBuilder = useOpenInBuilder();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab: Tab = searchParams.get('tab') === 'shared' ? 'shared' : 'mine';
  const sortParam = searchParams.get('sort') as Sort | null;
  const sort: Sort = sortParam && SORTS.includes(sortParam) ? sortParam : 'updated';
  // The search filters as one types; the address follows a moment later (for the way back),
  // since a field that waits for the address loses keys typed quickly.
  const [query, setQuery] = useState(() => searchParams.get('q') ?? '');
  const [savedQuery] = useDebouncedValue(query, 300);
  const [projects, setProjects] = useState<Project[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [runs, setRuns] = useState<RunSummary[] | null>(null);
  const [sharing, setSharing] = useState<{ project: Project; tab: ShareTab } | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [searching, setSearching] = useState(query !== '');
  const search = useRef<HTMLInputElement>(null);
  const { catalog, examples } = useCatalog();
  const categories = useMemo(() => layerCategories(catalog), [catalog]);
  useSearchShortcut(search);

  const load = useCallback(() => {
    setError(null);
    api.projects
      .list()
      .then(setProjects)
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  // The best training of each network; without the list the cards just leave it out.
  useEffect(() => {
    const controller = new AbortController();
    api.training.runs
      .list(controller.signal)
      .then(setRuns)
      .catch(() => undefined);
    return () => controller.abort();
  }, []);
  const addressQuery = searchParams.get('q') ?? '';
  useEffect(() => {
    const saved = savedQuery.trim();
    if (addressQuery !== saved) {
      setSearchParams(
        (current) => {
          const next = new URLSearchParams(current);
          if (saved) {
            next.set('q', saved);
          } else {
            next.delete('q');
          }
          return next;
        },
        { replace: true }
      );
    }
  }, [savedQuery, addressQuery, setSearchParams]);
  const best = useMemo(() => (runs ? bestTrainings(runs) : null), [runs]);
  const trained = useMemo(
    () => new Set((runs ?? []).map((run) => run.project).filter((id) => id !== null)),
    [runs]
  );

  const setParam = (name: string, value: string | null) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current);
        if (value) {
          next.set(name, value);
        } else {
          next.delete(name);
        }
        return next;
      },
      { replace: true }
    );

  const replaceProject = (updated: Partial<Project> & { id: number }) =>
    setProjects(
      (list) => list?.map((p) => (p.id === updated.id ? { ...p, ...updated } : p)) ?? null
    );
  const dropProject = (id: number) =>
    setProjects((list) => list?.filter((p) => p.id !== id) ?? null);
  const failed = (title: string, err: unknown) =>
    notifications.show({ color: 'red', title, message: (err as Error).message });

  const open = (project: Project) => openInBuilder(projectDraft(project));

  const createNew = () =>
    openInBuilder({
      doc: { version: 1, nodes: [], edges: [] },
      name: t('builder.untitled'),
      projectId: null,
    });

  const rename = (project: Project) => {
    let value = project.name;
    modals.openConfirmModal({
      title: t('projects.renameTitle'),
      children: (
        <TextInput
          data-autofocus
          label={t('training.settings.name')}
          defaultValue={project.name}
          onChange={(e) => {
            value = e.currentTarget.value;
          }}
        />
      ),
      labels: { confirm: t('common.save'), cancel: t('common.cancel') },
      onConfirm: async () => {
        try {
          replaceProject(
            await api.projects.update(project.id, { name: value.trim() || project.name })
          );
        } catch (err) {
          failed(t('projects.renameFailed'), err);
        }
      },
    });
  };

  const duplicate = async (project: Project) => {
    try {
      const copy = await api.projects.duplicate(project.id);
      setProjects((list) => [copy, ...(list ?? [])]);
      notifications.show({
        color: 'green',
        message:
          tab === 'mine'
            ? t('projects.created', { name: copy.name })
            : t('projects.savedToMine', { name: copy.name }),
      });
    } catch (err) {
      failed(t('builder.page.duplicateFailed'), err);
    }
  };

  const remove = (project: Project) =>
    modals.openConfirmModal({
      title: t('projects.deleteTitle', { name: project.name }),
      children: (
        <Text size="sm">
          {project.shared ? t('projects.deleteShared') : t('projects.deleteText')}
        </Text>
      ),
      labels: { confirm: t('common.delete'), cancel: t('common.cancel') },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api.projects.remove(project.id);
          dropProject(project.id);
        } catch (err) {
          failed(t('projects.deleteFailed'), err);
        }
      },
    });

  const leave = (project: Project) =>
    modals.openConfirmModal({
      title: t('projects.leaveTitle', { name: project.name }),
      children: <Text size="sm">{t('projects.leaveText', { owner: project.owner.username })}</Text>,
      labels: { confirm: t('projects.leave'), cancel: t('common.cancel') },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        if (!user) {
          return;
        }
        try {
          await leaveProject(project.id, user.id);
          dropProject(project.id);
          notifications.show({ message: t('projects.left', { name: project.name }) });
        } catch (err) {
          failed(t('projects.leaveFailed'), err);
        }
      },
    });

  const lists: Record<Tab, Project[] | null> = {
    mine: projects?.filter((p) => p.role === 'owner') ?? null,
    shared: projects?.filter((p) => p.role !== 'owner') ?? null,
  };
  // Nothing saved yet: the empty state carries the page's one primary action instead.
  const nothingSaved = tab === 'mine' && lists.mine?.length === 0;
  const newNetwork: PageAction = {
    label: t('builder.toolbar.newNetwork'),
    icon: <IconPlus size={16} />,
    onClick: createNew,
  };

  const cardProps = (project: Project) => ({
    project,
    username: user?.username ?? null,
    best: best ? (best.get(project.id) ?? null) : undefined,
    trained: trained.has(project.id),
    categories,
    onOpen: () => open(project),
    onShare: () => setSharing({ project, tab: 'people' }),
    onShowData: () => setSharing({ project, tab: 'data' }),
    onRename: () => rename(project),
    onDuplicate: () => void duplicate(project),
    onDelete: () => remove(project),
    onLeave: () => leave(project),
  });

  const fromExample = (
    <ExampleTile phone={phone} count={examples.length} onClick={() => setExamplesOpen(true)} />
  );

  const panel = (value: Tab) => {
    const list = lists[value];
    // Only the open tab is filled; the other keeps its panel for the tab's aria-controls.
    if (!list || value !== tab) {
      return <Tabs.Panel value={value}>{null}</Tabs.Panel>;
    }
    const found = shown(list, query, sort);
    let content: React.ReactNode;
    if (list.length === 0) {
      content =
        value === 'mine' ? (
          <EmptyState
            title={t('projects.emptyMineTitle')}
            text={t('projects.emptyMine')}
            action={
              <Button
                leftSection={<IconSparkles size={16} />}
                onClick={() => setExamplesOpen(true)}
              >
                {t('projects.fromExample')}
              </Button>
            }
            secondary={
              <Button variant="default" leftSection={<IconPlus size={16} />} onClick={createNew}>
                {t('builder.toolbar.newNetwork')}
              </Button>
            }
          />
        ) : (
          <EmptyState
            title={t('projects.emptySharedTitle')}
            text={t('projects.emptyShared')}
            action={null}
          />
        );
    } else if (found.length === 0) {
      content = (
        <div className={classes.noMatch}>
          <Text c="dimmed" size="sm">
            {t('projects.noMatch', { query: query.trim() })}
          </Text>
          <Button variant="subtle" size="compact-sm" onClick={() => setQuery('')}>
            {t('projects.clearSearch')}
          </Button>
        </div>
      );
    } else if (phone) {
      content = (
        <>
          <ul className={classes.rows}>
            {found.map((project) => (
              <NetworkRow key={project.id} {...cardProps(project)} />
            ))}
          </ul>
          {value === 'mine' && fromExample}
        </>
      );
    } else {
      content = (
        <SimpleGrid cols={{ base: 1, sm: 2, md: 3 }} spacing="md">
          {found.map((project) => (
            <NetworkCard key={project.id} {...cardProps(project)} />
          ))}
          {value === 'mine' && fromExample}
        </SimpleGrid>
      );
    }
    return (
      <Tabs.Panel value={value} pt={phone ? 'xs' : 'lg'}>
        {content}
      </Tabs.Panel>
    );
  };

  // The register shows the count as a small superscript after the name.
  const count = (value: Tab) => lists[value] && String(lists[value].length);

  const searchField = (
    <TextInput
      ref={search}
      size="sm"
      className={classes.search}
      placeholder={t('projects.searchPlaceholder')}
      aria-label={t('projects.search')}
      leftSection={<IconSearch size={16} />}
      rightSection={
        query ? (
          <CloseButton
            size="sm"
            aria-label={t('projects.clearSearch')}
            onClick={() => {
              setQuery('');
              search.current?.focus();
            }}
          />
        ) : (
          !phone && <Kbd className={classes.key}>/</Kbd>
        )
      }
      value={query}
      onChange={(event) => setQuery(event.currentTarget.value)}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && query) {
          event.stopPropagation();
          setQuery('');
        }
      }}
    />
  );

  return (
    <PageShell template="list">
      <PageHeader
        title={t('nav.myNetworks')}
        sentence={t('projects.sentence')}
        primary={projects && !nothingSaved ? newNetwork : undefined}
      />

      {error && !projects && (
        <EmptyState
          art="error"
          withBorder
          title={t('projects.loadFailed')}
          text={error}
          action={
            <Button variant="default" onClick={load}>
              {t('common.retry')}
            </Button>
          }
        />
      )}
      {!projects &&
        !error &&
        (phone ? (
          <RowSkeletons label={t('projects.loading')} bare rows={4} />
        ) : (
          <CardSkeletons label={t('projects.loading')} />
        ))}

      {projects && (
        <Tabs
          value={tab}
          onChange={(value) => setParam('tab', value === 'shared' ? 'shared' : null)}
        >
          <div className={classes.tools}>
            <RegisterList className={classes.register}>
              <Tabs.Tab value="mine" rightSection={count('mine')}>
                {t('projects.mine')}
              </Tabs.Tab>
              <Tabs.Tab value="shared" rightSection={count('shared')}>
                {phone ? t('projects.sharedShort') : t('projects.sharedWithMe')}
              </Tabs.Tab>
            </RegisterList>
            {/* Search and order where the tab has networks to search and order. */}
            <div className={classes.toolButtons} hidden={lists[tab]?.length === 0}>
              {phone ? (
                <Tooltip label={t('projects.search')}>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="input-sm"
                    aria-label={t('projects.search')}
                    aria-expanded={searching}
                    onClick={() => setSearching((open) => !open || query !== '')}
                  >
                    <IconSearch size={18} />
                  </ActionIcon>
                </Tooltip>
              ) : (
                searchField
              )}
              <SortMenu sort={sort} phone={phone} onChange={(next) => setParam('sort', next)} />
            </div>
          </div>
          {phone && searching && <div className={classes.phoneSearch}>{searchField}</div>}
          {panel('mine')}
          {panel('shared')}
        </Tabs>
      )}

      <ExamplePicker
        opened={examplesOpen}
        examples={examples}
        categories={categories}
        onClose={() => setExamplesOpen(false)}
      />
      {sharing && (
        <ShareDialog
          project={sharing.project}
          initialTab={sharing.tab}
          onClose={() => setSharing(null)}
          onChange={({ shared, link_access, share_token }) =>
            replaceProject({ id: sharing.project.id, shared, link_access, share_token })
          }
          onLeave={() => dropProject(sharing.project.id)}
        />
      )}
    </PageShell>
  );
}

/** The order of the networks: a quiet button with the current one, the others in a menu. */
function SortMenu({
  sort,
  phone,
  onChange,
}: {
  sort: Sort;
  phone: boolean;
  onChange: (sort: Sort | null) => void;
}) {
  const { t } = useTranslation();
  const label = t('projects.sortBy', { order: t(`projects.sort.${sort}`) });
  return (
    <Menu position="bottom-end" withInitialFocusPlaceholder={false}>
      <Menu.Target>
        {phone ? (
          <ActionIcon variant="subtle" color="gray" size="input-sm" aria-label={label}>
            <IconSortDescending size={18} />
          </ActionIcon>
        ) : (
          <Button
            variant="subtle"
            color="gray"
            size="sm"
            rightSection={<IconChevronDown size={14} />}
            aria-label={label}
            className={classes.sort}
          >
            {t(`projects.sort.${sort}`)}
          </Button>
        )}
      </Menu.Target>
      <Menu.Dropdown>
        {SORTS.map((value) => (
          <Menu.Item
            key={value}
            aria-current={value === sort || undefined}
            leftSection={
              <IconCheck size={16} className={value === sort ? undefined : classes.unchecked} />
            }
            onClick={() => onChange(value === 'updated' ? null : value)}
          >
            {t(`projects.sort.${value}`)}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

interface NetworkProps {
  project: Project;
  /** The current user: "updated … by" only names other people. */
  username: string | null;
  /** Its best finished training; null: none; undefined: the trainings are not known. */
  best: Best | null | undefined;
  /** It has trainings (finished or not). */
  trained: boolean;
  categories: Record<string, string>;
  onOpen: () => void;
  onShare: () => void;
  /** Datasets and preparations shared in the network. */
  onShowData: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onLeave: () => void;
}

/** "12 layers · shared · updated 2 h ago", or "by maria · 14 layers · updated yesterday by maria". */
function facts(project: Project, username: string | null): string {
  const isOwner = project.role === 'owner';
  const changedBy = project.updated_by !== username ? project.updated_by : null;
  const date = relativeTime(project.updated_at);
  return [
    !isOwner && i18n.t('projects.by', { user: project.owner.username }),
    i18n.t('projects.layers', { count: project.num_layers }),
    isOwner && project.shared && i18n.t('projects.shared'),
    changedBy
      ? i18n.t('projects.updatedBy', { date, user: changedBy })
      : i18n.t('projects.updated', { date }),
  ]
    .filter(Boolean)
    .join(' · ');
}

/** The best training as a number in the display face, or "not trained yet". */
function BestTraining({
  best,
  compact = false,
}: {
  best: Best | null | undefined;
  compact?: boolean;
}) {
  const { t } = useTranslation();
  if (best === undefined) {
    return null;
  }
  if (best === null) {
    return compact ? null : <p className={classes.untrained}>{t('projects.notTrained')}</p>;
  }
  const { headline, run } = best;
  return (
    <p
      className={classes.best}
      title={`${headline.label} · ${run.name}`}
      data-compact={compact || undefined}
    >
      <VisuallyHidden>
        {t('projects.bestLabel', { value: headline.text, metric: headline.label })}
      </VisuallyHidden>
      <span className={classes.bestValue} aria-hidden>
        {headline.text}
      </span>
      {/* Under the figure the name of its metric, and that it is the best run. */}
      <span className={classes.bestMetric} aria-hidden>
        {headline.label}
      </span>
      {!compact && (
        <span className={classes.bestLabel} aria-hidden>
          {t('projects.best')}
        </span>
      )}
    </p>
  );
}

/** ⋯ of a network: share, its data, rename, duplicate, its trainings; delete or leave. */
function NetworkMenu({ project, trained, ...actions }: NetworkProps) {
  const { t } = useTranslation();
  const isOwner = project.role === 'owner';
  return (
    <Menu position="bottom-end" withinPortal withInitialFocusPlaceholder={false}>
      <Menu.Target>
        <Tooltip label={t('projects.actions')}>
          <ActionIcon
            variant="subtle"
            color="gray"
            className={classes.more}
            aria-label={t('projects.actions')}
          >
            <IconDots size={18} />
          </ActionIcon>
        </Tooltip>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item leftSection={<IconUsersPlus size={16} />} onClick={actions.onShare}>
          {t('builder.toolbar.share')}
        </Menu.Item>
        <Menu.Item leftSection={<IconDatabase size={16} />} onClick={actions.onShowData}>
          {t('projects.sharedData')}
        </Menu.Item>
        {trained && (
          <Menu.Item
            component={Link}
            to={`/runs?project=${project.id}`}
            leftSection={<IconChartLine size={16} />}
          >
            {t('projects.showRuns')}
          </Menu.Item>
        )}
        {project.role !== 'viewer' && (
          <Menu.Item leftSection={<IconPencil size={16} />} onClick={actions.onRename}>
            {t('common.rename')}
          </Menu.Item>
        )}
        <Menu.Item leftSection={<IconCopyPlus size={16} />} onClick={actions.onDuplicate}>
          {t('builder.inspector.duplicate')}
        </Menu.Item>
        <Menu.Divider />
        {isOwner ? (
          <Menu.Item
            className={classes.danger}
            leftSection={<IconTrash size={16} />}
            onClick={actions.onDelete}
          >
            {t('common.delete')}
          </Menu.Item>
        ) : (
          <Menu.Item
            className={classes.danger}
            leftSection={<IconLogout size={16} />}
            onClick={actions.onLeave}
          >
            {t('projects.leave')}
          </Menu.Item>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

/** The role of the user in a network shared with them, as a tag. */
function RoleTag({ project }: { project: Project }) {
  const { t } = useTranslation();
  if (project.role === 'owner') {
    return null;
  }
  return (
    <Badge
      className={classes.role}
      leftSection={project.role === 'editor' ? <IconEdit size={12} /> : <IconEye size={12} />}
    >
      {t(`projects.roles.${project.role}`)}
    </Badge>
  );
}

/** A network as a card: its picture, name, facts and best training; Open and ⋯ at its foot. */
function NetworkCard(props: NetworkProps) {
  const { t } = useTranslation();
  const { project, username, best, categories, onOpen } = props;
  const titleId = useId();
  return (
    <Paper
      withBorder
      component="article"
      className={`bd-card-action ${classes.card}`}
      aria-labelledby={titleId}
    >
      <NetworkPreview graph={project.graph} categories={categories} />
      <div className={classes.body}>
        <div className={classes.text}>
          <h3 id={titleId} className={classes.name}>
            {project.name}
          </h3>
          <p className={classes.meta}>{facts(project, username)}</p>
        </div>
        <BestTraining best={best} />
      </div>
      <div className={classes.foot}>
        {/* The whole card opens the network: the button reaches over it (CSS). */}
        <Button variant="default" size="sm" className={classes.open} onClick={onOpen}>
          {t('common.open')}
        </Button>
        <RoleTag project={project} />
        <NetworkMenu {...props} />
      </div>
    </Paper>
  );
}

/** A network on a phone: a row with its name, facts and best training; the row opens it. */
function NetworkRow(props: NetworkProps) {
  const { project, username, best, onOpen } = props;
  return (
    <li className={classes.row}>
      <article className={classes.rowMain} aria-label={project.name}>
        <div className={classes.text}>
          <h3 className={classes.name}>
            <UnstyledButton className={classes.rowOpen} onClick={onOpen}>
              {project.name}
            </UnstyledButton>
          </h3>
          <p className={classes.meta}>{facts(project, username)}</p>
        </div>
        <BestTraining best={best} compact />
        <NetworkMenu {...props} />
      </article>
    </li>
  );
}

/** The dashed last card: a ready-made network to start from. */
function ExampleTile({
  phone,
  count,
  onClick,
}: {
  phone: boolean;
  count: number;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  return (
    <UnstyledButton
      className={classes.exampleTile}
      data-phone={phone || undefined}
      onClick={onClick}
    >
      <IconSparkles size={22} className={classes.exampleIcon} aria-hidden />
      <span className={classes.exampleTitle}>{t('projects.fromExample')}</span>
      {count > 0 && (
        <span className={classes.exampleText}>{t('projects.examples', { count })}</span>
      )}
    </UnstyledButton>
  );
}

/** Start from an example: the examples with a picture each; one opens in the editor. */
function ExamplePicker({
  opened,
  examples,
  categories,
  onClose,
}: {
  opened: boolean;
  examples: Example[];
  categories: Record<string, string>;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Modal opened={opened} onClose={onClose} title={t('projects.fromExample')} size="lg">
      <Text size="sm" c="dimmed" mb="md">
        {t('projects.examplesText')}
      </Text>
      <ul className={classes.examples}>
        {[...examples]
          .sort((a, b) => a.order - b.order)
          .map((example) => (
            <li key={example.id}>
              <Link
                className={classes.example}
                to={`${EDITOR_PATH}?example=${encodeURIComponent(example.id)}`}
                onClick={onClose}
              >
                <NetworkPreview
                  graph={example.graph}
                  categories={categories}
                  className={classes.examplePreview}
                />
                <span className={classes.exampleBody}>
                  <span className={classes.exampleName}>{example.name}</span>
                  <Text component="span" lineClamp={3} className={classes.exampleDescription}>
                    {example.description}
                  </Text>
                </span>
              </Link>
            </li>
          ))}
      </ul>
    </Modal>
  );
}
