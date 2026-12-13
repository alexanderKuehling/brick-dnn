import { useState } from 'react';
import {
  IconAlertTriangle,
  IconCheck,
  IconEye,
  IconKey,
  IconPlayerPlay,
  IconPlugConnected,
  IconShare,
  IconTag,
  IconTrash,
  IconX,
} from '@tabler/icons-react';
import { Anchor, Badge, Button, Group, Stack, Text, Textarea } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import type { OpenTarget } from '@/activity/ActivityItem';
import { summaryParts, TARGET_LABELS, unnamedTargets } from '@/activity/format';
import { api, type AgentTarget, type ApprovalCategory, type ApprovalRequest } from '@/api';
import { relativeTime } from '@/collab/time';
import { SectionCard } from '@/components/layout';
import { StatusGlyph } from '@/components/status';
import { i18n, lowerCase, useTranslation } from '@/i18n';
import { formatCpu } from '@/usage/format';
import { estimateText, expiresIn } from './format';
import classes from './Approvals.module.css';

const CATEGORY_ICONS: Record<ApprovalCategory, typeof IconShare> = {
  training: IconPlayerPlay,
  publishing: IconShare,
  deleting: IconTrash,
  labeling: IconTag,
};

const CATEGORY_LABELS: Record<ApprovalCategory, string> = {
  get training() {
    return i18n.t('ui.approvals.ApprovalsPanel.training');
  },
  get publishing() {
    return i18n.t('ui.approvals.ApprovalsPanel.publishing');
  },
  get deleting() {
    return i18n.t('ui.approvals.ApprovalsPanel.deleting');
  },
  get labeling() {
    return i18n.t('labeling.approvals.category');
  },
};

function TargetLink({ target, onOpen }: { target: AgentTarget; onOpen: OpenTarget }) {
  useTranslation();
  return (
    <Anchor
      component="button"
      type="button"
      className={classes.link}
      onClick={() => onOpen(target)}
      aria-label={i18n.t('ui.approvals.ApprovalsPanel.open', {
        value: lowerCase(TARGET_LABELS[target.kind]),
        name: target.name,
      })}
    >
      “{target.name}”
    </Anchor>
  );
}

function Summary({ approval, onOpen }: { approval: ApprovalRequest; onOpen: OpenTarget }) {
  const extra = unnamedTargets(approval.summary, approval.targets);
  return (
    <Text fw={600} className={classes.summary}>
      {summaryParts(approval.summary, approval.targets).map((part, index) =>
        typeof part === 'string' ? (
          part
        ) : (
          <TargetLink key={index} target={part.target} onOpen={onOpen} />
        )
      )}
      {extra.map((target) => (
        <span key={`${target.kind}:${target.id}`}>
          {' · '}
          {TARGET_LABELS[target.kind]} <TargetLink target={target} onOpen={onOpen} />
        </span>
      ))}
    </Text>
  );
}

