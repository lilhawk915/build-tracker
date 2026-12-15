import { Document, Image, Page, StyleSheet, Text, View } from '@react-pdf/renderer';
import { bankTerms } from './domain/bankTerms';
import { isEstimateOnly } from './domain/estimateOnly';
import { validUntil } from './domain/house/defaults';
import { wholeDollarLineAmounts } from './domain/pricing/pricing';
import { priceProject } from './domain/pricing/resolve';
import { DIVISIONS, type CatalogItem, type Project, type Settings } from './domain/types';

// A cost breakdown for the lender: every section and line at its share of the contract price, with
// overhead and profit spread into the lines (no separate profit line), adding up to the contract price.

const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: Number.isInteger(n) ? 0 : 2 });
const share = (part: number, whole: number) => (whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : '');
const longDate = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' }) : iso);

const NAVY = '#1f3a5f';
const RULE = '#cbd5e1';
const s = StyleSheet.create({
  page: { padding: 48, paddingTop: 46, paddingBottom: 56, fontSize: 9.5, fontFamily: 'Helvetica', color: '#1e293b' },
  footer: { position: 'absolute', bottom: 26, left: 48, right: 48, flexDirection: 'row', justifyContent: 'space-between', color: '#64748b', fontSize: 7.5, borderTopWidth: 0.5, borderTopColor: RULE, paddingTop: 6 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 },
  logo: { maxWidth: 140, maxHeight: 56, marginBottom: 4, objectFit: 'contain', objectPositionX: 0 },
  company: { fontFamily: 'Helvetica-Bold', fontSize: 13, color: NAVY },
  muted: { color: '#64748b' },
  titleBlock: { alignItems: 'flex-end' },
  title: { fontFamily: 'Helvetica-Bold', fontSize: 17, color: NAVY },
  subtitle: { fontSize: 9, color: '#64748b', marginTop: 2 },
  band: { height: 3, backgroundColor: NAVY, marginBottom: 14 },
  infoGrid: { flexDirection: 'row', flexWrap: 'wrap', borderWidth: 0.75, borderColor: RULE, marginBottom: 16 },
  infoCell: { width: '50%', paddingVertical: 6, paddingHorizontal: 8, borderBottomWidth: 0.5, borderBottomColor: RULE },
  label: { color: '#64748b', fontSize: 7.5, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2 },
  bold: { fontFamily: 'Helvetica-Bold' },
  h2: { fontFamily: 'Helvetica-Bold', fontSize: 11, color: NAVY, marginBottom: 6, marginTop: 4 },
  head: { flexDirection: 'row', backgroundColor: NAVY, color: 'white', paddingVertical: 4, paddingHorizontal: 6, fontFamily: 'Helvetica-Bold', fontSize: 8 },
  row: { flexDirection: 'row', paddingVertical: 3, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: '#e2e8f0' },
  zebra: { backgroundColor: '#f8fafc' },
  section: { flexDirection: 'row', paddingVertical: 4, paddingHorizontal: 6, backgroundColor: '#e8eef5', fontFamily: 'Helvetica-Bold', borderBottomWidth: 0.5, borderBottomColor: RULE },
  total: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 6, borderTopWidth: 1.5, borderTopColor: NAVY, fontFamily: 'Helvetica-Bold', fontSize: 11, color: NAVY },
  right: { textAlign: 'right' },
  note: { fontSize: 8.5, color: '#475569', marginTop: 6, lineHeight: 1.35 },
  sigRow: { flexDirection: 'row', gap: 24, marginTop: 28 },
  sigLine: { borderBottomWidth: 0.75, borderBottomColor: '#1e293b', height: 24 },
});

const C = { code: { width: 38 }, item: { flex: 1 }, amt: { width: 92 }, pct: { width: 58 } };

interface Props {
  project: Project;
  catalog: CatalogItem[];
  settings: Settings;
  versionLabel?: string;
  /** Cost plus profit: every line at what it costs us, then the profit on its own line at the end. */
  costPlus?: boolean;
}

