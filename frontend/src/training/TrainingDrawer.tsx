import { useState } from 'react';
import { IconArrowsMaximize, IconArrowsMinimize, IconEye, IconHistory } from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Button,
  Center,
  Code,
  Drawer,
  Group,
  Loader,
  Stack,
  Tabs,
  Text,
  Tooltip,
  useMantineTheme,
} from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import type { Analysis, GraphDocument } from '@/api';
import { StatusGlyph } from '@/components/status';
import { RegisterList } from '@/components/theme/RegisterList';
import { useReturnFocusOnClose } from '@/components/useReturnFocus';
import { i18n, Trans, useTranslation } from '@/i18n';
import { useOpenedAfterMount } from '@/motion';
import { canTrain, otherStarter, trainingProject, type RunFilter } from './access';
import { canStartTraining, trainingFamily, unavailableReason, type Family } from './classical';
import { HistoryView } from './HistoryView';
import { RunView } from './RunView';
import { SetupView } from './SetupView';
import type { DatasetFitController } from './useDatasetFit';
import type { TrainingController } from './useTraining';
import layout from './RunLayout.module.css';
import wizard from './Wizard.module.css';

/** Set while the panel is shown at the full width of the window (per browser). */
export const WIDE_PANEL_KEY = 'brickdnn:training-panel-wide';

function readWide(): boolean {
  try {
    return localStorage.getItem(WIDE_PANEL_KEY) === '1';
  } catch {
    return false;
  }
}

function writeWide(wide: boolean): void {
  try {
    if (wide) {
      localStorage.setItem(WIDE_PANEL_KEY, '1');
    } else {
      localStorage.removeItem(WIDE_PANEL_KEY);
    }
  } catch {
    // Storage unavailable: the choice holds until the page is reloaded.
  }
}

export interface TrainingDrawerProps {
  training: TrainingController;
  loggedIn: boolean;
  doc: GraphDocument;
  networkName: string;
  analysis: Analysis | null;
  onLogin: () => void;
  /** To the sign-up page; without it the gate only offers the login. */
  onRegister?: () => void;
  onShowProblems: () => void;
  onLoadNetwork: (graph: GraphDocument, name: string) => void;
  /** The builder's check against the chosen dataset and the "Adapt network" action. */
  fit?: DatasetFitController | null;
  /** Opens a run's results page (`/runs/:id`): "View results" next to a shown run. */
  onOpenResults?: (id: string) => void;
}

