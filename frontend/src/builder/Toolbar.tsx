import {
  IconAdjustmentsHorizontal,
  IconCode,
  IconCopyPlus,
  IconDeviceFloppy,
  IconDots,
  IconDownload,
  IconEye,
  IconFileExport,
  IconLayoutGrid,
  IconLayoutSidebar,
  IconUsersPlus,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Menu,
  Text,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import type { Analysis } from '@/api/types';
import { StatusGlyph, StatusLabel } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { LiveBadge } from '@/live/LiveBadge';
import type { LiveIndicator } from '@/live/useLiveBuilder';
import { PeopleAvatars } from '@/sharing/PeopleAvatars';
import sharingClasses from '@/sharing/Sharing.module.css';
import { networkSize } from './format';
import { networkFamily } from './kinds';
import { TrainButton, type TrainState } from './TrainButton';
import classes from './Toolbar.module.css';

/**
 * The editor's toolbar (design concept 6.4): the state of the network and whether it is saved
 * on the left; Share, ⋯, Code, Export and, apart from them, Train on the right. The network's
 * name, a new network, examples and opening a file are in the header (the network switcher).
 */
interface ToolbarProps {
  analysis: Analysis | null;
  analyzing: boolean;
  analysisError: string | null;
  empty: boolean;
  saving: boolean;
  isSaved: boolean;
  /** View only (shared with the user as a viewer): no saving, editing or training. */
  readOnly?: boolean;
  /** Username of the owner of the open network, if it is saved and known. */
  owner?: string | null;
  /** Everyone with access to a shared network, the owner first; null if it is not shared. */
  people?: string[] | null;
  /** Live editing: who has the network open right now (usernames). */
  here?: string[] | null;
  /** Live editing: the network is saved as it changes, so a status replaces the save button. */
  live?: LiveIndicator | null;
  onExportJson: () => void;
  onTidy: () => void;
  onSave: () => void;
  /** Opens the share dialog. */
  onShare?: () => void;
  /** Viewers: copy the network into the own account. */
  onDuplicate?: () => void;
  onShowCode: () => void;
  onExportPython: () => void;
  onTrain: () => void;
  /** Whether the network can be trained and what comes next, or the running training. */
  train: TrainState;
  onShowSummary: () => void;
  onOpenPalette: () => void;
  onOpenInspector: () => void;
}

function Status({
  analysis,
  analyzing,
  analysisError,
  empty,
  onShowSummary,
}: Pick<ToolbarProps, 'analysis' | 'analyzing' | 'analysisError' | 'empty' | 'onShowSummary'>) {
  const { t } = useTranslation();
  if (empty) {
    return (
      <StatusLabel kind="waiting" data-tour="status">
        {t('builder.toolbar.empty')}
      </StatusLabel>
    );
  }
  if (analysisError) {
    return (
      <Tooltip label={analysisError} multiline w={260}>
        <StatusLabel kind="failed" data-tour="status">
          {t('builder.toolbar.unreachable')}
        </StatusLabel>
      </Tooltip>
    );
  }
  if (!analysis) {
    return <StatusGlyph kind="running" />;
  }
  if (analysis.valid) {
    const count = networkSize(analysis);
    return (
      // A button: it opens the model summary (keyboard too). While the network is checked
      // again the ring turns.
      <UnstyledButton
        className={classes.status}
        onClick={onShowSummary}
        aria-busy={analyzing || undefined}
        data-tour="status"
      >
        {/* Narrow bars keep the room for the actions: sign and word, without the size. */}
        <StatusLabel
          kind={analyzing ? 'running' : 'done'}
          detail={<span className={classes.size}>· {count}</span>}
        >
          {t('builder.toolbar.valid')}
        </StatusLabel>
      </UnstyledButton>
    );
  }
  const count = analysis.errors.length;
  return (
    <UnstyledButton
      className={classes.status}
      onClick={onShowSummary}
      aria-busy={analyzing || undefined}
      data-tour="status"
    >
      <StatusLabel kind={analyzing ? 'running' : 'failed'}>
        {t('builder.toolbar.problems', { count })}
      </StatusLabel>
    </UnstyledButton>
  );
}

/**
 * Saving is a state, not a button (wireframe 2.3): "Saved", or "Unsaved" with "Save" next to
 * it. Where the toolbar is narrow, "Save" is in the ⋯ menu and the word stays; on phones the
 * menu has it alone.
 */
function SaveState({
  isSaved,
  saving,
  onSave,
}: Pick<ToolbarProps, 'isSaved' | 'saving' | 'onSave'>) {
  const { t } = useTranslation();
  if (isSaved && !saving) {
    return (
      <Text span className={classes.saveState} data-saved>
        {t('builder.toolbar.saved')}
      </Text>
    );
  }
  return (
    <Group gap={4} wrap="nowrap" className={classes.saveState}>
      <Text span className={classes.saveWord}>
        {t('builder.toolbar.unsaved')}
      </Text>
      <Tooltip label={t('builder.toolbar.saveTooltip')}>
        <Button
          variant="subtle"
          color="gray"
          size="compact-sm"
          leftSection={<IconDeviceFloppy size={15} />}
          loading={saving}
          onClick={onSave}
          className={classes.saveOverflows}
          aria-label={t('builder.toolbar.saveToAccount')}
        >
          {t('builder.toolbar.save')}
        </Button>
      </Tooltip>
    </Group>
  );
}

/**
 * Share and Code as icons below wide screens (1408 px), so that "Train" keeps its place next
 * to them; their names stay in the tooltip and for screen readers.
 */
// Icons instead of labels when the toolbar is narrow (Toolbar.module.css).
const COMPACT = {
  root: classes.compact,
  section: classes.compactSection,
  label: classes.compactLabel,
};
const EXPORT_COMPACT = {
  root: classes.exportCompact,
  section: classes.exportCompactSection,
  label: classes.exportCompactLabel,
};

export function Toolbar(props: ToolbarProps) {
  const { t } = useTranslation();
  const { saving, isSaved, readOnly = false, owner, people } = props;
  const family = networkFamily(props.analysis);
  const library =
    family === 'classical'
      ? 'scikit-learn'
      : family === 'hybrid'
        ? t('builder.toolbar.pytorchAndSklearn')
        : 'PyTorch';
  const { onShare, onDuplicate, here = null, live = null } = props;
  const canSave = !readOnly && !live;

  return (
    // A card floating over the canvas (Toolbar.module.css).
    <Group justify="space-between" wrap="wrap" gap="xs" className={classes.toolbar}>
      <Group gap="xs" wrap="nowrap" style={{ minWidth: 0, flex: '1 1 auto' }}>
        {!readOnly && (
          <Tooltip label={t('builder.toolbar.layers')}>
            <ActionIcon
              hiddenFrom="md"
              className={classes.notOnPhone}
              variant="subtle"
              color="gray"
              size="lg"
              onClick={props.onOpenPalette}
              aria-label={t('builder.toolbar.showLayers')}
              data-tour="palette-button"
            >
              <IconLayoutSidebar size={18} />
            </ActionIcon>
          </Tooltip>
        )}
        <Status {...props} />
        {/* Live, every change is saved as it happens: the live state takes the place of saving. */}
        {live ? (
          <LiveBadge indicator={live} />
        ) : (
          canSave && <SaveState isSaved={isSaved} saving={saving} onSave={props.onSave} />
        )}
        {readOnly && (
          <Tooltip
            label={owner ? t('builder.toolbar.sharedBy', { owner }) : t('builder.toolbar.viewOnly')}
            multiline
            w={240}
          >
            <Badge leftSection={<IconEye size={12} />} style={{ flexShrink: 0 }}>
              <span className={sharingClasses.badgeLabel}>
                {i18n.t('ui.builder.Toolbar.viewOnly')}
              </span>
            </Badge>
          </Tooltip>
        )}
        {/* Phones show who has access next to the name; the share button is in the menu. */}
        {people && onShare && !readOnly && (
          <Box hiddenFrom="sm" className={sharingClasses.phoneAvatars}>
            <PeopleAvatars names={people} here={here} max={2} onClick={onShare} />
          </Box>
        )}
      </Group>

      {/* Too narrow after all (long names, many people): it wraps rather than being cut off. */}
      <Group gap={6} wrap="wrap" justify="flex-end" ml="auto">
        {people && onShare && (
          <Box visibleFrom="sm">
            <PeopleAvatars names={people} here={here} max={here ? 5 : 3} onClick={onShare} />
          </Box>
        )}
        {onShare && (
          <Tooltip label={t('builder.toolbar.inviteTooltip')}>
            <Button
              variant="subtle"
              color="gray"
              leftSection={<IconUsersPlus size={16} />}
              onClick={onShare}
              visibleFrom="sm"
              aria-label={t('builder.toolbar.shareButton')}
              classNames={COMPACT}
              className={classes.overflows}
            >
              {t('builder.toolbar.shareButton')}
            </Button>
          </Tooltip>
        )}
        {/* In the toolbar, not in a portal: the same container queries decide which actions
            are in the bar and which in this menu (Toolbar.module.css). */}
        <Menu position="bottom-end" withinPortal={false} withInitialFocusPlaceholder={false}>
          <Menu.Target>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              aria-label={t('builder.toolbar.more')}
            >
              <IconDots size={18} />
            </ActionIcon>
          </Menu.Target>
          <Menu.Dropdown maw={360} mah="calc(100dvh - 5rem)" style={{ overflowY: 'auto' }}>
            <Menu.Item leftSection={<IconFileExport size={16} />} onClick={props.onExportJson}>
              {t('builder.toolbar.saveJson')}
            </Menu.Item>
            {!readOnly && (
              <Menu.Item leftSection={<IconLayoutGrid size={16} />} onClick={props.onTidy}>
                {t('builder.toolbar.tidy')}
              </Menu.Item>
            )}
            {canSave && (
              <Menu.Item
                className={classes.saveItem}
                leftSection={<IconDeviceFloppy size={16} />}
                onClick={props.onSave}
              >
                {t('builder.toolbar.saveToAccount')}
              </Menu.Item>
            )}
            {readOnly && onDuplicate && (
              <Menu.Item
                hiddenFrom="sm"
                leftSection={<IconCopyPlus size={16} />}
                onClick={onDuplicate}
              >
                {t('builder.toolbar.duplicate')}
              </Menu.Item>
            )}
            {onShare && (
              <Menu.Item
                className={classes.overflowItem}
                leftSection={<IconUsersPlus size={16} />}
                onClick={onShare}
              >
                {t('builder.toolbar.share')}
              </Menu.Item>
            )}
            <Menu.Item
              hiddenFrom="sm"
              leftSection={<IconCode size={16} />}
              onClick={props.onShowCode}
            >
              {t('builder.toolbar.viewCode')}
            </Menu.Item>
            <Menu.Item
              className={classes.exportItem}
              leftSection={<IconDownload size={16} />}
              onClick={props.onExportPython}
            >
              {t('builder.toolbar.export')}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>

        {readOnly && onDuplicate && (
          <>
            <Tooltip label={t('builder.toolbar.copyTooltip')}>
              <Button
                variant="subtle"
                color="gray"
                leftSection={<IconCopyPlus size={16} />}
                onClick={onDuplicate}
                visibleFrom="sm"
              >
                {t('builder.toolbar.duplicate')}
              </Button>
            </Tooltip>
            <Tooltip label={t('builder.toolbar.duplicate')}>
              <ActionIcon
                variant="subtle"
                color="gray"
                size="lg"
                onClick={onDuplicate}
                hiddenFrom="sm"
                aria-label={t('builder.toolbar.duplicate')}
              >
                <IconCopyPlus size={18} />
              </ActionIcon>
            </Tooltip>
          </>
        )}
        <Tooltip label={t('builder.toolbar.viewCode')}>
          <Button
            variant="subtle"
            color="gray"
            leftSection={<IconCode size={16} />}
            onClick={props.onShowCode}
            visibleFrom="sm"
            aria-label={t('builder.toolbar.code')}
            classNames={COMPACT}
            data-tour="code"
          >
            {t('builder.toolbar.code')}
          </Button>
        </Tooltip>
        <Tooltip label={t('builder.toolbar.downloadShortcut', { library })}>
          <Button
            variant="subtle"
            color="gray"
            leftSection={<IconDownload size={16} />}
            onClick={props.onExportPython}
            className={`${classes.exportLabelled} ${classes.exportOverflows}`}
            classNames={EXPORT_COMPACT}
            aria-label={t('builder.toolbar.export')}
            data-tour="export"
          >
            {t('builder.toolbar.export')}
          </Button>
        </Tooltip>
        <Tooltip label={t('builder.toolbar.exportTooltip', { library })}>
          <ActionIcon
            variant="subtle"
            color="gray"
            size="lg"
            onClick={props.onExportPython}
            className={`${classes.exportIcon} ${classes.exportOverflows}`}
            aria-label={t('builder.toolbar.download', { library })}
            data-tour="export-icon"
          >
            <IconDownload size={18} />
          </ActionIcon>
        </Tooltip>
        {/* The main action, apart from the others (phones: PhoneActionBar under the canvas,
            with the layers and the properties). */}
        {!readOnly && (
          <>
            <Divider orientation="vertical" my={4} visibleFrom="sm" />
            <Box visibleFrom="sm">
              <TrainButton state={props.train} onClick={props.onTrain} tour="train" />
            </Box>
          </>
        )}
        <Tooltip label={i18n.t('ui.builder.Toolbar.properties')}>
          <ActionIcon
            hiddenFrom="lg"
            className={classes.notOnPhone}
            variant="subtle"
            color="gray"
            size="lg"
            onClick={props.onOpenInspector}
            aria-label={t('builder.toolbar.showProperties')}
          >
            <IconAdjustmentsHorizontal size={18} />
          </ActionIcon>
        </Tooltip>
      </Group>
    </Group>
  );
}
