import type { Layer, Mask, Pt, Rect } from '../model/types';

/**
 * Masks: the outline a picture (or a group) is cut to. Pure geometry, shared by the renderer
 * (which clips to it) and the template editor (which draws it).
 */

export type Outline = { kind: 'rect'; rect: Rect; radius: number } | { kind: 'ellipse'; rect: Rect } | { kind: 'polygon'; points: Pt[] };

/** Every layer of a face by id, with where its coordinates start (the offsets of the groups it is in). */
export type LayerIndex = Map<string, { layer: Layer; offset: Pt }>;

export function indexLayers(layers: Layer[], offset: Pt = [0, 0], out: LayerIndex = new Map()): LayerIndex {
  for (const l of layers) {
    if (!out.has(l.id)) out.set(l.id, { layer: l, offset });
    if (l.type === 'group') {
      const o = l.offset ?? [0, 0];
      indexLayers(l.layers ?? [], [offset[0] + o[0], offset[1] + o[1]], out);
    }
  }
  return out;
}

/**
 * A layer's own outline, in the coordinates it is written in: a text area, a shape, a picture's box…
 * `origin` is where those coordinates start on the card (only needed for a group clipped to another layer).
 */
export function layerOutline(layer: Layer, index: LayerIndex, depth = 0, origin: Pt = [0, 0]): Outline | null {
  switch (layer.type) {
    case 'text':
      if (layer.polygon && layer.polygon.length >= 3) return { kind: 'polygon', points: layer.polygon };
      return layer.rect ? { kind: 'rect', rect: layer.rect, radius: 0 } : null;
    case 'shape':
      if (layer.shape === 'polygon') return (layer.points?.length ?? 0) >= 3 ? { kind: 'polygon', points: layer.points! } : null;
      if (!layer.rect) return null;
      if (layer.shape === 'ellipse') return { kind: 'ellipse', rect: layer.rect };
      return { kind: 'rect', rect: layer.rect, radius: layer.shape === 'roundrect' ? (layer.radius ?? 0) : 0 };
    case 'image':
      return layer.rect ? { kind: 'rect', rect: layer.rect, radius: layer.radius ?? 0 } : null;
    case 'icons':
      return layer.rect ? { kind: 'rect', rect: layer.rect, radius: 0 } : null;
    case 'group': {
      // A group's outline is its clip, which is written inside the group (after its offset).
      if (!layer.clip || depth > 5) return null;
      const o = layer.offset ?? [0, 0];
      const inner = maskOutline(layer.clip, null, [origin[0] + o[0], origin[1] + o[1]], index, depth + 1);
      return inner && shiftOutline(inner, o);
    }
  }
  return null;
}

/**
 * The outline of a mask, in the coordinates of the layer that uses it.
 * `at` is where those coordinates start on the card (the offsets of the groups the layer is in);
 * `ownBox` is the layer's own box, for a mask shape without a rect of its own.
 */
export function maskOutline(mask: Mask, ownBox: Rect | null, at: Pt, index: LayerIndex, depth = 0): Outline | null {
  let out: Outline | null = null;
  if ('layer' in mask) {
    const found = index.get(mask.layer);
    if (!found || depth > 5) return null;
    const own = layerOutline(found.layer, index, depth + 1, found.offset);
    out = own && shiftOutline(own, [found.offset[0] - at[0], found.offset[1] - at[1]]);
  } else {
    const rect = mask.rect ?? ownBox;
    if (mask.shape === 'polygon') out = (mask.points?.length ?? 0) >= 3 ? { kind: 'polygon', points: mask.points! } : null;
    else if (!rect) out = null;
    else if (mask.shape === 'ellipse') out = { kind: 'ellipse', rect };
    else out = { kind: 'rect', rect, radius: mask.shape === 'roundrect' ? (mask.radius ?? 0) : 0 };
  }
  return out && mask.inset ? insetOutline(out, mask.inset) : out;
}

export function shiftOutline(o: Outline, [dx, dy]: Pt): Outline {
  if (dx === 0 && dy === 0) return o;
  if (o.kind === 'polygon') return { kind: 'polygon', points: o.points.map(([x, y]) => [x + dx, y + dy] as Pt) };
  return { ...o, rect: [o.rect[0] + dx, o.rect[1] + dy, o.rect[2], o.rect[3]] };
}

