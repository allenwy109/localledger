import { describe, it, expect } from 'vitest'
import {
  journal,
  exportJournal,
  exportXeroBatches,
  defaults,
  parsePayPal,
  parseShopify,
  qboJournal,
  xeroJournal,
  xeroJournalParts,
  saasantJournal,
  journalBlocked,
  type Settlement,
} from '../src/lib/journal'
import { paypal, shopify, stripe } from '../src/lib/samples'
import { readCSV } from '../src/lib/common'

function accounts(j: Settlement) {
  const result: Record<string, number> = {}
  for (const l of j.lines)
    result[l.account] = (result[l.account] || 0) + l.credit - l.debit
  return result
}
function verify(j: Settlement) {
  expect(journalBlocked(j)).toBe(false)
  expect(j.debit).toBe(j.credit)
  expect(j.debit).toBeGreaterThan(0)
  const cents = (s: string) => Math.round(+s * 100)
  const check = (values: number[]) => {
    expect(values.reduce((n, v) => n + v, 0)).toBe(0)
    expect(values.reduce((n, v) => n + Math.max(0, v), 0)).toBe(j.debit)
  }
  check(readCSV(qboJournal(j)).rows.map((r) => cents(r[4]) - cents(r[5])))
  check(
    readCSV(saasantJournal(j)).rows.map((r) => {
      expect(r[6]).toBe(j.currency)
      return cents(r[3])
    }),
  )
  const parts = xeroJournalParts(j)
  expect(parts).toEqual(xeroJournalParts(j))
  const all = parts.flatMap((part) => {
    const rows = readCSV(part.csv).rows
    expect(rows.length).toBeLessThanOrEqual(300)
    expect(rows.every((r) => r[4] === 'No Tax')).toBe(true)
    expect(rows.reduce((n, r) => n + cents(r[5]), 0)).toBe(0)
    return rows
  })
  expect(all).toEqual(readCSV(xeroJournal(j)).rows)
  check(all.map((r) => cents(r[5])))
}

