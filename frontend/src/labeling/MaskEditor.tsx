import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type PointerEvent,
} from 'react';
import {
  IconArrowBackUp,
  IconBrush,
  IconBucketDroplet,
  IconClick,
  IconEraser,
  IconPolygon,
} from '@tabler/icons-react';
import {
  ActionIcon,
  Alert,
  Button,
  Group,
  Loader,
  SegmentedControl,
  Slider,
  Stack,
  Text,
  Tooltip,
  VisuallyHidden,
} from '@mantine/core';
import { api, type LabelItem, type LabelSet } from '@/api';
import { StatusGlyph } from '@/components/status';
import { i18n, useTranslation } from '@/i18n';
import { ClassChips } from './ClassChips';
import classes from './ImageLabeling.module.css';

/** Pixels nobody labeled: the training ignores them (concept 5.5). */
export const OPEN = 255;
const MAX_UNDO = 30;

export type MaskTool = 'brush' | 'eraser' | 'fill' | 'polygon' | 'click';

/** A mask: one class id per pixel, row by row. */
export interface MaskPixels {
  width: number;
  height: number;
  data: Uint8Array;
}

function decode(text: string): Uint8Array {
  const binary = atob(text);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function encode(data: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < data.length; i += step) {
    binary += String.fromCharCode(...data.subarray(i, i + step));
  }
  return btoa(binary);
}

/** Paint a disc of `value` with radius `radius` around (x, y). */
export function paintDisc(mask: MaskPixels, x: number, y: number, radius: number, value: number) {
  const r2 = radius * radius;
  for (let dy = -radius; dy <= radius; dy += 1) {
    const row = Math.round(y) + dy;
    if (row < 0 || row >= mask.height) {
      continue;
    }
    for (let dx = -radius; dx <= radius; dx += 1) {
      const column = Math.round(x) + dx;
      if (column >= 0 && column < mask.width && dx * dx + dy * dy <= r2) {
        mask.data[row * mask.width + column] = value;
      }
    }
  }
}

/** Fill the connected area of equal value around (x, y) with `value` (4 neighbours). */
export function floodFill(mask: MaskPixels, x: number, y: number, value: number) {
  const { width, height, data } = mask;
  const start = Math.round(y) * width + Math.round(x);
  const old = data[start];
  if (old === undefined || old === value) {
    return;
  }
  const stack = [start];
  while (stack.length > 0) {
    const at = stack.pop() as number;
    if (data[at] !== old) {
      continue;
    }
    data[at] = value;
    const column = at % width;
    if (column > 0) {
      stack.push(at - 1);
    }
    if (column < width - 1) {
      stack.push(at + 1);
    }
    if (at >= width) {
      stack.push(at - width);
    }
    if (at < width * (height - 1)) {
      stack.push(at + width);
    }
  }
}

/** Fill a closed polygon (even-odd rule, pixel centres) with `value`. */
export function fillPolygon(mask: MaskPixels, points: [number, number][], value: number) {
  if (points.length < 3) {
    return;
  }
  for (let row = 0; row < mask.height; row += 1) {
    const yc = row + 0.5;
    const crossings: number[] = [];
    for (let i = 0; i < points.length; i += 1) {
      const [x1, y1] = points[i];
      const [x2, y2] = points[(i + 1) % points.length];
      if (y1 <= yc !== y2 <= yc) {
        crossings.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1));
      }
    }
    crossings.sort((a, b) => a - b);
    for (let k = 0; k + 1 < crossings.length; k += 2) {
      const from = Math.max(0, Math.ceil(crossings[k] - 0.5));
      const to = Math.min(mask.width - 1, Math.floor(crossings[k + 1] - 0.5));
      for (let column = from; column <= to; column += 1) {
        mask.data[row * mask.width + column] = value;
      }
    }
  }
}

function hexColor(color: string): [number, number, number] {
  const value = color.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16) || 0) as [number, number, number];
}

