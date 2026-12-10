import { IconCode, IconDownload, IconPlus, IconShare, IconTrash } from '@tabler/icons-react';
import { axeViolations, render, screen, userEvent, within } from '@test-utils';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, vi } from 'vitest';
import { Button, Modal } from '@mantine/core';
import { StatusLabel } from '@/components/status';
import dialogClasses from '@/components/theme/Dialog.module.css';
import { i18n } from '@/i18n';
import { ActionBar, phoneActions, type PageAction } from './ActionBar';
import { EmptyState } from './EmptyState';
import { LayoutDemo } from './LayoutDemo';
import { PageHeader } from './PageHeader';
import { PageShell } from './PageShell';
import { SectionCard } from './SectionCard';
import { PHONE_QUERY } from './usePhone';
import classes from './ActionBar.module.css';

/** A media query list that matches when `matches` says so (vitest.setup.mjs matches nothing). */
function mediaQueries(matches: (query: string) => boolean) {
  vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
    matches: matches(query),
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

/** The layout of a phone (below Mantine's `sm`) for the rest of the test. */
function onPhone() {
  mediaQueries((query) => query === PHONE_QUERY);
}

afterEach(() => mediaQueries(() => false));

function inRouter(ui: React.ReactNode) {
  return render(<MemoryRouter>{ui}</MemoryRouter>);
}

/** Filled buttons in the primary colour (theme.ts): the primary actions on the screen. */
function primaryButtons(container: Element | Document = document) {
  return [...container.querySelectorAll('.bd-button-primary')];
}

/** The buttons and links of an action bar, by their text or (icon buttons) their name. */
function actionNames(bar: Element) {
  return [...bar.querySelectorAll('button, a')].map(
    (action) => action.textContent || action.getAttribute('aria-label')
  );
}

const PREDICT: PageAction = { label: 'Predict', icon: <IconPlus size={16} />, onClick: vi.fn() };
const SECONDARY: PageAction[] = [
  { label: 'Weights (.pt)', icon: <IconDownload size={16} />, href: '/weights.pt' },
  { label: 'Code (.py)', icon: <IconCode size={16} />, onClick: vi.fn() },
  { label: 'Load into the editor', to: '/app' },
];
const MORE: PageAction[] = [
  { label: 'Share', icon: <IconShare size={16} />, onClick: vi.fn() },
  { label: 'Delete', icon: <IconTrash size={16} />, onClick: vi.fn(), danger: true },
];

describe('PageShell', () => {
  it('is as wide as its template and starts every template at the same edge', () => {
    const widths = (['list', 'detail', 'settings', 'flow'] as const).map((template) => {
      const { container, unmount } = render(
        <PageShell template={template}>
          <p>Content</p>
        </PageShell>
      );
      const shell = container.querySelector(`[data-template="${template}"]`) as HTMLElement;
      const width = shell.style.getPropertyValue('--container-size');
      unmount();
      return width;
    });
    expect(widths).toEqual([
      'calc(71.25rem * var(--mantine-scale))',
      'calc(82.5rem * var(--mantine-scale))',
      'calc(71.25rem * var(--mantine-scale))',
      'calc(45rem * var(--mantine-scale))',
    ]);
  });
});

describe('PageHeader', () => {
  it('has the one h1 of the page, with its sentence, facts, state and way back', () => {
    inRouter(
      <PageHeader
        back={{ label: 'All trainings', to: '/runs' }}
        title="Small CNN · Training 3"
        status={<StatusLabel kind="done">Completed</StatusLabel>}
        meta="MNIST · 6 epochs"
        sentence="A finished training."
      />
    );
    const headings = screen.getAllByRole('heading', { level: 1 });
    expect(headings).toHaveLength(1);
    expect(headings[0]).toHaveTextContent('Small CNN · Training 3');
    expect(screen.getByRole('link', { name: 'All trainings' })).toHaveAttribute('href', '/runs');
    expect(screen.getByText('Completed')).toBeInTheDocument();
    expect(screen.getByText('MNIST · 6 epochs')).toBeInTheDocument();
    expect(screen.getByText('A finished training.')).toBeInTheDocument();
    expect(primaryButtons()).toHaveLength(0);
  });

  it('shows the primary action as the one filled button next to the title', async () => {
    const onClick = vi.fn();
    inRouter(
      <PageHeader
        title="My networks"
        sentence="Your saved networks."
        primary={{ label: 'New network', icon: <IconPlus size={16} />, onClick }}
      />
    );
    const button = screen.getByRole('button', { name: 'New network' });
    expect(primaryButtons()).toEqual([button]);
    expect(button.closest('[data-action-bar]')).toBeNull();
    await userEvent.click(button);
    expect(onClick).toHaveBeenCalledOnce();
  });

  it('puts the primary action into a floating bar on phones', () => {
    onPhone();
    inRouter(<PageHeader title="My networks" primary={{ label: 'New network', to: '/app' }} />);
    const link = screen.getByRole('link', { name: 'New network' });
    expect(link).toHaveAttribute('href', '/app');
    expect(link.closest('[data-action-bar]')).toHaveAttribute('data-action-bar', 'sticky');
    expect(primaryButtons()).toEqual([link]);
  });

  it('has no accessibility problems', async () => {
    const { container } = inRouter(
      <main>
        <PageHeader
          back={{ label: 'All trainings', to: '/runs' }}
          title="My networks"
          sentence="Your saved networks."
          primary={{ label: 'New network', onClick: vi.fn() }}
        />
      </main>
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('ActionBar', () => {
  it('shows the primary action first and filled, the others as default buttons, the rest in ⋯', async () => {
    inRouter(<ActionBar primary={PREDICT} secondary={SECONDARY} more={MORE} />);
    const bar = document.querySelector('[data-action-bar]')!;
    expect(bar).toHaveAttribute('data-action-bar', 'inline');
    const actions = [...bar.querySelectorAll('button, a')];
    expect(actionNames(bar)).toEqual([
      'Predict',
      'Weights (.pt)',
      'Code (.py)',
      'Load into the editor',
      'More actions',
    ]);
    expect(primaryButtons()).toEqual([actions[0]]);
    expect(actions.slice(1, 4).map((action) => action.getAttribute('data-variant'))).toEqual([
      'default',
      'default',
      'default',
    ]);
    // Links where an action leads somewhere: a download, a page of the app.
    expect(screen.getByRole('link', { name: 'Weights (.pt)' })).toHaveAttribute(
      'href',
      '/weights.pt'
    );
    expect(screen.getByRole('link', { name: 'Load into the editor' })).toHaveAttribute(
      'href',
      '/app'
    );

    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = await screen.findByRole('menu');
    const items = within(menu).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual(['Share', 'Delete']);
    // Deleting in the text colour of errors.
    expect(items[1]).toHaveClass(classes.danger);
    expect(items[0]).not.toHaveClass(classes.danger);
    await userEvent.click(items[1]);
    expect(MORE[1].onClick).toHaveBeenCalledOnce();
  });

  it('is a named group when it has a label, and says what a toggle opens', () => {
    inRouter(
      <ActionBar
        aria-label="Actions of the training"
        primary={{ ...PREDICT, expanded: false, controls: 'predict-panel' }}
      />
    );
    expect(screen.getByRole('group', { name: 'Actions of the training' })).toBeInTheDocument();
    const predict = screen.getByRole('button', { name: 'Predict' });
    expect(predict).toHaveAttribute('aria-expanded', 'false');
    expect(predict).toHaveAttribute('aria-controls', 'predict-panel');
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('floats on phones: the primary action, one icon button and ⋯ with the others', async () => {
    onPhone();
    inRouter(<ActionBar sticky primary={PREDICT} secondary={SECONDARY} more={MORE} />);
    const bar = document.querySelector('[data-action-bar]') as HTMLElement;
    expect(bar).toHaveAttribute('data-action-bar', 'sticky');
    const actions = [...bar.querySelectorAll('button, a')];
    expect(actionNames(bar)).toEqual(['Predict', 'Weights (.pt)', 'More actions']);
    // The secondary action's icon button is named by its label.
    expect(actions[1]).toHaveAccessibleName('Weights (.pt)');
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const items = within(await screen.findByRole('menu')).getAllByRole('menuitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Code (.py)',
      'Load into the editor',
      'Share',
      'Delete',
    ]);
  });

  it('is as compact on phones when it stays in the page', () => {
    onPhone();
    inRouter(<ActionBar primary={PREDICT} secondary={SECONDARY} more={MORE} />);
    const bar = document.querySelector('[data-action-bar]') as HTMLElement;
    expect(bar).toHaveAttribute('data-action-bar', 'inline');
    expect(actionNames(bar)).toEqual(['Predict', 'Weights (.pt)', 'More actions']);
  });

  it('keeps two icon buttons on phones when they hold every action', () => {
    const [weights, code, load] = SECONDARY;
    expect(phoneActions([weights, code], [])).toEqual({ icons: [weights, code], menu: [] });
    expect(phoneActions([weights], [])).toEqual({ icons: [weights], menu: [] });
    expect(phoneActions([load], [])).toEqual({ icons: [], menu: [load] });
    expect(phoneActions([weights, code, load], [])).toEqual({
      icons: [weights],
      menu: [code, load],
    });
    expect(phoneActions([], MORE)).toEqual({ icons: [], menu: MORE });
  });

  it('has no filled button in a view without a primary action', () => {
    const [weights, code] = SECONDARY;
    inRouter(<ActionBar secondary={[weights, code]} more={MORE} />);
    const bar = document.querySelector('[data-action-bar]')!;
    expect(actionNames(bar)).toEqual(['Weights (.pt)', 'Code (.py)', 'More actions']);
    expect(primaryButtons()).toEqual([]);
  });

  it('lets the first secondary action fill the bar on phones when there is no primary one', () => {
    onPhone();
    const [weights, code] = SECONDARY;
    inRouter(<ActionBar sticky secondary={[weights, code]} more={MORE} />);
    const bar = document.querySelector('[data-action-bar]')!;
    expect(actionNames(bar)).toEqual(['Weights (.pt)', 'Code (.py)', 'More actions']);
    // With its text, as a default button.
    expect(screen.getByRole('link', { name: 'Weights (.pt)' })).toHaveTextContent('Weights (.pt)');
    expect(primaryButtons()).toEqual([]);
  });

  it('stays a row in the page on wide screens, also when sticky', () => {
    inRouter(<ActionBar sticky primary={PREDICT} secondary={SECONDARY} />);
    expect(screen.getByRole('link', { name: 'Weights (.pt)' })).toHaveTextContent('Weights (.pt)');
    expect(screen.queryByRole('button', { name: 'More actions' })).toBeNull();
  });

  it('has no accessibility problems, on wide screens and on phones', async () => {
    const { container, unmount } = inRouter(
      <ActionBar aria-label="Actions" primary={PREDICT} secondary={SECONDARY} more={MORE} />
    );
    expect(await axeViolations(container)).toEqual([]);
    unmount();
    onPhone();
    const phone = inRouter(
      <ActionBar sticky primary={PREDICT} secondary={SECONDARY} more={MORE} />
    );
    expect(await axeViolations(phone.container)).toEqual([]);
  });
});

describe('SectionCard', () => {
  it('is a section named by its h2, with its sentence, one action, body and foot', () => {
    render(
      <SectionCard
        title="Plan & usage"
        description="Free plan."
        action={<Button>Compare plans</Button>}
        footer={<Button variant="subtle">Set a budget</Button>}
      >
        <p>10 of 60 CPU min</p>
      </SectionCard>
    );
    const section = screen.getByRole('region', { name: 'Plan & usage' });
    expect(within(section).getByRole('heading', { level: 2 })).toHaveTextContent('Plan & usage');
    expect(within(section).getByText('Free plan.')).toBeInTheDocument();
    expect(within(section).getByText('10 of 60 CPU min')).toBeInTheDocument();
    expect(
      within(section)
        .getAllByRole('button')
        .map((b) => b.textContent)
    ).toEqual(['Compare plans', 'Set a budget']);
  });

  it('has an h3 inside another section, and a danger zone', () => {
    render(<SectionCard order={3} tone="danger" title="Delete account" />);
    const section = screen.getByRole('region', { name: 'Delete account' });
    expect(section).toHaveAttribute('data-tone', 'danger');
    expect(within(section).getByRole('heading', { level: 3 })).toHaveTextContent('Delete account');
  });

  it('has no accessibility problems', async () => {
    const { container } = render(
      <SectionCard
        title="Plan & usage"
        description="Free plan."
        action={<Button>Compare plans</Button>}
        footer={<span>12 trainings left</span>}
      >
        <p>Body</p>
      </SectionCard>
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('EmptyState', () => {
  it('has a title, one sentence and one action, and hides its drawing', () => {
    const { container } = render(
      <EmptyState
        title="No network saved yet"
        text="Start with an example."
        action={<Button>Start with an example</Button>}
        secondary={<Button variant="subtle">How does it work?</Button>}
      />
    );
    expect(screen.getByRole('heading', { level: 2 })).toHaveTextContent('No network saved yet');
    expect(screen.getByText('Start with an example.')).toBeInTheDocument();
    expect(primaryButtons(container)).toHaveLength(1);
    const drawing = container.querySelector('svg[data-art="bricks"]')!;
    expect(drawing).toHaveAttribute('aria-hidden', 'true');
  });

  it('shows the sign of a failure for a list that could not be loaded', () => {
    const { container } = render(
      <EmptyState
        art="error"
        order={3}
        withBorder
        title="Trainings not loaded"
        text="The server did not answer."
        action={<Button variant="default">Try again</Button>}
      />
    );
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent('Trainings not loaded');
    const sign = container.querySelector('svg[data-kind="failed"]')!;
    expect(sign).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('[data-art="bricks"]')).toBeNull();
    expect(primaryButtons(container)).toHaveLength(0);
  });

  it('has no accessibility problems', async () => {
    const { container } = render(
      <EmptyState
        withBorder
        title="No network saved yet"
        text="Start with an example."
        action={<Button>Start with an example</Button>}
      />
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});

describe('dialogs', () => {
  it('set their title in the display face', async () => {
    render(
      <Modal opened onClose={() => {}} title="Delete “Training 3”?">
        <p>The network stays.</p>
      </Modal>
    );
    const dialog = await screen.findByRole('dialog', { name: 'Delete “Training 3”?' });
    expect(within(dialog).getByRole('heading', { level: 2 })).toHaveClass(dialogClasses.title);
  });
});

describe.each(['en', 'de'] as const)('the page of layout blocks in %s', (language) => {
  beforeEach(async () => {
    await i18n.changeLanguage(language);
  });

  it('has one h1 and no accessibility problems', async () => {
    const { container } = inRouter(
      <main>
        <LayoutDemo />
      </main>
    );
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(await axeViolations(container)).toEqual([]);
  });

  it('shows each template, the detail page with its floating action bar', async () => {
    onPhone();
    const { container } = inRouter(
      <main>
        <LayoutDemo />
      </main>
    );
    const sticky = () => container.querySelectorAll('[data-action-bar="sticky"]');
    // The list's primary action floats.
    expect(sticky()).toHaveLength(1);
    await userEvent.click(screen.getByRole('radio', { name: 'Detail' }));
    expect(container.querySelector('[data-template="detail"]')).not.toBeNull();
    expect(sticky()).toHaveLength(1);
    expect(screen.getAllByRole('heading', { level: 1 })[0]).toHaveTextContent(
      'Small CNN (MNIST) · Training 3'
    );
    expect(await axeViolations(container)).toEqual([]);
  });
});
