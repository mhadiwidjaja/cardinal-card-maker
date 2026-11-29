import { describe, expect, it } from 'vitest';
import { resolveFace } from './resolve';
import { addLayer, clearLayerProp, defaultLayer, deleteLayer, moveLayer, ownEntry, setLayerProp, toggleLayerFlag } from './templateOps';
import type { TemplateDef } from './types';

function fixture(): Record<string, TemplateDef> {
  return {
    base: {
      formatVersion: 1,
      id: 'base',
      faces: {
        front: {
          layers: [
            { id: 'a', type: 'shape', shape: 'rect', rect: [0, 0, 1, 1], fill: 'red' },
            { id: 'b', type: 'text', text: 'x', rect: [0, 0, 1, 1], font: { family: 'serif', size: 10 } },
            { id: 'c', type: 'shape', shape: 'ellipse', rect: [0, 0, 1, 1] },
          ],
        },
      },
    },
    child: { formatVersion: 1, id: 'child', extends: 'base', faces: { front: { layers: [{ id: 'n', type: 'shape', shape: 'rect', rect: [5, 5, 1, 1] }] } } },
  };
}
const ids = (ts: Record<string, TemplateDef>, id: string) => resolveFace(ts, id, 'front')!.layers.map((l) => l.id);
const withT = (ts: Record<string, TemplateDef>, t: TemplateDef) => ({ ...ts, [t.id]: t });

describe('setLayerProp', () => {
  it('edits a layer defined in the template directly', () => {
    const ts = fixture();
    const t = setLayerProp(ts, 'base', 'front', 'a', ['fill'], 'blue');
    expect(t.faces.front!.layers![0]).toMatchObject({ id: 'a', fill: 'blue' });
    expect(ts.base!.faces.front!.layers![0]).toMatchObject({ fill: 'red' });
  });

  it('writes only the changed sub-property as a patch for inherited layers', () => {
    const ts = fixture();
    const t = setLayerProp(ts, 'child', 'front', 'b', ['font', 'size'], 20);
    expect(ownEntry(t, 'front', 'b')).toEqual({ id: 'b', font: { size: 20 } });
    const b = resolveFace(withT(ts, t), 'child', 'front')!.layers[1]!;
    expect(b).toMatchObject({ font: { family: 'serif', size: 20 } });
  });

  it('removes an empty patch when a property is reset', () => {
    const ts = fixture();
    const t1 = setLayerProp(ts, 'child', 'front', 'a', ['fill'], 'green');
    const t2 = setLayerProp(withT(ts, t1), 'child', 'front', 'a', ['fill'], undefined);
    expect(ownEntry(t2, 'front', 'a')).toBeNull();
  });
});

describe('add / delete', () => {
  it('adds after a given layer in a root template', () => {
    const ts = fixture();
    const t = addLayer(ts, 'base', 'front', defaultLayer('shape', 'z', [0, 0, 1, 1]), 'a');
    expect(ids(withT(ts, t), 'base')).toEqual(['a', 'z', 'b', 'c']);
  });

  it('adds after an inherited layer using an anchor', () => {
    const ts = fixture();
    const t = addLayer(ts, 'child', 'front', defaultLayer('text', 'z', [0, 0, 1, 1]), 'a');
    expect(ids(withT(ts, t), 'child')).toEqual(['a', 'z', 'b', 'c', 'n']);
  });

  it('deletes own layers and hides inherited ones', () => {
    const ts = fixture();
    let t = deleteLayer(ts, 'child', 'front', 'n');
    expect(ids(withT(ts, t), 'child')).toEqual(['a', 'b', 'c']);
    t = deleteLayer(withT(ts, t), 'child', 'front', 'b');
    expect(ids(withT(ts, t), 'child')).toEqual(['a', 'c']);
    expect(ids(ts, 'base')).toEqual(['a', 'b', 'c']);
  });
});

describe('moveLayer', () => {
  it('reorders a root template physically', () => {
    const ts = fixture();
    const t = moveLayer(ts, 'base', 'front', 'a', 1);
    expect(ids(withT(ts, t), 'base')).toEqual(['b', 'a', 'c']);
    expect(t.faces.front!.layers!.every((l) => l.after === undefined && l.before === undefined)).toBe(true);
  });

  it('reorders inherited layers in a child without touching the parent', () => {
    const ts = fixture();
    let cur = ts;
    cur = withT(cur, moveLayer(cur, 'child', 'front', 'n', -1));
    expect(ids(cur, 'child')).toEqual(['a', 'b', 'n', 'c']);
    cur = withT(cur, moveLayer(cur, 'child', 'front', 'n', -1));
    cur = withT(cur, moveLayer(cur, 'child', 'front', 'n', -1));
    expect(ids(cur, 'child')).toEqual(['n', 'a', 'b', 'c']);
    cur = withT(cur, moveLayer(cur, 'child', 'front', 'c', -1));
    expect(ids(cur, 'child')).toEqual(['n', 'a', 'c', 'b']);
    expect(ids(cur, 'base')).toEqual(['a', 'b', 'c']);
  });

  it('does nothing at the ends', () => {
    const ts = fixture();
    expect(moveLayer(ts, 'base', 'front', 'c', 1)).toBe(ts.base);
  });
});

