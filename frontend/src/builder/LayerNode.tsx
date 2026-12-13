import { memo } from 'react';
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react';
import { Handle, Position, useConnection, useNodeConnections, type NodeProps } from '@xyflow/react';
import { Text, Tooltip } from '@mantine/core';
import { CommentMarker } from '@/comments/CommentMarker';
import { i18n, lowerCase, useTranslation } from '@/i18n';
import { useRemoteSelection } from '@/live/presence';
import { categoryColor } from '@/theme';
import { useBuilder } from './BuilderContext';
import { formatCount, formatOutput, hyperparameters, summarize } from './format';
import type { LayerFlowNode } from './graph';
import { inputSlots, isClassicalSpec, isKernelNode, outputKind, slotHandle } from './kinds';
import classes from './LayerNode.module.css';

/** Vertical position (percent) of the input handle `index` of `count`. */
function handleTop(index: number, count: number): string {
  return `${Math.round(36 + (index * 40) / Math.max(1, count - 1))}%`;
}

/** What the footer says about the parameters: a count, hyperparameters, or nothing. */
function paramsText(count: number | null | undefined, classical: boolean): string | null {
  if (!count) {
    return null;
  }
  return classical
    ? hyperparameters(count)
    : i18n.t('builder.format.params', { value: formatCount(count) });
}

interface LayerNodeViewProps extends NodeProps<LayerFlowNode> {
  /**
   * The phone layout (phoneLayout.ts): inputs on top and the output below, the shape on the
   * right of the name and the parameters on the right of the summary (design concept 6.6).
   */
  vertical?: boolean;
}

function LayerNodeView({ id, data, selected, vertical = false }: LayerNodeViewProps) {
  const { t } = useTranslation();
  const { specs, analysis, errorsByNode, warningsByNode, presence } = useBuilder();
  const spec = specs[data.type];
  const info = analysis?.nodes[id];
  const errors = errorsByNode[id] ?? [];
  const warnings = warningsByNode[id] ?? [];
  const color = categoryColor(spec?.category);
  const params = info?.params ?? data.params;
  const slots = inputSlots(spec);
  const kernel = isKernelNode(spec, info);
  const classical = isClassicalSpec(spec);
  // Gaussian processes: is a kernel connected, or do they use their default kernel?
  const kernelConnections = useNodeConnections({ handleType: 'target', handleId: 'kernel' });
  const output = formatOutput(info, kernel);
  const outputTitle = kernel
    ? t('builder.node.kernelOutput')
    : output === t('builder.format.classesFromData')
      ? t('builder.node.classesOutput')
      : t('builder.node.shapeOutput');
  // A connection is being drawn: the phone layout shows the ports then (and when selected).
  const connecting = useConnection((connection) => connection.inProgress);
  // Live editing: others who have this layer selected (outline and name tag in their colour).
  const remote = useRemoteSelection(presence ?? null, id);

  const style = {
    '--node-color': `var(--mantine-color-${color}-6)`,
    ...(remote.length > 0 ? { '--remote-color': `var(--mantine-color-${remote[0].color}-6)` } : {}),
  } as React.CSSProperties;

  const shape = (
    <span className={classes.shape} title={outputTitle} data-kind={kernel ? 'kernel' : undefined}>
      {output}
    </span>
  );
  const summary = (
    <div className={classes.summary}>
      {spec
        ? summarize(data.type, params, {
            info,
            kernelConnected: kernelConnections.length > 0,
          }) || ' '
        : t('builder.node.unknown', { type: data.type })}
    </div>
  );
  const paramsLabel = paramsText(info?.num_params, classical);
  const paramsLine = paramsLabel && <span className={classes.params}>{paramsLabel}</span>;

  return (
    <div
      className={classes.node}
      style={style}
      data-selected={selected || undefined}
      data-error={errors.length > 0 || undefined}
      data-remote={remote.length > 0 || undefined}
      data-vertical={vertical || undefined}
      data-connecting={connecting || undefined}
      data-testid={`layer-${data.type}`}
    >
      {remote.length > 0 && (
        <span className={classes.remoteTag} title={remote.map((p) => p.username).join(', ')}>
          {remote[0].username}
          {remote.length > 1 && ` +${remote.length - 1}`}
        </span>
      )}
      {slots.map((slot, index) => (
        <Handle
          key={slot.name}
          type="target"
          position={vertical ? Position.Top : Position.Left}
          id={slotHandle(slots, slot)}
          className={classes.handle}
          data-kind={slot.kind}
          style={
            slots.length > 1
              ? { [vertical ? 'left' : 'top']: handleTop(index, slots.length) }
              : undefined
          }
          title={slots.length > 1 ? `${slot.label} (${slot.kind})` : undefined}
        >
          {slots.length > 1 && <span className={classes.slotLabel}>{lowerCase(slot.label)}</span>}
        </Handle>
      ))}
      <div className={classes.header}>
        <span className={classes.dot} data-kernel={kernel || undefined} />
        <span className={classes.title}>{data.name || spec?.label || data.type}</span>
        {data.name && <span className={classes.type}>{spec?.label ?? data.type}</span>}
        {errors.length > 0 && (
          <Tooltip label={errors.join(' ')} multiline w={280} withArrow>
            <IconAlertTriangle
              size={16}
              color="var(--mantine-color-red-text)"
              aria-label={t('common.error')}
            />
          </Tooltip>
        )}
        {errors.length === 0 && warnings.length > 0 && (
          <Tooltip label={warnings.join(' ')} multiline w={280} withArrow>
            <IconInfoCircle
              size={16}
              color="var(--mantine-color-yellow-text)"
              aria-label={t('builder.node.warning')}
            />
          </Tooltip>
        )}
        <CommentMarker nodeId={id} />
        {vertical && shape}
      </div>
      <div className={classes.body}>
        {vertical ? (
          <div className={classes.summaryRow}>
            {summary}
            {paramsLine}
          </div>
        ) : (
          summary
        )}
        {errors[0] && (
          <Text size="xs" c="red" lineClamp={3} className={classes.error}>
            {errors[0]}
          </Text>
        )}
        {!vertical && (
          <div className={classes.footer}>
            {shape}
            {paramsLine}
          </div>
        )}
      </div>
      <Handle
        type="source"
        position={vertical ? Position.Bottom : Position.Right}
        className={classes.handle}
        data-kind={kernel ? 'kernel' : (info?.output_kind ?? outputKind(spec))}
      />
    </div>
  );
}

export const LayerNode = memo(LayerNodeView);

/** A layer in the phone layout, as wide as the screen (phoneLayout.ts). */
function VerticalLayerNodeView(props: NodeProps<LayerFlowNode>) {
  return <LayerNodeView {...props} vertical />;
}

export const VerticalLayerNode = memo(VerticalLayerNodeView);