function Facts({ approval }: { approval: ApprovalRequest }) {
  const rows: [string, string][] = [];
  if (approval.category === 'training') {
    rows.push([
      i18n.t('ui.approvals.ApprovalsPanel.estimatedCpuTime'),
      estimateText(approval.estimate),
    ]);
    if (approval.limit_cpu_minutes !== null) {
      rows.push([
        i18n.t('ui.approvals.ApprovalsPanel.allowedWithoutAsking'),
        approval.limit_cpu_minutes === 0
          ? i18n.t('ui.approvals.ApprovalsPanel.none')
          : i18n.t('ui.approvals.ApprovalsPanel.upTo', {
              limit: formatCpu(approval.limit_cpu_minutes),
            }),
      ]);
    }
    if (approval.network) {
      rows.push([i18n.t('ui.approvals.ApprovalsPanel.network'), approval.network]);
    }
    if (approval.dataset) {
      rows.push([i18n.t('ui.approvals.ApprovalsPanel.data'), approval.dataset]);
    }
  }
  if (rows.length === 0) {
    return null;
  }
  return (
    <dl className={classes.facts}>
      {rows.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ApprovalCard({
  approval,
  now,
  onDecided,
  onOpen,
}: {
  approval: ApprovalRequest;
  now: Date;
  onDecided: (approval: ApprovalRequest) => void;
  onOpen: OpenTarget;
}) {
  useTranslation();
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [denying, setDenying] = useState(false);
  const [message, setMessage] = useState('');
  const CategoryIcon = CATEGORY_ICONS[approval.category];
  const AgentIcon = approval.agent.kind === 'app' ? IconPlugConnected : IconKey;
  const titleId = `approval-${approval.id}`;

  const decide = async (what: 'approve' | 'deny') => {
    setBusy(what);
    try {
      const decided =
        what === 'approve'
          ? await api.approvals.approve(approval.id)
          : await api.approvals.deny(approval.id, message.trim());
      onDecided(decided);
      if (decided.status === 'executed') {
        notifications.show({
          color: 'green',
          title: i18n.t('ui.approvals.ApprovalsPanel.approved'),
          message: decided.done,
        });
      } else if (decided.status === 'failed') {
        notifications.show({
          color: 'red',
          title: i18n.t('ui.approvals.ApprovalsPanel.approvedButItCouldNot'),
          message: decided.error,
        });
      } else if (decided.status === 'denied') {
        notifications.show({
          message: i18n.t('ui.approvals.ApprovalsPanel.deniedTheAgentSeesYour'),
        });
      }
    } catch (err) {
      notifications.show({
        color: 'red',
        title:
          what === 'approve'
            ? i18n.t('ui.approvals.ApprovalsPanel.couldNotApprove')
            : i18n.t('ui.approvals.ApprovalsPanel.couldNotDeny'),
        message: (err as Error).message,
      });
      setBusy(null);
    }
  };

  return (
    <li className={classes.card} aria-labelledby={titleId}>
      <Group gap="sm" align="flex-start" wrap="nowrap">
        {/* What is asked, as a plain sign (no tinted disc); deleting in the colour of errors. */}
        <span
          className={classes.icon}
          data-danger={approval.category === 'deleting' || undefined}
          aria-hidden
        >
          <CategoryIcon size={18} />
        </span>
        <div className={classes.main} id={titleId}>
          <Summary approval={approval} onOpen={onOpen} />
          <Group gap={8} mt={4} wrap="wrap">
            <Badge leftSection={<AgentIcon size={12} />} className={classes.agent}>
              {approval.agent.name}
            </Badge>
            <Badge>{CATEGORY_LABELS[approval.category]}</Badge>
            <Text span size="xs" c="dimmed">
              {i18n.t('ui.approvals.ApprovalsPanel.askedExpires', {
                relativeTime: relativeTime(approval.created_at, now),
                expiresIn: expiresIn(approval.expires_at, now),
              })}
            </Text>
          </Group>
        </div>
      </Group>

      <Stack gap={6} mt="sm" className={classes.body}>
        {approval.reason && (
          <Text size="sm" c="dimmed">
            {approval.reason}
          </Text>
        )}
        <Facts approval={approval} />
        {approval.exposes && (
          <Group gap={6} wrap="nowrap" align="flex-start" className={classes.exposes}>
            <IconEye size={16} aria-hidden className={classes.inlineIcon} />
            <Text size="sm">{approval.exposes}</Text>
          </Group>
        )}
        {approval.warning && (
          <Group gap={6} wrap="nowrap" align="flex-start">
            <IconAlertTriangle
              size={16}
              aria-hidden
              className={classes.inlineIcon}
              color="var(--mantine-color-orange-6)"
            />
            <Text size="sm">{approval.warning}</Text>
          </Group>
        )}
        {!approval.agent.active && (
          <Text size="sm" c="red">
            {i18n.t('ui.approvals.ApprovalsPanel.thisApprovingItDoesNothing', {
              value:
                approval.agent.kind === 'app'
                  ? i18n.t('ui.approvals.ApprovalsPanel.appWasDisconnected')
                  : i18n.t('ui.approvals.ApprovalsPanel.tokenWasRevoked'),
            })}
          </Text>
        )}
      </Stack>

      {denying && (
        <Textarea
          mt="sm"
          label={i18n.t('ui.approvals.ApprovalsPanel.messageForTheAgentOptional')}
          placeholder={i18n.t('ui.approvals.ApprovalsPanel.eGUse5Epochs')}
          autosize
          minRows={2}
          maxLength={500}
          value={message}
          onChange={(event) => setMessage(event.currentTarget.value)}
          data-autofocus
        />
      )}
      <Group gap="xs" mt="sm" justify="flex-end" wrap="wrap">
        {denying ? (
          <>
            <Button
              variant="default"
              size="sm"
              onClick={() => setDenying(false)}
              disabled={busy !== null}
            >
              {i18n.t('ui.approvals.ApprovalsPanel.cancel')}
            </Button>
            <Button
              color="red"
              size="sm"
              leftSection={<IconX size={16} />}
              loading={busy === 'deny'}
              disabled={busy === 'approve'}
              onClick={() => void decide('deny')}
            >
              {i18n.t('ui.approvals.ApprovalsPanel.deny')}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="default"
              size="sm"
              leftSection={<IconX size={16} />}
              onClick={() => setDenying(true)}
              disabled={busy !== null}
              aria-label={i18n.t('ui.approvals.ApprovalsPanel.deny3', {
                summary: approval.summary,
              })}
            >
              {i18n.t('ui.approvals.ApprovalsPanel.deny2')}
            </Button>
            {/* Secondary like "Deny" (wireframe 4.1): a list of requests has no one primary
                action; the green tick is the only colour. */}
            <Button
              variant="default"
              size="sm"
              leftSection={<IconCheck size={16} className={classes.approveIcon} />}
              loading={busy === 'approve'}
              onClick={() => void decide('approve')}
              aria-label={i18n.t('ui.approvals.ApprovalsPanel.approve2', {
                summary: approval.summary,
              })}
            >
              {i18n.t('ui.approvals.ApprovalsPanel.approve')}
            </Button>
          </>
        )}
      </Group>
    </li>
  );
}

/**
 * "Waiting for your approval": what agents asked to do, with Approve and Deny. `onDecided`
 * gets each request once it is decided (it then leaves the list).
 */
export function ApprovalsPanel({
  approvals,
  now = new Date(),
  onDecided,
  onOpen,
}: {
  approvals: ApprovalRequest[];
  now?: Date;
  onDecided: (approval: ApprovalRequest) => void;
  onOpen: OpenTarget;
}) {
  useTranslation();
  if (approvals.length === 0) {
    return null;
  }
  // A section of the page (design concept 4.7): a white card, the waiting sign in its title,
  // the count as a number in the accent's text colour; the requests as rows between hairlines.
  return (
    <SectionCard
      className={classes.panel}
      title={
        <span className={classes.title}>
          <StatusGlyph kind="waiting" size={18} />
          {i18n.t('ui.approvals.ApprovalsPanel.waitingForYourApproval')}
        </span>
      }
      description={i18n.t('ui.approvals.ApprovalsPanel.approvingDoesItRightAway')}
      action={
        <Text span size="sm" fw={600} c="var(--mantine-color-anchor)">
          {i18n.t('ui.approvals.ApprovalsPanel.waiting', { count: approvals.length })}
        </Text>
      }
    >
      <ul className={classes.list}>
        {approvals.map((approval) => (
          <ApprovalCard
            key={approval.id}
            approval={approval}
            now={now}
            onDecided={onDecided}
            onOpen={onOpen}
          />
        ))}
      </ul>
    </SectionCard>
  );
}
