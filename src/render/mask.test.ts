import { describe, expect, it } from 'vitest';
import type { Layer, Pt } from '../model/types';
import { indexLayers, insetOutline, insetPolygon, intersectRects, layerOutline, maskOutline, outlineBounds, outlinePath } from './mask';

const square: Pt[] = [
  [0, 0],
  [100, 0],
  [100, 100],
  [0, 100],
];
const close = (pts: Pt[]) => pts.map(([x, y]) => [Math.round(x * 100) / 100, Math.round(y * 100) / 100]);

describe('insetPolygon', () => {
  it('moves every edge of a square inwards, whichever way round it is drawn', () => {
    expect(close(insetPolygon(square, 10))).toEqual([
      [10, 10],
      [90, 10],
      [90, 90],
      [10, 90],
    ]);
    expect(close(insetPolygon([...square].reverse(), 10))).toEqual([
      [10, 90],
      [90, 90],
      [90, 10],
      [10, 10],
    ]);
  });
  it('keeps slanted edges parallel', () => {
    // A box with a cut corner, like a card's rules area.
    const pts: Pt[] = [
      [0, 0],
      [80, 0],
      [100, 20],
      [100, 100],
      [0, 100],
    ];
    const inner = insetPolygon(pts, 5);
    const d = (a: Pt, b: Pt, p: Pt) => Math.abs((b[1] - a[1]) * p[0] - (b[0] - a[0]) * p[1] + b[0] * a[1] - b[1] * a[0]) / Math.hypot(b[1] - a[1], b[0] - a[0]);
    // The slanted edge of the inset shape is 5 px from the original slanted edge.
    expect(d(pts[1]!, pts[2]!, inner[1]!)).toBeCloseTo(5);
    expect(d(pts[1]!, pts[2]!, inner[2]!)).toBeCloseTo(5);
  });
});

describe('mask outlines', () => {
  const rules: Layer = { id: 'rules', type: 'text', text: '', font: { family: 'serif', size: 10 }, polygon: square.map(([x, y]) => [x + 50, y + 200] as Pt) };
  const logo: Layer = { id: 'logo', type: 'image', src: 'logos/{subtype}.svg', rect: [40, 180, 140, 140], mask: { layer: 'rules' } };
  const group: Layer = { id: 'g', type: 'group', offset: [10, 20], layers: [{ ...logo, id: 'inner' }] };

  it('uses another layer’s shape', () => {
    const index = indexLayers([rules, logo]);
    const o = maskOutline({ layer: 'rules' }, null, [0, 0], index)!;
    expect(o).toEqual({ kind: 'polygon', points: (rules as { polygon: Pt[] }).polygon });
  });
  it('allows for the offset of a group the picture is in', () => {
    const index = indexLayers([rules, group]);
    // Inside the group, coordinates start at (10, 20); the mask is moved back by that much.
    const o = maskOutline({ layer: 'rules' }, null, [10, 20], index)!;
    expect(outlineBounds(o)).toEqual([40, 180, 100, 100]);
  });
  it('shrinks by the inset', () => {
    const index = indexLayers([rules]);
    expect(outlineBounds(maskOutline({ layer: 'rules', inset: 8 }, null, [0, 0], index)!)).toEqual([58, 208, 84, 84]);
  });
  it('can be a shape of its own, using the layer’s box when it has no rect', () => {
    const index = indexLayers([]);
    expect(maskOutline({ shape: 'ellipse' }, [0, 0, 40, 20], [0, 0], index)).toEqual({ kind: 'ellipse', rect: [0, 0, 40, 20] });
    expect(maskOutline({ shape: 'roundrect', radius: 6, inset: 2 }, [0, 0, 40, 20], [0, 0], index)).toEqual({ kind: 'rect', rect: [2, 2, 36, 16], radius: 4 });
  });
  it('is missing for a layer that does not exist', () => {
    expect(maskOutline({ layer: 'nope' }, null, [0, 0], indexLayers([rules]))).toBeNull();
  });
  it('gives each kind of layer an outline, a clipped group its clip', () => {
    const index = indexLayers([rules]);
    expect(layerOutline({ id: 's', type: 'shape', shape: 'ellipse', rect: [1, 2, 3, 4] }, index)).toEqual({ kind: 'ellipse', rect: [1, 2, 3, 4] });
    expect(layerOutline({ id: 's', type: 'shape', shape: 'roundrect', rect: [1, 2, 3, 4], radius: 2 }, index)).toEqual({ kind: 'rect', rect: [1, 2, 3, 4], radius: 2 });
    const clipped: Layer = { id: 'c', type: 'group', offset: [5, 5], clip: { shape: 'rect', rect: [0, 0, 10, 10] }, layers: [] };
    expect(outlineBounds(layerOutline(clipped, index)!)).toEqual([5, 5, 10, 10]);
  });
  it('does not loop forever when a group is clipped to itself', () => {
    const self: Layer = { id: 'loop', type: 'group', clip: { layer: 'loop' }, layers: [] };
    expect(maskOutline({ layer: 'loop' }, null, [0, 0], indexLayers([self]))).toBeNull();
  });
});

describe('helpers', () => {
  it('insets rectangles and rounds off the corner radius', () => {
    expect(insetOutline({ kind: 'rect', rect: [0, 0, 10, 10], radius: 3 }, 4)).toEqual({ kind: 'rect', rect: [4, 4, 2, 2], radius: 0 });
  });
  it('intersects boxes', () => {
    expect(intersectRects([0, 0, 10, 10], [5, 5, 10, 10])).toEqual([5, 5, 5, 5]);
    expect(intersectRects([0, 0, 10, 10], [20, 20, 1, 1])).toBeNull();
  });
  it('writes SVG paths for the editor', () => {
    expect(outlinePath({ kind: 'polygon', points: [[0, 0], [1, 0], [1, 1]] })).toBe('M0,0L1,0L1,1Z');
    expect(outlinePath({ kind: 'rect', rect: [0, 0, 4, 2], radius: 0 })).toBe('M0,0h4v2h-4Z');
  });
});
