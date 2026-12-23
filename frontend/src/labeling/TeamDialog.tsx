import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Button,
  Group,
  Loader,
  Modal,
  NumberInput,
  Select,
  Stack,
  Table,
  Text,
  Title,
} from '@mantine/core';
import { api, type LabelSet, type LabelTeam, type Project } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { formatNumber } from '@/i18n/format';
import { formatPercent } from '@/training/format';

/** Cohen's kappa with two decimals in the language of the app. */
function kappaText(value: number | null): string {
  return value === null
    ? '–'
    : formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export interface TeamDialogProps {
  opened: boolean;
  onClose: () => void;
  labelSet: LabelSet;
  /** Sharing changed: the set's `shared_in` should be read again. */
  onChanged: () => void;
}

/**
 * “Label together” (labeling concept, phase E): share the set in a project, give open items
 * to people and see how far confirmed labels and second opinions agree. Only the owner shares
 * and assigns; members see the same numbers.
 */
export function TeamDialog({ opened, onClose, labelSet, onChanged }: TeamDialogProps) {
  useTranslation();
  const owner = (labelSet.role ?? 'owner') === 'owner';
  const [team, setTeam] = useState<LabelTeam | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [project, setProject] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [count, setCount] = useState<number | string>(50);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    api.labeling.sets
      .team(labelSet.id)
      .then(setTeam)
      .catch((reason: Error) => setError(reason.message));
  }, [labelSet.id]);

  useEffect(() => {
    if (!opened) {
      return;
    }
    setError(null);
    load();
    if (owner) {
      api.projects
        .list()
        .then((list) => setProjects(list.filter((entry) => entry.role !== 'viewer')))
        .catch(() => undefined);
    }
  }, [opened, owner, load]);

  const run = (work: Promise<LabelTeam>, after?: () => void) => {
    setBusy(true);
    setError(null);
    work
      .then(() => {
        load();
        after?.();
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setBusy(false));
  };

  const shared = new Set((team?.shared_in ?? []).map((entry) => entry.id));
  const agreement = team?.agreement;
  const percent = (value: number | null | undefined) =>
    value === null || value === undefined ? '–' : formatPercent(value, 0);

  return (
    <Modal opened={opened} onClose={onClose} title={i18n.t('labeling.team.title')} size="lg">
      <Stack gap="lg">
        <Text size="sm" c="dimmed">
          {i18n.t('labeling.team.text')}
        </Text>
        {error && (
          <Alert color="red" icon={<StatusGlyph kind="failed" />}>
            <Text size="sm">{error}</Text>
          </Alert>
        )}
        {!team ? (
          <Loader size="sm" />
        ) : (
          <>
            <Stack gap="xs">
              <Title order={3} size="h5">
                {i18n.t('labeling.team.sharedIn')}
              </Title>
              {team.shared_in.length === 0 ? (
                <Text size="sm" c="dimmed">
                  {i18n.t('labeling.team.notShared')}
                </Text>
              ) : (
                team.shared_in.map((entry) => (
                  <Group key={entry.id} justify="space-between">
                    <Text size="sm">{entry.name}</Text>
                    {owner && (
                      <Button
                        size="compact-sm"
                        variant="subtle"
                        color="red"
                        disabled={busy}
                        onClick={() =>
                          run(api.labeling.sets.share(labelSet.id, entry.id, false), onChanged)
                        }
                      >
                        {i18n.t('labeling.team.stopSharing')}
                      </Button>
                    )}
                  </Group>
                ))
              )}
              {owner && (
                <Group gap="xs" align="flex-end">
                  <Select
                    size="sm"
                    label={i18n.t('labeling.team.project')}
                    placeholder={i18n.t('labeling.team.chooseProject')}
                    data={projects
                      .filter((entry) => !shared.has(entry.id))
                      .map((entry) => ({ value: String(entry.id), label: entry.name }))}
                    value={project}
                    onChange={setProject}
                    style={{ flex: 1 }}
                  />
                  <Button
                    variant="default"
                    disabled={!project || busy}
                    onClick={() =>
                      run(api.labeling.sets.share(labelSet.id, Number(project), true), () => {
                        setProject(null);
                        onChanged();
                      })
                    }
                  >
                    {i18n.t('labeling.team.share')}
                  </Button>
                </Group>
              )}
              <Text size="xs" c="dimmed">
                {i18n.t('labeling.team.shareHelp')}
              </Text>
            </Stack>

            <Stack gap="xs">
              <Title order={3} size="h5">
                {i18n.t('labeling.team.people')}
              </Title>
              <Table fz="sm" aria-label={i18n.t('labeling.team.people')}>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th>{i18n.t('labeling.team.person')}</Table.Th>
                    <Table.Th ta="right">{i18n.t('labeling.team.assigned')}</Table.Th>
                    <Table.Th ta="right">{i18n.t('labeling.team.done')}</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {team.people.map((entry) => (
                    <Table.Tr key={entry.id}>
                      <Table.Td>
                        {entry.username}{' '}
                        <Text span size="xs" c="dimmed">
                          {i18n.t(`labeling.team.roles.${entry.role}`)}
                        </Text>
                      </Table.Td>
                      <Table.Td ta="right">{entry.assigned}</Table.Td>
                      <Table.Td ta="right">{entry.done}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
              <Text size="xs" c="dimmed">
                {i18n.t('labeling.team.unassigned', { count: team.unassigned_open })}
              </Text>
              {owner && (
                <Group gap="xs" align="flex-end">
                  <Select
                    size="sm"
                    label={i18n.t('labeling.team.giveTo')}
                    data={team.people.map((entry) => entry.username)}
                    value={person}
                    onChange={setPerson}
                    style={{ flex: 1 }}
                  />
                  <NumberInput
                    size="sm"
                    label={i18n.t('labeling.team.count')}
                    min={1}
                    max={5000}
                    allowDecimal={false}
                    value={count}
                    onChange={setCount}
                    w={110}
                  />
                  <Button
                    variant="default"
                    disabled={!person || typeof count !== 'number' || busy}
                    onClick={() =>
                      run(
                        api.labeling.sets.assign(labelSet.id, {
                          username: person,
                          count: Number(count),
                        })
                      )
                    }
                  >
                    {i18n.t('labeling.team.assign')}
                  </Button>
                </Group>
              )}
            </Stack>

            <Stack gap="xs">
              <Title order={3} size="h5">
                {i18n.t('labeling.team.agreement')}
              </Title>
              {agreement && agreement.reviewed > 0 ? (
                <>
                  <Text size="sm">
                    {i18n.t('labeling.team.agreementLine', {
                      count: agreement.reviewed,
                      agreement: percent(agreement.agreement),
                      kappa: kappaText(agreement.kappa),
                    })}
                  </Text>
                  <Table fz="sm" aria-label={i18n.t('labeling.team.pairs')}>
                    <Table.Thead>
                      <Table.Tr>
                        <Table.Th>{i18n.t('labeling.team.labeler')}</Table.Th>
                        <Table.Th>{i18n.t('labeling.team.reviewer')}</Table.Th>
                        <Table.Th ta="right">{i18n.t('labeling.team.items')}</Table.Th>
                        <Table.Th ta="right">{i18n.t('labeling.team.agrees')}</Table.Th>
                        <Table.Th ta="right">κ</Table.Th>
                      </Table.Tr>
                    </Table.Thead>
                    <Table.Tbody>
                      {agreement.pairs.map((pair) => (
                        <Table.Tr key={`${pair.labeler}-${pair.reviewer}`}>
                          <Table.Td>{pair.labeler || '–'}</Table.Td>
                          <Table.Td>{pair.reviewer}</Table.Td>
                          <Table.Td ta="right">{pair.items}</Table.Td>
                          <Table.Td ta="right">{percent(pair.agreement)}</Table.Td>
                          <Table.Td ta="right">{kappaText(pair.kappa)}</Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                  {agreement.disagreements.length > 0 && (
                    <Stack gap={4}>
                      <Text size="sm" fw={600}>
                        {i18n.t('labeling.team.disagreements')}
                      </Text>
                      {agreement.disagreements.slice(0, 12).map((entry) => (
                        <Text size="sm" key={`${entry.item}-${entry.reviewer}`}>
                          {i18n.t('labeling.team.disagreement', entry)}
                        </Text>
                      ))}
                    </Stack>
                  )}
                </>
              ) : (
                <Text size="sm" c="dimmed">
                  {i18n.t('labeling.team.noReviews')}
                </Text>
              )}
            </Stack>
          </>
        )}
      </Stack>
    </Modal>
  );
}
