import {
  ActionIcon,
  Alert,
  Anchor,
  Badge,
  Button,
  Card,
  createTheme,
  Drawer,
  Menu,
  Modal,
  Notification,
  Paper,
  Popover,
  rem,
  SegmentedControl,
  Tabs,
  Title,
  Tooltip,
  type CSSVariablesResolver,
  type MantineColorsTuple,
} from '@mantine/core';
import {
  DRAWER_FROM,
  DURATION,
  growIn,
  MOTION_VARIABLES,
  slideIn,
  transitionProps,
} from './motion';
import dialogClasses from './components/theme/Dialog.module.css';
import noteClasses from './components/theme/Note.module.css';
import toastClasses from './components/theme/Notification.module.css';
import tabsClasses from './components/theme/Tabs.module.css';
import tagClasses from './components/theme/Tag.module.css';

/** Navy/indigo of the Brick DNN logo. */
const brick: MantineColorsTuple = [
  '#eeedff',
  '#d9d7fb',
  '#b0acf1',
  '#857fe8',
  '#615ae0',
  '#4a42dc',
  '#3d36db',
  '#2f29c2',
  '#2724ae',
  '#1c1d9a',
];

/**
 * "Stone", the warm neutrals of the light theme (docs/design/design-concept.md, 3.2), in place
 * of Mantine's gray: 0 is the page (paper), 1 sunk areas, 3 the hairline Mantine draws borders
 * with, 4 the contour of default buttons, 6 the line of fields (3:1 on white), 7 dimmed text,
 * 8 secondary text and 9 the text itself (ink).
 */
const stone: MantineColorsTuple = [
  '#faf8f4',
  '#f3f0e9',
  '#eeeae2',
  '#e9e5dc',
  '#d5d0c4',
  '#b7b2a8',
  '#8f8a80',
  '#64617a',
  '#45435a',
  '#1c1b2e',
];

/**
 * "Ink", the dark theme in blue-black instead of a neutral gray, in place of Mantine's dark:
 * 0 text, 1 secondary text, 2 dimmed, 3 the line of fields, 4 the hairline, 5 hover, 6 raised
 * (menus, dialogs, fields), 7 surfaces (Mantine's body), 8 the page and 9 sunk areas. Nearer
 * to the viewer is lighter.
 */
const ink: MantineColorsTuple = [
  '#eeedf6',
  '#c9c7d9',
  '#a19fb5',
  '#77758f',
  '#313143',
  '#272735',
  '#20202d',
  '#191923',
  '#111119',
  '#0c0c13',
];

/**
 * Colours Mantine sets that are too faint for WCAG 2.2 AA (docs/accessibility.md): dimmed
 * text has at least 4.5:1 on the page, on surfaces, on sunk areas and on hover (light 5.2:1 on
 * sunk, dark 5.7:1 on hover), and links in the dark theme 7.2:1 on raised surfaces.
 */
export const DIMMED_LIGHT = stone[7];
export const DIMMED_DARK = ink[2];
export const ANCHOR_DARK = '#a9a4f7';

/**
 * Text colours of the light theme with at least 4.5:1 on white and on the colour's own light
 * background (shades 1 and 2: light badges, alerts and their hover). Mantine draws coloured
 * text (`c="red"`), outline buttons and light variants in shade 6 or 9, which for most colours
 * is below that (green-6 on white 2.4:1, yellow-9 on yellow-1 2.7:1). On paper and on sunk
 * areas they keep 5.3:1 and 4.9:1 (yellow, the faintest).
 */
export const LIGHT_INK: Record<string, string> = {
  red: '#ad2424',
  pink: '#a61e4d',
  grape: '#862e9c',
  violet: '#5939b8',
  indigo: '#3249b7',
  blue: '#165a9a',
  cyan: '#0a697a',
  teal: '#077050',
  green: '#237133',
  lime: '#48730a',
  yellow: '#a15300',
  orange: '#a9380c',
};

/**
 * The same for the dark theme, for the colours that carry a state (done, warning, error,
 * info): a little calmer than Mantine's shade 4, at least 7.2:1 on the page, on surfaces and on
 * raised surfaces (6.6:1 on hover).
 */
export const DARK_INK: Record<string, string> = {
  green: '#5fcf95',
  yellow: '#f0b95a',
  red: '#ff8e85',
  blue: '#7db8f2',
};

