import { useState } from 'react';
import { Badge, Group, Paper, SegmentedControl, Select, Stack, Table, Text } from '@mantine/core';
import { StatusLabel } from '@/components/status';
import { i18n, Trans, useTranslation } from '@/i18n';
import { formatInteger, formatNumber } from '@/i18n/format';
import { formatPercent } from '@/training/format';
import { formatSigned, formatValue, heatColor, percent } from './format';
import { METHOD_TEXT } from './texts';
import type { BoundaryAnswer, PermutationAnswer, TabularAnswer } from './types';
import classes from './Explain.module.css';

const POSITIVE = 'var(--mantine-color-red-6)';
const NEGATIVE = 'var(--mantine-color-blue-6)';

/** A bar from the zero line in the middle, red to the right, blue to the left. */
function SignedBar({
  value,
  scale,
  label,
}: {
  value: number | null;
  scale: number;
  label: string;
}) {
  const share = value === null || scale <= 0 ? 0 : Math.min(1, Math.abs(value) / scale) * 50;
  return (
    <div className={classes.barTrack} role="img" aria-label={label}>
      <div className={classes.zero} style={{ left: '50%' }} />
      <div
        className={classes.bar}
        style={{
          left: (value ?? 0) >= 0 ? '50%' : `${50 - share}%`,
          width: `${share}%`,
          background: (value ?? 0) >= 0 ? POSITIVE : NEGATIVE,
        }}
      />
    </div>
  );
}

interface TabularExplanationProps {
  answer: TabularAnswer;
  classNames: string[] | null;
  onTarget: (index: number | undefined) => void;
}

/** Shapley values (and integrated gradients) of one row as bars around zero. */
export function TabularExplanation({ answer, classNames, onTarget }: TabularExplanationProps) {
  useTranslation();
  const hasIg = answer.features.some((f) => f.integrated_gradients !== undefined);
  const [method, setMethod] = useState<'shapley' | 'integrated_gradients'>('shapley');
  const shown = hasIg ? method : 'shapley';
  const values = answer.features.map(
    (f) => (shown === 'shapley' ? f.shapley : f.integrated_gradients) ?? 0
  );
  const scale = Math.max(1e-12, ...values.map((v) => Math.abs(v)));
  const prediction = answer.prediction;
  return (
    <Stack gap="sm">
      <Group gap="xs" wrap="wrap">
        <Text size="sm">
          {i18n.t('ui.explain.TabularViews.model')}{' '}
          <b>
            {prediction.class !== undefined
              ? `${prediction.class} (${percent(prediction.probability)})`
              : formatValue(prediction.value, 4)}
          </b>
          {prediction.std !== undefined && prediction.std !== null && (
            <>
              {' '}
              {i18n.t('ui.explain.TabularViews.stdOfTheGaussianProcess', {
                std: formatValue(prediction.std),
              })}
            </>
          )}
        </Text>
        {answer.sample.label !== undefined && (
          <StatusLabel kind={answer.sample.label === prediction.class ? 'done' : 'failed'}>
            {i18n.t('ui.explain.TabularViews.trueClass', { label: answer.sample.label })}
          </StatusLabel>
        )}
        {answer.sample.value !== undefined && (
          <Badge>
            {i18n.t('ui.explain.TabularViews.trueValue', {
              value: formatValue(answer.sample.value, 4),
            })}
          </Badge>
        )}
      </Group>
      <Group gap="md" align="flex-end" wrap="wrap">
        {classNames && answer.target && (
          <Select
            label={i18n.t('ui.explain.TabularViews.explainTheProbabilityOf')}
            size="xs"
            w={200}
            value={String(answer.target.index)}
            data={classNames.map((name, index) => ({
              value: String(index),
              label:
                index === prediction.index
                  ? i18n.t('ui.explain.TabularViews.predicted', { name })
                  : name,
            }))}
            onChange={(value) =>
              onTarget(
                value === null || Number(value) === prediction.index ? undefined : Number(value)
              )
            }
            allowDeselect={false}
          />
        )}
        {hasIg && (
          <SegmentedControl
            size="xs"
            value={method}
            onChange={(value) => setMethod(value as typeof method)}
            data={[
              { value: 'shapley', label: i18n.t('ui.explain.TabularViews.shapleyValues') },
              {
                value: 'integrated_gradients',
                label: i18n.t('ui.explain.TabularViews.integratedGradients'),
              },
            ]}
          />
        )}
      </Group>
      <Text size="sm">
        <Trans
          i18nKey="ui.explain.TabularViews.forAnAverageRowThe"
          values={{
            value: answer.explains.charAt(0).toUpperCase() + answer.explains.slice(1),
            base_value: formatValue(answer.base_value, 4),
            value2: formatValue(answer.value, 4),
          }}
          components={[<b />, <b />]}
        />
      </Text>
      <Table fz="xs" verticalSpacing={4} withRowBorders={false}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>{i18n.t('ui.explain.TabularViews.feature')}</Table.Th>
            <Table.Th>{i18n.t('ui.explain.TabularViews.value')}</Table.Th>
            <Table.Th w="45%">
              <Group justify="space-between" gap={4} wrap="nowrap">
                <Text size="xs" c="blue">
                  {i18n.t('ui.explain.TabularViews.lowersIt')}
                </Text>
                <Text size="xs" c="red">
                  {i18n.t('ui.explain.TabularViews.raisesIt')}
                </Text>
              </Group>
            </Table.Th>
            <Table.Th ta="right">{i18n.t('ui.explain.TabularViews.effect')}</Table.Th>
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {answer.features.map((feature, i) => (
            <Table.Tr key={feature.name}>
              <Table.Td>{feature.name}</Table.Td>
              <Table.Td>{formatValue(feature.value, 4)}</Table.Td>
              <Table.Td>
                <SignedBar
                  value={values[i]}
                  scale={scale}
                  label={`${feature.name}: ${formatSigned(values[i])}`}
                />
              </Table.Td>
              <Table.Td ta="right" ff="monospace">
                {formatSigned(values[i])}
              </Table.Td>
            </Table.Tr>
          ))}
        </Table.Tbody>
      </Table>
      <Text size="xs" c="dimmed">
        {shown === 'shapley' ? METHOD_TEXT.shapley : METHOD_TEXT.integrated}
        {shown === 'shapley' &&
          (answer.exact
            ? i18n.t('ui.explain.TabularViews.computedExactlyAllCombinationsOf')
            : i18n.t('ui.explain.TabularViews.estimatedFromRandomOrdersOf', {
                orders: answer.orders,
              }))}
      </Text>
    </Stack>
  );
}

