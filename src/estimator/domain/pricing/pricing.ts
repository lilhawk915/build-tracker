import { DIVISIONS, type DivisionSummary, type Markups, type ResolvedLine, type Totals } from '../types';

export const roundCents = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;

const toCents = (n: number) => Math.round(n * 100);

export interface LineAmounts {
  material: number;
  labor: number;
  total: number;
}

export function lineAmounts(qty: number, materialUnit: number, laborUnit: number): LineAmounts {
  const material = roundCents(qty * materialUnit);
  const labor = roundCents(qty * laborUnit);
  return { material, labor, total: roundCents(material + labor) };
}

/**
 * Stacked markups. Tax is on materials only and goes into the subtotal.
 * Then contingency, overhead and profit each apply to the running total.
 */
export function computeTotals(
  lines: Pick<ResolvedLine, 'material' | 'labor'>[],
  settings: Pick<Markups, 'overheadPct' | 'profitPct' | 'contingencyPct' | 'salesTaxPct'> & { profitAmount?: number | null },
  heatedSqft: number,
): Totals {
  const material = roundCents(lines.reduce((sum, l) => sum + l.material, 0));
  const labor = roundCents(lines.reduce((sum, l) => sum + l.labor, 0));
  const tax = roundCents((material * settings.salesTaxPct) / 100);
  const subtotal = roundCents(material + labor + tax);
  const contingency = roundCents((subtotal * settings.contingencyPct) / 100);
  const overhead = roundCents(((subtotal + contingency) * settings.overheadPct) / 100);
  // A typed dollar profit wins over the percent.
  const profit =
    settings.profitAmount !== null && settings.profitAmount !== undefined
      ? roundCents(settings.profitAmount)
      : roundCents(((subtotal + contingency + overhead) * settings.profitPct) / 100);
  const grandTotal = roundCents(subtotal + contingency + overhead + profit);
  const costPerSqft = heatedSqft > 0 ? roundCents(grandTotal / heatedSqft) : 0;
  return { material, labor, tax, subtotal, contingency, overhead, profit, grandTotal, costPerSqft };
}

type Spreadable = Pick<ResolvedLine, 'material' | 'labor'> & { atCost?: boolean };

const taxedCost = (l: Pick<ResolvedLine, 'material' | 'labor'>, salesTaxPct: number) => Math.max(0, l.material * (1 + salesTaxPct / 100) + l.labor);

/** Hands `target` units out over the weights by largest remainder, so the shares add up to it exactly. */
function spread(weights: number[], target: number): number[] {
  const totalWeight = weights.reduce((s, w) => s + w, 0);
  if (totalWeight <= 0) return weights.map(() => 0);
  const shares = weights.map((w) => {
    const exact = (w / totalWeight) * target;
    return { floor: Math.floor(exact), remainder: exact - Math.floor(exact) };
  });
  let left = target - shares.reduce((s, x) => s + x.floor, 0);
  const order = shares.map((x, n) => ({ n, remainder: x.remainder })).filter((_, n) => weights[n] > 0).sort((a, b) => b.remainder - a.remainder);
  for (const { n } of order) {
    if (left <= 0) break;
    shares[n].floor += 1;
    left -= 1;
  }
  return shares.map((x) => x.floor);
}

/**
 * A line marked "at cost" (a cost the client already knows, like a septic quote) shows at exactly its
 * cost. Tax and markups go on the other lines only. If every line is at cost, nobody is special.
 */
function atCostSplit(lines: Spreadable[], salesTaxPct: number) {
  const anyFlexible = lines.some((l) => !l.atCost && taxedCost(l, salesTaxPct) > 0);
  const fixed = lines.map((l) => (anyFlexible && l.atCost ? roundCents(taxedCost(l, salesTaxPct)) : null));
  const weights = lines.map((l, n) => (fixed[n] !== null ? 0 : taxedCost(l, salesTaxPct)));
  const fixedTotal = roundCents(fixed.reduce<number>((s, x) => s + (x ?? 0), 0));
  return { fixed, weights, fixedTotal };
}

/**
 * Division subtotals for the client quote: tax and markups are rolled in, split by each division's
 * taxed cost. Cents are handed out by largest remainder so the divisions always add up to the grand
 * total exactly. An at-cost line adds its cost to its division with no markup.
 */
