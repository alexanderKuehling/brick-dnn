/**
 * "API & agents" in the settings: the apps and API tokens that may use the account (their
 * budgets, what they may do without asking, what they did lately), creating a token (the
 * section's primary action), how to connect an AI assistant over MCP, the default approvals of
 * new tokens and apps, and how to log trainings that run elsewhere.
 */
import { useCallback, useEffect, useState } from 'react';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { Link } from 'react-router-dom';
import { Alert, Anchor, Badge, Button, Group, Text } from '@mantine/core';
import { modals } from '@mantine/modals';
import { notifications } from '@mantine/notifications';
import {
  api,
  type ActivityAgent,
  type AgentKey,
  type ApiToken,
  type ApprovalRule,
  type ApprovalRules,
} from '@/api';
import { ApprovalRuleEditor } from '@/approvals/ApprovalRuleEditor';
import { RowSkeletons, SectionCard, type PageAction } from '@/components/layout';
import { StatusGlyph, StatusLabel } from '@/components/status';
import { i18n, Trans, useTranslation } from '@/i18n';
import { ActivityLink } from '@/tokens/ActivityLink';
import { ConnectedApps } from '@/tokens/ConnectedApps';
import { CreateTokenModal } from '@/tokens/CreateTokenModal';
import { LoggingSetup } from '@/tokens/LoggingSetup';
import { McpSetup } from '@/tokens/McpSetup';
import classes from '@/tokens/Tokens.module.css';
import { formatDate } from '@/training/format';
import { BudgetEditor, MonthUsage } from '@/usage/BudgetEditor';
import { sectionLabel, settingsPath } from './sections';
import { LeadCard, SettingsSection, useSettingsPhone } from './SettingsSection';

function isExpired(token: ApiToken, now = Date.now()): boolean {
  return token.expires_at !== null && new Date(token.expires_at).getTime() <= now;
}

function TokenItem({
  token,
  activity,
  rule,
  onRevoke,
  onBudget,
  onRule,
}: {
  token: ApiToken;
  activity: ActivityAgent | undefined;
  /** What it may do without asking; undefined while loading (or on older servers). */
  rule: ApprovalRule | undefined;
  onRevoke: () => void;
  onBudget: (budget: number | null) => Promise<void>;
  onRule: (rule: ApprovalRule) => Promise<void>;
}) {
  useTranslation();
  const expired = isExpired(token);
  return (
    <li className={classes.item} aria-label={token.name}>
      <Group justify="space-between" align="flex-start" wrap="nowrap" gap="sm">
        <div className={classes.itemTitle}>
          <Group gap={8} wrap="wrap">
            <Text fw={600} className={classes.name}>
              {token.name}
            </Text>
            <Badge>
              {token.scope === 'runs:log'
                ? i18n.t('experiments.logging.scopeBadge')
                : token.read_only
                  ? i18n.t('ui.tokens.ApiTokensPage.readOnly')
                  : i18n.t('ui.tokens.ApiTokensPage.fullAccess')}
            </Badge>
            {expired && (
              <StatusLabel kind="failed">{i18n.t('ui.tokens.ApiTokensPage.expired')}</StatusLabel>
            )}
          </Group>
          <Text ff="monospace" size="sm" c="dimmed" mt={2} className={classes.name}>
            {token.prefix}…
          </Text>
        </div>
        <Button
          variant="subtle"
          color="red"
          size="compact-sm"
          leftSection={<IconTrash size={14} />}
          className={classes.itemAction}
          onClick={onRevoke}
          aria-label={i18n.t('ui.tokens.ApiTokensPage.revoke3', { name: token.name })}
        >
          {i18n.t('ui.tokens.ApiTokensPage.revoke')}
        </Button>
      </Group>
      <dl className={classes.meta}>
        <div>
          <dt>{i18n.t('ui.tokens.ApiTokensPage.created')}</dt>
          <dd>{formatDate(token.created_at)}</dd>
        </div>
        <div>
          <dt>{i18n.t('ui.tokens.ApiTokensPage.lastUsed')}</dt>
          <dd>
            {token.last_used_at
              ? formatDate(token.last_used_at)
              : i18n.t('ui.tokens.ApiTokensPage.never')}
          </dd>
        </div>
        <div>
          <dt>
            {expired
              ? i18n.t('ui.tokens.ApiTokensPage.expired')
              : i18n.t('ui.tokens.ApiTokensPage.expires')}
          </dt>
          <dd data-expired={expired || undefined}>
            {token.expires_at
              ? formatDate(token.expires_at)
              : i18n.t('ui.tokens.ApiTokensPage.never')}
          </dd>
        </div>
        {token.used_cpu_minutes !== undefined && (
          <div>
            <dt>{i18n.t('ui.tokens.ApiTokensPage.computeThisMonth')}</dt>
            <dd className={classes.budget}>
              <MonthUsage used={token.used_cpu_minutes} budget={token.budget_cpu_minutes} />
              <BudgetEditor
                budget={token.budget_cpu_minutes ?? null}
                label={`“${token.name}”`}
                onSave={onBudget}
                description={i18n.t('ui.tokens.ApiTokensPage.cpuMinutesPerMonthFor')}
              />
            </dd>
          </div>
        )}
        {rule && (
          <div>
            <dt>{i18n.t('ui.tokens.ApiTokensPage.approval')}</dt>
            <dd>
              <ApprovalRuleEditor rule={rule} label={`“${token.name}”`} onSave={onRule} />
            </dd>
          </div>
        )}
        <div>
          <dt>{i18n.t('ui.tokens.ApiTokensPage.agentActivity')}</dt>
          <dd>
            <ActivityLink agentKey={`token:${token.id}`} activity={activity} />
          </dd>
        </div>
      </dl>
    </li>
  );
}

