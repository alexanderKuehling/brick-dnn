import { IconCopy, IconDatabase, IconTrash } from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Button,
  Code,
  Divider,
  Fieldset,
  Group,
  Kbd,
  List,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
  Title,
  Tooltip,
  UnstyledButton,
} from '@mantine/core';
import type { Analysis, LayerSpec, ModelMember, NodeAnalysis } from '@/api/types';
import { LayerComments } from '@/comments/LayerComments';
import { StatusGlyph, StatusLabel } from '@/components/status';
import { LayerLearning } from '@/explain/LayerLearning';
import { currentLocale, i18n, Trans, useTranslation } from '@/i18n';
import { categoryColor } from '@/theme';
import { layerName } from './a11y';
import { useBuilder, type InputFit } from './BuilderContext';
import { Connections } from './Connections';
import { formatOutput, formatShape } from './format';
import { isParamVisible, type LayerFlowNode } from './graph';
import {
  inputSlots,
  isBoosting,
  isClassicalSpec,
  isEnsemble,
  isKernelNode,
  kernelTerms,
  networkFamily,
} from './kinds';
import { ParamField } from './ParamField';
import classes from './Inspector.module.css';
import nodeClasses from './LayerNode.module.css';

const GAUSSIAN_PROCESSES = ['GaussianProcessRegressor', 'GaussianProcessClassifier'];

/**
 * The parameters of a layer: weights; hyperparameters of kernels; nothing yet for SVMs and
 * gradient boosting (their support vectors or trees come from the fit); the models of an
 * ensemble.
 */
function paramsStat(
  spec: LayerSpec,
  info: NodeAnalysis | undefined,
  analysis: Analysis | null
): { label: string; value: string } {
  const count = info?.num_params;
  if (!isClassicalSpec(spec)) {
    return {
      label: i18n.t('builder.inspector.parameters'),
      value: count?.toLocaleString(currentLocale()) ?? '–',
    };
  }
  if (isEnsemble(spec.type)) {
    return {
      label: i18n.t('builder.inspector.models'),
      value: info?.members ? String(info.members.length) : '–',
    };
  }
  if (GAUSSIAN_PROCESSES.includes(spec.type)) {
    // With kernel bricks, their hyperparameters are the ones the fit optimises.
    const total = count === 0 && analysis?.valid ? analysis.total_params : count;
    return {
      label: i18n.t('builder.inspector.fittedHyperparameters'),
      value: total?.toLocaleString(currentLocale()) ?? '–',
    };
  }
  if (count === null) {
    const label = isBoosting(spec.type)
      ? i18n.t('builder.inspector.decisionTrees')
      : i18n.t('builder.inspector.supportVectors');
    return { label, value: i18n.t('builder.inspector.afterFit') };
  }
  if (inputSlots(spec).length > 0) {
    // A kernel sum or product has none of its own; the kernels it combines count theirs.
    return {
      label: i18n.t('builder.inspector.fittedHyperparameters'),
      value: i18n.t('builder.inspector.inItsKernels'),
    };
  }
  return {
    label: i18n.t('builder.inspector.fittedHyperparameters'),
    value: count?.toLocaleString(currentLocale()) ?? '–',
  };
}

/** A kernel as scikit-learn code, one top-level term per line. */
function KernelCode({ code, label }: { code: string; label: string }) {
  return (
    <Code
      block
      aria-label={label}
      style={{
        whiteSpace: 'pre-wrap',
        overflowWrap: 'anywhere',
        fontSize: 'var(--mantine-font-size-xs)',
      }}
    >
      {kernelTerms(code).join('\n')}
    </Code>
  );
}

/**
 * The models of an ensemble in the order of their connections, which is also the order of
 * its weights. A click selects the model on the canvas.
 */
