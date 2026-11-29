import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { joinPath, type FileStore } from '../fs/types';
import { IMAGE_FILE, patternFiles, suggestPattern } from '../model/imagePaths';
import type { Game } from '../model/types';
import type { AssetStore } from '../render/assets';
import { uploadFiles } from './upload';
import { useEscape } from './useEscape';

/**
 * A dialog for choosing a picture by its thumbnail. Opened from the template editor (a path inside
 * assets/, e.g. `art/dragon.png`) or for a card's image field (a file name inside one folder).
 */

export interface ChooseOptions {
  /** "assets": the answer is a path inside assets/. A folder: the answer is a file name inside assets/<folder>. */
  root: 'assets' | { folder: string };
  value: string;
  /** Offer `logos/{subtype}.svg` when the picked file is named after a field value. */
  suggest?: boolean;
  title?: string;
}

type Choose = (o: ChooseOptions) => Promise<string | null>;
const PickerContext = createContext<Choose | null>(null);

/** Opens the picker; resolves with the chosen value, or null when cancelled. Null when there is no picker here. */
export function useChooseImage(): Choose | null {
  return useContext(PickerContext);
}

export function ImagePickerProvider({ fs, game, assets, onAssetsChanged, children }: { fs: FileStore | null; game: Game; assets: AssetStore; onAssetsChanged?: () => void; children: ReactNode }) {
  const [open, setOpen] = useState<(ChooseOptions & { resolve: (v: string | null) => void }) | null>(null);
  const choose = useCallback<Choose>((o) => new Promise((resolve) => setOpen({ ...o, resolve })), []);
  const finish = (v: string | null) => {
    open?.resolve(v);
    setOpen(null);
  };
  return (
    <PickerContext.Provider value={fs ? choose : null}>
      {children}
      {open && fs && <ImagePicker fs={fs} game={game} assets={assets} options={open} onAssetsChanged={onAssetsChanged} onDone={finish} />}
    </PickerContext.Provider>
  );
}

interface Entry {
  folder: string;
  /** Inside assets/, e.g. "logos/Scout.svg". */
  path: string;
  name: string;
}

async function listImages(fs: FileStore, dir: string, folder: string, prefix = '', depth = 0, out: Entry[] = []): Promise<Entry[]> {
  if (!(await fs.exists(dir))) return out;
  for (const e of await fs.list(dir)) {
    if (e.kind === 'directory' && depth < 2) await listImages(fs, joinPath(dir, e.name), folder, `${prefix}${e.name}/`, depth + 1, out);
    else if (e.kind === 'file' && IMAGE_FILE.test(e.name)) out.push({ folder, path: `${folder}/${prefix}${e.name}`, name: `${prefix}${e.name}` });
  }
  return out;
}

