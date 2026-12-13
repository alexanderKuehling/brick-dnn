import { Alert, Button, Group, Loader, Text } from '@mantine/core';
import type { LabelJob } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';

/** What the work of phase C says while it runs and once it is done. */
const RUNNING: Partial<Record<LabelJob['kind'], () => string>> = {
  groups: () => i18n.t('labeling.jobs.running_groups'),
  errors: () => i18n.t('labeling.jobs.running_errors'),
  semi: () => i18n.t('labeling.jobs.running_semi'),
};
const DONE: Partial<Record<LabelJob['kind'], () => string>> = {
  groups: () => i18n.t('labeling.jobs.done_groups'),
  errors: () => i18n.t('labeling.jobs.done_errors'),
  semi: () => i18n.t('labeling.jobs.done_semi'),
};

/**
 * What the newest job of a label set does or did: suggestions with “Show suggestions” when
 * they are done; groups and the other work of phase C with a short line.
 */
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
  const suggest = job.kind === 'suggest';
  if (job.status === 'queued' || job.status === 'running') {
    return (
      <Group gap="xs" px="md" py={6} role="status">
        <Loader size={14} />
        <Text size="sm" c="dimmed">
          {suggest
            ? i18n.t(
                job.status === 'queued' ? 'labeling.suggest.queued' : 'labeling.suggest.running'
              )
            : job.status === 'queued'
              ? i18n.t('labeling.jobs.queued')
              : (RUNNING[job.kind]?.() ?? i18n.t('labeling.jobs.queued'))}
        </Text>
      </Group>
    );
  }
  if (job.status === 'failed') {
    return (
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={i18n.t(suggest ? 'labeling.suggest.failed' : 'labeling.jobs.failed')}
        withCloseButton
        onClose={onClose}
        mx="md"
        my={6}
      >
        <Text size="sm">{job.message}</Text>
      </Alert>
    );
  }
  if (!suggest) {
    return (
      <Alert
        color="green"
        icon={<StatusGlyph kind="done" />}
        withCloseButton
        onClose={onClose}
        mx="md"
        my={6}
        title={DONE[job.kind]?.() ?? ''}
      />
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
