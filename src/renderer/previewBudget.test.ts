import { expect, it } from 'vitest';
import { PreviewBudget, traceBatch, traceTileGrid } from './previewBudget';

it('adjusts after sustained movement, ignores idle gaps and caps high-DPI rendering', () => {
  const budget = new PreviewBudget();
  let now = 1000;
  expect(budget.scale(now, 1e6)).toBe(.76);
  for (let i = 0; i < 7; i++) expect(budget.scale(now += 40, 1e6)).toBe(.76);
  expect(budget.scale(now += 40, 1e6)).toBe(.58);
  expect(budget.scale(now += 900, 1e6)).toBe(.58);
  for (let i = 0; i < 16; i++) budget.scale(now += 16, 1e6);
  expect(budget.scale(now += 16, 1e6)).toBe(1);
  expect(budget.scale(now += 16, 5.4e6)).toBe(.5);
});

it('limits in-flight trace work to the available tiles and backs off on a missed fence', () => {
  expect(traceBatch(4, false, 1)).toBe(1);
  expect(traceBatch(2, false, 16)).toBe(3);
  expect(traceBatch(8, false, 64)).toBe(8);
  expect(traceBatch(8, true, 64)).toBe(4);
  expect(traceBatch(1, true, 64)).toBe(1);
});

it('keeps path tracing draws bounded on both horizontal and vertical sensors', () => {
  expect(traceTileGrid(160, 106)).toEqual({ columns: 1, rows: 1 });
  expect(traceTileGrid(496, 331)).toEqual({ columns: 3, rows: 2 });
  for (const [w,h] of [[496,331], [331,496], [2048,2048], [3964,2643], [32769,1]]) {
    const { columns, rows } = traceTileGrid(w,h);
    expect(Math.ceil(w/columns)*Math.ceil(h/rows)).toBeLessThanOrEqual(32_768);
  }
});
