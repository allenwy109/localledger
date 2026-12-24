import { describe, expect, it } from 'vitest'
import { exportXeroBankBatches, parseBank, serialize } from '../src/lib/bank'
import { readCSV } from '../src/lib/common'
import {
  classify,
  defaults,
  exportJournal,
  exportXeroBatches,
  journal,
  journalBlocked,
  saasantHeader,
} from '../src/lib/journal'
import { amazon, stripe, bankSample } from '../src/lib/samples'

function settlement(...details: string[]) {
  return journal(
    [
      'transaction-type,amount-type,amount-description,amount,posted-date,currency',
      ...details.map((row) => row + ',2026-05-09,USD'),
    ].join('\n'),
  )
}

describe('Amazon accounts', () => {
  it.each([
    'MarketplaceFacilitatorTax-Principal',
    'ShippingTax',
    'GiftWrapTax',
    'ProductTax',
    'LowValueGoodsTax',
    'Tax',
  ])('refund %s', (component) => {
    expect(classify('ItemPrice', component, 'Refund')).toBe('Refund tax')
    expect(classify(component, 'Shipping', 'Return')).toBe('Refund tax')
  })
  it.each([
    'Shipping',
    'ShippingCharge',
    'ShippingChargeback',
    'ShippingHB',
    'Delivery',
  ])('refund %s', (component) => {
    expect(classify('ItemPrice', component, 'Refund')).toBe('Refund shipping')
    expect(classify(component, 'Principal', 'Return')).toBe('Refund shipping')
  })
  it.each([
    ['Chargeback', 'Chargebacks'],
    ['Chargeback Refund', 'Chargebacks'],
    ['Chargeback Recovery', 'Chargebacks'],
    ['A-to-z Guarantee', 'A-to-z Guarantee'],
    ['A-to-Z Guarantee Claim', 'A-to-z Guarantee'],
    ['AtoZGuarantee', 'A-to-z Guarantee'],
    ['GuaranteeRecovery', 'A-to-z Guarantee'],
    ['Guarantee', 'A-to-z Guarantee'],
    ['LiquidationProceeds', 'Liquidations proceeds'],
    ['LiquidationsRevenue', 'Liquidations proceeds'],
    ['LiquidationsBrokerageFee', 'Liquidations fees'],
    ['LiquidationFee', 'Liquidations fees'],
  ])('recognizes %s in all three fields', (label, account) => {
    expect(classify(label, 'Principal', 'Refund')).toBe(account)
    expect(classify('ItemPrice', label, 'Refund')).toBe(account)
    expect(classify('ItemPrice', 'Principal', label)).toBe(account)
  })
  it.each(['Brokerage', 'Referral', 'ItemFees'])(
    'routes %s under Liquidations',
    (component) => {
      expect(classify(component, 'Principal', 'Liquidations')).toBe(
        'Liquidations fees',
      )
    },
  )
  it('balances the computed deposit and preserves existing categories', () => {
    const j = settlement(
      'Order,ItemPrice,Principal,100.01',
      'Order,ItemPrice,Tax,5.02',
      'Order,ItemPrice,Shipping,2.03',
      'Refund,ItemPrice,Principal,-10.01',
      'Refund,ItemPrice,ShippingTax,-0.02',
      'Refund,ItemPrice,ShippingChargeback,-1.03',
      'Chargeback Refund,ItemPrice,Principal,-2.00',
      'Guarantee,ItemPrice,Principal,-3.00',
      'Liquidations,ItemPrice,Principal,4.01',
      'Liquidation,ItemFees,Referral,-0.01',
      'Order,ItemFees,Commission,-1.00',
      'Order,ItemFees,FBA,-1.00',
      'Order,Other,Reserve,-1.00',
      'Order,Promotion,Principal,-1.00',
      'Order,Other,Reimbursement,1.00',
    )
    expect(j.issues).toEqual([])
    expect(j.debit).toBe(11207)
    expect(j.credit).toBe(j.debit)
    expect(j.lines.map((l) => l.account)).toEqual([
      'Sales',
      'Tax',
      'Shipping',
      'Refunds',
      'Refund tax',
      'Refund shipping',
      'Chargebacks',
      'A-to-z Guarantee',
      'Liquidations proceeds',
      'Liquidations fees',
      'Selling fees',
      'FBA fees',
      'Reserve',
      'Promotions/Rebates',
      'Adjustments',
      'Bank',
    ])
    for (const index of [0, 1])
      expect(new Set(Object.values(defaults).map((a) => a[index])).size).toBe(
        Object.keys(defaults).length,
      )
  })
  it('includes unknown amounts in suspense and blocks export', () => {
    const j = settlement('Order,Other,Unknown,-0.13')
    expect(j.lines[0]).toMatchObject({ account: 'Other', debit: 13 })
    expect(j.credit).toBe(13)
    expect(j.issues.join()).toMatch(/Row 2.*Unmapped Amazon.*Unknown/)
    expect(journalBlocked(j)).toBe(true)
  })
})