function EnsembleMembers({
  members,
  weights,
  onSelect,
}: {
  members: ModelMember[];
  weights: unknown;
  onSelect: (node: string) => void;
}) {
  const { t } = useTranslation();
  const weighted = Array.isArray(weights) && weights.length === members.length;
  return (
    <Stack gap={4}>
      <Text size="xs" c="dimmed">
        {weighted ? t('builder.inspector.membersWeighted') : t('builder.inspector.members')}
      </Text>
      <ol className={classes.layerList} aria-label={t('builder.inspector.membersLabel')}>
        {members.map((member, index) => (
          <li key={member.node} className={classes.layerItem}>
            <UnstyledButton onClick={() => onSelect(member.node)} className={classes.layerButton}>
              <Text span size="sm" ff="monospace" fw={600}>
                {member.name}
              </Text>{' '}
              <Text span size="sm" c="dimmed">
                {member.label}
                {weighted
                  ? ` · ${t('builder.inspector.weight', { weight: String((weights as unknown[])[index]) })}`
                  : ''}
              </Text>
            </UnstyledButton>
          </li>
        ))}
      </ol>
    </Stack>
  );
}

/** A key figure: a quiet label over its value, without a box of its own. */
function Stat({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div>
      <Text size="xs" c="dimmed">
        {label}
      </Text>
      <Text fw={600} ff="monospace" size="sm">
        {value}
      </Text>
    </div>
  );
}

interface InspectorProps {
  node: LayerFlowNode | null;
  nodes: LayerFlowNode[];
  /** Tips below the model summary instead of the ones for the builder or a shared network. */
  tips?: React.ReactNode[];
}

export function Inspector({ node, nodes, tips }: InspectorProps) {
  return node ? (
    <LayerInspector node={node} nodes={nodes} />
  ) : (
    <ModelSummary nodes={nodes} tips={tips} />
  );
}