export function BankDocument({ project, catalog, settings, versionLabel, costPlus = false }: Props) {
  const { counted, totals, markups } = priceProject(project, catalog, settings);
  const c = settings.company;
  const contract = totals.grandTotal;
  const amounts = costPlus
    ? counted.map((l) => Math.round((l.material * (1 + markups.salesTaxPct / 100) + l.labor) * 100) / 100)
    : wholeDollarLineAmounts(counted, markups, contract);
  const costTotal = amounts.reduce((sum, n) => sum + n, 0);
  const added: [string, number][] = costPlus
    ? ([['Contingency', totals.contingency], ['Overhead', totals.overhead], ['Profit margin', contract - costTotal - totals.contingency - totals.overhead]] as [string, number][])
      .filter(([, n]) => Math.abs(n) >= 0.005)
    : [];
  const addedRows = (code: boolean) => (added.length === 0 ? null : (
    <View wrap={false}>
      <View style={s.section}>
        {code && <Text style={C.code} />}
        <Text style={C.item}>Total cost</Text>
        <Text style={[C.amt, s.right]}>{money(costTotal)}</Text>
        <Text style={[C.pct, s.right]}>{share(costTotal, contract)}</Text>
      </View>
      {added.map(([label, n]) => (
        <View key={label} style={[s.row, s.bold]}>
          {code && <Text style={C.code} />}
          <Text style={C.item}>{label}</Text>
          <Text style={[C.amt, s.right]}>{money(n)}</Text>
          <Text style={[C.pct, s.right]}>{share(n, contract)}</Text>
        </View>
      ))}
    </View>
  ));
  const priced = counted.map((l, n) => ({ ...l, amount: amounts[n] }));
  const sections = DIVISIONS.map((division) => {
    const own = priced.filter((l) => l.division === division);
    return { division, lines: own, amount: own.reduce((sum, l) => sum + l.amount, 0) };
  }).filter((x) => x.lines.length > 0);
  const hasAllowance = sections.some((x) => x.lines.some((l) => l.unit === 'allowance'));
  const through = validUntil(project.date, project.validityDays);
  const contact = [c.address, c.phone, c.email, c.license ? `License ${c.license}` : ''].filter(Boolean);
  const sqft = project.kind === 'house' ? project.inputs.heatedSqft : 0;
  const estimateOnly = isEstimateOnly(project);
  const ref = project.quoteNumber ? `${estimateOnly ? 'Estimate' : 'Quote'} #${project.quoteNumber}` : '';
  const totalLabel = estimateOnly ? 'Total estimated price' : 'Total contract price';

  return (
    <Document title={`Construction cost breakdown - ${project.clientName || project.address}`} author={c.name}>
      <Page size="LETTER" style={s.page}>
        <View style={s.footer} fixed>
          <Text>{[c.name, 'Construction cost breakdown', ref].filter(Boolean).join('  ·  ')}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>

        <View style={s.header}>
          <View>
            {c.logoDataUrl && <Image src={c.logoDataUrl} style={s.logo} />}
            {c.name ? <Text style={s.company}>{c.name}</Text> : null}
            {contact.map((x) => <Text key={x} style={s.muted}>{x}</Text>)}
          </View>
          <View style={s.titleBlock}>
            <Text style={s.title}>Construction Cost Breakdown</Text>
            <Text style={s.subtitle}>{costPlus ? 'Cost and profit' : 'Prepared for lender review'}</Text>
          </View>
        </View>
        <View style={s.band} />

        <View style={s.infoGrid}>
          <View style={s.infoCell}><Text style={s.label}>Owner / borrower</Text><Text style={s.bold}>{project.clientName || ' '}</Text></View>
          <View style={s.infoCell}><Text style={s.label}>Property</Text><Text style={s.bold}>{project.address || ' '}</Text></View>
          <View style={s.infoCell}><Text style={s.label}>Date prepared</Text><Text>{longDate(project.date)}</Text></View>
          <View style={s.infoCell}><Text style={s.label}>Reference</Text><Text>{[ref, versionLabel].filter(Boolean).join(', ') || ' '}</Text></View>
          <View style={[s.infoCell, { borderBottomWidth: 0 }]}><Text style={s.label}>Contractor</Text><Text>{c.name || ' '}</Text></View>
          <View style={[s.infoCell, { borderBottomWidth: 0 }]}><Text style={s.label}>{totalLabel}</Text><Text style={[s.bold, { fontSize: 12, color: NAVY }]}>{money(contract)}</Text></View>
        </View>

        <Text style={s.h2}>Summary by section</Text>
        <View style={s.head}>
          <Text style={C.item}>Section</Text>
          <Text style={[C.amt, s.right]}>Amount</Text>
          <Text style={[C.pct, s.right]}>% of total</Text>
        </View>
        {sections.map((x, n) => (
          <View key={x.division} style={[s.row, n % 2 ? s.zebra : {}]} wrap={false}>
            <Text style={C.item}>{`${n + 1}.  ${x.division}`}</Text>
            <Text style={[C.amt, s.right]}>{money(x.amount)}</Text>
            <Text style={[C.pct, s.right]}>{share(x.amount, contract)}</Text>
          </View>
        ))}
        {addedRows(false)}
        <View style={s.total} wrap={false}>
          <Text style={C.item}>{totalLabel}</Text>
          <Text style={[C.amt, s.right]}>{money(contract)}</Text>
          <Text style={[C.pct, s.right]}>100.0%</Text>
        </View>
        {sqft > 0 && <Text style={[s.note, s.right]}>{`${money(Math.round(contract / sqft))} per heated sq ft (${sqft.toLocaleString('en-US')} sq ft)`}</Text>}

        <Text style={[s.h2, { marginTop: 18 }]} minPresenceAhead={60}>Line item detail</Text>
        {/* The table has its own box so its repeating header stops where the table stops. */}
        <View>
        <View style={s.head} fixed>
          <Text style={C.code}>No.</Text>
          <Text style={C.item}>Description</Text>
          <Text style={[C.amt, s.right]}>Amount</Text>
          <Text style={[C.pct, s.right]}>% of total</Text>
        </View>
        {sections.map((x, n) => (
          <View key={x.division}>
            <View wrap={false}>
              <View style={s.section}>
                <Text style={C.code}>{`${n + 1}.0`}</Text>
                <Text style={C.item}>{x.division}</Text>
                <Text style={[C.amt, s.right]}>{money(x.amount)}</Text>
                <Text style={[C.pct, s.right]}>{share(x.amount, contract)}</Text>
              </View>
            </View>
            {x.lines.map((l, i) => (
              <View key={l.key} style={s.row} wrap={false}>
                <Text style={[C.code, s.muted]}>{`${n + 1}.${String(i + 1).padStart(2, '0')}`}</Text>
                <Text style={C.item}>{l.name}{l.unit === 'allowance' ? <Text style={s.muted}>{'  (allowance)'}</Text> : null}</Text>
                <Text style={[C.amt, s.right]}>{money(l.amount)}</Text>
                <Text style={[C.pct, s.right, s.muted]}>{share(l.amount, contract)}</Text>
              </View>
            ))}
          </View>
        ))}
        {addedRows(true)}
        <View style={s.total} wrap={false}>
          <Text style={C.code} />
          <Text style={C.item}>{totalLabel}</Text>
          <Text style={[C.amt, s.right]}>{money(contract)}</Text>
          <Text style={[C.pct, s.right]}>100.0%</Text>
        </View>
        </View>
        <Text style={s.note}>
          {costPlus
            ? 'Each item is shown at cost for labor and materials, with nothing added. The profit margin is its own line at the end.'
            : `Amounts are the ${estimateOnly ? 'estimated' : 'contract'} price for each item, with all labor, materials, overhead and the contractor's fee included.`}
          {hasAllowance ? " Where a line includes an allowance, the allowance is a set amount for the owner's selections; the final amount follows the selections made." : ''}
          {through ? ` Pricing is good through ${longDate(through)}.` : ''}
        </Text>

        {project.assumptions.trim() !== '' && (
          <View>
            <Text style={[s.h2, { marginTop: 18 }]} minPresenceAhead={40}>Scope, assumptions and exclusions</Text>
            <Text>{costPlus ? project.assumptions : bankTerms(project.assumptions)}</Text>
          </View>
        )}

        <View wrap={false}>
          <Text style={[s.h2, { marginTop: 22 }]}>Contractor</Text>
          <Text style={s.note}>Prepared by {c.name || 'the contractor'} {costPlus ? 'as the construction budget' : "for the lender's review of the construction budget"} for the property above.</Text>
          <View style={s.sigRow}>
            <View style={{ flex: 1 }}><View style={s.sigLine} /><Text style={s.muted}>{`${c.name || 'Contractor'}, authorized signature`}</Text></View>
            <View style={{ width: 120 }}><View style={s.sigLine} /><Text style={s.muted}>Date</Text></View>
          </View>
        </View>
      </Page>
    </Document>
  );
}
