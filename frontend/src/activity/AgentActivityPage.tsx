import { useEffect, useMemo, useState } from 'react';
import { IconBook, IconKey, IconRobot } from '@tabler/icons-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  Alert,
  Anchor,
  Button,
  Card,
  Center,
  Container,
  Group,
  Loader,
  Select,
  Stack,
  Switch,
  Text,
  ThemeIcon,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  api,
  type ActivityAgent,
  type AgentAction,
  type AgentKey,
  type AgentRef,
  type AgentTarget,
} from '@/api';
import { ApprovalsPanel } from '@/approvals/ApprovalsPanel';
import { projectDraft } from '@/builder/draft';
import { useOpenInBuilder } from '@/builder/useOpenInBuilder';
import { groupByDay } from '@/collab/time';
import { StatusGlyph, StatusLabel } from '@/components/status';
import { i18n, Trans, useTranslation } from '@/i18n';
import { REPOSITORY_URL } from '@/links';
import { ActivityItem, type OpenTarget } from './ActivityItem';
import { groupEntries } from './format';
import {
  POLL_INTERVAL,
  useAgentActivity,
  useNow,
  type ActivityFilters,
  type LiveState,
} from './useAgentActivity';
import classes from './Activity.module.css';

export const MCP_DOCS_URL = `${REPOSITORY_URL}/blob/main/docs/mcp.md`;

const AGENT_KEY = /^(token|app):\d+$/;

/** The filters live in the URL: ?agent=token:5&errors=1&project=12 (links from elsewhere). */
function filtersFrom(params: URLSearchParams): ActivityFilters {
  const agent = params.get('agent');
  const project = Number(params.get('project'));
  return {
    agent: agent && AGENT_KEY.test(agent) ? (agent as AgentKey) : null,
    errorsOnly: params.get('errors') === '1',
    project: Number.isInteger(project) && project > 0 ? project : null,
  };
}

interface AgentOption {
  agent: AgentRef;
  /** false: revoked or disconnected; null: not known yet. */
  active: boolean | null;
}

/** The tokens and apps to filter by: those the summary lists and those on the page. */
function agentOptions(known: ActivityAgent[], entries: AgentAction[] | null): AgentOption[] {
  const options = new Map<string, AgentOption>(
    known.map((agent) => [agent.key, { agent, active: agent.active }])
  );
  for (const entry of entries ?? []) {
    if (!options.has(entry.agent.key)) {
      options.set(entry.agent.key, { agent: entry.agent, active: null });
    }
  }
  return [...options.values()];
}

function optionLabel({ agent, active }: AgentOption): string {
  if (active === false) {
    return `${agent.name} (${agent.kind === 'app' ? 'disconnected' : 'revoked'})`;
  }
  return agent.prefix ? `${agent.name} · ${agent.prefix}…` : agent.name;
}

function LiveIndicator({ state }: { state: LiveState }) {
  useTranslation();
  const label = {
    live: i18n.t('ui.activity.AgentActivityPage.live'),
    paused: i18n.t('ui.activity.AgentActivityPage.paused'),
    offline: i18n.t('ui.activity.AgentActivityPage.reconnecting'),
  }[state];
  const title = {
    live: i18n.t('ui.activity.AgentActivityPage.newActionsAppearAsThey'),
    paused: i18n.t('ui.activity.AgentActivityPage.pausedWhileThePageIs'),
    offline: i18n.t('ui.activity.AgentActivityPage.theServerCannotBeReached'),
  }[state];
  // Live: a check; paused: stopped; reconnecting: the turning ring.
  const kind = ({ live: 'done', paused: 'stopped', offline: 'running' } as const)[state];
  return (
    <StatusLabel kind={kind} title={title} role="status" className={classes.live}>
      {label}
    </StatusLabel>
  );
}

/** What links in the log do: open the network, run, dataset or data preparation. */
function useOpenTarget(): OpenTarget {
  const navigate = useNavigate();
  const openInBuilder = useOpenInBuilder();
  return (target: AgentTarget) => {
    switch (target.kind) {
      case 'project':
        api.projects
          .get(Number(target.id))
          .then((project) => openInBuilder(projectDraft(project)))
          .catch(() =>
            notifications.show({
              color: 'red',
              message: i18n.t('ui.activity.AgentActivityPage.wasDeletedOrIsNo', {
                name: target.name,
              }),
            })
          );
        break;
      case 'run':
        navigate('/', { state: { openTraining: true, run: String(target.id) } });
        break;
      case 'dataset':
        navigate('/', { state: { openTraining: true, dataset: Number(target.id) } });
        break;
      case 'data_prep':
        navigate(`/data/${target.id}`);
        break;
      case 'data_source':
        navigate('/data');
        break;
    }
  };
}

function EmptyLog() {
  useTranslation();
  return (
    <Card withBorder p="xl" mt="lg">
      <Stack align="center" gap="sm" ta="center">
        <ThemeIcon variant="light" size={48} radius="xl" aria-hidden>
          <IconRobot size={26} />
        </ThemeIcon>
        <Title order={3} size="h4">
          {i18n.t('ui.activity.AgentActivityPage.noAgentActivityYet')}
        </Title>
        <Text c="dimmed" maw={520}>
          {i18n.t('ui.activity.AgentActivityPage.whenAnAiAssistantSuch')}
        </Text>
        <Group justify="center" gap="sm">
          <Button component={Link} to="/tokens" leftSection={<IconKey size={16} />}>
            {i18n.t('ui.activity.AgentActivityPage.connectAnAssistant')}
          </Button>
          <Button
            component="a"
            href={MCP_DOCS_URL}
            target="_blank"
            rel="noreferrer"
            variant="default"
            leftSection={<IconBook size={16} />}
          >
            {i18n.t('ui.activity.AgentActivityPage.howItWorksMcp')}
          </Button>
        </Group>
      </Stack>
    </Card>
  );
}

