import { useEffect, useState, type ReactNode } from 'react';
import { compile, splitInterpolation } from '../../expr/expr';
import type { Game, Layer, LayerPatch, Mask, Paint, Pt, Rect, Side, TextBackground } from '../../model/types';
import type { AssetStore } from '../../render/assets';
import { backgroundPadding } from '../../render/renderCard';
import { readStored, writeStored } from '../stored';
import { PatternFiles, useChooseImage } from '../ImagePicker';

type SetProp = (path: string[], value: unknown) => void;

interface Props {
  game: Game;
  layer: Layer;
  own: LayerPatch | null;
  inherited: boolean;
  onProp: SetProp;
  /** Removes this template's own setting, so the inherited value shows again. */
  onReset: (key: string) => void;
  onReplaceOwn: (entry: LayerPatch | null) => void;
  fontFamilies: string[];
  /** The other layers of this face, for a mask that uses a layer's shape. */
  maskLayers?: { id: string; label: string }[];
  assets?: AssetStore;
  assetVersion?: number;
}

const TYPE_NAME: Record<Layer['type'], string> = { text: 'Text', image: 'Image', shape: 'Shape', icons: 'Icon row', group: 'Group' };

/**
 * The properties of the selected layer, in sections like Figma's design panel: what the layer shows first,
 * then where it sits, how it looks, and the rarely used settings folded away at the end.
 */
