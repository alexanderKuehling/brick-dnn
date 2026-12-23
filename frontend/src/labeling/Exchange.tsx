import { useState } from 'react';
import { IconChevronDown, IconDownload, IconFileTypeCsv, IconUpload } from '@tabler/icons-react';
import {
  Alert,
  Button,
  FileInput,
  Group,
  Menu,
  Modal,
  SegmentedControl,
  Stack,
  Text,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { api, type LabelDownloadFormat, type LabelImportResult, type LabelSet } from '@/api';
import { downloadBlob } from '@/builder/download';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';

const FALLBACK_NAMES: Record<LabelDownloadFormat, string> = {
  csv: 'labels.csv',
  folders: 'classes.zip',
  'label-studio': 'label-studio.json',
  masks: 'masks.zip',
};

/** Download the labels (CSV, Label Studio JSON) or, for images, the class folders (ZIP). */
export async function downloadLabels(labelSet: LabelSet, format: LabelDownloadFormat) {
  try {
    const file = await api.labeling.sets.download(labelSet.id, format);
    downloadBlob(file.filename ?? FALLBACK_NAMES[format], file.blob);
  } catch (error) {
    notifications.show({
      color: 'red',
      title: i18n.t('labeling.exchange.downloadFailed'),
      message: (error as Error).message,
    });
  }
}

/** “Export ▾”: the formats of a label set (concept 3.3). */
export function ExportMenu({
  labelSet,
  size = 'sm',
  onImport,
}: {
  labelSet: LabelSet;
  size?: 'sm' | 'md';
  /** With it the menu also imports labels (the bar over a table, which has little room). */
  onImport?: () => void;
}) {
  useTranslation();
  const label = onImport
    ? i18n.t('labeling.exchange.exportImport')
    : i18n.t('labeling.exchange.export');
  return (
    <Menu position="bottom-end" withinPortal>
      <Menu.Target>
        <Button
          variant="default"
          size={size}
          leftSection={<IconDownload size={16} />}
          rightSection={<IconChevronDown size={14} />}
        >
          {label}
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Item
          leftSection={<IconFileTypeCsv size={14} />}
          onClick={() => void downloadLabels(labelSet, 'csv')}
        >
          {i18n.t('labeling.exchange.csv')}
        </Menu.Item>
        {labelSet.kind === 'images' && (
          <Menu.Item onClick={() => void downloadLabels(labelSet, 'folders')}>
            {i18n.t('labeling.exchange.folders')}
          </Menu.Item>
        )}
        {labelSet.kind === 'segmentation' && (
          <Menu.Item onClick={() => void downloadLabels(labelSet, 'masks')}>
            {i18n.t('labeling.exchange.masks')}
          </Menu.Item>
        )}
        <Menu.Item onClick={() => void downloadLabels(labelSet, 'label-studio')}>
          {i18n.t('labeling.exchange.labelStudio')}
        </Menu.Item>
        {onImport && (
          <>
            <Menu.Divider />
            <Menu.Item leftSection={<IconUpload size={14} />} onClick={onImport}>
              {i18n.t('labeling.exchange.importMenu')}
            </Menu.Item>
          </>
        )}
      </Menu.Dropdown>
    </Menu>
  );
}

export interface ImportLabelsDialogProps {
  opened: boolean;
  onClose: () => void;
  labelSet: LabelSet;
  onImported: (result: LabelImportResult) => void;
}

/** Labels from a CSV file: as suggestions (default) or as confirmed labels. */
export function ImportLabelsDialog({
  opened,
  onClose,
  labelSet,
  onImported,
}: ImportLabelsDialogProps) {
  useTranslation();
  const [file, setFile] = useState<File | null>(null);
  const [state, setState] = useState<'suggested' | 'confirmed'>('suggested');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = () => {
    if (!file) {
      return;
    }
    setBusy(true);
    setError(null);
    api.labeling.sets
      .importLabels(labelSet.id, file, state)
      .then((result) => {
        setFile(null);
        onImported(result);
        notifications.show({
          color: 'green',
          title: i18n.t('labeling.exchange.imported', { count: result.imported }),
          message: [
            result.kept_confirmed
              ? i18n.t('labeling.exchange.kept', { count: result.kept_confirmed })
              : '',
            result.unknown_items
              ? i18n.t('labeling.exchange.unknown', { count: result.unknown_items })
              : '',
          ]
            .filter(Boolean)
            .join(' '),
        });
        onClose();
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setBusy(false));
  };
  return (
    <Modal opened={opened} onClose={onClose} title={i18n.t('labeling.exchange.importTitle')}>
      <Stack gap="sm">
        <Text size="sm" c="dimmed">
          {labelSet.kind === 'segmentation'
            ? i18n.t('labeling.exchange.importMasksText')
            : i18n.t('labeling.exchange.importText')}
        </Text>
        <FileInput
          label={i18n.t('labeling.exchange.file')}
          accept=".csv,.tsv,.txt,.json,text/csv,application/json"
          value={file}
          onChange={setFile}
          clearable
        />
        <div>
          <Text size="sm" fw={500} mb={4} id="import-state">
            {i18n.t('labeling.exchange.as')}
          </Text>
          <SegmentedControl
            aria-labelledby="import-state"
            value={state}
            onChange={(value) => setState(value as typeof state)}
            data={[
              { value: 'suggested', label: i18n.t('labeling.exchange.asSuggestions') },
              { value: 'confirmed', label: i18n.t('labeling.exchange.asConfirmed') },
            ]}
          />
          <Text size="xs" c="dimmed" mt={4}>
            {state === 'suggested'
              ? i18n.t('labeling.exchange.suggestionsHelp')
              : i18n.t('labeling.exchange.confirmedHelp')}
          </Text>
        </div>
        {error && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            <Text size="sm">{error}</Text>
          </Alert>
        )}
        <Group justify="flex-end">
          <Button variant="default" onClick={onClose} disabled={busy}>
            {i18n.t('labeling.images.cancel')}
          </Button>
          <Button onClick={run} disabled={!file} loading={busy}>
            {i18n.t('labeling.exchange.import')}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