export function AgentActivityPage({ pollInterval = POLL_INTERVAL }: { pollInterval?: number }) {
  useTranslation();
  const [params, setParams] = useSearchParams();
  const filters = filtersFrom(params);
  const activity = useAgentActivity(filters, pollInterval);
  const [agents, setAgents] = useState<ActivityAgent[]>([]);
  const now = useNow();
  const openTarget = useOpenTarget();

  useEffect(() => {
    const controller = new AbortController();
    api.agentActivity
      .summary(controller.signal)
      .then((summary) => setAgents(summary.agents))
      .catch(() => undefined); // The filter then lists the agents on the page only.
    return () => controller.abort();
  }, []);

  const setFilter = (name: string, value: string | null) =>
    setParams(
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

  const { entries } = activity;
  const waiting = useMemo(
    () => new Set((activity.approvals ?? []).map((approval) => approval.id)),
    [activity.approvals]
  );
  const options = agentOptions(agents, entries);
  const days = useMemo(
    () =>
      groupByDay(entries ?? [], (entry) => entry.created_at, now).map((day) => ({
        ...day,
        groups: groupEntries(day.items),
      })),
    [entries, now]
  );
  const filtered = filters.agent !== null || filters.errorsOnly || filters.project !== null;
  const retention = activity.retentionDays;

  return (
    <Container size="md" py="xl">
      <Group gap="sm" align="center">
        <Title order={2}>{i18n.t('ui.activity.AgentActivityPage.agentActivity')}</Title>
        {entries && retention !== 0 && <LiveIndicator state={activity.live} />}
      </Group>
      <Text mt="xs" className={classes.intro}>
        <Trans
          i18nKey="ui.activity.AgentActivityPage.everythingAiAssistantsAndScripts"
          values={{
            value: retention
              ? i18n.t('ui.activity.AgentActivityPage.entriesAreKept', { count: retention })
              : '',
          }}
          components={[<Anchor component={Link} to="/tokens" />]}
        />
      </Text>

      <ApprovalsPanel
        approvals={activity.approvals ?? []}
        now={now}
        onDecided={activity.decided}
        onOpen={openTarget}
      />

      {retention === 0 && (
        <Alert icon={<StatusGlyph kind="info" />} color="gray" mt="lg">
          {i18n.t('ui.activity.AgentActivityPage.thisServerKeepsNoLog')}
        </Alert>
      )}

      {(options.length > 0 || filtered) && (
        <Group className={classes.filters} gap="md" align="flex-end" wrap="wrap">
          <Select
            className={classes.agentSelect}
            label={i18n.t('ui.activity.AgentActivityPage.tokenOrApp')}
            placeholder={i18n.t('ui.activity.AgentActivityPage.allTokensAndApps')}
            data={options.map((option) => ({
              value: option.agent.key,
              label: optionLabel(option),
            }))}
            value={filters.agent}
            onChange={(value) => setFilter('agent', value)}
            clearable
            comboboxProps={{ withinPortal: true }}
          />
          <Switch
            label={i18n.t('ui.activity.AgentActivityPage.errorsOnly')}
            checked={filters.errorsOnly}
            onChange={(event) => setFilter('errors', event.currentTarget.checked ? '1' : null)}
            mb={8}
          />
          {filters.project !== null && (
            <Button variant="subtle" size="compact-sm" onClick={() => setFilter('project', null)}>
              {i18n.t('ui.activity.AgentActivityPage.onlyNetworkShowAll', {
                project: filters.project,
              })}
            </Button>
          )}
        </Group>
      )}

      {activity.error && (
        <Alert icon={<StatusGlyph kind="failed" />} color="red" mt="lg">
          {activity.error}
        </Alert>
      )}
      {!entries && !activity.error && (
        <Center h={160}>
          <Loader />
        </Center>
      )}
      {entries?.length === 0 &&
        retention !== 0 &&
        (filtered ? (
          <Stack align="center" gap="xs" py="xl">
            <Text c="dimmed">
              {i18n.t('ui.activity.AgentActivityPage.nothingMatchesTheseFiltersYet')}
            </Text>
            <Button
              variant="light"
              onClick={() => setParams(new URLSearchParams(), { replace: true })}
            >
              {i18n.t('ui.activity.AgentActivityPage.showAllActivity')}
            </Button>
          </Stack>
        ) : (
          <EmptyLog />
        ))}

      {days.map((day) => (
        <section key={day.key} aria-label={day.label}>
          <h3 className={classes.day}>{day.label}</h3>
          <ol className={classes.list}>
            {day.groups.map((group) => (
              <ActivityItem
                key={group.key}
                group={group}
                fresh={activity.fresh.has(group.key)}
                now={now}
                onOpen={openTarget}
                waiting={
                  group.entries[0].approval != null && waiting.has(group.entries[0].approval)
                }
              />
            ))}
          </ol>
        </section>
      ))}

      {entries && activity.hasMore && (
        <Center mt="lg">
          <Button variant="default" loading={activity.loadingMore} onClick={activity.loadMore}>
            {i18n.t('ui.activity.AgentActivityPage.showOlderActivity')}
          </Button>
        </Center>
      )}
    </Container>
  );
}