describe('toggleLayerFlag', () => {
  const flags = (ts: Record<string, TemplateDef>, t: TemplateDef, id: string) => {
    const l = resolveFace(withT(ts, t), t.id, 'front')!.layers.find((x) => x.id === id)!;
    return { hidden: !!l.hidden, locked: !!l.locked };
  };
  it('hides and shows a layer, leaving no setting behind', () => {
    const ts = fixture();
    const on = toggleLayerFlag(ts, 'base', 'front', 'a', 'hidden');
    expect(flags(ts, on, 'a').hidden).toBe(true);
    const off = toggleLayerFlag(withT(ts, on), 'base', 'front', 'a', 'hidden');
    expect(flags(ts, off, 'a').hidden).toBe(false);
    expect('hidden' in off.faces.front!.layers![0]!).toBe(false);
  });
  it('can show an inherited layer that the base template hides', () => {
    const ts = fixture();
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['hidden'], true);
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['locked'], true);
    const shown = toggleLayerFlag(ts, 'child', 'front', 'b', 'hidden');
    expect(flags(ts, shown, 'b')).toEqual({ hidden: false, locked: true });
    expect(ownEntry(shown, 'front', 'b')).toEqual({ id: 'b', hidden: false });
    const unlocked = toggleLayerFlag(ts, 'child', 'front', 'b', 'locked');
    expect(flags(ts, unlocked, 'b').locked).toBe(false);
  });
  it('removes its own patch when the base template does not set the flag', () => {
    const ts = fixture();
    const on = toggleLayerFlag(ts, 'child', 'front', 'a', 'locked');
    expect(ownEntry(on, 'front', 'a')).toEqual({ id: 'a', locked: true });
    const off = toggleLayerFlag(withT(ts, on), 'child', 'front', 'a', 'locked');
    expect(ownEntry(off, 'front', 'a')).toBeNull();
  });
});

describe('clearLayerProp', () => {
  const layer = (ts: Record<string, TemplateDef>, t: TemplateDef, id: string) => resolveFace(withT(ts, t), t.id, 'front')!.layers.find((x) => x.id === id)! as unknown as Record<string, unknown>;
  const withStyles = () => {
    const ts = fixture();
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['stroke'], { color: '#fff', width: 4 });
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['shadow'], { color: '#000', blur: 4 });
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['background'], { color: '#fff', border: { color: '#000', width: 2 } });
    ts.base = setLayerProp(ts, 'base', 'front', 'b', ['rotate'], 5);
    return ts;
  };
  it('turns off an outline, shadow and background that the base template sets', () => {
    const ts = withStyles();
    let t = clearLayerProp(ts, 'child', 'front', 'b', ['stroke']);
    t = clearLayerProp(withT(ts, t), 'child', 'front', 'b', ['shadow']);
    t = clearLayerProp(withT(ts, t), 'child', 'front', 'b', ['background']);
    const b = layer(ts, t, 'b');
    expect(b.stroke).toBeUndefined();
    expect(b.shadow).toBeUndefined();
    expect(b.background).toBeUndefined();
  });
  it('sets a number back to its default even when the base template sets another value', () => {
    const ts = withStyles();
    expect(layer(ts, clearLayerProp(ts, 'child', 'front', 'b', ['rotate']), 'b').rotate).toBeUndefined();
  });
  it('turns off part of an inherited setting', () => {
    const ts = withStyles();
    const t = clearLayerProp(ts, 'child', 'front', 'b', ['background', 'border']);
    expect(layer(ts, t, 'b').background).toMatchObject({ color: '#fff', border: null });
  });
  it('only removes its own setting when nothing is inherited', () => {
    const ts = fixture();
    const on = setLayerProp(ts, 'child', 'front', 'a', ['stroke'], { color: '#000', width: 2 });
    const off = clearLayerProp(withT(ts, on), 'child', 'front', 'a', ['stroke']);
    expect(ownEntry(off, 'front', 'a')).toBeNull();
    const own = clearLayerProp(ts, 'base', 'front', 'a', ['fill']);
    expect('fill' in own.faces.front!.layers![0]!).toBe(false);
  });
});
