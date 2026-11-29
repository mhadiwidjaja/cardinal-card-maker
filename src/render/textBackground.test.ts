import { describe, expect, it } from 'vitest';
import { parseMarkup, iconLookup } from '../markup/markup';
import { backgroundPadding, backgroundRects } from './renderCard';
import { layoutText, type Measurer, type Region } from './textLayout';

// Every character is half the font size wide.
const mono: Measurer = { width: (text, font) => [...text].length * Number(/([\d.]+)px/.exec(font)![1]) * 0.5 };
const region: Region = { kind: 'rect', x: 10, y: 20, w: 100, h: 100 };
const layout = (text: string, align: 'left' | 'center' = 'left') =>
  layoutText(parseMarkup(text, iconLookup([])), { region, font: { family: 'serif', size: 10 }, lineHeight: 1, align }, mono);

describe('line boxes', () => {
  it('spans each line from its first to its last word', () => {
    const l = layout('Hi there');
    expect(l.lines).toEqual([{ x: 10, y: 20, w: 40, h: 10 }]);
  });
  it('follows centred text and wraps into several lines', () => {
    const l = layout('aaaaaaaaaaaaaaaaaa bb', 'center');
    expect(l.lines).toHaveLength(2);
    expect(l.lines[1]).toEqual({ x: 55, y: 30, w: 10, h: 10 });
  });
  it('has no lines for empty text', () => {
    expect(layout('').lines).toEqual([]);
  });
});

describe('text background boxes', () => {
  it('hugs all the text, with padding per side', () => {
    const l = layout('aaaaaaaaaaaaaaaaaa bb');
    expect(backgroundRects({ padding: [1, 2, 3, 4] }, l.lines, region)).toEqual([[6, 19, 96, 24]]);
  });
  it('draws one box per line', () => {
    const l = layout('aaaaaaaaaaaaaaaaaa bb');
    expect(backgroundRects({ fit: 'lines', padding: 2 }, l.lines, region)).toEqual([
      [8, 18, 94, 14],
      [8, 28, 14, 14],
    ]);
  });
  it('can fill the whole text area', () => {
    expect(backgroundRects({ fit: 'box' }, [], region)).toEqual([[10, 20, 100, 100]]);
  });
  it('draws nothing around empty text', () => {
    expect(backgroundRects({}, [], region)).toEqual([]);
  });
  it('reads padding as one number or four', () => {
    expect(backgroundPadding(5)).toEqual([5, 5, 5, 5]);
    expect(backgroundPadding([1, 2, 3, 4])).toEqual([1, 2, 3, 4]);
    expect(backgroundPadding(undefined)).toEqual([0, 0, 0, 0]);
  });
});
