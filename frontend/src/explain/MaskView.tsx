/**
 * What a segmentation network predicts for the picked image, laid out like the run's previews:
 * the image, its true mask (an image of the run's data), the predicted mask and the prediction
 * over the image, with the classes' colours and the IoU.
 */
import { Paper, Stack, Text } from '@mantine/core';
import { i18n, useTranslation } from '@/i18n';
import { mainIou } from '@/training/format';
import { ClassLegend } from '@/training/SegmentationResults';
import { percent } from './format';
import type { MaskView as MaskAnswer } from './types';
import classes from './Explain.module.css';

export function MaskView({ view, image }: { view: MaskAnswer; image?: string }) {
  useTranslation();
  const parts = [
    { key: 'image', label: i18n.t('ui.explain.MaskView.image'), src: image },
    { key: 'truth', label: i18n.t('ui.explain.MaskView.trueMask'), src: view.truth },
    { key: 'prediction', label: i18n.t('ui.explain.MaskView.prediction'), src: view.prediction },
    { key: 'overlay', label: i18n.t('ui.explain.MaskView.overlay'), src: view.overlay },
  ].filter((part): part is { key: string; label: string; src: string } => Boolean(part.src));
  const caption =
    view.truth !== undefined
      ? i18n.t('ui.explain.MaskView.iouPixelAccuracy', {
          iou: percent(mainIou(view)),
          pixel_accuracy: percent(view.pixel_accuracy),
          map: (view.classes ?? []).map((index) => view.class_names[index] ?? index).join(', '),
        })
      : i18n.t('ui.explain.MaskView.predicted', {
          classes: view.predicted_classes
            .map((entry) => `${entry.class} ${percent(entry.share)}`)
            .join(', '),
        });
  return (
    <Stack gap="xs" component="section" aria-label={i18n.t('ui.explain.MaskView.masks')}>
      <ClassLegend
        names={view.class_names}
        colors={view.colors}
        ignoreColor={view.ignore_color ?? null}
      />
      <Paper
        withBorder
        p={6}
        radius="sm"
        component="figure"
        m={0}
        className={classes.masks}
        style={{ '--parts': parts.length } as React.CSSProperties}
      >
        <div className={classes.maskRow}>
          {parts.map((part) => (
            <Stack key={part.key} gap={2} style={{ minWidth: 0 }}>
              <Text size="xs" c="dimmed" ta="center" aria-hidden>
                {part.label}
              </Text>
              <img src={part.src} alt={part.label} className={classes.maskImage} />
            </Stack>
          ))}
        </div>
        <Text component="figcaption" size="xs" c="dimmed" mt={4}>
          {caption}
        </Text>
      </Paper>
    </Stack>
  );
}