export function LayerProps({ game, layer, own, inherited, onProp, onReset, onReplaceOwn, fontFamilies, maskLayers = [], assets, assetVersion }: Props) {
  const fieldIds = game.def.fields.map((f) => f.id);
  const choose = useChooseImage();
  const overridden = (k: string) => inherited && own !== null && k in own && k !== 'id';
  const reset = (k: string) =>
    overridden(k) ? (
      <button className="reset" title="Reset to the inherited value" aria-label="Reset to the inherited value" onClick={() => onReset(k)}>
        ↺
      </button>
    ) : null;
  const row = (label: string, key: string, control: ReactNode) => (
    <div className={'prop' + (overridden(key) ? ' over' : '')}>
      <label>{label}</label>
      <div className="ctl">{control}</div>
      {reset(key)}
    </div>
  );
  const changed = (...keys: string[]) => keys.some(overridden);

  const opacityRow = row('Opacity', 'opacity', <NumIn value={layer.opacity ?? 1} step={0.05} onChange={(v) => onProp(['opacity'], v >= 1 ? undefined : Math.max(0, v))} />);
  const blendRow = row(
    'Blend',
    'blend',
    <select value={layer.blend ?? 'source-over'} onChange={(e) => onProp(['blend'], e.target.value === 'source-over' ? undefined : e.target.value)}>
      {['source-over', 'multiply', 'screen', 'overlay', 'darken', 'lighten', 'color-dodge', 'color-burn', 'soft-light', 'hard-light', 'difference', 'luminosity'].map((b) => (
        <option key={b} value={b}>
          {b === 'source-over' ? 'normal' : b}
        </option>
      ))}
    </select>,
  );
  const positionRows = (
    <>
      {'rect' in layer && layer.rect && row('Position', 'rect', <RectIn value={layer.rect} onChange={(v) => onProp(['rect'], v)} />)}
      {row('Rotate °', 'rotate', <NumIn value={layer.rotate ?? 0} onChange={(v) => onProp(['rotate'], v || undefined)} />)}
    </>
  );
  const maskKey = layer.type === 'group' ? 'clip' : 'mask';
  const maskValue = layer.type === 'image' ? layer.mask : layer.type === 'group' ? layer.clip : undefined;

  return (
    <div className="layer-props">
      <div className="lp-head">
        <span className="lp-kind">{TYPE_NAME[layer.type]}</span>
        <input
          className="lp-name"
          type="text"
          value={layer.name ?? ''}
          placeholder={layer.id}
          aria-label="Layer name"
          title="Layer name (shown in the list)"
          onChange={(e) => onProp(['name'], e.target.value || undefined)}
        />
        <span className="lp-id muted small" title="Layer id: used by masks and in the template file">
          {layer.id}
          {inherited && ' · inherited'}
        </span>
      </div>

      {layer.type === 'text' && (
        <>
          <Section id="text" title="Text" changed={changed('text')}>
            <div className={'prop wide' + (overridden('text') ? ' over' : '')}>
              <TemplateTextIn value={layer.text} onChange={(v) => onProp(['text'], v)} fields={fieldIds} />
              {reset('text')}
            </div>
          </Section>
          <Section id="typography" title="Typography" changed={changed('font', 'color', 'align', 'valign', 'lineHeight', 'paragraphSpacing', 'letterSpacing', 'transform')}>
            {row('Font', 'font', <FontIn value={layer.font} families={fontFamilies} onChange={(k, v) => onProp(['font', k], v)} />)}
            {row('Color', 'color', <ColorIn value={layer.color ?? '#000000'} onChange={(v) => onProp(['color'], v)} />)}
            {row('Align', 'align', <Seg value={layer.align ?? 'left'} options={['left', 'center', 'right', 'justify']} onChange={(v) => onProp(['align'], v)} />)}
            {row('V-align', 'valign', <Seg value={layer.valign ?? 'top'} options={['top', 'middle', 'bottom']} onChange={(v) => onProp(['valign'], v)} />)}
            <div className="prop-grid">
              {row('Line height', 'lineHeight', <NumIn value={layer.lineHeight ?? 1.2} step={0.05} onChange={(v) => onProp(['lineHeight'], v)} />)}
              {row('Paragraph gap', 'paragraphSpacing', <NumIn value={layer.paragraphSpacing ?? 0} step={0.05} onChange={(v) => onProp(['paragraphSpacing'], v || undefined)} />)}
              {row('Letter spacing', 'letterSpacing', <NumIn value={layer.letterSpacing ?? 0} step={0.5} onChange={(v) => onProp(['letterSpacing'], v || undefined)} />)}
              {row('Icon size', 'iconScale', <NumIn value={layer.iconScale ?? 1} step={0.05} onChange={(v) => onProp(['iconScale'], v === 1 ? undefined : v)} />)}
            </div>
            {row('Case', 'transform', <Seg value={layer.transform ?? 'none'} options={['none', 'uppercase', 'lowercase']} onChange={(v) => onProp(['transform'], v === 'none' ? undefined : v)} />)}
          </Section>
          <Section id="fit" title="Position & fit" changed={changed('polygon', 'rect', 'shrink', 'rotate')}>
            {row(
              'Text area',
              'polygon',
              <Seg
                value={layer.polygon ? 'shape' : 'box'}
                options={['box', 'shape']}
                onChange={(v) => {
                  if (v === 'shape' && !layer.polygon) {
                    const [x, y, w, h] = layer.rect ?? [100, 100, 300, 200];
                    onProp(['polygon'], [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
                  } else if (v === 'box' && layer.polygon) {
                    const xs = layer.polygon.map((p) => p[0]);
                    const ys = layer.polygon.map((p) => p[1]);
                    const x = Math.min(...xs);
                    const y = Math.min(...ys);
                    onProp(['rect'], [x, y, Math.max(...xs) - x, Math.max(...ys) - y]);
                    onProp(['polygon'], inherited ? null : undefined);
                  }
                }}
              />,
            )}
            {layer.polygon && <p className="hint">Drag the points on the card. Double-click an edge to add a point; Alt+click a point to remove it.</p>}
            {positionRows}
            {row(
              'Shrink to fit',
              'shrink',
              <span className="inline">
                <input type="checkbox" aria-label="Shrink to fit" checked={!!layer.shrink} onChange={(e) => onProp(['shrink'], e.target.checked ? { min: Math.round((layer.font?.size ?? 30) * 0.6) } : undefined)} />
                {layer.shrink && (
                  <>
                    down to <NumIn value={layer.shrink.min} onChange={(v) => onProp(['shrink', 'min'], v)} />
                  </>
                )}
              </span>,
            )}
          </Section>
          <Section id="effects" title="Effects" changed={changed('stroke', 'shadow', 'background')} summary={[layer.stroke && 'outline', layer.shadow && 'shadow', layer.background && 'background'].filter(Boolean).join(', ')}>
            {row(
              'Outline',
              'stroke',
              <OptionalGroup label="Outline" on={!!layer.stroke} onToggle={(on) => onProp(['stroke'], on ? { color: '#ffffff', width: 4 } : undefined)}>
                {layer.stroke && (
                  <>
                    <ColorIn value={layer.stroke.color} onChange={(v) => onProp(['stroke', 'color'], v)} />
                    <span className="inline">
                      width <NumIn value={layer.stroke.width} onChange={(v) => onProp(['stroke', 'width'], v)} />
                    </span>
                  </>
                )}
              </OptionalGroup>,
            )}
            {row(
              'Shadow',
              'shadow',
              <OptionalGroup label="Shadow" on={!!layer.shadow} onToggle={(on) => onProp(['shadow'], on ? { color: 'rgba(0,0,0,0.6)', blur: 6, dx: 2, dy: 2 } : undefined)}>
                {layer.shadow && (
                  <>
                    <ColorIn value={layer.shadow.color} onChange={(v) => onProp(['shadow', 'color'], v)} />
                    <span className="inline">
                      blur <NumIn value={layer.shadow.blur ?? 0} onChange={(v) => onProp(['shadow', 'blur'], v)} />
                    </span>
                    <span className="inline">
                      x <NumIn value={layer.shadow.dx ?? 0} onChange={(v) => onProp(['shadow', 'dx'], v)} />y <NumIn value={layer.shadow.dy ?? 0} onChange={(v) => onProp(['shadow', 'dy'], v)} />
                    </span>
                  </>
                )}
              </OptionalGroup>,
            )}
            {row(
              'Background',
              'background',
              <OptionalGroup
                label="Background"
                on={!!layer.background}
                onToggle={(on) => {
                  const size = layer.font?.size ?? 24;
                  const pad = Math.round(size * 0.25);
                  onProp(['background'], on ? { color: '#ffffff', fit: 'text', padding: [pad, pad * 2, pad, pad * 2], radius: Math.round(size * 0.3) } : undefined);
                }}
              >
                {!layer.background && <span className="muted small">a box behind the text</span>}
              </OptionalGroup>,
            )}
            {layer.background && <TextBackgroundIn value={layer.background} onProp={(path, v) => onProp(['background', ...path], v)} />}
          </Section>
        </>
      )}

      {layer.type === 'image' && (
        <Section id="image" title="Image" changed={changed('src', 'fit', 'focus', 'radius')}>
          {row(
            'File',
            'src',
            <>
              <div className="image-choice">
                <TemplateTextIn value={layer.src} onChange={(v) => onProp(['src'], v)} fields={fieldIds} placeholder="art/{art}" />
                {choose && (
                  <button
                    className="choose-image"
                    title="Choose a picture from the assets folder"
                    onClick={async () => {
                      const v = await choose({ root: 'assets', value: layer.src ?? '', suggest: true });
                      if (v !== null) onProp(['src'], v);
                    }}
                  >
                    Choose…
                  </button>
                )}
              </div>
              {assets && layer.src?.includes('{') && <PatternFiles pattern={layer.src} game={game} assets={assets} version={assetVersion} />}
            </>,
          )}
          {row('Fit', 'fit', <Seg value={layer.fit ?? 'cover'} options={['cover', 'contain', 'stretch']} onChange={(v) => onProp(['fit'], v)} />)}
          {row(
            'Focus',
            'focus',
            <span className="inline">
              x <NumIn value={layer.focus?.[0] ?? 0.5} step={0.05} onChange={(v) => onProp(['focus'], [v, layer.focus?.[1] ?? 0.5])} />
              y <NumIn value={layer.focus?.[1] ?? 0.5} step={0.05} onChange={(v) => onProp(['focus'], [layer.focus?.[0] ?? 0.5, v])} />
            </span>,
          )}
          {row('Corner radius', 'radius', <NumIn value={layer.radius ?? 0} onChange={(v) => onProp(['radius'], v || undefined)} />)}
        </Section>
      )}

      {layer.type === 'shape' && (
        <Section id="shape" title="Shape" changed={changed('shape', 'radius', 'fill', 'stroke')}>
          {row(
            'Shape',
            'shape',
            <Seg
              value={layer.shape}
              options={['rect', 'roundrect', 'ellipse', 'polygon']}
              labels={{ rect: 'rectangle', roundrect: 'rounded', ellipse: 'ellipse', polygon: 'polygon' }}
              onChange={(v) => {
                if (v === 'polygon' && !layer.points) {
                  const [x, y, w, h] = layer.rect ?? [100, 100, 200, 200];
                  onProp(['points'], [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]);
                }
                if (v !== 'polygon' && !layer.rect && layer.points) {
                  const xs = layer.points.map((p) => p[0]);
                  const ys = layer.points.map((p) => p[1]);
                  onProp(['rect'], [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]);
                }
                onProp(['shape'], v);
              }}
            />,
          )}
          {layer.shape === 'roundrect' && row('Corner radius', 'radius', <NumIn value={layer.radius ?? 0} onChange={(v) => onProp(['radius'], v)} />)}
          {row('Fill', 'fill', <PaintIn value={layer.fill} onChange={(v) => onProp(['fill'], v)} />)}
          {row(
            'Outline',
            'stroke',
            <OptionalGroup label="Outline" on={!!layer.stroke} onToggle={(on) => onProp(['stroke'], on ? { color: '#000000', width: 4 } : undefined)}>
              {layer.stroke && (
                <>
                  <ColorIn value={layer.stroke.color} onChange={(v) => onProp(['stroke', 'color'], v)} />
                  <span className="inline">
                    width <NumIn value={layer.stroke.width} onChange={(v) => onProp(['stroke', 'width'], v)} />
                  </span>
                </>
              )}
            </OptionalGroup>,
          )}
          {layer.shape === 'polygon' && <p className="hint">Drag the points on the card. Double-click an edge to add a point; Alt+click a point to remove it.</p>}
        </Section>
      )}

      {layer.type === 'icons' && (
        <Section id="icons" title="Icons" changed={changed('icons', 'repeat', 'size', 'gap', 'direction', 'align')}>
          {row(
            'Icons',
            'icons',
            <TemplateTextIn value={layer.icons ?? ''} onChange={(v) => onProp(['icons'], v || undefined)} fields={fieldIds} placeholder="{element}  (comma-separated names)" />,
          )}
          {row(
            'Or repeat',
            'repeat',
            <OptionalGroup label="Repeat one icon" on={!!layer.repeat} onToggle={(on) => onProp(['repeat'], on ? { icon: Object.keys(game.def.icons ?? {}).find((k) => k !== 'aliases') ?? '', count: '{cost}' } : undefined)}>
              {layer.repeat && (
                <span className="inline">
                  <TextIn value={layer.repeat.icon} onChange={(v) => onProp(['repeat', 'icon'], v)} placeholder="icon" />×
                  <TextIn value={layer.repeat.count} onChange={(v) => onProp(['repeat', 'count'], v)} placeholder="{cost}" />
                </span>
              )}
            </OptionalGroup>,
          )}
          <div className="prop-grid">
            {row('Icon size', 'size', <NumIn value={layer.size ?? 0} onChange={(v) => onProp(['size'], v || undefined)} />)}
            {row('Gap', 'gap', <NumIn value={layer.gap ?? 0} onChange={(v) => onProp(['gap'], v || undefined)} />)}
          </div>
          {row('Direction', 'direction', <Seg value={layer.direction ?? 'row'} options={['row', 'column']} onChange={(v) => onProp(['direction'], v)} />)}
          {row('Align', 'align', <Seg value={layer.align ?? 'center'} options={['start', 'center', 'end']} onChange={(v) => onProp(['align'], v)} />)}
        </Section>
      )}

      {layer.type !== 'text' && (
        <Section id="position" title="Position" changed={changed('rect', 'rotate', 'offset')}>
          {layer.type === 'group' &&
            row(
              'Offset',
              'offset',
              <span className="inline">
                x <NumIn value={layer.offset?.[0] ?? 0} onChange={(v) => onProp(['offset'], [v, layer.offset?.[1] ?? 0])} />
                y <NumIn value={layer.offset?.[1] ?? 0} onChange={(v) => onProp(['offset'], [layer.offset?.[0] ?? 0, v])} />
              </span>,
            )}
          {positionRows}
          {layer.type === 'group' && <p className="hint">Add layers inside the group with “+ Add…” while the group is selected.</p>}
        </Section>
      )}

      {(layer.type === 'image' || layer.type === 'group') && (
        <Section id="mask" title={layer.type === 'group' ? 'Clip' : 'Mask'} changed={changed(maskKey)} summary={maskSummary(maskValue, maskLayers)}>
          {row(
            layer.type === 'group' ? 'Clip to' : 'Cut to',
            maskKey,
            <MaskIn value={maskValue} self={layer.id} layers={maskLayers} onChange={(path, v) => onProp([maskKey, ...path], v)} />,
          )}
          <p className="hint">
            {layer.type === 'group' ? 'Everything in the group' : 'The picture'} only shows inside this shape. For an outline of your own, draw a shape layer, hide it with the eye in the layer list, and pick it here.
          </p>
        </Section>
      )}

      <Section id="layer" title="Layer" changed={changed('opacity', 'blend', 'showIf')} summary={layer.showIf ? `show if ${layer.showIf}` : undefined}>
        {opacityRow}
        {blendRow}
        {row('Show if', 'showIf', <ExprIn value={layer.showIf ?? ''} onChange={(v) => onProp(['showIf'], v || undefined)} placeholder="always" fields={fieldIds} />)}
        {layer.type === 'text' &&
          row('Reminders', 'reminders', <Seg value={layer.reminders ?? 'auto'} options={['auto', 'all', 'none']} onChange={(v) => onProp(['reminders'], v === 'auto' ? undefined : v)} />)}
      </Section>

      <Section id="advanced" title="Template file (JSON)" defaultOpen={false}>
        <JsonEntry own={own} layerId={layer.id} inherited={inherited} onApply={onReplaceOwn} />
      </Section>
    </div>
  );
}

function maskSummary(m: Mask | undefined, layers: { id: string; label: string }[]): string | undefined {
  if (!m) return undefined;
  if ('layer' in m) return `to ${layers.find((l) => l.id === m.layer)?.label ?? m.layer}`;
  return m.shape === 'roundrect' ? 'rounded box' : m.shape;
}

/** A titled part of the panel that folds away; whether it is open is remembered in this browser. */
function Section({ id, title, children, summary, changed, defaultOpen = true }: { id: string; title: string; children: ReactNode; summary?: string; changed?: boolean; defaultOpen?: boolean }) {
  const key = `layer-section:${id}`;
  const [open, setOpen] = useState(() => readStored(key, defaultOpen));
  const toggle = () => {
    setOpen(!open);
    writeStored(key, !open === defaultOpen ? undefined : !open);
  };
  return (
    <section className={'lp-section' + (open ? ' open' : '')}>
      <button className="lp-section-head" aria-expanded={open} onClick={toggle}>
        <span className="chev" aria-hidden>
          ▸
        </span>
        <span className="lp-title">{title}</span>
        {changed && <span className="lp-dot" title="This template changes something here" />}
        {!open && summary && <span className="lp-summary">{summary}</span>}
      </button>
      {open && <div className="lp-section-body">{children}</div>}
    </section>
  );
}

/** Where a picture (or a group) is cut: nowhere, to another layer's shape, or to an ellipse or rounded box of its own. */
function MaskIn({ value, self, layers, onChange }: { value: Mask | undefined; self: string; layers: { id: string; label: string }[]; onChange: SetProp }) {
  const kind = !value ? 'none' : 'layer' in value ? 'layer' : value.shape;
  const others = layers.filter((l) => l.id !== self);
  return (
    <div className="mask-in">
      <select
        aria-label="Mask"
        value={kind}
        onChange={(e) => {
          const k = e.target.value;
          if (k === 'none') onChange([], undefined);
          else if (k === 'layer') onChange([], { layer: others[0]?.id ?? '' });
          else onChange([], { shape: k, ...(k === 'roundrect' ? { radius: 24 } : {}) });
        }}
      >
        <option value="none">Nothing (show it all)</option>
        <option value="layer" disabled={!others.length}>
          The shape of a layer…
        </option>
        <option value="ellipse">An ellipse (its own box)</option>
        <option value="roundrect">A rounded box (its own box)</option>
        {kind === 'rect' || kind === 'polygon' ? <option value={kind}>{kind} (from the file)</option> : null}
      </select>
      {value && 'layer' in value && (
        <select aria-label="Mask layer" value={value.layer} onChange={(e) => onChange(['layer'], e.target.value)}>
          {!others.some((l) => l.id === value.layer) && <option value={value.layer}>{value.layer} (missing)</option>}
          {others.map((l) => (
            <option key={l.id} value={l.id}>
              {l.label}
            </option>
          ))}
        </select>
      )}
      {value && !('layer' in value) && value.shape === 'roundrect' && (
        <span className="inline">
          corners <NumIn value={value.radius ?? 0} onChange={(v) => onChange(['radius'], v)} />
        </span>
      )}
      {value && (
        <span className="inline" title="Moves the edge inwards, e.g. to stay inside a border line">
          inset <NumIn value={value.inset ?? 0} onChange={(v) => onChange(['inset'], v || undefined)} />
        </span>
      )}
    </div>
  );
}

export function NumIn({ value, onChange, step = 1 }: { value: number; onChange: (v: number) => void; step?: number }) {
  const [text, setText] = useState(String(value));
  useEffect(() => setText(String(value)), [value]);
  return (
    <input
      type="number"
      className="num"
      step={step}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (e.target.value.trim() !== '' && Number.isFinite(n)) onChange(n);
      }}
    />
  );
}