export function summarizeDivisions(
  lines: (Pick<ResolvedLine, 'division' | 'material' | 'labor'> & { atCost?: boolean })[],
  settings: Pick<Markups, 'salesTaxPct'>,
  grandTotal: number,
): DivisionSummary[] {
  const { fixed, weights } = atCostSplit(lines, settings.salesTaxPct);
  const rows = DIVISIONS.map((division) => {
    const idx = lines.map((l, n) => (l.division === division ? n : -1)).filter((n) => n >= 0);
    const material = roundCents(idx.reduce((s, n) => s + lines[n].material, 0));
    const labor = roundCents(idx.reduce((s, n) => s + lines[n].labor, 0));
    const weight = idx.reduce((s, n) => s + weights[n], 0);
    const fixedCents = idx.reduce((s, n) => s + toCents(fixed[n] ?? 0), 0);
    return { division, material, labor, direct: roundCents(material + labor), weight, fixedCents };
  });
  const fixedCents = rows.reduce((s, r) => s + r.fixedCents, 0);
  const shares = spread(rows.map((r) => r.weight), toCents(grandTotal) - fixedCents);

  return rows.map((r, n) => ({
    division: r.division,
    material: r.material,
    labor: r.labor,
    direct: r.direct,
    clientAmount: (shares[n] + r.fixedCents) / 100,
  }));
}

/**
 * Each line's price to the client: tax and markups rolled in, split by the line's taxed cost, so the
 * lines always add up to the grand total exactly. A line with no cost on it comes to $0 ("Included").
 * An at-cost line comes to its cost.
 */
export function clientLineAmounts(lines: Spreadable[], settings: Pick<Markups, 'salesTaxPct'>, grandTotal: number): number[] {
  const { fixed, weights, fixedTotal } = atCostSplit(lines, settings.salesTaxPct);
  const cents = spread(weights, toCents(grandTotal) - toCents(fixedTotal));
  return cents.map((c, n) => (fixed[n] !== null ? (fixed[n] as number) : c / 100));
}

/**
 * Each line's share of the contract price in whole dollars, for a lender's cost breakdown: tax,
 * overhead and profit spread over the lines by their taxed cost. The lines add up to the grand
 * total exactly; any cents in the total ride on the biggest line. An at-cost line comes to its cost.
 */
export function wholeDollarLineAmounts(lines: Spreadable[], settings: Pick<Markups, 'salesTaxPct'>, grandTotal: number): number[] {
  const { fixed, weights, fixedTotal } = atCostSplit(lines, settings.salesTaxPct);
  if (weights.every((w) => w <= 0) && fixed.every((x) => x === null)) return lines.map(() => 0);
  const rest = roundCents(grandTotal - fixedTotal);
  const dollars = Math.floor(rest);
  const out: number[] = spread(weights, dollars).map((d, n) => (fixed[n] !== null ? (fixed[n] as number) : d));
  const cents = roundCents(rest - dollars);
  if (cents > 0) {
    const big = weights.indexOf(Math.max(...weights));
    out[big] = roundCents(out[big] + cents);
  }
  return out;
}

export type AmountField = 'material' | 'labor' | 'total';

/**
 * You typed a dollar amount instead of a unit price. Works the unit price back out so the line comes
 * to exactly that amount. Total keeps the line's current material/labor split; a line with nothing
 * on it yet puts the whole total in labor, so no sales tax gets added by surprise. A zero quantity
 * becomes 1, since nothing times zero can reach the amount.
 */
export function editsForAmount(
  line: { qty: number; material: number; labor: number },
  field: AmountField,
  amount: number,
): { qty?: number; materialUnit?: number; laborUnit?: number } {
  const qty = line.qty > 0 ? line.qty : 1;
  const out: { qty?: number; materialUnit?: number; laborUnit?: number } = line.qty > 0 ? {} : { qty: 1 };
  if (field === 'material') return { ...out, materialUnit: amount / qty };
  if (field === 'labor') return { ...out, laborUnit: amount / qty };
  const current = line.material + line.labor;
  const materialShare = current > 0 ? line.material / current : 0;
  const material = roundCents(amount * materialShare);
  return { ...out, materialUnit: material / qty, laborUnit: (amount - material) / qty };
}