/** Text, light-variant and outline colour of each colour in `inks`. */
function inkVariables(inks: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(inks).flatMap(([color, value]) => [
      [`--mantine-color-${color}-text`, value],
      [`--mantine-color-${color}-light-color`, value],
      [`--mantine-color-${color}-outline`, value],
    ])
  );
}

/**
 * The colour roles of the design concept (docs/design/design-concept.md, 3.1 and 3.6) as
 * `--bd-*` variables, light and dark: page, surface, raised, sunk, hover, the three lines,
 * secondary text, the soft accent, the canvas's connections, the scrim behind dialogs and the
 * five levels of depth, with the primary action's own shadow (raised and pressed).
 * `--mantine-color-body` stays the surface (white / ink 7); only the page (`body`, global.css)
 * is paper.
 */
const ROLES_LIGHT = {
  '--bd-bg': stone[0],
  '--bd-surface': '#ffffff',
  '--bd-raised': '#ffffff',
  '--bd-sunk': stone[1],
  '--bd-hover': '#f5f2ec',
  '--bd-line': stone[3],
  '--bd-line-strong': stone[4],
  '--bd-line-field': stone[6],
  '--bd-text-2': stone[8],
  '--bd-accent-soft': '#eeedff',
  '--bd-accent-line': '#d2cffa',
  '--bd-edge': '#8c8798',
  '--bd-scrim': 'rgb(28 27 46 / 32%)',
  '--bd-focus-halo': 'rgb(61 54 219 / 20%)',
  '--bd-e1': '0 1px 2px rgb(28 27 46 / 5%), 0 1px 1px rgb(28 27 46 / 3%)',
  '--bd-e2': '0 1px 2px rgb(28 27 46 / 4%), 0 8px 20px -8px rgb(28 27 46 / 12%)',
  '--bd-e3': '0 2px 4px rgb(28 27 46 / 4%), 0 18px 40px -12px rgb(28 27 46 / 18%)',
  '--bd-e4': '0 4px 8px rgb(28 27 46 / 5%), 0 32px 72px -16px rgb(28 27 46 / 28%)',
  '--bd-btn-shadow':
    'inset 0 1px 0 rgb(255 255 255 / 16%), 0 1px 2px rgb(47 41 194 / 28%), 0 6px 14px -6px rgb(47 41 194 / 42%)',
  // Pressed, the primary action sinks into the page: its shadow turns inward.
  '--bd-btn-shadow-pressed': 'inset 0 1px 2px rgb(28 27 46 / 32%), 0 1px 1px rgb(47 41 194 / 20%)',
};
const ROLES_DARK = {
  '--bd-bg': ink[8],
  '--bd-surface': ink[7],
  '--bd-raised': ink[6],
  '--bd-sunk': ink[9],
  '--bd-hover': ink[5],
  '--bd-line': ink[4],
  '--bd-line-strong': '#3b3b4e',
  '--bd-line-field': ink[3],
  '--bd-text-2': ink[1],
  '--bd-accent-soft': '#23223f',
  '--bd-accent-line': '#3a3875',
  '--bd-edge': '#6e6c86',
  '--bd-scrim': 'rgb(5 5 10 / 56%)',
  '--bd-focus-halo': 'rgb(133 127 232 / 24%)',
  '--bd-e1': '0 1px 2px rgb(0 0 0 / 40%)',
  '--bd-e2': '0 1px 2px rgb(0 0 0 / 40%), 0 8px 20px -8px rgb(0 0 0 / 60%)',
  '--bd-e3': '0 2px 4px rgb(0 0 0 / 40%), 0 18px 40px -12px rgb(0 0 0 / 70%)',
  '--bd-e4': '0 4px 8px rgb(0 0 0 / 40%), 0 32px 72px -16px rgb(0 0 0 / 80%)',
  '--bd-btn-shadow':
    'inset 0 1px 0 rgb(255 255 255 / 14%), 0 1px 2px rgb(0 0 0 / 50%), 0 6px 16px -6px rgb(74 66 220 / 60%)',
  '--bd-btn-shadow-pressed': 'inset 0 1px 2px rgb(0 0 0 / 45%), 0 1px 1px rgb(0 0 0 / 40%)',
};