/** What new tokens and apps may do without asking (the account's default rule). */
function DefaultApprovals({
  rules,
  onRule,
}: {
  rules: ApprovalRules;
  onRule: (rule: ApprovalRule) => Promise<void>;
}) {
  useTranslation();
  return (
    <SectionCard
      title={i18n.t('ui.tokens.ApiTokensPage.approvals')}
      description={i18n.t('settings.agents.approvalsText')}
    >
      <Text size="sm" c="dimmed" mb="sm">
        <Trans
          i18nKey="ui.tokens.ApiTokensPage.agentsCanAskYouBefore"
          values={{ expiry_hours: rules.expiry_hours }}
          components={[<Anchor component={Link} to={settingsPath('activity')} />]}
        />
      </Text>
      <Group gap="xs" wrap="wrap">
        <Text size="sm" fw={600}>
          {i18n.t('ui.tokens.ApiTokensPage.newTokensAndApps')}
        </Text>
        <ApprovalRuleEditor
          rule={rules.default}
          label={i18n.t('ui.tokens.ApiTokensPage.newTokensAndApps2')}
          onSave={onRule}
        />
      </Group>
    </SectionCard>
  );
}

/**
 * The apps and tokens that may use the account, each list under a heading of its own: below
 * the section's h2 on wider screens, below the page's h1 on phones.
 */
