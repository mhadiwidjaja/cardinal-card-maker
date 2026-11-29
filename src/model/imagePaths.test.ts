import { describe, expect, it } from 'vitest';
import { fieldValues, patternFiles, suggestPattern } from './imagePaths';
import type { Game } from './types';

const game: Game = {
  id: 'g',
  path: '',
  templates: {},
  def: {
    formatVersion: 1,
    name: 'G',
    card: { widthMm: 63, heightMm: 88, bleedMm: 3, safeMm: 3, dpi: 300 },
    fields: [
      { id: 'name', type: 'text' },
      { id: 'subtype', type: 'text' },
      { id: 'faction', type: 'choice', choices: ['Ember', 'Tide'] },
      { id: 'cost', type: 'number' },
      { id: 'art', type: 'image' },
    ],
  },
  sets: [
    {
      id: 's',
      path: 'sets/s',
      def: { formatVersion: 1, name: 'S' },
      columns: [],
      cards: [
        { id: 'a', row: 2, values: { name: 'Scout', subtype: 'Scout', faction: 'Ember', cost: '1' } },
        { id: 'b', row: 3, values: { name: 'Hound', subtype: 'Beast', faction: 'Ember', cost: '2' } },
        { id: 'c', row: 4, values: { name: 'Golem', subtype: ' Beast ', faction: '', cost: '3' } },
      ],
    },
  ],
};

describe('field values', () => {
  it('lists each value once, with the field’s choices', () => {
    expect(fieldValues(game, 'subtype')).toEqual(['Scout', 'Beast']);
    expect(fieldValues(game, 'faction')).toEqual(['Ember', 'Tide']);
  });
});

describe('suggestPattern', () => {
  it('spots a file named after a field value, ignoring case', () => {
    expect(suggestPattern('logos/beast.svg', game)).toEqual({ field: 'subtype', label: 'subtype', pattern: 'logos/{subtype}.svg', matches: 2 });
  });
  it('prefers a field with a list of choices', () => {
    expect(suggestPattern('logos/Ember.png', game)?.field).toBe('faction');
  });
  it('does not use number fields or unrelated names', () => {
    expect(suggestPattern('art/1.png', game)).toBeNull();
    expect(suggestPattern('art/sunset.png', game)).toBeNull();
  });
});

describe('patternFiles', () => {
  it('lists the file each value needs', () => {
    expect(patternFiles('logos/{subtype}.svg', game)).toEqual({
      field: 'subtype',
      files: [
        { value: 'Scout', path: 'logos/Scout.svg' },
        { value: 'Beast', path: 'logos/Beast.svg' },
      ],
    });
  });
  it('only handles one field in the name', () => {
    expect(patternFiles('logos/{subtype}-{faction}.svg', game)).toBeNull();
    expect(patternFiles('logos/fixed.svg', game)).toBeNull();
    expect(patternFiles('logos/{nope}.svg', game)).toBeNull();
  });
});
