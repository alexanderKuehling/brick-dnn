import { render, screen } from '@test-utils';
import { Modal } from '@mantine/core';
import { DURATION, exitDuration, MOTION_VARIABLES, slideIn, useOpenedAfterMount } from './motion';
import { cssVariablesResolver, theme } from './theme';

describe('motion tokens', () => {
  it('gives CSS the same durations Mantine gets', () => {
    expect(MOTION_VARIABLES['--bd-t1']).toBe(`${DURATION.t1}ms`);
    expect(MOTION_VARIABLES['--bd-t4']).toBe(`${DURATION.t4}ms`);
    const resolved = cssVariablesResolver({} as never).variables;
    expect(resolved['--bd-t2']).toBe('200ms');
    expect(resolved['--bd-ease']).toBe('cubic-bezier(0.22, 0.8, 0.24, 1)');
  });

  it('lets things leave in 0.7 of the time they came in, to 10 ms', () => {
    expect(exitDuration(DURATION.t2)).toBe(140);
    expect(exitDuration(DURATION.t3)).toBe(220);
  });

  it('moves drawers by their side, 24 px, instead of across the screen', () => {
    expect(slideIn.out.transform).toContain('--bd-drawer-from');
    const drawer = theme.components?.Drawer?.defaultProps as { transitionProps: unknown };
    expect(drawer.transitionProps).toMatchObject({ transition: slideIn, duration: DURATION.t3 });
  });
});

function MountedOpen() {
  const shown = useOpenedAfterMount(true);
  return (
    <Modal opened={shown} onClose={() => {}} title="Share">
      Body
    </Modal>
  );
}

describe('useOpenedAfterMount', () => {
  it('opens a dialog that mounts open, after its first render', () => {
    render(<MountedOpen />);
    expect(screen.getByRole('dialog', { name: 'Share' })).toBeInTheDocument();
  });
});
