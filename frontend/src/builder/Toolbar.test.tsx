import { render, screen, userEvent } from '@test-utils';
import { vi } from 'vitest';
import { Toolbar } from './Toolbar';
import classes from './Toolbar.module.css';

function renderToolbar(over: Partial<React.ComponentProps<typeof Toolbar>> = {}) {
  const props: React.ComponentProps<typeof Toolbar> = {
    analysis: null,
    analyzing: false,
    analysisError: null,
    empty: false,
    saving: false,
    isSaved: true,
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
    // Exporting the code is secondary now, like Code and ⋯: buttons without a frame.
    for (const name of ['Export .py', 'Code', 'More actions']) {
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
    const toolbar = screen.getByRole('button', { name: 'Code' }).closest(`.${classes.toolbar}`);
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

  it('moves Share, Save and Export into the ⋯ menu where the row is too narrow', async () => {
    const props = renderToolbar({ onShare: vi.fn(), isSaved: false });
    const toolbar = screen.getByRole('button', { name: 'Code' }).closest(`.${classes.toolbar}`);
    // The bar's buttons give way (Toolbar.module.css) …
    expect(screen.getByRole('button', { name: 'Share' })).toHaveClass(classes.overflows);
    expect(screen.getByRole('button', { name: 'Save to account' })).toHaveClass(
      classes.saveOverflows
    );
    expect(screen.getByRole('button', { name: 'Export .py' })).toHaveClass(classes.exportOverflows);
    // … to the items of the menu, which opens inside the toolbar, so that the same container
    // queries decide about both.
    await userEvent.click(screen.getByRole('button', { name: 'More actions' }));
    const menu = await screen.findByRole('menu');
    expect(toolbar).toContainElement(menu);
    expect(screen.getByRole('menuitem', { name: 'Share…' })).toHaveClass(classes.overflowItem);
    expect(screen.getByRole('menuitem', { name: 'Save to account' })).toHaveClass(classes.saveItem);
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

  it('says whether the network is saved, with Save next to "Unsaved"', async () => {
    const props = renderToolbar({ isSaved: false });
    expect(screen.getByText('Unsaved')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Save to account' }));
    expect(props.onSave).toHaveBeenCalledTimes(1);
  });

  it('shows "Saved" without a button once everything is saved', () => {
    renderToolbar({ isSaved: true });
    expect(screen.getByText('Saved')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save to account' })).not.toBeInTheDocument();
  });

  it('names the live state also where only its dot is shown', () => {
    renderToolbar({ live: 'offline' });
    expect(screen.getByRole('status', { name: 'Offline – changes will sync' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save to account' })).not.toBeInTheDocument();
  });
});