/** The outline moved inwards by `d` on every side (outwards when negative). */
export function insetOutline(o: Outline, d: number): Outline {
  if (o.kind === 'polygon') return { kind: 'polygon', points: insetPolygon(o.points, d) };
  const [x, y, w, h] = normalizeRect(o.rect);
  const rect: Rect = [x + d, y + d, Math.max(0, w - 2 * d), Math.max(0, h - 2 * d)];
  return o.kind === 'rect' ? { kind: 'rect', rect, radius: Math.max(0, o.radius - d) } : { kind: 'ellipse', rect };
}

/**
 * Moves each edge of a polygon inwards by `d`: every corner moves along the line halfway between its two
 * edges, so the edges stay parallel to the originals. Works for the convex and gently concave boxes cards use.
 */
export function insetPolygon(points: Pt[], d: number): Pt[] {
  const n = points.length;
  if (n < 3 || d === 0) return points;
  // Clockwise or anticlockwise decides which side "inwards" is.
  let area = 0;
  for (let i = 0; i < n; i++) {
    const [x1, y1] = points[i]!;
    const [x2, y2] = points[(i + 1) % n]!;
    area += x1 * y2 - x2 * y1;
  }
  const sign = area > 0 ? 1 : -1;
  const normal = (a: Pt, b: Pt): Pt => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    // Rotated 90°, towards the inside.
    return [(-dy / len) * sign, (dx / len) * sign];
  };
  return points.map((p, i) => {
    const prev = points[(i - 1 + n) % n]!;
    const next = points[(i + 1) % n]!;
    const n1 = normal(prev, p);
    const n2 = normal(p, next);
    const cos = n1[0] * n2[0] + n1[1] * n2[1];
    // Very sharp corners would move far away; limit them like a mitre limit.
    const k = d / Math.max(0.25, 1 + cos);
    return [p[0] + (n1[0] + n2[0]) * k, p[1] + (n1[1] + n2[1]) * k] as Pt;
  });
}

export function outlineBounds(o: Outline): Rect {
  if (o.kind !== 'polygon') return normalizeRect(o.rect);
  const xs = o.points.map((p) => p[0]);
  const ys = o.points.map((p) => p[1]);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return [x, y, Math.max(...xs) - x, Math.max(...ys) - y];
}

export function intersectRects(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a[0], b[0]);
  const y0 = Math.max(a[1], b[1]);
  const x1 = Math.min(a[0] + a[2], b[0] + b[2]);
  const y1 = Math.min(a[1] + a[3], b[1] + b[3]);
  return x1 > x0 && y1 > y0 ? [x0, y0, x1 - x0, y1 - y0] : null;
}

function normalizeRect([x, y, w, h]: Rect): Rect {
  return [w < 0 ? x + w : x, h < 0 ? y + h : y, Math.abs(w), Math.abs(h)];
}

/** Draws the outline as the current path, ready to fill, stroke or clip. */
export function traceOutline(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, o: Outline) {
  ctx.beginPath();
  if (o.kind === 'polygon') {
    o.points.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
    ctx.closePath();
    return;
  }
  const [x, y, w, h] = normalizeRect(o.rect);
  if (o.kind === 'ellipse') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
  else if (o.radius > 0) ctx.roundRect(x, y, w, h, Math.min(o.radius, w / 2, h / 2));
  else ctx.rect(x, y, w, h);
}

/** An SVG path for the editor overlay. */
export function outlinePath(o: Outline): string {
  if (o.kind === 'polygon') return 'M' + o.points.map(([x, y]) => `${x},${y}`).join('L') + 'Z';
  const [x, y, w, h] = normalizeRect(o.rect);
  if (o.kind === 'ellipse') {
    const rx = w / 2;
    const ry = h / 2;
    return `M${x},${y + ry}a${rx},${ry} 0 1,0 ${w},0a${rx},${ry} 0 1,0 ${-w},0Z`;
  }
  const r = Math.min(o.radius, w / 2, h / 2);
  if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return `M${x + r},${y}h${w - 2 * r}a${r},${r} 0 0 1 ${r},${r}v${h - 2 * r}a${r},${r} 0 0 1 ${-r},${r}h${-(w - 2 * r)}a${r},${r} 0 0 1 ${-r},${-r}v${-(h - 2 * r)}a${r},${r} 0 0 1 ${r},${-r}Z`;
}