function LayerInspector({ node, nodes }: { node: LayerFlowNode; nodes: LayerFlowNode[] }) {
  const { t } = useTranslation();
  const {
    specs,
    analysis,
    errorsByNode,
    warningsByNode,
    readOnly,
    updateNode,
    deleteNode,
    duplicateNode,
    inputFit,
    links,
    focusNode,
  } = useBuilder();
  const spec = specs[node.data.type];
  const info = analysis?.nodes[node.id];
  const errors = errorsByNode[node.id] ?? [];
  const warnings = warningsByNode[node.id] ?? [];

  if (!spec) {
    return (
      <Stack p="md">
        <Alert icon={<StatusGlyph kind="failed" />} color="red">
          {t('builder.inspector.unknownType', { type: node.data.type })}
        </Alert>
      </Stack>
    );
  }

  const color = categoryColor(spec.category);
  const kernel = isKernelNode(spec, info);
  const params = paramsStat(spec, info, analysis);
  const gaussianProcess = GAUSSIAN_PROCESSES.includes(spec.type);
  const kernelCode = info?.kernel ?? null;

  return (
    <Stack p="md" gap="sm">
      <Group justify="space-between" wrap="nowrap">
        <Group gap="xs" wrap="nowrap">
          {/* The layer's "brick" mark, as on the canvas (kernels: a diamond). */}
          <span
            className={nodeClasses.dot}
            data-kernel={kernel || undefined}
            style={{ '--node-color': `var(--mantine-color-${color}-6)` } as React.CSSProperties}
          />
          <Title order={4}>{spec.label}</Title>
        </Group>
        {!readOnly && (
          <Group gap={4}>
            <Tooltip label={t('builder.inspector.duplicate')}>
              <ActionIcon
                variant="subtle"
                color="gray"
                onClick={() => duplicateNode(node.id)}
                aria-label={t('builder.inspector.duplicateLayer')}
              >
                <IconCopy size={16} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t('builder.inspector.deleteTooltip')}>
              <ActionIcon
                variant="subtle"
                color="red"
                onClick={() => deleteNode(node.id)}
                aria-label={t('builder.inspector.deleteLayer')}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Tooltip>
          </Group>
        )}
      </Group>
      <Text size="sm" c="dimmed">
        {spec.description}
      </Text>

      {errors.map((message) => (
        <Alert key={message} color="red" variant="light" icon={<StatusGlyph kind="failed" />}>
          {message}
        </Alert>
      ))}
      {warnings.map((message) => (
        <Alert key={message} color="yellow" variant="light" icon={<StatusGlyph kind="info" />}>
          {message}
        </Alert>
      ))}

      <SimpleGrid cols={2} spacing="md" className={classes.figures}>
        <Stat
          label={
            kernel || info?.task === 'classification'
              ? t('builder.inspector.output')
              : t('builder.inspector.outputShape')
          }
          value={formatOutput(info, kernel)}
        />
        <Stat label={params.label} value={params.value} />
      </SimpleGrid>
      {/* For learners: parameter formula and receptive field (src/explain). */}
      <LayerLearning nodeId={node.id} analysis={analysis} links={links} />
      {kernelCode && (kernel || gaussianProcess) && (
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            {kernel
              ? t('builder.inspector.kernel')
              : info?.num_params
                ? t('builder.inspector.defaultKernel')
                : t('builder.inspector.kernel')}
          </Text>
          <KernelCode code={kernelCode} label={t('builder.inspector.kernelCode')} />
        </Stack>
      )}
      {info?.members && info.members.length > 0 && (
        <EnsembleMembers
          members={info.members}
          weights={node.data.params.weights}
          onSelect={focusNode}
        />
      )}
      {inputFit && inputFit.nodeId === node.id && !readOnly && <DatasetFit fit={inputFit} />}
      {/* Inputs and outputs in words, and connecting without dragging (keyboard). */}
      <Connections node={node} nodes={nodes} />

      {/* View only: the settings are shown, but every field is disabled. */}
      <Fieldset variant="unstyled" disabled={readOnly} p={0} m={0}>
        <Stack gap="sm">
          {spec.params.length > 0 && (
            <Divider label={t('builder.inspector.settings')} labelPosition="left" />
          )}
          {spec.params
            .filter((param) => isParamVisible(param, node.data.params))
            .map((param) => (
              <ParamField
                key={`${node.id}:${param.name}`}
                param={param}
                value={
                  // Missing (not cleared) values show the default the backend will use.
                  node.data.params[param.name] === undefined
                    ? param.auto
                      ? null
                      : param.default
                    : node.data.params[param.name]
                }
                inferred={info?.params?.[param.name]}
                onChange={(value) =>
                  updateNode(node.id, { params: { ...node.data.params, [param.name]: value } })
                }
              />
            ))}
          {spec.params.length === 0 && (
            <Text size="sm" c="dimmed">
              {t('builder.inspector.noSettings')}
            </Text>
          )}

          <Divider label={t('builder.inspector.code')} labelPosition="left" />
          <TextInput
            label={t('builder.inspector.nameInCode')}
            description={t('builder.inspector.nameInCodeHint')}
            placeholder={t('builder.inspector.automatic')}
            value={node.data.name ?? ''}
            onChange={(event) =>
              updateNode(node.id, { name: event.currentTarget.value || undefined })
            }
          />
        </Stack>
      </Fieldset>
      {/* Saved networks: comments on this layer (viewers may comment too). */}
      <LayerComments key={node.id} nodeId={node.id} />
    </Stack>
  );
}

/** The Input layer and the dataset chosen in the training panel. */
function DatasetFit({ fit }: { fit: InputFit }) {
  const { t } = useTranslation();
  if (fit.matches) {
    return (
      <StatusLabel kind="done" style={{ alignSelf: 'flex-start' }}>
        {t('builder.inspector.matches', { name: fit.datasetName })}
      </StatusLabel>
    );
  }
  return (
    <Paper bg="var(--bd-sunk)" p="xs" radius="md">
      <Group justify="space-between" gap="xs">
        <Text size="xs" c="dimmed" style={{ flex: '1 1 140px' }}>
          {t('builder.inspector.trainingData', { name: fit.datasetName })}: {fit.summary}
        </Text>
        {fit.apply && (
          <Button
            size="compact-xs"
            variant="default"
            leftSection={<IconDatabase size={12} />}
            onClick={fit.apply}
          >
            {t('builder.inspector.setFromDataset')}
          </Button>
        )}
      </Group>
    </Paper>
  );
}