function ImagePicker({ fs, game, assets, options, onAssetsChanged, onDone }: { fs: FileStore; game: Game; assets: AssetStore; options: ChooseOptions; onAssetsChanged?: () => void; onDone: (v: string | null) => void }) {
  useEscape(() => onDone(null));
  const fixed = options.root === 'assets' ? null : options.root.folder;
  const assetsDir = joinPath(game.path, 'assets');
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [extraFolders, setExtraFolders] = useState<string[]>([]);
  const currentPath = fixed ? `${fixed}/${options.value}` : options.value;
  const [folder, setFolder] = useState(fixed ?? (currentPath.includes('/') ? currentPath.slice(0, currentPath.indexOf('/')) : ''));
  const [query, setQuery] = useState('');
  const [focus, setFocus] = useState(0);
  const [offer, setOffer] = useState<{ path: string; pattern: string; label: string; matches: number } | null>(null);
  const [refresh, setRefresh] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      const out: Entry[] = [];
      if (fixed) await listImages(fs, joinPath(assetsDir, fixed), fixed, '', 0, out);
      else if (await fs.exists(assetsDir))
        for (const e of await fs.list(assetsDir)) if (e.kind === 'directory' && e.name !== 'fonts') await listImages(fs, joinPath(assetsDir, e.name), e.name, '', 0, out);
      if (alive) setEntries(out);
    })().catch(() => alive && setEntries([]));
    return () => {
      alive = false;
    };
  }, [fs, assetsDir, fixed, refresh]);

  const folders = useMemo(() => {
    if (fixed) return [fixed];
    const set = new Set([...(entries ?? []).map((e) => e.folder), ...extraFolders]);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [entries, extraFolders, fixed]);
  const tab = folders.includes(folder) ? folder : (folders[0] ?? '');
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (entries ?? []).filter((e) => e.folder === tab && (!q || e.name.toLowerCase().includes(q)));
  }, [entries, tab, query]);
  useEffect(() => setFocus(Math.max(0, shown.findIndex((e) => e.path === currentPath))), [shown, currentPath]);
  useEffect(() => searchRef.current?.focus(), []);

  const pick = (e: Entry) => {
    if (options.suggest && !fixed) {
      const s = suggestPattern(e.path, game);
      if (s) return setOffer({ path: e.path, pattern: s.pattern, label: s.label, matches: s.matches });
    }
    onDone(fixed ? e.name : e.path);
  };

  const columns = () => {
    const grid = gridRef.current;
    const first = grid?.firstElementChild as HTMLElement | null;
    return grid && first ? Math.max(1, Math.round(grid.clientWidth / first.offsetWidth)) : 1;
  };
  const onGridKey = (ev: React.KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: columns(), ArrowUp: -columns() }[ev.key];
    if (step !== undefined) {
      ev.preventDefault();
      const next = Math.max(0, Math.min(shown.length - 1, focus + step));
      setFocus(next);
      (gridRef.current?.children[next] as HTMLElement | undefined)?.focus();
    }
  };

  async function addFiles(list: FileList | null) {
    if (!list?.length || !tab) return;
    const { written } = await uploadFiles(fs, joinPath(assetsDir, tab), Array.from(list).map((f) => ({ name: f.name, data: f })));
    assets.clearImages();
    onAssetsChanged?.();
    setRefresh((n) => n + 1);
    if (written[0]) setQuery('');
  }

  return (
    <div className="modal-back" onMouseDown={(e) => e.target === e.currentTarget && onDone(null)}>
      <div className="modal image-picker" role="dialog" aria-label={options.title ?? 'Choose a picture'}>
        <div className="ip-head">
          <h3>{options.title ?? 'Choose a picture'}</h3>
          <input ref={searchRef} type="search" placeholder="Search file names" value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search file names" />
        </div>
        {!fixed && (
          <div className="ip-folders" role="tablist" aria-label="Folders in assets">
            {folders.map((f) => (
              <button key={f} role="tab" aria-selected={f === tab} className={f === tab ? 'active' : ''} onClick={() => setFolder(f)}>
                {f}
              </button>
            ))}
            {fs.writable && (
              <button
                className="link small"
                onClick={() => {
                  const name = window.prompt('Name of the new folder in assets (e.g. logos):', 'logos')?.trim();
                  if (!name) return;
                  if (!/^[\w.-]+$/.test(name)) return window.alert('Use letters, digits, -, _ or . only.');
                  setExtraFolders((x) => [...x, name]);
                  setFolder(name);
                }}
              >
                + New folder
              </button>
            )}
          </div>
        )}
        {offer ? (
          <div className="ip-offer">
            <p>
              <strong>{offer.path.split('/').pop()}</strong> is named after a <strong>{offer.label}</strong>. Use each card’s own {offer.label} instead? Every card then shows the file named after its {offer.label}:
            </p>
            <code>{offer.pattern}</code>
            <div className="modal-buttons">
              <button onClick={() => onDone(offer.path)}>Just this file</button>
              <button className="primary" onClick={() => onDone(offer.pattern)}>
                Use {offer.pattern}
              </button>
            </div>
          </div>
        ) : (
          <div className="ip-grid" ref={gridRef} role="listbox" aria-label="Pictures" onKeyDown={onGridKey}>
            {entries === null && <p className="muted">Loading…</p>}
            {entries !== null && shown.length === 0 && (
              <p className="muted ip-empty">{query ? 'No file names match.' : tab ? `No pictures in assets/${tab} yet.` : 'No pictures in assets yet.'}</p>
            )}
            {shown.map((e, i) => (
              <button
                key={e.path}
                role="option"
                aria-selected={e.path === currentPath}
                className={'ip-tile' + (e.path === currentPath ? ' current' : '')}
                tabIndex={i === focus ? 0 : -1}
                title={e.path}
                onFocus={() => setFocus(i)}
                onClick={() => pick(e)}
              >
                <Thumb assets={assets} path={e.path} />
                <span className="ip-name">{e.name}</span>
              </button>
            ))}
          </div>
        )}
        {!offer && (
          <div className="modal-buttons ip-foot">
            {fs.writable && tab && (
              <label className="button-like">
                Add files to {tab}…
                <input type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files).finally(() => (e.target.value = ''))} />
              </label>
            )}
            <span className="spacer" />
            {options.value && !fixed && <span className="muted small ip-current">Now: {options.value}</span>}
            <button onClick={() => onDone(null)}>Cancel</button>
          </div>
        )}
      </div>
    </div>
  );
}

