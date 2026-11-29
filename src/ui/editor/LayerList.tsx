import type { Layer, LayerType } from '../../model/types';

interface Props {
  layers: Layer[];
  selected: string | null;
  inherited: Set<string>;
  hiddenOnCard: Set<string>;
  onSelect: (id: string) => void;
  onToggle: (id: string, prop: 'hidden' | 'locked') => void;
  onMove: (id: string, dir: 1 | -1) => void;
  onDelete: (id: string) => void;
  onAdd: (type: LayerType) => void;
}

const ICON: Record<LayerType, string> = { shape: '◆', image: '▣', text: 'T', icons: '★', group: '▤' };

type Glyph = 'eye' | 'eye-off' | 'lock' | 'unlock' | 'up' | 'down' | 'delete';

/** Small line icons for the layer buttons, drawn in the text colour. */
function Icon({ name }: { name: Glyph }) {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      {name === 'eye' && (
        <>
          <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
      {name === 'eye-off' && (
        // A closed eye with lashes.
        <path d="M3 10c2.4 3.3 5.4 5 9 5s6.6-1.7 9-5M6.6 13.4 5 16M12 15v3M17.4 13.4 19 16" />
      )}
      {name === 'lock' && (
        <>
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
        </>
      )}
      {name === 'unlock' && (
        <>
          <rect x="5" y="10.5" width="14" height="10" rx="2" />
          <path d="M8 10.5V7.5a4 4 0 0 1 7.6-1.7" />
        </>
      )}
      {name === 'up' && <path d="M12 19V5M6 11l6-6 6 6" />}
      {name === 'down' && <path d="M12 5v14M6 13l6 6 6-6" />}
      {name === 'delete' && <path d="M4 7h16M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" />}
    </svg>
  );
}

export function LayerList({ layers, selected, inherited, hiddenOnCard, onSelect, onToggle, onMove, onDelete, onAdd }: Props) {
  // Front-most first, like the stack on the card. A layer in a hidden or locked group is hidden or locked too.
  const rows: { layer: Layer; depth: number; groupHidden: boolean; groupLocked: boolean }[] = [];
  const walk = (ls: Layer[], depth: number, groupHidden: boolean, groupLocked: boolean) => {
    for (let i = ls.length - 1; i >= 0; i--) {
      const l = ls[i]!;
      rows.push({ layer: l, depth, groupHidden, groupLocked });
      if (l.type === 'group') walk(l.layers, depth + 1, groupHidden || !!l.hidden, groupLocked || !!l.locked);
    }
  };
  walk(layers, 0, false, false);

  return (
    <div className="layer-list">
      <div className="panel-head">
        <strong>Layers</strong>
        <span className="spacer" />
        <select
          value=""
          onChange={(e) => {
            if (e.target.value) onAdd(e.target.value as LayerType);
            e.target.value = '';
          }}
          title="Add a layer above the selected one"
        >
          <option value="">+ Add…</option>
          <option value="text">Text</option>
          <option value="image">Image</option>
          <option value="shape">Shape</option>
          <option value="icons">Icon row</option>
          <option value="group">Group</option>
        </select>
      </div>
      <ul>
        {rows.map(({ layer, depth, groupHidden, groupLocked }) => {
          const name = layer.name || layer.id;
          const hidden = !!layer.hidden;
          const locked = !!layer.locked;
          const cls = [
            layer.id === selected && 'sel',
            hiddenOnCard.has(layer.id) && 'off',
            (hidden || groupHidden) && 'hid',
            (locked || groupLocked) && 'lck',
          ].filter(Boolean);
          const note = [
            hiddenOnCard.has(layer.id) && 'Not shown on this sample card (show if)',
            groupHidden && !hidden && 'Hidden because its group is hidden',
            groupLocked && !locked && 'Locked because its group is locked',
          ].filter(Boolean);
          return (
            <li key={layer.id} className={cls.join(' ')} style={{ paddingLeft: 6 + depth * 14 }} onClick={() => onSelect(layer.id)} title={note.join('. ') || undefined}>
              <span className="ltype">{ICON[layer.type]}</span>
              <span className="lname">
                {name}
                {inherited.has(layer.id) && <span className="inh"> inherited</span>}
              </span>
              <span className="lbtns" onClick={(e) => e.stopPropagation()}>
                <button className="lmove" title="Move towards the front" aria-label={`Move ${name} towards the front`} onClick={() => onMove(layer.id, 1)}>
                  <Icon name="up" />
                </button>
                <button className="lmove" title="Move towards the back" aria-label={`Move ${name} towards the back`} onClick={() => onMove(layer.id, -1)}>
                  <Icon name="down" />
                </button>
                <button className="lmove" title="Delete layer" aria-label={`Delete ${name}`} onClick={() => onDelete(layer.id)}>
                  <Icon name="delete" />
                </button>
                <button
                  className={'lflag' + (locked ? ' on' : '')}
                  title={locked ? 'Locked: it can’t be picked or moved on the card. Click to unlock.' : 'Lock, so it can’t be picked or moved on the card'}
                  aria-label={`Lock ${name}`}
                  aria-pressed={locked}
                  onClick={() => onToggle(layer.id, 'locked')}
                >
                  <Icon name={locked ? 'lock' : 'unlock'} />
                </button>
                <button
                  className={'lflag' + (hidden ? ' on' : '')}
                  title={hidden ? 'Hidden: not drawn on any card. Click to show.' : 'Hide on every card'}
                  aria-label={`Hide ${name}`}
                  aria-pressed={hidden}
                  onClick={() => onToggle(layer.id, 'hidden')}
                >
                  <Icon name={hidden ? 'eye-off' : 'eye'} />
                </button>
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