function checkPart(data: string) {
  const { rows } = readCSV(data)
  expect(rows.length).toBeLessThanOrEqual(300)
  expect(rows.every((r) => r[4] === 'No Tax')).toBe(true)
  const amounts = rows.map((r) => Math.round(+r[5] * 100))
  const debit = amounts.reduce((n, a) => n + Math.max(0, a), 0)
  const credit = amounts.reduce((n, a) => n + Math.max(0, -a), 0)
  expect(debit).toBe(credit)
  return rows
}

describe('Xero files', () => {
  it('maps bank to clearing and preserves boolean presets', () => {
    const j = journal(amazon)
    const file = exportJournal(j, defaults, 'xero')
    expect(file).toBe(exportJournal(j, defaults, true))
    expect(exportJournal(j, defaults, 'qbo')).toBe(
      exportJournal(j, defaults, false),
    )
    expect(checkPart(file).at(-1)?.[3]).toBe('1090')
  })
  it('keeps 350 Stripe transactions intact across uneven boundaries', () => {
    const j = journal(
      [
        'id,created,type,amount,fee,description',
        ...Array.from(
          { length: 350 },
          (_, i) =>
            `id${i},2026-05-09,charge,10.01,${i === 0 ? 0 : 1},item${i}`,
        ),
      ].join('\n'),
    )
    const parts = exportXeroBatches(j, defaults)
    expect(parts).toHaveLength(4)
    const rows = parts.flatMap((part, i) => {
      expect(part.filename.endsWith(`_part${i + 1}of4.csv`)).toBe(true)
      const records = checkPart(part.csv)
      expect(records.at(-1)?.[3]).toBe(defaults['Stripe clearing'][1])
      return records
    })
    expect(rows).toEqual(readCSV(exportJournal(j, defaults, true)).rows)
  })
  it('reverses each clearing line for an oversized group', () => {
    const j = journal(amazon)
    const lines = Array.from({ length: 601 }, (_, i) => ({
      account: 'Sales',
      description: String(i),
      debit: i === 600 ? 600 : 0,
      credit: i === 600 ? 0 : 1,
    }))
    const parts = exportXeroBatches(
      { ...j, lines, debit: 600, credit: 600 },
      defaults,
    )
    const records = parts.flatMap((p) => checkPart(p.csv))
    const bridges = records.filter((r) => r[2] === 'Journal split clearing')
    expect(bridges.map((r) => [r[3], r[5]])).toEqual([
      ['1090', '2.99'],
      ['1090', '-2.99'],
      ['1090', '5.97'],
      ['1090', '-5.97'],
    ])
    expect(
      records.filter((r) => r[2] !== 'Journal split clearing').map((r) => r[2]),
    ).toEqual(lines.map((l) => l.description))
  })
  it('splits 650 statement rows in source order', () => {
    const rows = Array.from({ length: 650 }, (_, i) => ({
      ...bankSample[i % 8],
      fitid: String(i),
    }))
    const parts = exportXeroBankBatches(rows)
    expect(
      parts.map((p, i) => {
        expect(p.filename.endsWith(`_part${i + 1}of3.csv`)).toBe(true)
        return readCSV(p.csv).rows.length
      }),
    ).toEqual([300, 300, 50])
    expect(parts.flatMap((p) => readCSV(p.csv).rows.map((r) => r[4]))).toEqual(
      rows.map((t) => t.fitid),
    )
  })
})

