import { useEffect, useState } from 'react';
import { IconPlugConnectedX } from '@tabler/icons-react';
import { Alert, Badge, Button, Group, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  type ActivityAgent,
  type AgentKey,
  type ApprovalRule,
  type OAuthConnection,
} from '@/api';
import { ApprovalRuleEditor } from '@/approvals/ApprovalRuleEditor';
import { RowSkeletons } from '@/components/layout';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { urlHost } from '@/oauth/url';
import { formatDate } from '@/training/format';
import { BudgetEditor, MonthUsage } from '@/usage/BudgetEditor';
import { ActivityLink } from './ActivityLink';
import classes from './Tokens.module.css';

function ConnectionItem({
  connection,
  activity,
  rule,
  onDisconnect,
  onBudget,
  onRule,
}: {
  connection: OAuthConnection;
  activity: ActivityAgent | undefined;
  rule: ApprovalRule | undefined;
  onDisconnect: () => void;
  onBudget: (budget: number | null) => Promise<void>;
  onRule: (rule: ApprovalRule) => Promise<void>;
}) {
  useTranslation();
  const host = urlHost(connection.client_uri);
  return (
    <li className={classes.item} aria-label={connection.client_name}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <div className={classes.itemTitle}>
          <Group gap={8} wrap="wrap">
            <Text fw={600} className={classes.name}>
              {connection.client_name}
            </Text>
            <Badge>
              {connection.read_only
                ? i18n.t('ui.tokens.ConnectedApps.readOnly')
                : i18n.t('ui.tokens.ConnectedApps.fullAccess')}
            </Badge>
          </Group>
          {host && (
            <Text size="sm" c="dimmed" mt={2} className={classes.name}>
              {host}
            </Text>
          )}
        </div>
        <Button
          variant="subtle"
          color="red"
          size="compact-sm"
          leftSection={<IconPlugConnectedX size={14} />}
          className={classes.itemAction}
          onClick={onDisconnect}
          aria-label={i18n.t('ui.tokens.ConnectedApps.disconnect3', {
            client_name: connection.client_name,
          })}
        >
          {i18n.t('ui.tokens.ConnectedApps.disconnect')}
        </Button>
      </Group>
      <dl className={classes.meta}>
        <div>
          <dt>{i18n.t('ui.tokens.ConnectedApps.connected')}</dt>
          <dd>{formatDate(connection.created_at)}</dd>
        </div>
        <div>
          <dt>{i18n.t('ui.tokens.ConnectedApps.lastUsed')}</dt>
          <dd>
            {connection.last_used_at
              ? formatDate(connection.last_used_at)
              : i18n.t('ui.tokens.ConnectedApps.never')}
          </dd>
        </div>
        {connection.used_cpu_minutes !== undefined && (
          <div>
            <dt>{i18n.t('ui.tokens.ConnectedApps.computeThisMonth')}</dt>
            <dd className={classes.budget}>
              <MonthUsage
                used={connection.used_cpu_minutes}
                budget={connection.budget_cpu_minutes}
              />
              <BudgetEditor
                budget={connection.budget_cpu_minutes ?? null}
                label={`“${connection.client_name}”`}
                onSave={onBudget}
                description={i18n.t('ui.tokens.ConnectedApps.cpuMinutesPerMonthFor')}
              />
            </dd>
          </div>
        )}
        {rule && (
          <div>
            <dt>{i18n.t('ui.tokens.ConnectedApps.approval')}</dt>
            <dd>
              <ApprovalRuleEditor
                rule={rule}
                label={`“${connection.client_name}”`}
                onSave={onRule}
              />
            </dd>
          </div>
        )}
        <div>
          <dt>{i18n.t('ui.tokens.ConnectedApps.agentActivity')}</dt>
          <dd>
            <ActivityLink agentKey={`app:${connection.id}`} activity={activity} />
          </dd>
        </div>
      </dl>
    </li>
  );
}

/** Apps the user allowed to use their account by signing in (OAuth), e.g. the Claude apps. */
export function ConnectedApps({
  activity = new Map(),
  rules,
  onRule,
  headingOrder = 3,
}: {
  /** The level of the list's heading: 3 inside a section card, 2 right below a page title. */
  headingOrder?: 2 | 3;
  /** What each app did lately, by "app:<id>". */
  activity?: Map<AgentKey, ActivityAgent>;
  /** What each app may do without asking, by "app:<id>". */
  rules?: Partial<Record<AgentKey, ApprovalRule>>;
  onRule?: (id: number, rule: ApprovalRule) => Promise<void>;
}) {
  useTranslation();
  const [connections, setConnections] = useState<OAuthConnection[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.connections
      .list()
      .then(setConnections)
      .catch((err: Error) => setError(err.message));
  }, []);

  const disconnect = (connection: OAuthConnection) =>
    modals.openConfirmModal({
      title: i18n.t('ui.tokens.ConnectedApps.disconnect2', { client_name: connection.client_name }),
      children: (
        <Text size="sm">
          {i18n.t('ui.tokens.ConnectedApps.losesAccessImmediatelyToUse', {
            client_name: connection.client_name,
          })}
        </Text>
      ),
      labels: {
        confirm: i18n.t('ui.tokens.ConnectedApps.disconnect'),
        cancel: i18n.t('ui.tokens.ConnectedApps.cancel'),
      },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api.connections.revoke(connection.id);
          setConnections((list) => list?.filter((c) => c.id !== connection.id) ?? null);
        } catch (err) {
          notifications.show({
            color: 'red',
            title: i18n.t('ui.tokens.ConnectedApps.couldNotDisconnectTheApp'),
            message: (err as Error).message,
          });
        }
      },
    });

  const Heading = headingOrder === 2 ? 'h2' : 'h3';
  return (
    <section className={classes.subsection} aria-labelledby="apps-title">
      <Heading id="apps-title" className={classes.subtitle}>
        {i18n.t('ui.tokens.ConnectedApps.connectedApps')}
      </Heading>
      {error && (
        <Alert icon={<StatusGlyph kind="failed" />} color="red">
          {error}
        </Alert>
      )}
      {!connections && !error && <RowSkeletons label={i18n.t('common.loading')} rows={1} bare />}
      {connections?.length === 0 && (
        <Text c="dimmed" size="sm">
          {i18n.t('ui.tokens.ConnectedApps.noAppsConnectedYetApps')}
        </Text>
      )}
      {connections && connections.length > 0 && (
        <ul className={classes.list} aria-labelledby="apps-title">
          {connections.map((connection) => (
            <ConnectionItem
              key={connection.id}
              connection={connection}
              activity={activity.get(`app:${connection.id}`)}
              rule={onRule ? rules?.[`app:${connection.id}`] : undefined}
              onRule={(rule) => onRule?.(connection.id, rule) ?? Promise.resolve()}
              onDisconnect={() => disconnect(connection)}
              onBudget={async (budget) => {
                const updated = await api.connections.setBudget(connection.id, budget);
                setConnections(
                  (list) => list?.map((c) => (c.id === connection.id ? updated : c)) ?? null
                );
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