export function TextIn({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />;
}

function exprError(src: string, wrap: boolean): string | null {
  try {
    if (wrap) for (const p of splitInterpolation(src)) typeof p !== 'string' && compile(p.expr);
    else if (src.trim()) compile(src);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

function ExprIn({ value, onChange, placeholder, fields }: { value: string; onChange: (v: string) => void; placeholder?: string; fields: string[] }) {
  const err = exprError(value, false);
  return (
    <div className="expr">
      <input type="text" value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} list="field-list" className={err ? 'bad' : ''} />
      <datalist id="field-list">
        {fields.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

function TemplateTextIn({ value, onChange, fields, placeholder }: { value: string; onChange: (v: string) => void; fields: string[]; placeholder?: string }) {
  const err = exprError(value, true);
  return (
    <div className="expr">
      <textarea rows={Math.min(5, Math.max(1, value.split('\n').length))} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={err ? 'bad' : ''} />
      <select
        className="insert"
        value=""
        onChange={(e) => {
          if (e.target.value) onChange(value + `{${e.target.value}}`);
        }}
        title="Insert a field"
      >
        <option value="">+ field</option>
        {[...fields, 'template.name', 'card.number', 'card.total', 'set.name', 'set.code', 'game.name'].map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
      {err && <div className="err">{err}</div>}
    </div>
  );
}

function Seg({ value, options, onChange, labels }: { value: string; options: string[]; onChange: (v: string) => void; labels?: Record<string, string> }) {
  return (
    <span className="seg">
      {options.map((o) => (
        <button key={o} className={o === value ? 'active' : ''} onClick={() => onChange(o)}>
          {labels?.[o] ?? o}
        </button>
      ))}
    </span>
  );
}

const SIDES: Side[] = ['top', 'right', 'bottom', 'left'];

/** The settings of a text layer's background box: shape, fill, padding, corners and an outline on chosen sides. */
function TextBackgroundIn({ value, onProp }: { value: TextBackground; onProp: SetProp }) {
  const pad = backgroundPadding(value.padding);
  const setPad = (i: number, n: number) => onProp(['padding'], pad.map((v, j) => (j === i ? n : v)));
  const border = value.border;
  const sides = border?.sides ?? SIDES;
  const toggleSide = (s: Side) => {
    const next = sides.includes(s) ? sides.filter((x) => x !== s) : SIDES.filter((x) => x === s || sides.includes(x));
    onProp(['border', 'sides'], next.length === 4 ? undefined : next);
  };
  const sub = (label: string, control: ReactNode) => (
    <div className="prop sub">
      <label>{label}</label>
      <div className="ctl">{control}</div>
    </div>
  );
  return (
    <div className="text-background">
      {sub(
        'Shape',
        <Seg
          value={value.fit ?? 'text'}
          options={['text', 'lines', 'box']}
          labels={{ text: 'around text', lines: 'each line', box: 'whole area' }}
          onChange={(v) => onProp(['fit'], v === 'text' ? undefined : v)}
        />,
      )}
      {sub(
        'Fill',
        <OptionalGroup on={value.color !== undefined && value.color !== 'none'} onToggle={(on) => onProp(['color'], on ? '#ffffff' : 'none')}>
          {value.color !== undefined && value.color !== 'none' && <ColorIn value={value.color} onChange={(v) => onProp(['color'], v)} />}
        </OptionalGroup>,
      )}
      {sub(
        'Padding',
        <span className="inline pad-in">
          {SIDES.map((s, i) => (
            <label key={s} className="inline" title={`Space on the ${s}`}>
              {SIDE_ARROW[s]} <NumIn value={pad[i]!} onChange={(n) => setPad(i, n)} />
            </label>
          ))}
        </span>,
      )}
      {sub('Corners', <NumIn value={value.radius ?? 0} onChange={(v) => onProp(['radius'], v || undefined)} />)}
      {sub(
        'Outline',
        <OptionalGroup on={!!border} onToggle={(on) => onProp(['border'], on ? { color: '#000000', width: 3 } : undefined)}>
          {border && (
            <>
              <ColorIn value={border.color} onChange={(v) => onProp(['border', 'color'], v)} />
              <NumIn value={border.width} onChange={(v) => onProp(['border', 'width'], v)} />
            </>
          )}
        </OptionalGroup>,
      )}
      {border &&
        sub(
          'Sides',
          <span className="seg" role="group" aria-label="Outline sides">
            {SIDES.map((s) => (
              <button key={s} className={sides.includes(s) ? 'active' : ''} aria-pressed={sides.includes(s)} onClick={() => toggleSide(s)} title={`Outline on the ${s}`}>
                {s}
              </button>
            ))}
          </span>,
        )}
    </div>
  );
}

const SIDE_ARROW: Record<Side, string> = { top: '↑', right: '→', bottom: '↓', left: '←' };

const HEX = /^#[0-9a-f]{6}$/i;
export function ColorIn({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <span className="inline color">
      <input type="color" value={HEX.test(value) ? value : '#000000'} onChange={(e) => onChange(e.target.value)} title="Pick a colour" />
      <input type="text" value={value} onChange={(e) => onChange(e.target.value)} />
    </span>
  );
}

function PaintIn({ value, onChange }: { value: Paint | undefined; onChange: (v: Paint | undefined) => void }) {
  if (value === undefined || typeof value === 'string')
    return (
      <span className="inline">
        <ColorIn value={value ?? 'none'} onChange={(v) => onChange(v)} />
        <button
          title="Use a gradient"
          onClick={() => onChange({ type: 'linear', angle: 90, stops: [[0, typeof value === 'string' && HEX.test(value) ? value : '#ffffff'], [1, '#888888']] })}
        >
          ▤
        </button>
      </span>
    );
  return (
    <div className="gradient">
      <span className="inline">
        <Seg value={value.type} options={['linear', 'radial']} onChange={(t) => onChange({ ...value, type: t as 'linear' })} />
        {value.type === 'linear' && (
          <>
            angle <NumIn value={value.angle ?? 90} onChange={(a) => onChange({ ...value, angle: a })} />
          </>
        )}
        <button title="Use a single colour" onClick={() => onChange(value.stops[0]?.[1] ?? '#ffffff')}>
          ■
        </button>
      </span>
      {value.stops.map(([o, c], i) => (
        <span key={i} className="inline">
          <NumIn value={o} step={0.05} onChange={(n) => onChange({ ...value, stops: value.stops.map((s, j) => (j === i ? [n, s[1]] : s)) })} />
          <ColorIn value={c} onChange={(col) => onChange({ ...value, stops: value.stops.map((s, j) => (j === i ? [s[0], col] : s)) })} />
          {value.stops.length > 2 && <button onClick={() => onChange({ ...value, stops: value.stops.filter((_, j) => j !== i) })}>✕</button>}
        </span>
      ))}
      <button onClick={() => onChange({ ...value, stops: [...value.stops, [1, '#000000']] })}>+ stop</button>
    </div>
  );
}

function FontIn({ value, families, onChange }: { value: { family: string; size: number; weight?: number; style?: string }; families: string[]; onChange: (k: string, v: unknown) => void }) {
  return (
    <div className="font-in">
      <input type="text" list="font-list" value={value?.family ?? ''} onChange={(e) => onChange('family', e.target.value)} />
      <datalist id="font-list">
        {families.map((f) => (
          <option key={f} value={f} />
        ))}
      </datalist>
      <span className="inline">
        size <NumIn value={value?.size ?? 24} onChange={(v) => onChange('size', v)} />
        <select value={value?.weight ?? 400} onChange={(e) => onChange('weight', Number(e.target.value) === 400 ? undefined : Number(e.target.value))}>
          {[100, 200, 300, 400, 500, 600, 700, 800, 900].map((w) => (
            <option key={w} value={w}>
              {w === 400 ? 'regular' : w === 700 ? 'bold' : w}
            </option>
          ))}
        </select>
        <label className="inline">
          <input type="checkbox" checked={value?.style === 'italic'} onChange={(e) => onChange('style', e.target.checked ? 'italic' : undefined)} /> italic
        </label>
      </span>
    </div>
  );
}

function RectIn({ value, onChange }: { value: Rect; onChange: (v: Rect) => void }) {
  const set = (i: number, n: number) => onChange(value.map((v, j) => (j === i ? n : v)) as Rect);
  return (
    <span className="inline rect-in">
      x <NumIn value={value[0]} onChange={(n) => set(0, n)} />
      y <NumIn value={value[1]} onChange={(n) => set(1, n)} />
      w <NumIn value={value[2]} onChange={(n) => set(2, n)} />
      h <NumIn value={value[3]} onChange={(n) => set(3, n)} />
    </span>
  );
}

function OptionalGroup({ on, onToggle, children, label }: { on: boolean; onToggle: (on: boolean) => void; children: ReactNode; label?: string }) {
  return (
    <span className={"inline optional" + (on ? " on" : "")}>
      <input type="checkbox" checked={on} aria-label={label} onChange={(e) => onToggle(e.target.checked)} />
      {children}
    </span>
  );
}

function JsonEntry({ own, layerId, inherited, onApply }: { own: LayerPatch | null; layerId: string; inherited: boolean; onApply: (e: LayerPatch | null) => void }) {
  const [text, setText] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    setText(JSON.stringify(own ?? { id: layerId }, null, 2));
    setErr(null);
  }, [own, layerId]);
  return (
    <div className="json-entry">
      <p className="muted small">{inherited ? 'Only what this template changes in the inherited layer.' : 'This layer as it is saved in the template file.'}</p>
      <textarea aria-label="Layer JSON" rows={10} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} />
      {err && <div className="err">{err}</div>}
      <button
        onClick={() => {
          try {
            const v = JSON.parse(text) as LayerPatch;
            if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error('Expected an object');
            if (v.id !== layerId) throw new Error(`"id" must stay "${layerId}"`);
            onApply(inherited && Object.keys(v).length === 1 ? null : v);
            setErr(null);
          } catch (e) {
            setErr((e as Error).message);
          }
        }}
      >
        Apply JSON
      </button>
    </div>
  );
}

export type { Pt };