function ModelSummary({ nodes, tips }: { nodes: LayerFlowNode[]; tips?: React.ReactNode[] }) {
  const { t } = useTranslation();
  const { analysis, specs, readOnly, focusNode } = useBuilder();
  const family = networkFamily(analysis);
  const classical = family !== 'neural' ? (analysis?.classical ?? null) : null;
  const hybrid = family === 'hybrid' ? (analysis?.hybrid ?? null) : null;
  const labelOf = (id: string | null) => {
    const node = nodes.find((n) => n.id === id);
    if (!node) {
      return t('builder.inspector.graph');
    }
    return node.data.name || specs[node.data.type]?.label || node.data.type;
  };

  return (
    <Stack p="md" gap="sm">
      <Title order={4}>{t('builder.inspector.model')}</Title>
      {nodes.length === 0 && (
        <Text size="sm" c="dimmed">
          <Trans i18nKey="builder.inspector.emptyCanvas" components={{ b: <b /> }} />
        </Text>
      )}

      {analysis && nodes.length > 0 && (
        <>
          {analysis.valid ? (
            <Alert
              color="green"
              variant="light"
              icon={<StatusGlyph kind="done" />}
              title={t('builder.inspector.validLead')}
            >
              {t('builder.inspector.valid')}
            </Alert>
          ) : (
            <Alert
              color="red"
              variant="light"
              icon={<StatusGlyph kind="failed" />}
              title={t('builder.inspector.problemsLead')}
            >
              {t('builder.inspector.problems', { count: analysis.errors.length })}
            </Alert>
          )}

          {analysis.valid && (
            <SimpleGrid cols={1} spacing="sm" className={classes.figures}>
              {hybrid && (
                <Stat
                  label={t('builder.inspector.neuralLayers')}
                  value={t('builder.inspector.hybridFeatures', {
                    features: hybrid.features ?? '–',
                    from: labelOf(hybrid.boundary),
                    params: hybrid.neural_params?.toLocaleString(currentLocale()) ?? '–',
                  })}
                />
              )}
              {classical ? (
                <>
                  <Stat
                    label={t('builder.inspector.classicalModel')}
                    value={specs[classical.type]?.label ?? classical.estimator}
                  />
                  {classical.members ? (
                    <Stat
                      label={t('builder.inspector.modelCount', { count: classical.members.length })}
                      value={classical.members.map((member) => member.name).join(', ')}
                    />
                  ) : (
                    <Stat
                      label={
                        analysis.total_params === null
                          ? t('builder.inspector.parameters')
                          : t('builder.inspector.optimisedHyperparameters')
                      }
                      value={
                        analysis.total_params === null
                          ? isBoosting(classical.type)
                            ? t('builder.inspector.treesAfterFit')
                            : t('builder.inspector.vectorsAfterFit')
                          : analysis.total_params.toLocaleString(currentLocale())
                      }
                    />
                  )}
                </>
              ) : (
                <Stat
                  label={t('builder.inspector.trainableParameters')}
                  value={analysis.total_params?.toLocaleString(currentLocale()) ?? '–'}
                />
              )}
              {analysis.inputs.map((id) => (
                <Stat
                  key={`in-${id}`}
                  label={`${t('builder.inspector.input')} · ${labelOf(id)}`}
                  value={`batch × ${formatShape(analysis.nodes[id]?.output_shape)}`}
                />
              ))}
              {analysis.outputs.map((id) => (
                <Stat
                  key={`out-${id}`}
                  label={`${t('builder.inspector.output')} · ${labelOf(id)}`}
                  value={
                    formatOutput(analysis.nodes[id]) === t('builder.format.classesFromData')
                      ? t('builder.inspector.oneClassPerSample')
                      : `batch × ${formatShape(analysis.nodes[id]?.output_shape)}`
                  }
                />
              ))}
              {classical?.kernel && (
                <Stack gap={4}>
                  <Text size="xs" c="dimmed">
                    {t('builder.inspector.kernelStart')}
                  </Text>
                  <KernelCode
                    code={classical.kernel}
                    label={t('builder.inspector.kernelOfModel')}
                  />
                </Stack>
              )}
            </SimpleGrid>
          )}

          {analysis.errors.length > 0 && (
            <Stack gap={6}>
              {analysis.errors.map((issue, index) => (
                <UnstyledButton
                  key={index}
                  onClick={() => issue.node && focusNode(issue.node)}
                  disabled={!issue.node}
                >
                  <Text size="sm">
                    <Text span fw={600} c="red">
                      {labelOf(issue.node)}:
                    </Text>{' '}
                    {issue.message}
                  </Text>
                </UnstyledButton>
              ))}
            </Stack>
          )}

          {analysis.warnings.map((issue, index) => (
            <Alert key={index} color="yellow" variant="light" icon={<StatusGlyph kind="info" />}>
              {issue.message}
            </Alert>
          ))}
        </>
      )}

      {nodes.length > 0 && <LayerList nodes={nodes} />}

      <Divider label={t('builder.inspector.tips')} labelPosition="left" mt="sm" />
      {tips ? (
        <List size="sm" spacing={4} c="dimmed">
          {tips.map((tip, index) => (
            <List.Item key={index}>{tip}</List.Item>
          ))}
        </List>
      ) : readOnly ? (
        <List size="sm" spacing={4} c="dimmed">
          <List.Item>{t('builder.inspector.tipViewOnly')}</List.Item>
          <List.Item>{t('builder.inspector.tipClickView')}</List.Item>
          <List.Item>
            <Trans i18nKey="builder.inspector.tipDuplicate" components={{ b: <b /> }} />
          </List.Item>
        </List>
      ) : (
        <List size="sm" spacing={4} c="dimmed">
          <List.Item>{t('builder.inspector.tipClickEdit')}</List.Item>
          <List.Item>{t('builder.inspector.tipConnect')}</List.Item>
          <List.Item>
            <Trans i18nKey="builder.inspector.tipAuto" components={{ i: <i /> }} />
          </List.Item>
          {classical ? (
            <>
              <List.Item>
                <Trans i18nKey="builder.inspector.tipClassical" components={{ b: <b /> }} />
              </List.Item>
              <List.Item>{t('builder.inspector.tipKernelValues')}</List.Item>
              <List.Item>{t('builder.inspector.tipEnsemble')}</List.Item>
            </>
          ) : (
            <List.Item>
              <Trans i18nKey="builder.inspector.tipMerge" components={{ b: <b /> }} />
            </List.Item>
          )}
          <List.Item>
            <Trans i18nKey="builder.inspector.tipKeys" components={{ k: <Kbd /> }} />
          </List.Item>
        </List>
      )}
    </Stack>
  );
}

