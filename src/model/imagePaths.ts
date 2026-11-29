import type { Game } from './types';

/**
 * Picture file names that follow a field, like `logos/{subtype}.svg`: every card shows the file named
 * after its own value. Used by the image picker to suggest such a name and to list missing files.
 */

export const IMAGE_FILE = /\.(png|jpe?g|webp|gif|svg|avif|bmp)$/i;

function splitPath(path: string): { dir: string; base: string; ext: string } {
  const slash = path.lastIndexOf('/');
  const dir = slash >= 0 ? path.slice(0, slash + 1) : '';
  const name = path.slice(slash + 1);
  const dot = name.lastIndexOf('.');
  return { dir, base: dot > 0 ? name.slice(0, dot) : name, ext: dot > 0 ? name.slice(dot) : '' };
}

/** The values of a field across all cards (and its list of choices), without duplicates or blanks. */
export function fieldValues(game: Game, fieldId: string): string[] {
  const field = game.def.fields.find((f) => f.id === fieldId);
  const out = new Set<string>(field?.choices ?? []);
  for (const s of game.sets) for (const c of s.cards) {
    const v = c.values[fieldId]?.trim();
    if (v) out.add(v);
  }
  return [...out];
}

/** Fields whose value can stand for a whole file name: one value per card, not numbers or pictures. */
function namingFields(game: Game) {
  return game.def.fields.filter((f) => !f.computed && (f.type === 'text' || f.type === 'choice') && f.role !== 'quantity');
}

/**
 * If a picked file is named after a value of a field (e.g. `logos/Scout.svg` and a card's subtype is
 * "Scout"), the file name that picks each card's own file: `logos/{subtype}.svg`.
 * Fields with a list of choices come first, as they are the usual way to sort cards into groups.
 */
export function suggestPattern(path: string, game: Game): { field: string; label: string; pattern: string; matches: number } | null {
  const { dir, base, ext } = splitPath(path);
  if (!base) return null;
  const found = namingFields(game)
    .map((f) => {
      const values = fieldValues(game, f.id);
      const hit = values.find((v) => v.toLowerCase() === base.toLowerCase());
      return hit ? { field: f.id, label: f.label ?? f.id, pattern: `${dir}{${f.id}}${ext}`, matches: values.length, choice: f.type === 'choice' } : null;
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .sort((a, b) => Number(b.choice) - Number(a.choice));
  if (!found.length) return null;
  const { choice: _c, ...best } = found[0]!;
  return best;
}

/** For a file name with one field in it (`logos/{subtype}.svg`): the file each value of that field needs. */
export function patternFiles(pattern: string, game: Game): { field: string; files: { value: string; path: string }[] } | null {
  const m = /^([^{}]*)\{\s*([A-Za-z_][\w-]*)\s*\}([^{}]*)$/.exec(pattern.trim());
  if (!m) return null;
  const [, before, field, after] = m;
  if (!game.def.fields.some((f) => f.id === field)) return null;
  return { field: field!, files: fieldValues(game, field!).map((value) => ({ value, path: `${before}${value}${after}` })) };
}
