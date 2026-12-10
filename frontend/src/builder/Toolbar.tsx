import {
  IconAdjustmentsHorizontal,
  IconChevronDown,
  IconCircleCheck,
  IconCode,
  IconCopyPlus,
  IconDeviceFloppy,
  IconDownload,
  IconEye,
  IconFileExport,
  IconFileImport,
  IconFilePlus,
  IconHelp,
  IconLayoutGrid,
  IconLayoutSidebar,
  IconSchool,
  IconUsersPlus,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Badge,
  Box,
  Button,
  Divider,
  Group,
  Loader,
  Menu,
  Text,
  TextInput,
  Tooltip,
} from '@mantine/core';
import type { Analysis, Example } from '@/api/types';
import { i18n, useTranslation } from '@/i18n';
import { LiveBadge } from '@/live/LiveBadge';
import type { LiveIndicator } from '@/live/useLiveBuilder';
import { PeopleAvatars } from '@/sharing/PeopleAvatars';
import sharingClasses from '@/sharing/Sharing.module.css';
import { networkSize } from './format';
import { networkFamily } from './kinds';
import { TrainButton, type TrainState } from './TrainButton';
import classes from './Toolbar.module.css';

interface ToolbarProps {
  name: string;
  onNameChange: (name: string) => void;
  analysis: Analysis | null;
  analyzing: boolean;
  analysisError: string | null;
  empty: boolean;
  examples: Example[];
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
  onLoadExample: (example: Example) => void;
  onNew: () => void;
  onImport: () => void;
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
  /** Opens the guide to the builder again (Onboarding.tsx). */
  onShowGuide?: () => void;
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
      <Badge color="gray" variant="light" tt="none" style={{ flexShrink: 0 }} data-tour="status">
        {t('builder.toolbar.empty')}
      </Badge>
    );
  }
  if (analysisError) {
    return (
      <Tooltip label={analysisError} multiline w={260}>
        <Badge color="red" variant="light" tt="none" style={{ flexShrink: 0 }} data-tour="status">
          {t('builder.toolbar.unreachable')}
        </Badge>
      </Tooltip>
    );
  }
  if (!analysis) {
    return <Loader size="xs" />;
  }
  if (analysis.valid) {
    const count = networkSize(analysis);
    return (
      // A button: it opens the model summary (keyboard too). While the network is checked
      // again a spinner replaces the icon (dimming the badge made its text too faint).
      <Badge
        component="button"
        type="button"
        color="green"
        variant="light"
        leftSection={analyzing ? <Loader size={10} color="green" /> : <IconCircleCheck size={12} />}
        tt="none"
        style={{ cursor: 'pointer', flexShrink: 0 }}
        onClick={onShowSummary}
        aria-busy={analyzing || undefined}
        data-tour="status"
      >
        {/* Phones keep the space for the network name: the check says it is valid. */}
        <Box component="span" visibleFrom="xs">
          {t('builder.toolbar.valid')} ·{' '}
        </Box>
        {count}
      </Badge>
    );
  }
  const count = analysis.errors.length;
  return (
    <Badge
      component="button"
      type="button"
      color="red"
      variant="light"
      leftSection={analyzing ? <Loader size={10} color="red" /> : undefined}
      tt="none"
      style={{ cursor: 'pointer', flexShrink: 0 }}
      onClick={onShowSummary}
      aria-busy={analyzing || undefined}
      data-tour="status"
    >
      {t('builder.toolbar.problems', { count })}
    </Badge>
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
  const { name, onNameChange, examples, saving, isSaved, readOnly = false, owner, people } = props;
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
        <TextInput
          aria-label={t('builder.toolbar.networkName')}
          value={name}
          onChange={(event) => onNameChange(event.currentTarget.value)}
          readOnly={readOnly}
          variant={readOnly ? 'filled' : 'default'}
          w={160}
          // On phones the name takes the free width of its row.
          flex={{ base: '1 1 150px', sm: 'none' }}
          miw={80}
          maw={{ base: 320, sm: 'none' }}
          styles={{ input: { fontWeight: 600 } }}
        />
        <Status {...props} />
        {readOnly && (
          <Tooltip
            label={owner ? t('builder.toolbar.sharedBy', { owner }) : t('builder.toolbar.viewOnly')}
            multiline
            w={240}
          >
            <Badge
              color="gray"
              variant="outline"
              tt="none"
              leftSection={<IconEye size={12} />}
              style={{ flexShrink: 0 }}
            >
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
        <Menu position="bottom-end" withinPortal={false}>
          <Menu.Target>
            {/* Without a frame it needs less padding to read as a button. */}
            <Button
              variant="subtle"
              color="gray"
              px="sm"
              rightSection={<IconChevronDown size={14} />}
            >
              {t('builder.toolbar.file')}
            </Button>
          </Menu.Target>
          {/* At most the height of the screen: the list of examples is longer than a phone. */}
          <Menu.Dropdown maw={360} mah="calc(100dvh - 5rem)" style={{ overflowY: 'auto' }}>
            <Menu.Item leftSection={<IconFilePlus size={16} />} onClick={props.onNew}>
              {t('builder.toolbar.newNetwork')}
            </Menu.Item>
            <Menu.Item leftSection={<IconFileImport size={16} />} onClick={props.onImport}>
              {t('builder.toolbar.openJson')}
            </Menu.Item>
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
                className={classes.overflowItem}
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
            {props.onShowGuide && (
              <Menu.Item leftSection={<IconHelp size={16} />} onClick={props.onShowGuide}>
                {t('builder.toolbar.guide')}
              </Menu.Item>
            )}
            <Menu.Divider />
            <Menu.Label>{t('builder.toolbar.examples')}</Menu.Label>
            {examples.map((example) => (
              <Menu.Item
                key={example.id}
                leftSection={<IconSchool size={16} />}
                onClick={() => props.onLoadExample(example)}
              >
                <Text size="sm">{example.name}</Text>
                <Text size="xs" c="dimmed" visibleFrom="sm">
                  {example.description}
                </Text>
              </Menu.Item>
            ))}
          </Menu.Dropdown>
        </Menu>

        {live && <LiveBadge indicator={live} />}
        {canSave && (
          <Tooltip
            label={isSaved ? t('builder.toolbar.savedTooltip') : t('builder.toolbar.saveTooltip')}
          >
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              loading={saving}
              onClick={props.onSave}
              visibleFrom="sm"
              className={classes.overflows}
              aria-label={t('builder.toolbar.saveToAccount')}
            >
              <IconDeviceFloppy size={18} />
            </ActionIcon>
          </Tooltip>
        )}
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
        {props.onShowGuide && (
          <Tooltip label={t('builder.toolbar.guide')}>
            <ActionIcon
              variant="subtle"
              color="gray"
              size="lg"
              onClick={props.onShowGuide}
              visibleFrom="sm"
              className={classes.guideButton}
              aria-label={t('builder.toolbar.showGuide')}
            >
              <IconHelp size={18} />
            </ActionIcon>
          </Tooltip>
        )}
        {/* The main action, apart from the others (phones: TrainBar under the canvas). */}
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