export default function TrainingDrawer(props: TrainingDrawerProps) {
  const { t } = useTranslation();
  const { training } = props;
  const theme = useMantineTheme();
  const phone = useMediaQuery(`(max-width: ${theme.breakpoints.sm})`);
  // Kept while the drawer is closed (its content is not).
  const [filter, setFilter] = useState<RunFilter>('network');
  const trainable = canTrain(training.scope);
  // On phones the panel always fills the screen.
  const [wide, setWide] = useState(readWide);
  // The focus goes back to the Train button when the panel closes.
  useReturnFocusOnClose(training.opened);
  const toggleWide = () => {
    setWide(!wide);
    writeWide(!wide);
  };
  const shownRun = training.view === 'run' && props.loggedIn ? training.detail : null;
  // The panel is loaded when it is first opened: it comes in then too.
  const opened = useOpenedAfterMount(training.opened);

  return (
    <Drawer.Root
      opened={opened}
      onClose={training.close}
      position="right"
      size={phone || wide ? '100%' : 560}
    >
      <Drawer.Overlay />
      <Drawer.Content>
        <Drawer.Header>
          {/* A run that is shown is named, so that it is clear which network it belongs to. */}
          <Drawer.Title style={{ minWidth: 0 }}>
            {trainable && !shownRun ? (
              // The setup (concept 5.6): "Training" over the name of the network.
              <span className={wizard.title}>
                <span className={wizard.overline}>{t('training.wizard.overline')}</span>{' '}
                <span className={wizard.titleName}>
                  {props.networkName.trim() || t('builder.untitled')}
                </span>
              </span>
            ) : (
              <Group gap="xs" wrap="nowrap">
                <IconHistory size={18} style={{ flexShrink: 0 }} />
                <Text fw={600} truncate>
                  {shownRun
                    ? t('training.drawer.titleRun', { name: shownRun.name })
                    : t('training.drawer.titleRuns')}
                </Text>
              </Group>
            )}
          </Drawer.Title>
          <Group gap={4} wrap="nowrap">
            {!phone && (
              <Tooltip
                label={wide ? t('training.drawer.sidePanel') : t('training.drawer.fullWidth')}
                position="bottom"
              >
                <ActionIcon
                  variant="subtle"
                  color="gray"
                  size="lg"
                  aria-label={t('training.drawer.fullWidth')}
                  aria-pressed={wide}
                  onClick={toggleWide}
                >
                  {wide ? <IconArrowsMinimize size={18} /> : <IconArrowsMaximize size={18} />}
                </ActionIcon>
              </Tooltip>
            )}
            {/* As before, the dialog's first focus goes to closing it. */}
            <Drawer.CloseButton data-autofocus aria-label={t('common.close')} />
          </Group>
        </Drawer.Header>
        <Drawer.Body className={`${layout.panel} ${wizard.drawerBody}`}>
          <DrawerContent {...props} filter={filter} onFilterChange={setFilter} />
        </Drawer.Body>
      </Drawer.Content>
    </Drawer.Root>
  );
}