const pp = 'Date,Type,Status,Currency,Gross,Fee,Net,Balance Impact'
describe('PayPal', () => {
  it('preserves quoted names and skips non-posting activity before checking currency', () => {
    const j = journal(
      '\uFEFF' +
        paypal.replace('Gross', 'GROSS') +
        '\n' +
        [
          'Pending',
          'Denied',
          'Canceled',
          'Reversed',
          'Unclaimed',
          'Held',
          'Completed',
          'Completed',
        ]
          .map(
            (status, i) =>
              '05/18/2026,16:22:10,PDT,,Order,' +
              status +
              ',EUR,123.00,0,123.00,' +
              (i === 6 ? 'Memo' : i === 7 ? 'Not Applicable' : 'Credit') +
              ',A' +
              i +
              ',',
          )
          .join('\n'),
    )
    expect(j).toMatchObject({
      date: '2026-05-18',
      count: 3,
      format: 'PayPal',
      currency: 'USD',
    })
    expect(j.lines[0].description).toContain('River Supply, Inc.')
    expect(j.notices.join()).toMatch(/8 .*memo/)
    expect(accounts(j)).toEqual({
      Sales: 12500,
      'PayPal fees': -485,
      Refunds: -2500,
      Transfers: -9000,
      'PayPal clearing': -515,
    })
    verify(j)
  })
  it('uses European date evidence and reverses fees in cents', () => {
    const j = parsePayPal(
      [
        pp,
        '03/04/2026,Mobile Payment,Completed,eur,"€1,000.09",(€3.10),996.99,Credit',
        '13/04/2026,Partial Refund,Settled,EUR,(20),+0.10,-19.90,Debit',
        '13/04/2026,Chargeback,Completed,EUR,-50,0,-50,Debit',
        '13/04/2026,Hold Release,Completed,EUR,10,0,10,Credit',
        '14/04/2026,Auto-sweep,Completed,EUR,-900,0,-900,Debit',
      ].join('\n'),
    )
    expect(j.date).toBe('2026-04-03')
    expect(accounts(j)).toEqual({
      Sales: 100009,
      'PayPal fees': -300,
      Refunds: -2000,
      Chargebacks: -4000,
      Transfers: -90000,
      'PayPal clearing': -3709,
    })
    verify(j)
  })
  const fx = [
    pp,
    '05/20/2026,Website Payment,Completed,EUR,100,-3,97,Credit',
    '05/20/2026,General Currency Conversion,Completed,EUR,-97,0,-97,Debit',
    '05/20/2026,General Currency Conversion,Completed,USD,107.35,0,107.35,Credit',
  ].join('\n')
  it('checks foreign gross and fee amounts before dropping offset rows', () => {
    expect(() => parsePayPal(fx.replace('100,-3', '100,-4'))).toThrow(
      /net mismatch/,
    )
  })
  it('checks conversion references when supplied on both sides', () => {
    const referenced = fx
      .split('\n')
      .map(
        (row, i) =>
          row +
          [
            ',Transaction ID,Reference Txn ID',
            ',sale,',
            ',leg1,sale',
            ',leg2,leg1',
          ][i],
      )
      .join('\n')
    verify(parsePayPal(referenced))
    verify(parsePayPal(referenced.replace("leg2,leg1", "leg1,sale")))
    expect(() =>
      parsePayPal(referenced.replace('leg2,leg1', 'leg2,unrelated')),
    ).toThrow(/Mixed currencies/)
  })
  it('posts only the reporting leg of a balanced conversion', () => {
    const j = parsePayPal(fx)
    expect(j.currency).toBe('USD')
    expect(accounts(j)).toEqual({
      'Currency conversion': 10735,
      'PayPal clearing': -10735,
    })
    verify(j)
  })
  it.each([
    fx.replaceAll('-97', '-96'),
    fx.replaceAll('General Currency Conversion', 'Payment'),
    fx.replaceAll('107.35', '-107.35'),
  ])('rejects incomplete conversions', (text) => {
    expect(() => parsePayPal(text)).toThrow(/Mixed currencies/)
  })
})
const summary = `Payout Date,Status,Charges,Refunds,Adjustments,Reserved Funds,Fees,Total,Currency
2026-05-10,paid,125,-25,1,-5,3,93,USD
2026-05-11,failed,100,0,0,0,0,100,USD
2026-05-12,canceled,100,0,0,0,0,100,USD
2026-05-13,in_transit,10,0,0,0,-1,9,usd
2026-05-14,scheduled,5,0,0,0,0,5,USD`
describe('Shopify', () => {
  it('reconciles payout transfers without posting them twice', () => {
    const j = journal(shopify)
    expect(j.notices).toEqual([])
    expect(accounts(j)).toEqual({
      Sales: 8900,
      Refunds: -1200,
      'Processing fees': -288,
      'Shopify clearing': -7412,
    })
    verify(j)
  })
  it('separates taxes, reserves, disputes and adjustments and warns about payout differences', () => {
    const j = parseShopify(
      shopify +
        '\n' +
        [
          'dispute',
          'adjustment',
          'reserved_funds',
          'marketplace_sales_tax_charge',
          'marketplace_sales_tax_refund',
        ]
          .map((t, i) => {
            const a = [-10, 2, -4, -3, 1][i]
            return (
              '2026-05-13,' +
              t +
              ',,paid,2026-05-15,2026-05-15,' +
              a +
              ',0,' +
              a +
              ',usd,809731'
            )
          })
          .join('\n'),
    )
    expect(accounts(j)).toMatchObject({
      Chargebacks: -1000,
      Adjustments: 200,
      Reserve: -400,
      Tax: -200,
      'Shopify clearing': -6012,
    })
    expect(j.notices.join()).toMatch(/mismatch/)
    verify(j)
  })
  it('reads summary totals and skips failed or canceled payouts', () => {
    const j = journal(summary)
    expect(j.notices.join()).toMatch(/2 .*failed/)
    expect(accounts(j)).toEqual({
      Sales: 14000,
      Refunds: -2500,
      Adjustments: 100,
      Reserve: -500,
      'Processing fees': -400,
      'Shopify clearing': -10700,
    })
    verify(j)
  })
  it.each([shopify, summary])('blocks mixed currencies', (text) => {
    expect(() => parseShopify(text.replace('USD', 'CAD'))).toThrow(
      /Mixed currencies/,
    )
  })
  it('detects offsetting payout errors by payout ID', () => {
    const first = shopify.replaceAll('-74.12', '-75.12')
    const second = shopify
      .split('\n')
      .slice(1)
      .join('\n')
      .replaceAll('809731', '809732')
      .replaceAll('-74.12', '-73.12')
    const j = parseShopify(first + '\n' + second)
    expect(j.notices).toHaveLength(2)
    expect(j.notices.join()).toMatch(/809731.*809732/)
    verify(j)
  })
  it('blocks a one cent summary mismatch', () => {
    expect(() => parseShopify(summary.replace(',93,', ',93.01,'))).toThrow(
      /mismatch/,
    )
  })
})
it.each([paypal, shopify])(
  'splits complete balanced entries deterministically',
  (text) => {
    const [header, row] = text.split('\n')
    const j = journal(
      [
        header,
        ...Array.from({ length: 201 }, (_, i) =>
          row.replace('3AB72905', 'ID' + i),
        ),
      ].join('\n'),
    )
    const preview = readCSV(exportJournal(j, defaults, 'saasant', 10)).rows
    expect(preview).toHaveLength(9)
    expect(
      preview.reduce((sum, row) => sum + Math.round(+row[3] * 100), 0),
    ).toBe(0)
    expect(xeroJournalParts(j)).toHaveLength(3)
    verify(j)
  },
)

describe('Xero batch previews', () => {
  const [header, payment] = paypal.split('\n')
  const payments = [
    header,
    ...Array.from({ length: 4 }, (_, i) =>
      payment.replace('3AB72905', 'ID' + i),
    ),
  ].join('\n')
  it.each([journal(payments), journal(stripe)])(
    'keeps only complete $format entries',
    (j) => {
      const parts = exportXeroBatches(j, defaults, 10)
      expect(parts).toEqual(exportXeroBatches(j, defaults, 9))
      expect(
        parts.flatMap((part) => {
          const rows = readCSV(part.csv).rows
          expect(rows.every((r) => r[4] === 'No Tax')).toBe(true)
          expect(rows.reduce((n, r) => n + Math.round(+r[5] * 100), 0)).toBe(0)
          return rows
        }),
      ).toHaveLength(9)
      expect(() => exportXeroBatches(j, defaults, 2)).toThrow(
        'No complete journal entry fits this preview.',
      )
    },
  )
})
it.each(['10,0.00,10.0','10.0,,','10.00,0,10'])('blocks equivalent PayPal cents %s', values=>{
 const header='Date,Type,Status,Currency,Gross,Fee,Net,Transaction ID'
 expect(()=>parsePayPal([header,'05/20/2026,Payment,Completed,USD,10.00,0,10.00,abc','05/20/2026,Payment,Completed,usd,'+values+',abc'].join('\n'))).toThrow(/Duplicate PayPal/)
})
