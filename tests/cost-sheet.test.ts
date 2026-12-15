// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { costSheetRows, costSheetXlsx, lineType, SPARE_ROWS } from '../src/estimator/costSheet';

const input = {
  title: 'Cost breakdown - Estimate #1', clientName: 'Sample Client', address: '100 Sample Rd', date: 'Dec 14, 2026', company: 'Sample Builders',
  lines: [
    { division: 'Site' as const, name: 'Septic', material: 0, labor: 30000 },
    { division: 'Site' as const, name: 'Water', material: 0, labor: 4500 },
    { division: 'Kitchen' as const, name: 'Cabinets', material: 12000, labor: 0, description: 'Cabinets\nand tops' },
  ],
  totals: { tax: 0, contingency: 0, overhead: 0, profit: 10000, grandTotal: 56500 },
  terms: 'The house\n- One story',
};

describe('Excel cost breakdown', () => {
  it('types lines by how their cost is split', () => {
    expect(lineType({ material: 1, labor: 0 })).toBe('Material');
    expect(lineType({ material: 0, labor: 1 })).toBe('Labor/sub');
    expect(lineType({ material: 1, labor: 1 })).toBe('Labor + material');
  });
  it('totals each section with room for added lines, then job cost, profit and sale price', () => {
    const rows = costSheetRows(input);
    const find = (label: string) => rows.findIndex((r) => r[1]?.v === label);
    const site = find('Site total');
    // 2 lines + spare rows, summed from the first Site line to the last spare row
    expect(rows[site][3].f).toBe(`SUM(D${site - 2 - SPARE_ROWS + 1}:D${site})`);
    expect(rows[site][3].v).toBe(34500);
    expect(rows[find('JOB COST')][3].v).toBe(46500);
    expect(rows[find('Profit')][3].v).toBe(10000);
    expect(rows[find('Sale price (job cost + profit)')][3].v).toBe(56500);
    expect(rows.flat().some((c) => c.v === 'Cabinets and tops')).toBe(true);
  });
  it('makes a zip that starts like an xlsx', () => {
    const bytes = costSheetXlsx(input);
    expect(Buffer.from(bytes.subarray(0, 2)).toString()).toBe('PK');
    expect(Buffer.from(bytes).includes(Buffer.from('xl/worksheets/sheet1.xml'))).toBe(true);
  });
});