function DrawerContent({
  training,
  loggedIn,
  doc,
  networkName,
  analysis,
  onLogin,
  onRegister,
  onShowProblems,
  onLoadNetwork,
  onOpenResults,
  fit = null,
  filter,
  onFilterChange,
}: TrainingDrawerProps & { filter: RunFilter; onFilterChange: (filter: RunFilter) => void }) {
  const { t } = useTranslation();
  const { status, statusError, scope } = training;
  // Viewers of the network see its runs, but cannot start trainings in it.
  const trainable = canTrain(scope);
  // Neural networks need PyTorch on the server, classical models scikit-learn.
  const family = trainingFamily(analysis);

  if (!status) {
    return statusError ? (
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={t('training.drawer.unavailable')}
      >
        <Text size="sm">{statusError}</Text>
        <Button size="compact-sm" variant="default" mt="xs" onClick={training.reloadStatus}>
          {t('common.retry')}
        </Button>
      </Alert>
    ) : (
      <Center h={200}>
        <Loader />
      </Center>
    );
  }
  if (!status.enabled) {
    return <Unavailable reason={status.reason} disabled onRetry={training.reloadStatus} />;
  }
  if (!loggedIn) {
    // The guest demo (docs/design/wireframe.md 1.5): the setup with the sample datasets and
    // "Sign in to train" as its action; the network stays on the canvas meanwhile.
    return canStartTraining(status, family) ? (
      <SetupView
        status={status}
        doc={doc}
        networkName={networkName}
        analysis={analysis}
        activeRun={null}
        data={training.data}
        onStarted={training.applyRun}
        onOpenRun={training.openRun}
        onShowProblems={onShowProblems}
        onRefresh={training.reloadStatus}
        guest={{ onLogin, onRegister }}
      />
    ) : (
      <Stack gap="md">
        <Unavailable
          reason={unavailableReason(status, family)}
          disabled={false}
          family={family}
          sklearnMissing={!status.classical?.available}
          torchMissing={!status.available}
          onRetry={training.reloadStatus}
        />
        <Group gap="sm">
          <Button onClick={onLogin}>{t('auth.logIn')}</Button>
        </Group>
      </Stack>
    );
  }

  const tab = training.view === 'setup' && trainable ? 'setup' : 'runs';
  return (
    <Tabs
      className={wizard.tabs}
      value={tab}
      onChange={(value) => (value === 'setup' ? training.showSetup() : training.showHistory())}
      keepMounted={false}
    >
      <RegisterList mb="md">
        {trainable && <Tabs.Tab value="setup">{t('training.drawer.newTraining')}</Tabs.Tab>}
        <Tabs.Tab
          value="runs"
          // A training runs: the turning ring after the name, like a count.
          rightSection={training.activeRun ? <StatusGlyph kind="running" size={11} /> : undefined}
        >
          {t('training.drawer.runs')}
        </Tabs.Tab>
      </RegisterList>

      <Tabs.Panel value="setup" className={wizard.tabPanel}>
        {/* Without PyTorch (scikit-learn for classical models) no new training can start,
            but past runs stay usable. */}
        {canStartTraining(status, family) ? (
          <SetupView
            status={status}
            doc={doc}
            networkName={networkName}
            project={trainingProject(scope)}
            analysis={analysis}
            activeRun={training.activeRun}
            activeRunBy={training.activeRun && otherStarter(training.activeRun, scope)}
            data={training.data}
            onStarted={training.applyRun}
            onOpenRun={training.openRun}
            onShowProblems={onShowProblems}
            fit={fit}
            onRefresh={() => {
              training.reloadStatus();
              training.refreshRuns();
            }}
          />
        ) : (
          <Unavailable
            reason={unavailableReason(status, family)}
            disabled={false}
            family={family}
            sklearnMissing={!status.classical?.available}
            torchMissing={!status.available}
            onRetry={training.reloadStatus}
          />
        )}
      </Tabs.Panel>

      <Tabs.Panel value="runs">
        {!trainable && (
          <Group gap={6} wrap="nowrap" align="flex-start" mb="sm">
            <IconEye
              size={16}
              color="var(--mantine-color-dimmed)"
              style={{ flexShrink: 0, marginTop: 2 }}
              aria-hidden
            />
            <Text size="xs" c="dimmed">
              {t('training.drawer.viewerNote')}
            </Text>
          </Group>
        )}
        {training.view === 'run' && training.selectedRunId ? (
          <SelectedRun
            training={training}
            doc={doc}
            onLoadNetwork={onLoadNetwork}
            onOpenResults={onOpenResults}
          />
        ) : (
          <HistoryView
            runs={training.runs}
            error={training.runsError}
            onRetry={training.refreshRuns}
            onOpen={training.openRun}
            onDeleted={training.forgetRun}
            onNewTraining={training.showSetup}
            scope={scope}
            filter={filter}
            onFilterChange={onFilterChange}
            onCombined={trainable ? training.applyRun : undefined}
            combineProject={trainingProject(scope)?.id ?? null}
          />
        )}
      </Tabs.Panel>
    </Tabs>
  );
}

function SelectedRun({
  training,
  doc,
  onLoadNetwork,
  onOpenResults,
}: Pick<TrainingDrawerProps, 'training' | 'doc' | 'onLoadNetwork' | 'onOpenResults'>) {
  const { t } = useTranslation();
  const { detail, detailError } = training;
  if (!detail) {
    return detailError ? (
      <Alert
        color="red"
        icon={<StatusGlyph kind="failed" />}
        title={t('training.drawer.cannotLoad')}
      >
        <Text size="sm">{detailError}</Text>
        <Group gap="xs" mt="xs">
          <Button size="compact-sm" variant="default" onClick={training.retryDetail}>
            {t('common.retry')}
          </Button>
          <Button size="compact-sm" variant="subtle" color="gray" onClick={training.showHistory}>
            {t('training.drawer.allRuns')}
          </Button>
        </Group>
      </Alert>
    ) : (
      <Center h={200}>
        <Loader />
      </Center>
    );
  }
  return (
    <Stack gap="xs">
      {detailError && (
        <Alert color="yellow" icon={<StatusGlyph kind="warning" />}>
          {t('training.drawer.lostConnection', { error: detailError })}
        </Alert>
      )}
      <RunView
        run={detail}
        doc={doc}
        scope={training.scope}
        onBack={training.showHistory}
        onNewTraining={training.showSetup}
        onUpdate={training.applyRun}
        onDeleted={training.forgetRun}
        onLoadNetwork={onLoadNetwork}
        onOpenRun={training.openRun}
        onOpenResults={onOpenResults}
        hub={training.status?.huggingface}
      />
    </Stack>
  );
}

