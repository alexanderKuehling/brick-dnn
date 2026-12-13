import { useEffect, useState } from 'react';
import { IconPhotoPlus } from '@tabler/icons-react';
import { Link, useNavigate } from 'react-router-dom';
import { ActionIcon, Alert, Button, Group, Loader, Text, Tooltip } from '@mantine/core';
import { api, type LabelSet } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { UploadImagesDialog } from './UploadImagesDialog';
import classes from '../data/DataPage.module.css';

/** The group “Images” in the left column of the Data step (concept 5.1): label sets of images. */
export function ImageSetsPanel({
  currentId = null,
  onNavigate,
}: {
  currentId?: number | null;
  onNavigate?: () => void;
}) {
  useTranslation();
  const navigate = useNavigate();
  const [sets, setSets] = useState<LabelSet[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [reloads, setReloads] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setError(null);
    api.labeling.sets
      .list({}, controller.signal)
      .then((all) => setSets(all.filter((set) => set.kind !== 'table')))
      .catch((reason: Error) => {
        if (reason.name !== 'AbortError') {
          setError(reason.message);
        }
      });
    return () => controller.abort();
  }, [reloads]);

  return (
    <section aria-labelledby="image-sets-heading">
      <Group justify="space-between" wrap="nowrap" className={classes.sectionTitle}>
        <Text size="xs" fw={700} c="dimmed" tt="uppercase" id="image-sets-heading">
          {i18n.t('labeling.images.group')}
        </Text>
        <Tooltip label={i18n.t('labeling.upload.title')}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="sm"
            aria-label={i18n.t('labeling.upload.title')}
            onClick={() => setUploading(true)}
          >
            <IconPhotoPlus size={14} />
          </ActionIcon>
        </Tooltip>
      </Group>
      {error && (
        <Alert icon={<StatusGlyph kind="failed" />} color="red" mx="sm">
          <Text size="xs">{error}</Text>
          <Button
            size="compact-sm"
            variant="default"
            mt={6}
            onClick={() => setReloads((n) => n + 1)}
          >
            {i18n.t('labeling.errors.retry')}
          </Button>
        </Alert>
      )}
      {sets === null && !error && <Loader size="sm" mx="sm" my="xs" />}
      {sets?.length === 0 && (
        <Text size="xs" c="dimmed" px="sm" py={4}>
          {i18n.t('labeling.images.noSets')}
        </Text>
      )}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {(sets ?? []).map((set) => {
          const current = set.id === currentId;
          return (
            <li key={set.id} className={classes.row} data-active={current || undefined}>
              <Link
                to={`/data/labels/${set.id}`}
                className={classes.rowLink}
                aria-current={current ? 'page' : undefined}
                onClick={onNavigate}
              >
                <Text size="sm" fw={current ? 600 : 500} truncate>
                  {set.name}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {i18n.t('labeling.images.setSummary', {
                    count: set.n_items,
                    confirmed: set.counts.confirmed,
                  })}
                </Text>
              </Link>
            </li>
          );
        })}
      </ul>
      <UploadImagesDialog
        opened={uploading}
        onClose={() => setUploading(false)}
        onCreated={(created) => {
          setUploading(false);
          setSets((list) => [created, ...(list ?? [])]);
          navigate(`/data/labels/${created.id}`);
        }}
      />
    </section>
  );
}