/**
 * The layers of the network as a list, each with where its inputs come from: the canvas in
 * words for screen readers, and a way to reach any layer from the keyboard (a click selects
 * it and moves the focus to it on the canvas).
 */
function LayerList({ nodes }: { nodes: LayerFlowNode[] }) {
  const { t } = useTranslation();
  const { specs, links = [], errorsByNode, focusNode } = useBuilder();
  const byId = new Map(nodes.map((node) => [node.id, node]));
  return (
    <Stack gap={4}>
      <Divider label={t('a11y.layers.title')} labelPosition="left" mt="sm" />
      {/* The numbers are drawn by the list's counter next to the first line of each entry,
          also when a long name wraps (a list marker sits by the button's last line). */}
      <ol className={classes.layerList} aria-label={t('a11y.layers.label')}>
        {nodes.map((node) => {
          const sources = links
            .filter((link) => link.target === node.id)
            .map((link) => layerName(byId.get(link.source), specs));
          const type = specs[node.data.type]?.label ?? node.data.type;
          return (
            <li key={node.id} className={classes.layerItem}>
              <UnstyledButton onClick={() => focusNode(node.id)} className={classes.layerButton}>
                <Text span size="sm" fw={600} c={errorsByNode[node.id]?.length ? 'red' : undefined}>
                  {layerName(node, specs)}
                </Text>
                {node.data.name && (
                  <Text span size="sm" c="dimmed">
                    {` (${type})`}
                  </Text>
                )}
                <Text span size="sm" c="dimmed">
                  {` · ${
                    sources.length > 0
                      ? t('a11y.layers.inputsFrom', { names: sources.join(', ') })
                      : t('a11y.layers.noInputs')
                  }`}
                </Text>
              </UnstyledButton>
            </li>
          );
        })}
      </ol>
    </Stack>
  );
}