export const cssVariablesResolver: CSSVariablesResolver = () => ({
  variables: {
    // The display face for page titles (global.css); one token, so it can be swapped.
    '--bd-font-display':
      "Fraunces, 'Fraunces Fallback', 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, serif",
    // Durations and curves of all motion (motion.ts).
    ...MOTION_VARIABLES,
    '--app-header-h': '56px',
    '--app-toolbar-h': '52px',
  },
  light: {
    ...ROLES_LIGHT,
    '--mantine-color-dimmed': DIMMED_LIGHT,
    '--mantine-color-placeholder': DIMMED_LIGHT,
    '--mantine-color-default-hover': ROLES_LIGHT['--bd-hover'],
    '--mantine-color-anchor': brick[7],
    ...inkVariables(LIGHT_INK),
    // The accent's light variant: a calm tint instead of Mantine's 10 % of shade 6.
    '--mantine-color-brick-text': brick[7],
    '--mantine-color-brick-light': brick[0],
    '--mantine-color-brick-light-hover': '#e4e2ff',
    '--mantine-color-brick-light-color': brick[7],
    // Red buttons (deleting) with white text: red-8 has 4.5:1, red-6 3.3:1.
    '--mantine-color-red-filled': 'var(--mantine-color-red-8)',
    '--mantine-color-red-filled-hover': 'var(--mantine-color-red-9)',
  },
  dark: {
    ...ROLES_DARK,
    '--mantine-color-dimmed': DIMMED_DARK,
    '--mantine-color-placeholder': DIMMED_DARK,
    '--mantine-color-default-border': ROLES_DARK['--bd-line-strong'],
    '--mantine-color-anchor': ANCHOR_DARK,
    ...inkVariables(DARK_INK),
    '--mantine-color-brick-text': ANCHOR_DARK,
    '--mantine-color-brick-light': ROLES_DARK['--bd-accent-soft'],
    '--mantine-color-brick-light-hover': '#2b2a4d',
    '--mantine-color-brick-light-color': ANCHOR_DARK,
    // Red buttons (the confirmation of deleting): red-8 as in the light theme; Mantine's red-5
    // has 2.8:1 with white text.
    '--mantine-color-red-filled': 'var(--mantine-color-red-8)',
    '--mantine-color-red-filled-hover': 'var(--mantine-color-red-9)',
  },
});

/**
 * The widths of the page templates (wireframe 2, design concept 5.2): lists and settings 1140 px,
 * a detail page 1320 px, a flow (wizard) 720 px; the editor has none. PageShell uses them.
 */
export const PAGE_WIDTHS = { list: 1140, detail: 1320, settings: 1140, flow: 720 } as const;

/**
 * The state a coloured toast stands for, and so the sign it shows (Notification.module.css):
 * green done, red failed, yellow or orange a warning, gray stopped, anything else a hint.
 */
const TOAST_TONES: Record<string, string | undefined> = {
  green: toastClasses.done,
  teal: toastClasses.done,
  red: toastClasses.failed,
  yellow: toastClasses.warning,
  orange: toastClasses.warning,
  gray: toastClasses.stopped,
};

/** The parts of Tabs, Alert and Notification that the theme's modules style. */
const REGISTER = {
  root: tabsClasses.root,
  list: tabsClasses.list,
  tab: tabsClasses.tab,
  tabSection: tabsClasses.tabSection,
  panel: tabsClasses.panel,
};
const NOTE = {
  wrapper: noteClasses.wrapper,
  icon: noteClasses.icon,
  body: noteClasses.body,
  title: noteClasses.title,
  label: noteClasses.label,
  message: noteClasses.message,
};
const TOAST = {
  icon: toastClasses.icon,
  loader: toastClasses.loader,
  body: toastClasses.body,
  title: toastClasses.title,
  description: toastClasses.description,
};

/** Drawers and the sheet: 320 ms in, 220 ms out (motion.ts). */
const DRAWER_TRANSITION = transitionProps(slideIn, DURATION.t3);

/** The inner edge of a drawer is rounded; one that fills the screen keeps square corners. */
const DRAWER_INNER_EDGE = {
  left: {
    borderTopRightRadius: 'var(--mantine-radius-xl)',
    borderBottomRightRadius: 'var(--mantine-radius-xl)',
  },
  right: {
    borderTopLeftRadius: 'var(--mantine-radius-xl)',
    borderBottomLeftRadius: 'var(--mantine-radius-xl)',
  },
  top: {
    borderBottomLeftRadius: 'var(--mantine-radius-xl)',
    borderBottomRightRadius: 'var(--mantine-radius-xl)',
  },
  bottom: {
    borderTopLeftRadius: 'var(--mantine-radius-xl)',
    borderTopRightRadius: 'var(--mantine-radius-xl)',
  },
} as const;