export interface MaskEditorProps {
  labelSet: LabelSet;
  item: LabelItem;
  /** Phones only look at masks; suggested ones are accepted in their dock (concept 5.5). */
  readOnly?: boolean;
  onSaved: () => void;
  onAccept: () => void;
  /** Whether there are strokes that are not saved: the page asks before it goes on. */
  onDirtyChange?: (dirty: boolean) => void;
  /** Phones: swiping over the image goes to the next or the previous one. */
  swipe?: HTMLAttributes<HTMLElement>;
}

/**
 * The mask editor (L12): the image with its mask over it; brush, eraser, fill, polygon and
 * undo; pixels nobody painted stay open (255) and the training ignores them, so a few strokes
 * per class are already a mask. Keys: 1–9 class, B brush, E eraser, F fill, P polygon (Enter
 * closes it, Escape drops it), K click to mask (phase E; Enter starts the next object), [ and ]
 * brush size, Ctrl+Z undo, Ctrl+S save.
 */
/**
 * Paint a region the server found (click to mask) with `value` over `base`: the region comes
 * at the size the server worked at (at most 1024 px a side), each mask pixel takes the region
 * pixel under its centre.
 */
export function paintRegion(
  mask: MaskPixels,
  base: Uint8Array,
  region: { width: number; height: number; data: Uint8Array },
  value: number
): Uint8Array {
  const next = base.slice();
  const columns = new Int32Array(mask.width);
  for (let x = 0; x < mask.width; x += 1) {
    columns[x] = Math.min(region.width - 1, Math.floor(((x + 0.5) * region.width) / mask.width));
  }
  for (let y = 0; y < mask.height; y += 1) {
    const row =
      Math.min(region.height - 1, Math.floor(((y + 0.5) * region.height) / mask.height)) *
      region.width;
    for (let x = 0; x < mask.width; x += 1) {
      if (region.data[row + columns[x]]) {
        next[y * mask.width + x] = value;
      }
    }
  }
  return next;
}

