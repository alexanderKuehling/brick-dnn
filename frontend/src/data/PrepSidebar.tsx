import { useId } from 'react';
import {
  IconCopy,
  IconDots,
  IconEye,
  IconFileImport,
  IconPencil,
  IconPlus,
  IconTable,
  IconTrash,
  IconUsersPlus,
} from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Menu,
  ScrollArea,
  Text,
  Tooltip,
} from '@mantine/core';
import type { DataPrep, Dataset, DataSource } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, lowerCase, useTranslation } from '@/i18n';
import { ImageSetsPanel } from '@/labeling/ImageSetsPanel';
import { ROLE_LABELS } from '@/sharing/roles';
import { DatasetsPanel } from './DatasetsPanel';
import { tableSize } from './ImportDialog';
import { prepRole } from './prepAccess';
import { SourcesPanel } from './SourcesPanel';
import classes from './DataPage.module.css';

interface PrepSidebarProps {
  /** Null while loading. */
  preps: DataPrep[] | null;
  sources: DataSource[] | null;
  error: string | null;
  onRetry: () => void;
  currentId: number | null;
  /** Live name of the open preparation (it is saved with a delay). */
  currentName: string | null;
  currentSourceId: number | null;
  /** Called when a preparation is opened (e.g. to close the drawer). */
  onNavigate?: () => void;
  onImport: () => void;
  onNewPrep: (source: DataSource) => void;
  onRenamePrep: (prep: DataPrep) => void;
  onDuplicatePrep: (prep: DataPrep) => void;
  onDeletePrep: (prep: DataPrep) => void;
  /** Share one of the user's preparations in their networks. */
  onSharePrep?: (prep: DataPrep) => void;
  onSourceRenamed: (source: DataSource) => void;
  onSourceDeleted: (id: number) => void;
  /** The training datasets; null while loading. */
  datasets: Dataset[] | null;
  datasetsError: string | null;
  onTrainDataset: (dataset: Dataset) => void;
  onDatasetDeleted: (id: number) => void;
  /**
   * A visitor without an account: the examples of the guest demo, without importing, new
   * preparations or any action on them.
   */
  guest?: boolean;
}

function stepCount(count: number): string {
  return count === 0 ? i18n.t('data.steps.none') : i18n.t('data.steps.count', { count });
}

/**
 * The preparations, imported tables and training datasets of the user, and what others shared
 * with them.
 */
export function PrepSidebar(props: PrepSidebarProps) {
  useTranslation();
  const { preps, sources, error, guest = false } = props;
  const own = preps?.filter((prep) => prepRole(prep) === 'owner') ?? null;
  const shared = preps?.filter((prep) => prepRole(prep) !== 'owner') ?? [];
  const sharedHeading = useId();
  if (guest) {
    return <GuestSidebar {...props} />;
  }

  return (
    <>
      <Group p="sm" pb="xs" wrap="nowrap">
        {/* Light: the main action of the page is training with the open preparation. */}
        <Button
          fullWidth
          variant="default"
          leftSection={<IconFileImport size={16} />}
          onClick={props.onImport}
        >
          {i18n.t('ui.data.PrepSidebar.importData')}
        </Button>
      </Group>
      <ScrollArea style={{ flex: 1, minHeight: 0 }} type="auto">
        <nav aria-label={i18n.t('ui.data.PrepSidebar.preparations')}>
          <Group justify="space-between" wrap="nowrap" className={classes.sectionTitle}>
            <Text size="xs" fw={700} c="dimmed" tt="uppercase">
              {i18n.t('ui.data.PrepSidebar.preparations')}
            </Text>
            <NewPrepMenu sources={sources} onNewPrep={props.onNewPrep} onImport={props.onImport} />
          </Group>
          {error && (
            <Alert icon={<StatusGlyph kind="failed" />} color="red" mx="sm">
              <Text size="xs">{error}</Text>
              <Button size="compact-sm" variant="default" mt={6} onClick={props.onRetry}>
                {i18n.t('ui.data.PrepSidebar.tryAgain')}
              </Button>
            </Alert>
          )}
          {preps === null && !error && <Loader size="sm" mx="sm" my="xs" />}
          {own?.length === 0 && (
            <Text size="xs" c="dimmed" px="sm" py={4}>
              {i18n.t('ui.data.PrepSidebar.noPreparationsYet')}
            </Text>
          )}
          {own && own.length > 0 && <PrepList {...props} preps={own} />}
          {shared.length > 0 && (
            <>
              <Text
                size="xs"
                fw={700}
                c="dimmed"
                tt="uppercase"
                className={classes.sectionTitle}
                id={sharedHeading}
              >
                {i18n.t('ui.data.PrepSidebar.sharedWithYou')}
              </Text>
              <PrepList {...props} preps={shared} labelledBy={sharedHeading} />
            </>
          )}
        </nav>

        <ImageSetsPanel onNavigate={props.onNavigate} />

        <section aria-label={i18n.t('ui.data.PrepSidebar.importedTables')}>
          <Text size="xs" fw={700} c="dimmed" tt="uppercase" className={classes.sectionTitle}>
            {i18n.t('ui.data.PrepSidebar.importedTables')}
          </Text>
          <SourcesPanel
            sources={sources}
            currentSourceId={props.currentSourceId}
            onNewPrep={props.onNewPrep}
            onRenamed={props.onSourceRenamed}
            onDeleted={props.onSourceDeleted}
          />
        </section>

        <section aria-label={i18n.t('ui.data.DatasetsPanel.yourDatasets')}>
          <Text size="xs" fw={700} c="dimmed" tt="uppercase" className={classes.sectionTitle}>
            {i18n.t('ui.data.DatasetsPanel.yourDatasets')}
          </Text>
          <DatasetsPanel
            datasets={props.datasets}
            error={props.datasetsError}
            onRetry={props.onRetry}
            onTrain={props.onTrainDataset}
            onDeleted={props.onDatasetDeleted}
          />
        </section>
      </ScrollArea>
    </>
  );
}

