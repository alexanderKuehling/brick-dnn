import { Tooltip } from '@mantine/core';
import { StatusLabel, type StatusKind } from '@/components/status';
import { i18n } from '@/i18n';
import type { LiveIndicator } from './useLiveBuilder';
import classes from './Live.module.css';

const BADGES: Record<
  LiveIndicator,
  { kind: StatusKind; label: string; more?: string; tip: string }
> = {
  live: {
    kind: 'done',
    get label() {
      return i18n.t('ui.live.LiveBadge.live');
    },
    get tip() {
      return i18n.t('ui.live.LiveBadge.yourChangesAreSavedAs');
    },
  },
  saving: {
    kind: 'running',
    get label() {
      return i18n.t('ui.live.LiveBadge.saving');
    },
    get tip() {
      return i18n.t('ui.live.LiveBadge.sendingYourChangesToThe');
    },
  },
  offline: {
    kind: 'warning',
    get label() {
      return i18n.t('ui.live.LiveBadge.offline');
    },
    get more() {
      return i18n.t('ui.live.LiveBadge.changesWillSync');
    },
    get tip() {
      return i18n.t('ui.live.LiveBadge.noConnectionToTheServer');
    },
  },
};

/**
 * Shown instead of the save button while the network is edited live: live (a check), saving
 * (the turning ring) or offline (a warning).
 */
export function LiveBadge({ indicator }: { indicator: LiveIndicator }) {
  const badge = BADGES[indicator];
  return (
    <Tooltip label={badge.tip} multiline w={260}>
      <StatusLabel role="status" kind={badge.kind} aria-label={`${badge.label}${badge.more ?? ''}`}>
        {/* Phones show the sign only: the toolbar is full there. */}
        <span className={classes.label}>{badge.label}</span>
        {badge.more && <span className={classes.more}>{badge.more}</span>}
      </StatusLabel>
    </Tooltip>
  );
}