function Unavailable({
  reason,
  disabled,
  family = 'neural',
  sklearnMissing = false,
  torchMissing = true,
  onRetry,
}: {
  reason: string | null;
  disabled: boolean;
  family?: Family;
  /** scikit-learn is not installed (classical models and hybrid networks need it). */
  sklearnMissing?: boolean;
  /** PyTorch is not installed (or cannot be loaded). */
  torchMissing?: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  // A hybrid network needs both: PyTorch for its neural layers, scikit-learn for its model.
  const hybridWithoutSklearn = family === 'hybrid' && sklearnMissing && !torchMissing;
  if ((family === 'classical' || hybridWithoutSklearn) && !disabled) {
    return (
      <Stack gap="md">
        <Alert
          color="yellow"
          icon={<StatusGlyph kind="warning" />}
          title={t('training.drawer.unavailable')}
        >
          {reason ?? t('training.drawer.noSklearn')}
        </Alert>
        <Stack gap="xs">
          {hybridWithoutSklearn ? (
            <Text size="sm">
              <Trans i18nKey="training.drawer.hybridNoSklearn" components={{ code: <Code /> }} />
            </Text>
          ) : (
            <Text size="sm">
              <Trans i18nKey="training.drawer.classicalNoSklearn" components={{ code: <Code /> }} />
            </Text>
          )}
          <Code block>{i18n.t('ui.training.TrainingDrawer.pipInstallRRequirementsTxt')}</Code>
          <Text size="sm" c="dimmed">
            {t('training.drawer.dockerSklearn')}
          </Text>
          <Button variant="default" onClick={onRetry} style={{ alignSelf: 'flex-start' }}>
            {t('training.drawer.checkAgain')}
          </Button>
        </Stack>
      </Stack>
    );
  }
  return (
    <Stack gap="md">
      <Alert
        color={disabled ? 'gray' : 'yellow'}
        icon={<StatusGlyph kind={disabled ? 'info' : 'warning'} />}
        title={t('training.drawer.unavailable')}
      >
        {reason ?? (disabled ? t('training.drawer.disabled') : t('training.drawer.noTorch'))}
      </Alert>
      {!disabled && (
        <Stack gap="xs">
          <Text size="sm">{t('training.drawer.needsTorch')}</Text>
          <Text size="sm" fw={600}>
            {t('training.drawer.local')}
          </Text>
          <Text size="sm" c="dimmed">
            <Trans i18nKey="training.drawer.inBackend" components={{ code: <Code /> }} />
          </Text>
          <Code block>{i18n.t('ui.training.TrainingDrawer.pipInstallTorchTorchvision')}</Code>
          <Text size="sm" fw={600}>
            {i18n.t('ui.training.TrainingDrawer.docker')}
          </Text>
          <Code block>{i18n.t('ui.training.TrainingDrawer.brickdnnInstallTorchTrueDocker')}</Code>
          {family === 'hybrid' && sklearnMissing && (
            <Text size="sm">
              <Trans i18nKey="training.drawer.hybridAlso" components={{ code: <Code /> }} />
            </Text>
          )}
          <Text size="sm" c="dimmed">
            {t('training.drawer.restart')}
          </Text>
          <Button variant="default" onClick={onRetry} style={{ alignSelf: 'flex-start' }}>
            {t('training.drawer.checkAgain')}
          </Button>
        </Stack>
      )}
    </Stack>
  );
}