/** A thumbnail, drawn once it scrolls into view. */
export function Thumb({ assets, path, size = 84 }: { assets: AssetStore; path: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let alive = true;
    const draw = async () => {
      const img = await assets.image(path);
      if (!alive) return;
      if (!img) return setMissing(true);
      setMissing(false);
      const px = size * Math.min(2, window.devicePixelRatio || 1);
      canvas.width = px;
      canvas.height = px;
      const ctx = canvas.getContext('2d')!;
      const s = Math.min(px / img.width, px / img.height);
      ctx.clearRect(0, 0, px, px);
      ctx.drawImage(img.source, (px - img.width * s) / 2, (px - img.height * s) / 2, img.width * s, img.height * s);
    };
    if (typeof IntersectionObserver === 'undefined') {
      draw();
      return;
    }
    const io = new IntersectionObserver((seen) => {
      if (seen.some((s) => s.isIntersecting)) {
        io.disconnect();
        draw();
      }
    });
    io.observe(canvas);
    return () => {
      alive = false;
      io.disconnect();
    };
  }, [assets, path, size]);
  return (
    <span className={'thumb' + (missing ? ' missing' : '')} style={{ width: size, height: size }}>
      <canvas ref={ref} style={{ width: size, height: size }} aria-hidden />
    </span>
  );
}

/** Under a file name like `logos/{subtype}.svg`: which values have their file and which are missing. */
export function PatternFiles({ pattern, game, assets, version }: { pattern: string; game: Game; assets: AssetStore; version?: number }) {
  const plan = useMemo(() => patternFiles(pattern, game), [pattern, game]);
  const [found, setFound] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (!plan) return;
    let alive = true;
    Promise.all(plan.files.map(async (f) => [f.path, (await assets.findFile(f.path)) !== null] as const)).then((r) => alive && setFound(Object.fromEntries(r)));
    return () => {
      alive = false;
    };
  }, [plan, assets, version]);
  if (!plan || plan.files.length === 0) return null;
  const missing = plan.files.filter((f) => found[f.path] === false);
  return (
    <details className="pattern-files" open={missing.length > 0}>
      <summary>
        {missing.length ? `${missing.length} of ${plan.files.length} ${plan.field} values have no file` : `A file for each of the ${plan.files.length} ${plan.field} values`}
      </summary>
      <ul>
        {plan.files.map((f) => (
          <li key={f.path} className={found[f.path] === false ? 'missing' : ''}>
            {found[f.path] === undefined ? '…' : found[f.path] ? '✓' : '✗'} {f.value} <span className="muted">{f.path}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}