describe('currency checks', () => {
  it('reports all currencies in a journal', () => {
    expect(journal(stripe.replace('USD', 'usd')).currency).toBe('USD')
    expect(() =>
      journal(stripe.replace('USD', 'eur').replace('USD', 'gbp')),
    ).toThrow(/EUR, GBP, USD.*Split the report by currency/)
    expect(() => journal(amazon.replace('USD', 'eur'))).toThrow(/EUR, USD/)
  })
  it.each([
    ['CSV', 'Date,Amount,Currency\n2026-05-01,1,usd\n2026-05-02,2,EUR'],
    [
      'OFX',
      '<OFX><CURDEF>usd<STMTTRN><DTPOSTED>20260501<TRNAMT>1<CURRENCY><CURSYM>EUR</CURRENCY></STMTTRN></OFX>',
    ],
    [
      'MT940',
      ':60F:C260501usd0,00\n:61:260501C1,00NTRFABC\n:62F:C260501EUR1,00',
    ],
    [
      'CAMT.053',
      '<Document><BkToCstmrStmt><Stmt><Acct><Ccy>usd</Ccy></Acct><Ntry><Amt Ccy="EUR">1</Amt><CdtDbtInd>CRDT</CdtDbtInd><Sts>BOOK</Sts><BookgDt><Dt>2026-05-01</Dt></BookgDt></Ntry></Stmt></BkToCstmrStmt></Document>',
    ],
  ])('checks %s case insensitively', (_, data) => {
    expect(() => parseBank(data)).toThrow(
      /USD, EUR.*Split the report by currency/,
    )
    expect(parseBank(data.replace('EUR', 'USD'))[0].amount).toBe(1)
  })
})

it('exports signed SaasAnt journal amounts, mapped names and currency', () => {
  const j = journal(stripe.replaceAll('USD', 'eur'))
  const data = exportJournal(
    j,
    { ...defaults, Sales: ['Store sales', '4000'] },
    'saasant',
  )
  expect(data.split('\r')[0]).toBe(saasantHeader)
  expect(saasantHeader).toBe(
    'JournalNo,JournalDate,AccountName,Amount,Description,Name,Currency',
  )
  const { rows } = readCSV(data)
  expect(rows[0]).toEqual([
    j.id,
    '05/12/2026',
    'Store sales',
    '-150.00',
    'Store batch 1',
    '',
    'EUR',
  ])
  expect(rows[1][3]).toBe('2.00')
  expect(rows.reduce((n, r) => n + Math.round(+r[3] * 100), 0)).toBe(0)
  expect(
    readCSV(exportJournal({ ...j, currency: '' }, defaults, 'saasant'))
      .rows[0][6],
  ).toBe('USD')
})

it('writes signed bank amounts and clean CSV fields', () => {
  const rows = parseBank(
    'Date,Amount,Payee,Description,Reference,Check Number\n20260501,12.34, Store , "Sale", A ,003\n20260502,-4, Cafe ,"Tea, cake",B,',
  )
  const xero = serialize(rows, 'Xero')
  expect(xero.split('\r')[0]).toBe(
    '*Date,*Amount,Payee,Description,Reference,Check Number',
  )
  expect(readCSV(xero).rows).toEqual([
    ['2026-05-01', '12.34', 'Store', '"Sale"', 'A', '003'],
    ['2026-05-02', '-4.00', 'Cafe', 'Tea, cake', 'B', ''],
  ])
  const saasant = serialize(rows, 'SaasAnt')
  expect(saasant.split('\r')[0]).toBe('Date,Description,Amount,Payee,Reference')
  expect(readCSV(saasant).rows).toEqual([
    ['2026-05-01', '"Sale"', '12.34', 'Store', 'A'],
    ['2026-05-02', 'Tea, cake', '-4.00', 'Cafe', 'B'],
  ])
})

it('preserves exact cents when combining large Amazon categories', () => {
  const j = settlement(
    'Order,ItemPrice,Principal,90071992547409.89',
    'Order,ItemPrice,Shipping,0.01',
  )
  expect(
    readCSV(exportJournal(j, defaults, 'saasant')).rows.map((r) => r[3]),
  ).toEqual(['-90071992547409.89', '-0.01', '90071992547409.90'])
  expect(() =>
    settlement(
      'Order,ItemPrice,Principal,90071992547409.89',
      'Order,ItemPrice,Shipping,0.03',
    ),
  ).toThrow(/safe range/)
})

it.each([150, 175])(
  'splits only above 300 journal lines for %i payments',
  (count) => {
    const j = journal(
      [
        'created,type,amount',
        ...Array(count).fill('2026-05-01,charge,1.23'),
      ].join('\n'),
    )
    const parts = exportXeroBatches(j, defaults)
    expect(parts.map((p) => checkPart(p.csv).length)).toEqual(
      count === 150 ? [300] : [300, 50],
    )
  },
)
