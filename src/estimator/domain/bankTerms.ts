/**
 * The terms as the lender sees them. Allowances are our cost, while the bank copy's line amounts carry
 * the markup, so printing both would show it. In the "Allowances" part this drops the dollar amount
 * from each line and the total line. Everything else is left as written.
 */
export function bankTerms(assumptions: string): string {
  let inAllowances = false;
  const out: string[] = [];
  for (const line of assumptions.split('\n')) {
    if (/^\s*allowances:?\s*$/i.test(line)) inAllowances = true;
    else if (line.trim() === '') inAllowances = false;
    else if (inAllowances) {
      if (/^\W*total allowances\b/i.test(line)) continue;
      out.push(line.replace(/\s*[:,-]?\s*\$\d[\d,]*(\.\d+)?/g, ''));
      continue;
    }
    out.push(line);
  }
  return out.join('\n');
}