export function MaskEditor({
  labelSet,
  item,
  readOnly = false,
  onSaved,
  onAccept,
  onDirtyChange,
  swipe,
}: MaskEditorProps) {
  useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [mask, setMask] = useState<MaskPixels | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tool, setTool] = useState<MaskTool>('brush');
  const [classId, setClassId] = useState<number>(labelSet.classes[0]?.id ?? 0);
  const [radius, setRadius] = useState(6);
  const [opacity, setOpacity] = useState(55);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [polygon, setPolygon] = useState<[number, number][]>([]);
  // Click to mask (phase E): the clicks so far and the mask before the first of them.
  const clicks = useRef<{ x: number; y: number; positive: boolean }[]>([]);
  const clickBase = useRef<Uint8Array | null>(null);
  const [finding, setFinding] = useState(false);
  const [announcement, setAnnouncement] = useState('');
  const undo = useRef<Uint8Array[]>([]);
  const drawing = useRef(false);
  const [version, setVersion] = useState(0);

  // The mask of this image (class ids), or an empty one.
  useEffect(() => {
    const controller = new AbortController();
    setMask(null);
    setError(null);
    setDirty(false);
    setPolygon([]);
    undo.current = [];
    clicks.current = [];
    clickBase.current = null;
    api.labeling.sets
      .mask(labelSet.id, item.item, controller.signal)
      .then((answer) =>
        setMask({
          width: answer.width,
          height: answer.height,
          data: answer.data
            ? decode(answer.data)
            : new Uint8Array(answer.width * answer.height).fill(OPEN),
        })
      )
      .catch((reason: Error) => reason.name !== 'AbortError' && setError(reason.message));
    if (!readOnly) {
      root.current?.focus({ preventScroll: true });
    }
    return () => controller.abort();
  }, [labelSet.id, item.item, readOnly]);

  const tellDirty = useRef(onDirtyChange);
  tellDirty.current = onDirtyChange;
  // An open polygon and a region being looked for are work, too.
  const busy = dirty || polygon.length > 0 || finding;
  useEffect(() => {
    tellDirty.current?.(busy);
    return () => tellDirty.current?.(false);
  }, [busy]);

  // Draw the mask in the class colours over the image.
  useEffect(() => {
    const target = canvas.current;
    if (!target || !mask) {
      return;
    }
    target.width = mask.width;
    target.height = mask.height;
    const context = target.getContext('2d');
    if (!context) {
      return;
    }
    const colors = new Map(labelSet.classes.map((entry) => [entry.id, hexColor(entry.color)]));
    const image = context.createImageData(mask.width, mask.height);
    const alpha = Math.round((opacity / 100) * 255);
    for (let i = 0; i < mask.data.length; i += 1) {
      const rgb = colors.get(mask.data[i]);
      if (rgb) {
        image.data[i * 4] = rgb[0];
        image.data[i * 4 + 1] = rgb[1];
        image.data[i * 4 + 2] = rgb[2];
        image.data[i * 4 + 3] = alpha;
      }
    }
    context.putImageData(image, 0, 0);
    if (polygon.length > 0) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = Math.max(1, mask.width / 300);
      context.beginPath();
      polygon.forEach(([x, y], index) => (index ? context.lineTo(x, y) : context.moveTo(x, y)));
      context.stroke();
    }
  }, [mask, opacity, labelSet.classes, polygon, version]);

  const remember = useCallback(() => {
    if (mask) {
      undo.current = [...undo.current.slice(-MAX_UNDO + 1), mask.data.slice()];
    }
  }, [mask]);

  const changed = () => {
    setDirty(true);
    setVersion((v) => v + 1);
  };

  const point = (event: PointerEvent<HTMLCanvasElement>): [number, number] => {
    const box = event.currentTarget.getBoundingClientRect();
    const scaleX = (mask?.width ?? 1) / box.width;
    const scaleY = (mask?.height ?? 1) / box.height;
    return [(event.clientX - box.left) * scaleX, (event.clientY - box.top) * scaleY];
  };

  const onPointerDown = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!mask || readOnly) {
      return;
    }
    const [x, y] = point(event);
    if (tool === 'polygon') {
      setPolygon((list) => [...list, [x, y]]);
      return;
    }
    if (tool === 'click') {
      // Shift-click or the right button: outside the object.
      clickAt(x, y, !(event.shiftKey || event.button === 2));
      return;
    }
    remember();
    if (tool === 'fill') {
      floodFill(mask, x, y, classId);
      changed();
      return;
    }
    drawing.current = true;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    paintDisc(mask, x, y, radius, tool === 'eraser' ? OPEN : classId);
    changed();
  };

  const onPointerMove = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current || !mask) {
      return;
    }
    const [x, y] = point(event);
    paintDisc(mask, x, y, radius, tool === 'eraser' ? OPEN : classId);
    changed();
  };

  /** A click of the click tool: the server finds the region, painted with the class. */
  const clickAt = (x: number, y: number, positive: boolean) => {
    if (!mask) {
      return;
    }
    if (clicks.current.length === 0) {
      remember();
      clickBase.current = mask.data.slice();
    }
    clicks.current = [...clicks.current, { x, y, positive }];
    setFinding(true);
    api.labeling.sets
      .clickMask(labelSet.id, item.item, clicks.current)
      .then((answer) => {
        const region = { width: answer.width, height: answer.height, data: decode(answer.data) };
        const next = paintRegion(mask, clickBase.current ?? mask.data, region, classId);
        mask.data.set(next);
        setError(null);
        changed();
      })
      .catch((reason: Error) => {
        clicks.current = clicks.current.slice(0, -1);
        setError(reason.message);
      })
      .finally(() => setFinding(false));
  };
  const endClicks = () => {
    clicks.current = [];
    clickBase.current = null;
  };

  const closePolygon = useCallback(() => {
    if (!mask || polygon.length < 3) {
      setPolygon([]);
      return;
    }
    remember();
    fillPolygon(mask, polygon, classId);
    setPolygon([]);
    changed();
  }, [mask, polygon, classId, remember]);

  const stepBack = useCallback(() => {
    const last = undo.current.pop();
    if (mask && last) {
      mask.data.set(last);
      changed();
      setAnnouncement(i18n.t('labeling.masks.undone'));
    }
  }, [mask]);

  const save = useCallback(() => {
    if (!mask) {
      return;
    }
    setSaving(true);
    api.labeling.sets
      .saveMask(labelSet.id, item.item, mask.width, mask.height, encode(mask.data))
      .then(() => {
        setDirty(false);
        setError(null);
        setAnnouncement(i18n.t('labeling.masks.saved'));
        onSaved();
      })
      .catch((reason: Error) => setError(reason.message))
      .finally(() => setSaving(false));
  }, [mask, labelSet.id, item.item, onSaved]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (readOnly) {
      return;
    }
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && key === 'z') {
      event.preventDefault();
      stepBack();
    } else if ((event.ctrlKey || event.metaKey) && key === 's') {
      event.preventDefault();
      save();
    } else if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    } else if (/^[1-9]$/.test(key) && labelSet.classes[Number(key) - 1]) {
      setClassId(labelSet.classes[Number(key) - 1].id);
    } else if (key === 'b' || key === 'e' || key === 'f' || key === 'p' || key === 'k') {
      endClicks();
      setTool(({ b: 'brush', e: 'eraser', f: 'fill', p: 'polygon', k: 'click' } as const)[key]);
    } else if (key === '[') {
      setRadius((r) => Math.max(1, r - 1));
    } else if (key === ']') {
      setRadius((r) => Math.min(40, r + 1));
    } else if (key === 'enter' && polygon.length > 0) {
      event.preventDefault();
      closePolygon();
    } else if (key === 'escape' && polygon.length > 0) {
      setPolygon([]);
    } else if (key === 'enter' && clicks.current.length > 0) {
      event.preventDefault();
      endClicks();
      setAnnouncement(i18n.t('labeling.masks.clickDone'));
    } else {
      return;
    }
    event.stopPropagation();
  };

  const tools: { value: MaskTool; icon: typeof IconBrush; key: string }[] = [
    { value: 'brush', icon: IconBrush, key: 'B' },
    { value: 'eraser', icon: IconEraser, key: 'E' },
    { value: 'fill', icon: IconBucketDroplet, key: 'F' },
    { value: 'polygon', icon: IconPolygon, key: 'P' },
    { value: 'click', icon: IconClick, key: 'K' },
  ];
  const current = labelSet.classes.find((entry) => entry.id === classId);
  const suggested = item.label?.state === 'suggested' && item.label.has_mask;

  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions
    <div
      ref={root}
      className={classes.maskEditor}
      data-view={readOnly ? '' : undefined}
      onKeyDown={onKeyDown}
      // The editor takes the keys of its tools (K is one); ← → stay the page's, and Enter while
      // nothing is painted here.
      data-label-keys={readOnly ? undefined : 'tools'}
      // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
      tabIndex={0}
      role="group"
      aria-label={i18n.t('labeling.masks.editor')}
    >
      <VisuallyHidden aria-live="polite">{announcement}</VisuallyHidden>
      {!readOnly && (
        <Group gap="xs" justify="center" wrap="wrap">
          <SegmentedControl
            aria-label={i18n.t('labeling.masks.tool')}
            value={tool}
            onChange={(value) => {
              endClicks();
              setTool(value as MaskTool);
            }}
            data={tools.map(({ value, icon: Icon, key }) => ({
              value,
              label: (
                <Group gap={6} wrap="nowrap">
                  <Icon size={16} aria-hidden />
                  <span>
                    {i18n.t(`labeling.masks.tools.${value}`)} <kbd>{key}</kbd>
                  </span>
                </Group>
              ),
            }))}
          />
          <Tooltip label={i18n.t('labeling.masks.undo')}>
            <ActionIcon
              variant="default"
              size={36}
              aria-label={i18n.t('labeling.masks.undo')}
              onClick={stepBack}
            >
              <IconArrowBackUp size={18} />
            </ActionIcon>
          </Tooltip>
        </Group>
      )}
      {error && (
        <Alert color="red" icon={<StatusGlyph kind="failed" />}>
          <Text size="sm">{error}</Text>
        </Alert>
      )}
      <figure className={classes.figure} {...swipe}>
        <div className={classes.maskStage}>
          <img src={item.image} alt={item.item} className={classes.image} />
          {mask ? (
            <canvas
              ref={canvas}
              className={classes.maskCanvas}
              data-tool={readOnly ? undefined : tool}
              data-view={readOnly ? '' : undefined}
              aria-label={i18n.t('labeling.masks.canvas', {
                name: item.item,
                tool: i18n.t(`labeling.masks.tools.${tool}`),
                value: current?.name ?? '',
              })}
              role="img"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={() => (drawing.current = false)}
              onPointerLeave={() => (drawing.current = false)}
              onDoubleClick={tool === 'polygon' ? closePolygon : undefined}
              onContextMenu={(event) => tool === 'click' && event.preventDefault()}
            />
          ) : (
            <Loader size="sm" className={classes.maskLoader} />
          )}
        </div>
        <figcaption className={classes.caption}>
          {/* Phones have the name above the image. */}
          {!readOnly && item.item}
          {item.label?.state === 'confirmed' && item.label.has_mask && (
            <>
              {!readOnly && ' · '}
              <StatusGlyph kind="done" size={12} /> {i18n.t('labeling.masks.confirmed')}
            </>
          )}
          {suggested && (
            <>
              {!readOnly && ' · '}
              {i18n.t('labeling.masks.suggested')}
            </>
          )}
        </figcaption>
      </figure>
      {!readOnly && (
        <ClassChips
          classes={labelSet.classes}
          value={current?.name ?? null}
          onChoose={(name) =>
            setClassId(labelSet.classes.find((entry) => entry.name === name)?.id ?? classId)
          }
          label={i18n.t('labeling.masks.paintWith')}
        />
      )}
      <Stack gap={6} className={classes.maskSliders}>
        {!readOnly && (
          <div>
            <Text size="xs" id="mask-size">
              {i18n.t('labeling.masks.size')}
            </Text>
            <Slider
              thumbLabel={i18n.t('labeling.masks.size')}
              min={1}
              max={40}
              value={radius}
              onChange={setRadius}
              label={null}
            />
          </div>
        )}
        <div className={classes.maskOpacity}>
          <Text size="xs" id="mask-opacity">
            {i18n.t('labeling.masks.opacity')}
          </Text>
          <Slider
            thumbLabel={i18n.t('labeling.masks.opacity')}
            min={0}
            max={100}
            value={opacity}
            size={readOnly ? 'lg' : undefined}
            thumbSize={readOnly ? 28 : undefined}
            onChange={setOpacity}
            label={(value) => `${value} %`}
          />
        </div>
      </Stack>
      <Group gap="xs" justify="center">
        {!readOnly && suggested && !dirty && (
          <Button variant="default" onClick={onAccept}>
            {i18n.t('labeling.masks.accept')}
          </Button>
        )}
        {!readOnly && (
          <Button variant="default" onClick={save} loading={saving} disabled={!dirty}>
            {i18n.t('labeling.masks.save')}
          </Button>
        )}
        {finding && <Loader size="xs" aria-label={i18n.t('labeling.masks.finding')} />}
        {tool === 'click' && (
          <Text size="xs" c="dimmed">
            {i18n.t('labeling.masks.clickHint')}
          </Text>
        )}
        {tool === 'polygon' && polygon.length > 0 && (
          <Button variant="subtle" onClick={closePolygon}>
            {i18n.t('labeling.masks.closePolygon')}
          </Button>
        )}
      </Group>
      <Text size="xs" c="dimmed" ta="center">
        {i18n.t(readOnly ? 'labeling.masks.viewOnly' : 'labeling.masks.hint')}
      </Text>
    </div>
  );
}