function AccessLists({
  tokens,
  error,
  activity,
  rules,
  onRule,
  onRevoke,
  onTokenBudget,
}: {
  tokens: ApiToken[] | null;
  error: string | null;
  activity: Map<AgentKey, ActivityAgent>;
  rules: ApprovalRules | null;
  onRule: (agent: { kind: 'token' | 'app'; id: number }, rule: ApprovalRule) => Promise<void>;
  onRevoke: (token: ApiToken) => void;
  onTokenBudget: (token: ApiToken, budget: number | null) => Promise<void>;
}) {
  useTranslation();
  const order = useSettingsPhone() ? 2 : 3;
  const Heading = order === 2 ? 'h2' : 'h3';
  return (
    <div className={classes.access}>
      <ConnectedApps
        headingOrder={order}
        activity={activity}
        rules={rules?.agents}
        onRule={(id, rule) => onRule({ kind: 'app', id }, rule)}
      />

      <section className={classes.subsection} aria-labelledby="tokens-title">
        <Heading id="tokens-title" className={classes.subtitle}>
          {i18n.t('ui.tokens.ApiTokensPage.yourTokens')}
        </Heading>
        <Text size="xs" c="dimmed" className={classes.caution}>
          {i18n.t('settings.agents.tokensCaution')}
        </Text>
        {error && (
          <Alert icon={<StatusGlyph kind="failed" />} color="red">
            {error}
          </Alert>
        )}
        {!tokens && !error && <RowSkeletons label={i18n.t('common.loading')} rows={2} bare />}
        {tokens?.length === 0 && (
          <Text size="sm" c="dimmed">
            {i18n.t('ui.tokens.ApiTokensPage.youHaveNoApiTokens')}
          </Text>
        )}
        {tokens && tokens.length > 0 && (
          <ul className={classes.list} aria-labelledby="tokens-title">
            {tokens.map((token) => (
              <TokenItem
                key={token.id}
                token={token}
                activity={activity.get(`token:${token.id}`)}
                rule={rules?.agents[`token:${token.id}`]}
                onRule={(rule) => onRule({ kind: 'token', id: token.id }, rule)}
                onRevoke={() => onRevoke(token)}
                onBudget={(budget) => onTokenBudget(token, budget)}
              />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export function AgentsSettings() {
  useTranslation();
  const [tokens, setTokens] = useState<ApiToken[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // A new key for each new token, so that the dialog starts with an empty form.
  const [dialogKey, setDialogKey] = useState(0);

  const load = useCallback(() => {
    api.apiTokens
      .list()
      .then(setTokens)
      .catch((err: Error) => setError(err.message));
  }, []);

  useEffect(load, [load]);

  // What each token and app may do without asking (approvals).
  const [rules, setRules] = useState<ApprovalRules | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api.approvals
      .rules(controller.signal)
      .then(setRules)
      .catch(() => undefined); // The page works without them (e.g. an older server).
    return () => controller.abort();
  }, []);
  const saveRule = async (
    agent: { kind: 'token' | 'app'; id: number } | null,
    rule: ApprovalRule
  ) => {
    const saved = await api.approvals.setRule(agent, rule);
    setRules((current) => {
      if (!current) {
        return current;
      }
      return agent
        ? { ...current, agents: { ...current.agents, [`${agent.kind}:${agent.id}`]: saved } }
        : { ...current, default: saved };
    });
  };

  // What each token and app did lately (the log is in the section "Activity").
  const [activity, setActivity] = useState<Map<AgentKey, ActivityAgent>>(new Map());
  useEffect(() => {
    const controller = new AbortController();
    api.agentActivity
      .summary(controller.signal)
      .then((summary) => setActivity(new Map(summary.agents.map((agent) => [agent.key, agent]))))
      .catch(() => undefined); // The links still work.
    return () => controller.abort();
  }, []);

  const create = () => {
    setDialogKey((key) => key + 1);
    setCreating(true);
  };

  const revoke = (token: ApiToken) =>
    modals.openConfirmModal({
      title: i18n.t('ui.tokens.ApiTokensPage.revoke2', { name: token.name }),
      children: (
        <Text size="sm">{i18n.t('ui.tokens.ApiTokensPage.appsAssistantsAndScriptsUsing')}</Text>
      ),
      labels: {
        confirm: i18n.t('ui.tokens.ApiTokensPage.revoke'),
        cancel: i18n.t('ui.tokens.ApiTokensPage.cancel'),
      },
      confirmProps: { color: 'red' },
      onConfirm: async () => {
        try {
          await api.apiTokens.revoke(token.id);
          setTokens((list) => list?.filter((t) => t.id !== token.id) ?? null);
        } catch (err) {
          notifications.show({
            color: 'red',
            title: i18n.t('ui.tokens.ApiTokensPage.couldNotRevokeTheToken'),
            message: (err as Error).message,
          });
        }
      },
    });

  const createAction: PageAction = {
    label: i18n.t('ui.tokens.ApiTokensPage.createToken'),
    icon: <IconPlus size={16} />,
    onClick: create,
  };

  return (
    <SettingsSection
      title={sectionLabel('agents')}
      sentence={
        <Trans
          i18nKey="settings.agents.sentence"
          components={[<Anchor component={Link} to={settingsPath('activity')} />]}
        />
      }
      primary={createAction}
    >
      {/* Who may use the account: connected apps and API tokens. */}
      <LeadCard>
        <AccessLists
          tokens={tokens}
          error={error}
          activity={activity}
          rules={rules}
          onRule={saveRule}
          onRevoke={revoke}
          onTokenBudget={async (token, budget) => {
            const updated = await api.apiTokens.setBudget(token.id, budget);
            setTokens((list) => list?.map((t) => (t.id === token.id ? updated : t)) ?? null);
          }}
        />
      </LeadCard>

      <SectionCard
        title={i18n.t('settings.agents.connect')}
        description={i18n.t('ui.tokens.ApiTokensPage.withBrickDnnSMcp')}
      >
        <McpSetup />
      </SectionCard>

      {rules && <DefaultApprovals rules={rules} onRule={(rule) => saveRule(null, rule)} />}

      <SectionCard
        title={i18n.t('experiments.logging.title')}
        description={i18n.t('experiments.logging.intro')}
      >
        <LoggingSetup />
      </SectionCard>

      <CreateTokenModal
        key={dialogKey}
        opened={creating}
        onClose={() => setCreating(false)}
        onCreated={(token) => {
          setTokens((list) => [token, ...(list ?? [])]);
          // A new token gets the default rule.
          setRules((current) =>
            current
              ? {
                  ...current,
                  agents: { ...current.agents, [`token:${token.id}`]: current.default },
                }
              : current
          );
        }}
      />
    </SettingsSection>
  );
}