export const theme = createTheme({
  primaryColor: 'brick',
  // Filled in the dark theme one shade lighter (white on brick-5 has 6.8:1).
  primaryShade: { light: 6, dark: 5 },
  colors: { brick, gray: stone, dark: ink },
  black: stone[9],
  white: '#ffffff',
  // Transitions of Mantine's components (modals, menus, drawers) are left out for users who
  // asked their system for less motion; global.css does the same for the app's own CSS.
  respectReducedMotion: true,
  // Filled buttons and badges get black or white text, whichever has more contrast (white on
  // yellow or green filled badges had less than 3:1).
  autoContrast: true,
  // Radius: chips 6, menu items and tooltips 8, buttons and fields 10, cards, panels and
  // menus 16, dialogs and drawers 24 (design concept 3.5).
  defaultRadius: 'md',
  radius: { xs: rem(6), sm: rem(8), md: rem(10), lg: rem(16), xl: rem(24) },
  // Five levels of depth instead of borders (design concept 3.6); the values differ per colour
  // scheme, so they are variables (ROLES_*).
  shadows: {
    xs: 'var(--bd-e1)',
    sm: 'var(--bd-e2)',
    md: 'var(--bd-e3)',
    lg: 'var(--bd-e3)',
    xl: 'var(--bd-e4)',
  },
  // Inter for everything one reads and operates, self-hosted (global.css); "Inter Fallback"
  // is a local face with Inter's metrics, so that nothing moves when Inter arrives.
  fontFamily:
    'Inter, "Inter Fallback", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  fontFamilyMonospace:
    '"JetBrains Mono", ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace',
  // Page titles (h1, until PageHeader also the h2 of today's pages) are set in the display
  // face by global.css; the other levels stay Inter.
  headings: {
    fontWeight: '650',
    sizes: {
      h1: { fontSize: rem(30), lineHeight: '1.15' },
      h2: { fontSize: rem(30), lineHeight: '1.15' },
      h3: { fontSize: rem(18), lineHeight: '1.3' },
      h4: { fontSize: rem(18), lineHeight: '1.3' },
      h5: { fontSize: rem(15), lineHeight: '1.35', fontWeight: '600' },
      h6: { fontSize: rem(14), lineHeight: '1.4', fontWeight: '600' },
    },
  },
  other: {
    kpiSize: 48,
    kpiSizeHero: 72,
    headerHeight: 56,
    toolbarHeight: 52,
    pageWidths: PAGE_WIDTHS,
  },
  components: {
    // The primary action (filled in the primary colour) gets its own shadow (global.css).
    Button: Button.extend({
      classNames: (_theme, { variant, color }) => ({
        root:
          (variant ?? 'filled') === 'filled' && (color === undefined || color === 'brick')
            ? 'bd-button bd-button-primary'
            : 'bd-button',
      }),
    }),
    // Icon buttons sit in bars without a frame of their own.
    ActionIcon: ActionIcon.extend({ defaultProps: { variant: 'subtle', color: 'gray' } }),
    Paper: Paper.extend({ defaultProps: { radius: 'lg' } }),
    Card: Card.extend({ defaultProps: { radius: 'lg', withBorder: true } }),
    Title: Title.extend({ defaultProps: { textWrap: 'balance' } }),
    // Menus, popovers and tooltips grow 2 % out of the corner of their trigger and fade in
    // (design concept 7.2); they leave a little faster than they came (motion.ts).
    Menu: Menu.extend({
      defaultProps: {
        radius: 'lg',
        shadow: 'md',
        transitionProps: transitionProps(growIn, DURATION.t2),
      },
    }),
    Popover: Popover.extend({
      defaultProps: {
        radius: 'lg',
        shadow: 'md',
        transitionProps: transitionProps(growIn, DURATION.t2),
      },
    }),
    Tooltip: Tooltip.extend({
      defaultProps: { radius: 'sm', transitionProps: transitionProps(growIn, DURATION.t1) },
    }),
    // The thumb glides to the chosen segment: a movement, so the in-out curve.
    SegmentedControl: SegmentedControl.extend({
      defaultProps: {
        radius: 'md',
        transitionDuration: DURATION.t2,
        transitionTimingFunction: 'var(--bd-ease-inout)',
      },
    }),
    // A badge is a tag: a fine outline without fill, in sentence case (design concept 4.5).
    // States are StatusLabels and facts a line of text, so few badges are left.
    Badge: Badge.extend({
      defaultProps: { tt: 'none', variant: 'outline', color: 'gray', radius: 'xs' },
      classNames: (_theme, { variant }) =>
        variant === 'outline' || variant === 'default'
          ? { root: tagClasses.tag, section: tagClasses.section }
          : {},
    }),
    // Tabs are a register: the sections of a page hanging from a line, the active one marked
    // with a stroke of ink (design concept 4.3). Views inside a panel are a SegmentedControl.
    Tabs: Tabs.extend({
      classNames: (_theme, { variant, orientation }) =>
        (variant ?? 'default') === 'default' && orientation !== 'vertical' ? REGISTER : {},
    }),
    // An alert is a note: an aside between two hairlines with a lead in the display face; red
    // only for errors (design concept 4.6). Its icon is a StatusGlyph.
    Alert: Alert.extend({
      classNames: (_theme, { color }) => ({
        ...NOTE,
        root: color === 'red' ? `${noteClasses.root} ${noteClasses.danger}` : noteClasses.root,
      }),
    }),
    // Links in text are underlined, not only coloured (WCAG 1.4.1, axe: link-in-text-block).
    Anchor: Anchor.extend({ defaultProps: { underline: 'always' } }),
    // Notifications are status messages: read out when the screen reader is idle, without
    // interrupting (WCAG 4.1.3). Mantine's default is role="alert". They are a small sheet of
    // paper with the sign of their state instead of a coloured bar.
    Notification: Notification.extend({
      defaultProps: { role: 'status', withBorder: true },
      classNames: (_theme, { color }) => {
        const tone = color ? TOAST_TONES[color] : undefined;
        return { ...TOAST, root: tone ? `${toastClasses.root} ${tone}` : toastClasses.root };
      },
    }),
    // index.html uses viewport-fit=cover, so a screen edge can be under the iPhone notch or home
    // indicator. Drawers and full-screen modals keep their content clear of them.
    // A drawer comes 24 px from its side and fades in, the sheet (bottom) comes up from the
    // edge, over a scrim that fades (design concept 7.2; the distance is `--bd-drawer-from`).
    Drawer: Drawer.extend({
      defaultProps: { shadow: 'xl', transitionProps: DRAWER_TRANSITION },
      styles: (_theme, { position = 'left', size }) => ({
        content: {
          '--bd-drawer-from': DRAWER_FROM[position],
          paddingLeft: position === 'right' ? undefined : 'env(safe-area-inset-left)',
          paddingRight: position === 'left' ? undefined : 'env(safe-area-inset-right)',
          paddingBottom: 'env(safe-area-inset-bottom)',
          ...(size === '100%' ? {} : DRAWER_INNER_EDGE[position]),
        },
      }),
    }),
    // Drawer.Root (the training panel) takes its props from its own entry; the styles above
    // apply to it too.
    DrawerRoot: { defaultProps: { transitionProps: DRAWER_TRANSITION } },
    // A dialog grows 2 % from its centre and fades in; its title is in the display face
    // (design concept 4.10).
    Modal: Modal.extend({
      defaultProps: {
        radius: 'xl',
        shadow: 'xl',
        transitionProps: transitionProps(growIn, DURATION.t2),
      },
      classNames: { title: dialogClasses.title },
      styles: (_theme, { fullScreen }) => ({
        content: fullScreen
          ? {
              padding:
                'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
            }
          : {},
      }),
    }),
  },
});

/** Colour of each layer category on the canvas and in the palette. */
export const CATEGORY_COLORS: Record<string, string> = {
  Input: 'teal',
  Basic: 'brick',
  Convolution: 'violet',
  Normalization: 'cyan',
  Sequence: 'green',
  Merge: 'orange',
  Kernels: 'pink',
  'Classical models': 'grape',
  Ensembles: 'indigo',
};

export function categoryColor(category: string | undefined): string {
  return (category && CATEGORY_COLORS[category]) || 'gray';
}