/**
 * The guest demo: the example preparations and their tables, to open and look at (the same
 * rows as one's own, without actions).
 */
function GuestSidebar(props: PrepSidebarProps) {
  useTranslation();
  const { preps, sources, error } = props;
  const tablesHeading = useId();
  return (
    <ScrollArea style={{ flex: 1, minHeight: 0 }} type="auto">
      <nav aria-label={i18n.t('guest.data.examples')}>
        <Text size="xs" fw={700} c="dimmed" tt="uppercase" className={classes.sectionTitle}>
          {i18n.t('guest.data.examples')}
        </Text>
        {error && (
          <Alert icon={<StatusGlyph kind="failed" />} color="red" mx="sm">
            <Text size="xs">{error}</Text>
            <Button size="compact-sm" variant="default" mt={6} onClick={props.onRetry}>
              {i18n.t('ui.data.PrepSidebar.tryAgain')}
            </Button>
          </Alert>
        )}
        {preps === null && !error && <Loader size="sm" mx="sm" my="xs" />}
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {(preps ?? []).map((prep) => {
            const current = prep.id === props.currentId;
            return (
              <li key={prep.id} className={classes.row} data-active={current || undefined}>
                <Link
                  to={`/data/${prep.id}`}
                  className={classes.rowLink}
                  aria-current={current ? 'page' : undefined}
                  onClick={props.onNavigate}
                >
                  <Text size="sm" fw={current ? 600 : 500} truncate>
                    {prep.name}
                  </Text>
                  <Text size="xs" c="dimmed" truncate>
                    {prep.source_name} · {stepCount(prep.steps.length)}
                  </Text>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <section aria-labelledby={tablesHeading}>
        <Text
          size="xs"
          fw={700}
          c="dimmed"
          tt="uppercase"
          className={classes.sectionTitle}
          id={tablesHeading}
        >
          {i18n.t('guest.data.tables')}
        </Text>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
          {(sources ?? []).map((source) => (
            <li key={source.id} className={classes.row}>
              <div className={classes.rowLink}>
                <Text size="sm" fw={source.id === props.currentSourceId ? 600 : 500} truncate>
                  {source.name}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {tableSize(source.n_rows, source.n_columns)}
                </Text>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </ScrollArea>
  );
}

/** Preparations with their actions (as far as the user's role allows them). */
function PrepList({
  preps,
  currentId,
  currentName,
  labelledBy,
  ...props
}: PrepSidebarProps & { preps: DataPrep[]; labelledBy?: string }) {
  useTranslation();
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0 }} aria-labelledby={labelledBy}>
      {preps.map((prep) => {
        const current = prep.id === currentId;
        const name = (current && currentName?.trim()) || prep.name;
        const role = prepRole(prep);
        return (
          <li key={prep.id} className={classes.row} data-active={current || undefined}>
            <Link
              to={`/data/${prep.id}`}
              className={classes.rowLink}
              aria-current={current ? 'page' : undefined}
              onClick={props.onNavigate}
            >
              <Text size="sm" fw={current ? 600 : 500} truncate>
                {name}
              </Text>
              <Text size="xs" c="dimmed" truncate>
                {role === 'owner' ? (
                  <>
                    {prep.source_name} · {stepCount(prep.steps.length)}
                    {prep.datasets.length > 0 && i18n.t('ui.data.PrepSidebar.exported')}
                    {prep.shared_in.length > 0 && i18n.t('ui.data.PrepSidebar.shared')}
                  </>
                ) : (
                  <>
                    {i18n.t('ui.data.PrepSidebar.by', {
                      owner: prep.owner,
                      value: lowerCase(ROLE_LABELS[role]),
                      stepCount: stepCount(prep.steps.length),
                    })}
                  </>
                )}
              </Text>
            </Link>
            {role === 'viewer' ? (
              <Tooltip
                label={i18n.t('ui.data.PrepSidebar.sharedByYouCanView', { owner: prep.owner })}
              >
                <span className={classes.rowIcon}>
                  <IconEye size={14} color="var(--mantine-color-dimmed)" aria-hidden />
                </span>
              </Tooltip>
            ) : (
              <Menu position="bottom-end" withinPortal>
                <Menu.Target>
                  <ActionIcon
                    variant="subtle"
                    color="gray"
                    size="sm"
                    mr={4}
                    aria-label={i18n.t('ui.data.PrepSidebar.actionsFor', { name })}
                  >
                    <IconDots size={14} />
                  </ActionIcon>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconPencil size={14} />}
                    onClick={() => props.onRenamePrep(prep)}
                  >
                    {i18n.t('ui.data.PrepSidebar.rename')}
                  </Menu.Item>
                  {role === 'owner' && (
                    <>
                      <Menu.Item
                        leftSection={<IconCopy size={14} />}
                        onClick={() => props.onDuplicatePrep(prep)}
                      >
                        {i18n.t('ui.data.PrepSidebar.duplicate')}
                      </Menu.Item>
                      {props.onSharePrep && (
                        <Menu.Item
                          leftSection={<IconUsersPlus size={14} />}
                          onClick={() => props.onSharePrep?.(prep)}
                        >
                          {i18n.t('ui.data.PrepSidebar.shareInNetwork')}
                        </Menu.Item>
                      )}
                      <Menu.Item
                        className="bd-menu-danger"
                        leftSection={<IconTrash size={14} />}
                        onClick={() => props.onDeletePrep(prep)}
                      >
                        {i18n.t('ui.data.PrepSidebar.delete')}
                      </Menu.Item>
                    </>
                  )}
                </Menu.Dropdown>
              </Menu>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** "+" menu: a new preparation from one of the tables, or from a new file. */
function NewPrepMenu({
  sources,
  onNewPrep,
  onImport,
}: Pick<PrepSidebarProps, 'sources' | 'onNewPrep' | 'onImport'>) {
  useTranslation();
  if (!sources || sources.length === 0) {
    return (
      <Tooltip label={i18n.t('ui.data.PrepSidebar.newPreparation')}>
        <ActionIcon
          variant="subtle"
          color="gray"
          size="sm"
          onClick={onImport}
          aria-label={i18n.t('ui.data.PrepSidebar.newPreparation')}
          disabled={sources === null}
        >
          <IconPlus size={14} />
        </ActionIcon>
      </Tooltip>
    );
  }
  return (
    <Menu position="bottom-end" withinPortal>
      <Tooltip label={i18n.t('ui.data.PrepSidebar.newPreparation')}>
        <Menu.Target>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={i18n.t('ui.data.PrepSidebar.newPreparation')}
          >
            <IconPlus size={14} />
          </ActionIcon>
        </Menu.Target>
      </Tooltip>
      <Menu.Dropdown maw={280}>
        <Menu.Label>{i18n.t('ui.data.PrepSidebar.newPreparationFrom')}</Menu.Label>
        {sources.map((source) => (
          <Menu.Item
            key={source.id}
            leftSection={<IconTable size={14} />}
            onClick={() => onNewPrep(source)}
          >
            <Text size="sm" truncate>
              {source.name}
            </Text>
          </Menu.Item>
        ))}
        <Menu.Divider />
        <Menu.Item leftSection={<IconFileImport size={14} />} onClick={onImport}>
          {i18n.t('ui.data.PrepSidebar.aNewFileOrLink')}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}
