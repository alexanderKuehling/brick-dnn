import {
  IconDots,
  IconFileSpreadsheet,
  IconLayersIntersect,
  IconPhoto,
  IconPlayerPlay,
  IconTrash,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  Menu,
  Text,
  ThemeIcon,
  Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import { api, ApiError, type Dataset } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { isOwnDataset } from '@/training/access';
import { datasetDetails, formatDate } from '@/training/format';
import classes from './DataPage.module.css';

interface DatasetsPanelProps {
  /** Null while loading. */
  datasets: Dataset[] | null;
  error: string | null;
  onRetry: () => void;
  /** Open the training panel with the dataset. */
  onTrain: (dataset: Dataset) => void;
  onDeleted: (id: number) => void;
}

const KIND_ICONS = {
  csv: IconFileSpreadsheet,
  images: IconPhoto,
  segmentation: IconLayersIntersect,
};

/** Where a dataset comes from: a preparation, or the file somebody (or an agent) uploaded. */
function origin(dataset: Dataset): string {
  return dataset.prepared_from
    ? i18n.t('ui.training.DataSourcePicker.madeInTheDataTab', { name: dataset.prepared_from.name })
    : i18n.t('ui.data.DatasetsPanel.uploaded');
}

/**
 * The datasets a network can train on: made from the preparations, uploaded in the training
 * panel or by an AI agent, and shared by others. They are finished: here they lead to a
 * training, they are not edited.
 */
export function DatasetsPanel({
  datasets,
  error,
  onRetry,
  onTrain,
  onDeleted,
}: DatasetsPanelProps) {
  useTranslation();

  const remove = (dataset: Dataset) =>
    modals.openConfirmModal({
      title: i18n.t('training.setup.deleteTitle', { name: dataset.name }),
      children: <Text size="sm">{i18n.t('training.setup.deleteText')}</Text>,
      labels: { confirm: i18n.t('common.delete'), cancel: i18n.t('common.cancel') },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api.training.datasets.remove(dataset.id);
        } catch (reason) {
          // Deleted somewhere else already: it only has to leave the list.
          if (!(reason instanceof ApiError && reason.status === 404)) {
            notifications.show({
              color: 'red',
              title: i18n.t('training.setup.deleteFailed'),
              message: (reason as Error).message,
            });
            return;
          }
        }
        onDeleted(dataset.id);
      },
    });

  if (error) {
    return (
      <Alert icon={<StatusGlyph kind="failed" />} color="red" mx="sm">
        <Text size="xs">{error}</Text>
        <Button size="compact-sm" variant="default" mt={6} onClick={onRetry}>
          {i18n.t('ui.data.PrepSidebar.tryAgain')}
        </Button>
      </Alert>
    );
  }
  if (datasets === null) {
    return <Loader size="sm" mx="sm" my="xs" />;
  }
  if (datasets.length === 0) {
    return (
      <Text size="xs" c="dimmed" px="sm" py={4}>
        {i18n.t('ui.data.DatasetsPanel.none')}
      </Text>
    );
  }
  return (
    <ul
      aria-label={i18n.t('ui.data.DatasetsPanel.yourDatasets')}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {datasets.map((dataset) => {
        const Icon = KIND_ICONS[dataset.kind];
        const own = isOwnDataset(dataset);
        const details = [
          !own && i18n.t('ui.training.DataSourcePicker.byOwner', { owner: dataset.owner }),
          datasetDetails(dataset),
        ]
          .filter(Boolean)
          .join(' · ');
        return (
          <li key={dataset.id} className={classes.row}>
            <Tooltip
              label={
                <>
                  {details}
                  <br />
                  {origin(dataset)} · {formatDate(dataset.created_at)}
                </>
              }
              multiline
              w={260}
              openDelay={400}
              position="right"
              events={{ hover: true, focus: true, touch: false }}
            >
              {/* Focusable, so the details can be read with the keyboard, too. */}
              <Group
                gap={8}
                wrap="nowrap"
                className={`${classes.rowStatic} mantine-focus-auto`}
                tabIndex={0}
                aria-describedby={`dataset-details-${dataset.id}`}
              >
                <ThemeIcon variant="transparent" color="gray" size="sm" aria-hidden>
                  <Icon size={13} />
                </ThemeIcon>
                <div style={{ minWidth: 0 }}>
                  <Text size="sm" truncate>
                    {dataset.name}
                  </Text>
                  <Text size="xs" c="dimmed" truncate>
                    {details}
                  </Text>
                </div>
                <span id={`dataset-details-${dataset.id}`} hidden>
                  {origin(dataset)}, {formatDate(dataset.created_at)}
                </span>
              </Group>
            </Tooltip>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target>
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="sm"
                  mr={4}
                  aria-label={i18n.t('ui.data.DatasetsPanel.actionsFor', { name: dataset.name })}
                >
                  <IconDots size={14} />
                </ActionIcon>
              </Menu.Target>
              <Menu.Dropdown>
                <Menu.Item
                  leftSection={<IconPlayerPlay size={14} />}
                  onClick={() => onTrain(dataset)}
                >
                  {i18n.t('ui.data.DatasetsPanel.train')}
                </Menu.Item>
                {own && (
                  <Menu.Item
                    className="bd-menu-danger"
                    leftSection={<IconTrash size={14} />}
                    onClick={() => remove(dataset)}
                  >
                    {i18n.t('common.delete')}
                  </Menu.Item>
                )}
              </Menu.Dropdown>
            </Menu>
          </li>
        );
      })}
    </ul>
  );
}
