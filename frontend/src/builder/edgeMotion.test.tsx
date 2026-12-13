import { render } from '@test-utils';
import { ReactFlowProvider } from '@xyflow/react';
import { vi } from 'vitest';
import type { LayerSpec } from '@/api/types';
import {
  canvasMoving,
  markAdded,
  markDrawn,
  onCanvasMoving,
  setCanvasMoving,
  takeAdded,
  takeDrawn,
} from './edgeMotion';
import { portAnswer } from './LayerNode';
import { MotionPath } from './MotionEdge';

describe('motion on the canvas', () => {
  it('draws only connections and settles only layers the user has just made', () => {
    expect(takeDrawn('e-a-b')).toBe(false);
    markDrawn('e-a-b');
    expect(takeDrawn('e-a-b')).toBe(true);
    markAdded('conv');
    expect(takeAdded('conv')).toBe(true);
    expect(takeAdded('other')).toBe(false);
    vi.useFakeTimers();
    try {
      markDrawn('e-c-d');
      vi.advanceTimersByTime(1500);
      expect(takeDrawn('e-c-d')).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('tells the flowing connections when the canvas moves and stops', () => {
    const listener = vi.fn();
    const stop = onCanvasMoving(listener);
    setCanvasMoving(true);
    setCanvasMoving(true);
    expect(canvasMoving()).toBe(true);
    setCanvasMoving(false);
    expect(listener.mock.calls).toEqual([[true], [false]]);
    stop();
  });

  it('shows a flowing connection in the accent instead of a dot with less motion', () => {
    vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    try {
      const { container } = render(
        <ReactFlowProvider>
          <svg>
            <MotionPath id="e-a-b" path="M 0,0 L 100,0" flowing />
          </svg>
        </ReactFlowProvider>
      );
      const path = container.querySelector('path.react-flow__edge-path')!;
      expect(path.getAttribute('class')).toMatch(/flowing/);
      expect(container.querySelector('[class*="flowDot"]')).toBeNull();
    } finally {
      vi.mocked(window.matchMedia).mockImplementation((query: string) => ({
        matches: false,
        media: query,
        onchange: null,
        addListener: vi.fn(),
        removeListener: vi.fn(),
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        dispatchEvent: vi.fn(),
      }));
    }
  });
});

describe('ports while a connection is drawn', () => {
  const spec = (type: string, inputs: boolean) =>
    ({
      type,
      label: type,
      category: 'basic',
      params: [],
      inputs: inputs ? 1 : 0,
    }) as unknown as LayerSpec;
  const specs = { Input: spec('Input', false), Linear: spec('Linear', true) };
  const drawing = (side: string, id: string, type: string) => JSON.stringify([side, id, type]);

  it('answer on the other side: inputs fit an output, or step back', () => {
    const yes = () => true;
    const no = () => false;
    expect(portAnswer(null, 'b', specs.Linear, specs, yes)).toBeNull();
    expect(portAnswer(drawing('source', 'b', 'Linear'), 'b', specs.Linear, specs, yes)).toBeNull();
    expect(portAnswer(drawing('source', 'a', 'Input'), 'b', specs.Linear, specs, yes)).toEqual({
      side: 'target',
      fit: 'fit',
      reason: null,
    });
    expect(portAnswer(drawing('target', 'b', 'Linear'), 'a', specs.Input, specs, no)).toMatchObject(
      {
        side: 'source',
        fit: 'unfit',
      }
    );
  });
});
