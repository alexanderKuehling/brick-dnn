import { render, screen, userEvent } from '@test-utils';
import { vi } from 'vitest';
import { Toolbar } from './Toolbar';
import classes from './Toolbar.module.css';

function renderToolbar(over: Partial<React.ComponentProps<typeof Toolbar>> = {}) {
  const props: React.ComponentProps<typeof Toolbar> = {
    name: 'MLP',
    onNameChange: vi.fn(),
    analysis: null,
    analyzing: false,
    analysisError: null,
    empty: false,
    examples: [],
    saving: false,
    isSaved: true,
    onLoadExample: vi.fn(),
    onNew: vi.fn(),
    onImport: vi.fn(),
    onExportJson: vi.fn(),
    onTidy: vi.fn(),
    onSave: vi.fn(),
    onShowCode: vi.fn(),
    onExportPython: vi.fn(),
    onTrain: vi.fn(),
    train: { kind: 'ready' },
    onShowSummary: vi.fn(),
    onOpenPalette: vi.fn(),
    onOpenInspector: vi.fn(),
    ...over,
  };
  render(<Toolbar {...props} />);
  return props;
}

describe('Toolbar', () => {
  it('exports the script with the labelled button and, on the narrowest phones, the icon', async () => {
    const props = renderToolbar();
    await userEvent.click(screen.getByRole('button', { name: 'Export .py' }));
    await userEvent.click(screen.getByRole('button', { name: 'Download the PyTorch script' }));
    expect(props.onExportPython).toHaveBeenCalledTimes(2);
  });

  it('makes Train the main action, apart from the secondary ones', async () => {
    const props = renderToolbar({ train: { kind: 'chooseData' } });
    const train = screen.getByRole('button', { name: 'Train Then choose the data' });
    expect(train).toHaveAttribute('data-variant', 'filled');
    expect(train).toHaveAttribute('data-tour', 'train');
    // Exporting the code is secondary now, like Code and File: buttons without a frame.
    for (const name of ['Export .py', 'Code', 'File']) {
      expect(screen.getByRole('button', { name })).toHaveAttribute('data-variant', 'subtle');
    }
    // A divider sets it apart, and nothing but the panel toggle follows it.
    expect(train.closest('div')?.previousElementSibling).toHaveClass('mantine-Divider-root');
    await userEvent.click(train);
    expect(props.onTrain).toHaveBeenCalledTimes(1);
  });

  it('lets secondary labels give way to icons instead of cutting them off', () => {
    renderToolbar({ onShare: vi.fn() });
    // The toolbar is the container its buttons measure (Toolbar.module.css), not the window.
    const toolbar = screen
      .getByRole('textbox', { name: 'Network name' })
      .closest(`.${classes.toolbar}`);
    expect(toolbar).not.toBeNull();
    // Each keeps its name for screen readers when only its icon is shown.
    for (const [name, root, label] of [
      ['Share', classes.compact, classes.compactLabel],
      ['Code', classes.compact, classes.compactLabel],
      ['Export .py', classes.exportCompact, classes.exportCompactLabel],
    ]) {
      const button = screen.getByRole('button', { name });
      expect(button).toHaveClass(root);
      expect(button.querySelector('.mantine-Button-label')).toHaveClass(label);
    }
    // Train never gives up its label.
    const train = screen.getByRole('button', { name: 'Train' });
    expect(train.className).not.toMatch(/compact/i);
  });

  it('moves Share, Save and Export into the File menu where the row is too narrow', async () => {
    const props = renderToolbar({ onShare: vi.fn() });
    const toolbar = screen
      .getByRole('textbox', { name: 'Network name' })
      .closest(`.${classes.toolbar}`);
    // The bar's buttons give way (Toolbar.module.css) …
    expect(screen.getByRole('button', { name: 'Share' })).toHaveClass(classes.overflows);
    expect(screen.getByRole('button', { name: 'Save to account' })).toHaveClass(classes.overflows);
    expect(screen.getByRole('button', { name: 'Export .py' })).toHaveClass(classes.exportOverflows);
    // … to the items of the menu, which opens inside the toolbar, so that the same container
    // queries decide about both.
    await userEvent.click(screen.getByRole('button', { name: 'File' }));
    const menu = await screen.findByRole('menu');
    expect(toolbar).toContainElement(menu);
    expect(screen.getByRole('menuitem', { name: 'Share…' })).toHaveClass(classes.overflowItem);
    expect(screen.getByRole('menuitem', { name: 'Save to account' })).toHaveClass(
      classes.overflowItem
    );
    const exportItem = screen.getByRole('menuitem', { name: 'Export .py' });
    expect(exportItem).toHaveClass(classes.exportItem);
    await userEvent.click(exportItem);
    expect(props.onExportPython).toHaveBeenCalledTimes(1);
  });

  it('shows why the network cannot be trained yet', () => {
    renderToolbar({ train: { kind: 'problems', count: 2 } });
    expect(screen.getByRole('button', { name: 'Train Fix 2 problems first' })).toBeDisabled();
  });

  it('shows no Train to viewers', () => {
    renderToolbar({ readOnly: true });
    expect(screen.queryByRole('button', { name: /Train/ })).not.toBeInTheDocument();
  });

  it('scrolls the file menu when the examples are longer than the screen', async () => {
    const examples = Array.from({ length: 20 }, (_, i) => ({
      id: `example_${i}`,
      name: `Example ${i}`,
      description: 'A network to start from.',
      order: i,
      graph: { version: 1 as const, nodes: [], edges: [] },
    }));
    const props = renderToolbar({ examples });
    await userEvent.click(screen.getByRole('button', { name: 'File' }));
    const menu = await screen.findByRole('menu');
    // jsdom cannot compute dvh units, so read the style as written.
    expect(menu.getAttribute('style')).toContain('overflow-y: auto');
    expect(menu.getAttribute('style')).toContain('max-height: calc(100dvh - 5rem)');
    await userEvent.click(screen.getByRole('menuitem', { name: /Example 19/ }));
    expect(props.onLoadExample).toHaveBeenCalledWith(examples[19]);
  });

  it('names the live state also where only its dot is shown', () => {
    renderToolbar({ live: 'offline' });
    expect(screen.getByRole('status', { name: 'Offline – changes will sync' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save to account' })).not.toBeInTheDocument();
  });
});
