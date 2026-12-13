import { axeViolations, render, screen } from '@test-utils';
import { StatusGlyph, type StatusKind } from './StatusGlyph';
import { StatusLabel } from './StatusLabel';

const KINDS: StatusKind[] = ['waiting', 'running', 'done', 'failed', 'stopped', 'info', 'warning'];

/** The drawing of a sign without its colour: what is left in grayscale. */
function shape(kind: StatusKind, progress?: number): string {
  const { container, unmount } = render(<StatusGlyph kind={kind} progress={progress} />);
  const svg = container.querySelector('svg')!;
  const drawing = [...svg.querySelectorAll('circle, path, rect')]
    .map((element) =>
      [
        element.tagName,
        ...['d', 'r', 'cy', 'width', 'stroke-dasharray', 'stroke-dashoffset', 'fill'].map(
          (name) => element.getAttribute(name) ?? ''
        ),
      ].join(' ')
    )
    .join('|');
  unmount();
  return drawing;
}

describe('StatusGlyph', () => {
  it('draws every state in a shape of its own, so they differ without colour', () => {
    const shapes = KINDS.map((kind) => shape(kind, kind === 'running' ? 0.4 : undefined));
    expect(new Set(shapes).size).toBe(KINDS.length);
  });

  it('closes its ring and draws its check when a running sign turns done', () => {
    const { container, rerender } = render(<StatusGlyph kind="running" progress={0.75} />);
    const svg = () => container.querySelector('svg')!;
    expect(svg()).not.toHaveAttribute('data-success');
    rerender(<StatusGlyph kind="done" />);
    expect(svg()).toHaveAttribute('data-success');
    // The ring closes from where the arc was.
    expect(svg().querySelector('circle')).toHaveStyle({ '--glyph-from': '0.25' });
    expect(svg().querySelector('path')).toHaveAttribute('pathLength', '1');
  });

  it('is done at once when it was not running', () => {
    const { container, rerender } = render(<StatusGlyph kind="waiting" />);
    rerender(<StatusGlyph kind="done" />);
    expect(container.querySelector('svg')).not.toHaveAttribute('data-success');
    rerender(<StatusGlyph kind="failed" />);
    expect(container.querySelector('svg')).not.toHaveAttribute('data-success');
  });

  it('is hidden from screen readers', () => {
    const { container } = render(<StatusGlyph kind="done" />);
    const svg = container.querySelector('svg')!;
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('focusable', 'false');
    expect(svg).toHaveAttribute('data-kind', 'done');
  });

  it('draws the progress of a running state as an arc, and turns without one', () => {
    const arc = (progress?: number) => {
      const { container, unmount } = render(<StatusGlyph kind="running" progress={progress} />);
      const circles = container.querySelectorAll('circle');
      const circle = circles[circles.length - 1];
      // A dash as long as the ring, pushed back by what is still to do.
      const ring = Number(circle.getAttribute('stroke-dasharray')!.split(' ')[0]);
      const rest = Number(circle.getAttribute('stroke-dashoffset'));
      const turning = container.querySelector('g')!.getAttribute('class');
      unmount();
      return { length: ring - rest, turning };
    };
    const quarter = arc(0.25);
    const most = arc(0.9);
    expect(most.length).toBeGreaterThan(quarter.length * 3);
    expect(quarter.turning).toBeNull();
    expect(arc().turning).toBeTruthy();
  });
});

describe('StatusLabel', () => {
  it('shows the word next to the sign, and quieter detail after it', () => {
    render(
      <StatusLabel kind="running" progress={0.4} detail="Epoch 4/10">
        Running
      </StatusLabel>
    );
    const label = screen.getByText('Running').parentElement!;
    expect(label).toHaveTextContent('RunningEpoch 4/10');
    expect(label).toHaveAttribute('data-kind', 'running');
    expect(label.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
  });

  it('passes on its attributes, e.g. a role for live states', () => {
    render(
      <StatusLabel kind="failed" role="status">
        Failed
      </StatusLabel>
    );
    expect(screen.getByRole('status')).toHaveTextContent('Failed');
  });

  it('has no accessibility problems', async () => {
    render(
      <div>
        {KINDS.map((kind) => (
          <StatusLabel key={kind} kind={kind}>
            {kind}
          </StatusLabel>
        ))}
      </div>
    );
    expect(await axeViolations()).toEqual([]);
  });
});
