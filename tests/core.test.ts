import { describe, it, expect } from 'vitest'
import { XMLValidator } from 'fast-xml-parser'
import { readCSV, money, dateISO } from '../src/lib/common'
import {
  journal,
  exportJournal,
  defaults,
  qboHeader,
  xeroHeader,
  totals,
  classify,
} from '../src/lib/journal'
import { amazon, stripe, bankSample } from '../src/lib/samples'
import {
  formats,
  serialize,
  parseBank,
  detect,
  columns,
  mapped,
} from '../src/lib/bank'
import { parseItems, scannedMessage } from '../src/lib/pdf'
import { sanitize, init, track } from '../src/lib/telemetry'
import { guides, base } from '../src/lib/seo'
import sitemap from '../src/app/sitemap'
describe('journals', () => {
  it('groups Amazon detail in integer cents and ignores summary', () => {
    const j = journal(amazon.replace('120.00', '120,03'))
    expect(j.count).toBe(17)
    expect(j.lines.find((l) => l.account === 'Sales')?.credit).toBe(27403)
    expect(j.lines.find((l) => l.account === 'FBA fees')?.debit).toBe(900)
    expect(j.debit).toBe(j.credit)
    expect(j.issues.join()).toContain('Row 2 settlement total mismatch of 0.03')
    expect(journal(amazon.replaceAll('\t', ',')).balanced).toBe(true)
    expect(classify('ItemFees', 'Commission', 'Order')).toBe('Selling fees')
  })
  it('reports unmapped rows and imbalances', () => {
    expect(journal(amazon)).toMatchObject({ balanced: true, issues: [] })
    expect(
      journal(amazon.replace('Reimbursement', 'Unknown')).issues[0],
    ).toContain('Unmapped')
    expect(totals(journal(amazon).lines.slice(0, -1)).balanced).toBe(false)
    const bad = journal(stripe.replace('150,2,148', '150,2,147'))
    expect(bad.balanced).toBe(false)
    expect(bad.issues[0]).toContain('Row 2 (Net mismatch of 1.00)')
    expect(bad.lines[0].issue).toBe('Row 2 net mismatch')
  })
  it('posts a Stripe transfer through clearing', () => {
    const j = journal(stripe)
    expect(j.balanced).toBe(true)
    expect(j.lines.at(-1)).toMatchObject({
      account: 'Stripe clearing',
      credit: 48600,
    })
    expect(j.lines.at(-2)?.debit).toBe(48600)
    expect(j.lines.some((l) => l.account === 'Chargebacks')).toBe(true)
    expect(j.issues).toEqual([])
  })
  it('handles reporting categories and signed fees', () => {
    const j = journal(
      'balance_transaction_id,created,gross,fee,net,reporting_category,description\na,2026-01-02,20,-2,18,charge,Product',
    )
    expect(j.debit).toBe(2000)
    expect(j.balanced).toBe(true)
  })
  for (const xero of [true, false])
    it('balances ' + (xero ? 'Xero' : 'QBO') + ' CSV', () => {
      const data = exportJournal(journal(stripe), defaults, xero)
      expect(data.split('\r')[0]).toBe(xero ? xeroHeader : qboHeader)
      const { rows } = readCSV(data)
      expect(
        rows.reduce(
          (n, r) => n + Math.round((xero ? +r[5] : +r[4] - +r[5]) * 100),
          0,
        ),
      ).toBe(0)
      expect(
        readCSV(exportJournal(journal(stripe), defaults, xero, 10)).rows,
      ).toHaveLength(10)
    })
})
describe('statements', () => {
  for (const format of formats)
    it('round trips ' + format, () => {
      const s = serialize(bankSample, format)
      expect(detect(s)).toBe(format)
      const rows = parseBank(s)
      expect(rows).toMatchObject(
        bankSample.map(({ fitid, ...tx }) => ({
          ...tx,
          fitid:
            format === 'CSV'
              ? fitid
              : format === 'MT940'
                ? expect.stringMatching(/^[a-z0-9]{16}$/i)
                : expect.stringMatching(
                    new RegExp('^' + fitid + '-[a-z0-9]+$'),
                  ),
        })),
      )
      expect(new Set(rows.map((t) => t.fitid)).size).toBe(bankSample.length)
      if (format === 'QBO' || format === 'OFX') {
        expect(s.startsWith('OFXHEADER:100')).toBe(true)
        expect(s.endsWith('</BANKMSGSRSV1></OFX>')).toBe(true)
        expect(s).toContain('</STMTTRN>')
        if (format === 'QBO') expect(s).toContain('<INTU.BID>')
      }
      if (format === 'MT940')
        expect(s).toMatch(
          /:61:260501D43,20NTRF[a-z0-9]{16}\r\n:86:Office supplies/i,
        )
      if (format === 'CAMT.053') {
        expect(XMLValidator.validate(s)).toBe(true)
        expect(s).toContain('Hosting &amp; domain')
      }
    })
  it('maps separate columns and local dates', () => {
    const data = readCSV(
      'Date;Debit;Credit;Details\n02/03/2026;31,10;;Taxi\n13.03.2026;;2,30;Tip',
    )
    expect(mapped(data, columns(data.headers), 'dmy')).toMatchObject([
      { date: '2026-03-02', amount: -31.1 },
      { amount: 2.3 },
    ])
    expect(dateISO('12/31/2025')).toBe('2025-12-31')
    expect(dateISO('31.12.2025')).toBe('2025-12-31')
    expect(money('1,234.56-')).toBe(-1234.56)
  })
  it('reads unclosed SGML leaf fields', () => {
    expect(
      parseBank(
        '<OFX><STMTTRN><DTPOSTED>20261201<TRNAMT>-5.31<NAME>Food</STMTTRN></OFX>',
      )[0].amount,
    ).toBe(-5.31)
  })
})
describe('PDF', () => {
  it('clusters by height, orders by x and recognizes debit columns', () => {
    const items = [
      ['Debit', 150, 90],
      ['Credit', 230, 90],
      ['Balance', 310, 90],
      ['1,234.56', 310, 72],
      ['45.00', 150, 70],
      ['Cafe', 80, 71],
      ['2026-01-01', 10, 70],
      ['2026-01-02 Gift 5.00-', 10, 50],
    ].map(([str, x, y]) => ({ str: String(str), x: +x, y: +y }))
    expect(parseItems(items)).toMatchObject([
      { description: 'Cafe', amount: -45, balance: 1234.56 },
      { amount: -5 },
    ])
  })
  it('rejects scans', () =>
    expect(() => parseItems([])).toThrow(scannedMessage))
})
it('filters telemetry by field and value', () => {
  expect(
    sanitize({
      module: 'pdf',
      site: 'something',
      rows: 19,
      format: 'PDF',
      amount: 13,
      account: '1000',
      description: 'x',
      output: 'file.csv',
      tier: 'premium',
      name: 'invoice',
    }),
  ).toEqual({ module: 'pdf', site: 'localledger', rows: 19, format: 'PDF' })
  expect(sanitize({ module: 'bad', format: 'private', rows: -9 })).toEqual({
    site: 'localledger',
  })
})
it('does nothing outside the browser', async () => {
  await init()
  expect(track('page_view')).toBeUndefined()
})
it('defines 33 unique guides with clean text', () => {
  for (const key of ['slug', 'title', 'description'] as const)
    expect(new Set(guides.map((g) => g[key])).size).toBe(33)
  expect(guides).toHaveLength(33)
  expect(guides.every((g) => g.faq.length >= 3)).toBe(true)
  expect(
    guides
      .filter((g) => g.title.length >= 65)
      .map((g) => g.title)
      .sort(),
  ).toEqual([
    'QBO Web Connect vs QuickBooks Journal Entry CSV: Which File Do You Need?',
    'Reconciling Stripe Refunds, Disputes, and Partial Payouts in Xero and QuickBooks',
    'Stripe to Xero and QuickBooks Processing Fee and Net Payout Reconciliation Guide',
  ])
  expect(JSON.stringify(guides)).not.toMatch(/[\u2013\u2014]|tri[a]l/i)
})
it('exports 35 canonical locations', () => {
  const list = sitemap()
  expect(list).toHaveLength(35)
  expect(
    list.every(({ url }) => url.startsWith(base) && url.endsWith('/')),
  ).toBe(true)
})
