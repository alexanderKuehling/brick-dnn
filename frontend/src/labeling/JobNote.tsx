import { Alert, Button, Group, Loader, Text } from '@mantine/core';
import type { LabelJob } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';

/** What the newest suggestion job does or did, with “Show suggestions” when it is done. */
export function JobNote({
  job,
  onShow,
  onClose,
}: {
  job: LabelJob;
  onShow?: () => void;
  onClose: () => void;
}) {
  useTranslation();
  if (job.status === 'queued' || job.status === 'running') {
    return (
      <Group gap="xs" px="md" py={6} role="status">
        <Loader size={14} />
        <Text size="sm" c="dimmed">
          {i18n.t(job.status === 'queued' ? 'labeling.suggest.queued' : 'labeling.suggest.running')}
        </Text>
      </Group>
    );
  }
  if (job.status === 'failed') {
    return (
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={i18n.t('labeling.suggest.failed')}
        withCloseButton
        onClose={onClose}
        mx="md"
        my={6}
      >
        <Text size="sm">{job.message}</Text>
      </Alert>
    );
  }
  return (
    <Alert
      color="green"
      icon={<StatusGlyph kind="done" />}
      withCloseButton
      onClose={onClose}
      mx="md"
      my={6}
      title={i18n.t('labeling.suggest.completed', {
        count: job.result?.suggested ?? 0,
        name: job.run?.name ?? '',
      })}
    >
      {onShow && (
        <Button size="sm" variant="default" onClick={onShow}>
          {i18n.t('labeling.suggest.show')}
        </Button>
      )}
    </Alert>
  );
}
