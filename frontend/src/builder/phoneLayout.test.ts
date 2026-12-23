import {
  bracketLanes,
  LANE_START,
  LANE_STEP,
  PHONE_GAP,
  PHONE_MARGIN,
  PHONE_NODE_HEIGHT,
  PHONE_TOP,
  phoneLayout,
  phoneOrder,
} from './phoneLayout';

const nodes = (...ids: string[]) => ids.map((id) => ({ id }));
const edge = (source: string, target: string) => ({ id: `${source}-${target}`, source, target });

describe('the order of the layers on a phone', () => {
  it('follows the data, also when the layers were added in another order', () => {
    expect(phoneOrder(nodes('c', 'a', 'b'), [edge('a', 'b'), edge('b', 'c')])).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('keeps a branch together before the next one starts', () => {
    // in → a1 → a2 → merge, in → b1 → b2 → merge: not in, a1, b1, a2, b2.
    const order = phoneOrder(nodes('in', 'a1', 'b1', 'a2', 'b2', 'merge'), [
      edge('in', 'a1'),
      edge('in', 'b1'),
      edge('a1', 'a2'),
      edge('b1', 'b2'),
      edge('a2', 'merge'),
      edge('b2', 'merge'),
    ]);
    expect(order).toEqual(['in', 'a1', 'a2', 'b1', 'b2', 'merge']);
  });

  it('places layers without connections in the order of the network', () => {
    expect(phoneOrder(nodes('x', 'y'), [])).toEqual(['x', 'y']);
  });
});

describe('the lanes of connections that skip layers', () => {
  it('draws connections to the next layer as lines, others in lanes, nested ones outside', () => {
    // A U-Net in small: e1 → e2 → bottom → d2 → d1, with skips e2 → d2 and e1 → d1.
    const order = ['e1', 'e2', 'bottom', 'd2', 'd1'];
    const lanes = bracketLanes(order, [
      edge('e1', 'e2'),
      edge('e2', 'bottom'),
      edge('bottom', 'd2'),
      edge('d2', 'd1'),
      edge('e2', 'd2'),
      edge('e1', 'd1'),
    ]);
    expect([...lanes]).toEqual([
      ['e2-d2', 0],
      ['e1-d1', 1],
    ]);
  });

  it('shares a lane between connections that do not overlap', () => {
    const lanes = bracketLanes(['a', 'b', 'c', 'd', 'e', 'f'], [edge('a', 'c'), edge('d', 'f')]);
    expect(lanes.get('a-c')).toBe(0);
    expect(lanes.get('d-f')).toBe(0);
  });
});

describe('the phone layout', () => {
  it('stacks the layers at the full width, with room on the right for the lanes', () => {
    const layout = phoneLayout(
      [{ id: 'a', measured: { height: 80 } }, { id: 'b' }, { id: 'c' }],
      [edge('a', 'b'), edge('b', 'c'), edge('a', 'c')],
      390
    );
    expect(layout.order).toEqual(['a', 'b', 'c']);
    expect(layout.nodeWidth).toBe(390 - 2 * PHONE_MARGIN - LANE_START - LANE_STEP);
    expect(layout.positions.get('a')).toEqual({ x: PHONE_MARGIN, y: PHONE_TOP });
    expect(layout.positions.get('b')).toEqual({ x: PHONE_MARGIN, y: PHONE_TOP + 80 + PHONE_GAP });
    expect(layout.positions.get('c')!.y).toBe(PHONE_TOP + 80 + PHONE_NODE_HEIGHT + 2 * PHONE_GAP);
    expect(layout.lanes.get('a-c')).toBe(0);
    expect(layout.laneX(0)).toBe(PHONE_MARGIN + layout.nodeWidth + LANE_START);
  });
});