/**
 * Mean drop of the score per feature, with one standard deviation as whiskers. `limit` shows
 * only the most important features; `compact` leaves out the texts around the bars (for the
 * preview in the run view, which says itself what they mean).
 */
export function PermutationView({
  answer,
  limit,
  compact = false,
}: {
  answer: PermutationAnswer;
  limit?: number;
  compact?: boolean;
}) {
  useTranslation();
  const top = Math.max(1e-12, ...answer.features.map((f) => Math.abs(f.mean ?? 0) + (f.std ?? 0)));
  const features =
    limit === undefined
      ? answer.features
      : [...answer.features]
          .sort((a, b) => (b.mean ?? -Infinity) - (a.mean ?? -Infinity))
          .slice(0, limit);
  const accuracy = answer.metric === 'accuracy';
  // Drops are differences of scores: round away the floating-point noise.
  const show = (value: number | null) =>
    value === null
      ? '–'
      : accuracy
        ? formatPercent(value)
        : Math.abs(value) < 5e-4
          ? '0'
          : formatNumber(value, { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return (
    <Stack gap="sm">
      <Text size={compact ? 'xs' : 'sm'} c={compact ? 'dimmed' : undefined}>
        {i18n.t(
          accuracy
            ? 'ui.explain.TabularViews.validationAccuracyDrop'
            : 'ui.explain.TabularViews.validationR2Drop',
          {
            show: show(answer.baseline),
            rows: formatInteger(answer.rows),
            count: answer.repeats,
          }
        )}
      </Text>
      <Table
        fz="xs"
        verticalSpacing={4}
        withRowBorders={false}
        layout={compact ? 'fixed' : undefined}
        aria-label={i18n.t('ui.explain.TabularViews.permutationImportance')}
      >
        <Table.Tbody>
          {features.map((feature) => {
            const mean = feature.mean ?? 0;
            const std = feature.std ?? 0;
            const width = (Math.max(0, mean) / top) * 100;
            return (
              <Table.Tr key={feature.name}>
                <Table.Td
                  w={compact ? '34%' : 140}
                  className={compact ? classes.name : undefined}
                  title={compact ? feature.name : undefined}
                >
                  {feature.name}
                </Table.Td>
                <Table.Td>
                  <div
                    className={classes.barTrack}
                    role="img"
                    aria-label={`${feature.name}: ${show(mean)} ± ${show(std)}`}
                  >
                    <div
                      className={classes.bar}
                      style={{
                        left: 0,
                        width: `${width}%`,
                        background: 'var(--mantine-color-blue-6)',
                      }}
                    />
                    {std > 0 && (
                      <div
                        className={classes.whisker}
                        style={{
                          left: `${(Math.max(0, mean - std) / top) * 100}%`,
                          width: `${((Math.max(0, mean + std) - Math.max(0, mean - std)) / top) * 100}%`,
                        }}
                      />
                    )}
                  </div>
                </Table.Td>
                <Table.Td
                  w={compact ? '30%' : 150}
                  ta="right"
                  ff="monospace"
                  style={{ whiteSpace: 'nowrap' }}
                >
                  {show(mean)}
                  {compact ? null : <> ± {show(std)}</>}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
      {!compact && (
        <Text size="xs" c="dimmed">
          {METHOD_TEXT.permutation}
        </Text>
      )}
    </Stack>
  );
}

const PLOT = { width: 430, height: 420, left: 62, bottom: 36, top: 8, right: 8 };

function ticks(low: number, high: number, count = 5): number[] {
  return Array.from({ length: count }, (_, i) => low + ((high - low) * i) / (count - 1));
}

/**
 * The predictions on a grid over the two features, with the training points. `compact`: a
 * smaller plot without the explanation below it (the preview in the run view).
 */
export function BoundaryView({
  answer,
  compact = false,
}: {
  answer: BoundaryAnswer;
  compact?: boolean;
}) {
  useTranslation();
  const [view, setView] = useState<'prediction' | 'std'>('prediction');
  const { width, height, left, bottom, top, right } = PLOT;
  const innerW = width - left - right;
  const innerH = height - top - bottom;
  const [x0, x1] = answer.x;
  const [y0, y1] = answer.y;
  const px = (x: number) => left + ((x - x0) / (x1 - x0)) * innerW;
  const py = (y: number) => top + (1 - (y - y0) / (y1 - y0)) * innerH;
  const classification = Boolean(answer.classes);
  const [v0, v1] = answer.value_range ?? [0, 1];
  const background = view === 'std' && answer.std ? answer.std.png : answer.png;
  // Regression points: coloured like the background (the same scale).
  const pointColor = (label: number) => {
    if (classification) {
      return answer.colors?.[label] ?? 'gray';
    }
    return heatColor(v1 > v0 ? (label - v0) / (v1 - v0) : 0.5);
  };
  return (
    <Stack gap="sm">
      {answer.std && (
        <SegmentedControl
          size="xs"
          value={view}
          onChange={(value) => setView(value as typeof view)}
          data={[
            { value: 'prediction', label: i18n.t('ui.explain.TabularViews.prediction') },
            { value: 'std', label: i18n.t('ui.explain.TabularViews.uncertaintyStd') },
          ]}
          w="fit-content"
        />
      )}
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={compact ? classes.plotSmall : classes.plot}
        role="img"
        aria-label={i18n.t('ui.explain.TabularViews.decisionBoundaryOverAnd', {
          value: answer.features[0],
          value2: answer.features[1],
        })}
      >
        <image
          href={background}
          x={left}
          y={top}
          width={innerW}
          height={innerH}
          preserveAspectRatio="none"
          style={{ imageRendering: classification ? 'pixelated' : 'auto' }}
        />
        <rect
          x={left}
          y={top}
          width={innerW}
          height={innerH}
          fill="none"
          stroke="currentColor"
          opacity={0.4}
        />
        {answer.points.map(([x, y, label], i) => (
          <circle
            key={i}
            cx={px(x)}
            cy={py(y)}
            r={3.2}
            fill={view === 'std' ? 'white' : pointColor(label)}
            stroke="#1a1b1e"
            strokeWidth={0.8}
          />
        ))}
        {ticks(x0, x1).map((t) => (
          <text
            key={`x${t}`}
            x={px(t)}
            y={height - bottom + 14}
            fontSize={10}
            textAnchor="middle"
            fill="currentColor"
          >
            {formatValue(t, 2)}
          </text>
        ))}
        {ticks(y0, y1).map((t) => (
          <text
            key={`y${t}`}
            x={left - 6}
            y={py(t) + 3}
            fontSize={10}
            textAnchor="end"
            fill="currentColor"
          >
            {formatValue(t, 2)}
          </text>
        ))}
        <text
          x={left + innerW / 2}
          y={height - 4}
          fontSize={11}
          textAnchor="middle"
          fill="currentColor"
        >
          {answer.features[0]}
        </text>
        <text
          x={10}
          y={top + innerH / 2}
          fontSize={11}
          textAnchor="middle"
          fill="currentColor"
          transform={`rotate(-90 10 ${top + innerH / 2})`}
        >
          {answer.features[1]}
        </text>
      </svg>
      {classification ? (
        <Group gap="sm">
          {answer.classes?.map((name, i) => (
            <Group key={name} gap={4}>
              <span
                style={{
                  width: 10,
                  height: 10,
                  borderRadius: 10,
                  display: 'inline-block',
                  background: answer.colors?.[i],
                }}
              />
              <Text size="xs">{name}</Text>
            </Group>
          ))}
        </Group>
      ) : (
        <Text size="xs">
          {view === 'std' && answer.std
            ? i18n.t('ui.explain.TabularViews.stdFromDarkToBright', {
                value: formatValue(answer.std.range[0]),
                value2: formatValue(answer.std.range[1]),
              })
            : i18n.t('ui.explain.TabularViews.fromDarkToBright', {
                value: answer.target ?? i18n.t('ui.explain.TabularViews.prediction'),
                formatValue: formatValue(v0),
                formatValue2: formatValue(v1),
              })}
        </Text>
      )}
      {!compact && (
        <Paper withBorder p="xs">
          <Text size="xs" c="dimmed">
            {i18n.t('ui.explain.TabularViews.pointsUpToTrainingRows', {
              value: view === 'std' ? METHOD_TEXT.boundaryStd : METHOD_TEXT.boundary,
              length: answer.points.length,
            })}
          </Text>
        </Paper>
      )}
    </Stack>
  );
}
