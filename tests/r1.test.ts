import { readFileSync } from 'node:fs'
import { it, expect, describe, vi } from 'vitest'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { Pricing } from '../src/app/pricing'
import {
  journal,
  journalBlocked,
  defaults,
  exportJournal,
} from '../src/lib/journal'
import { amazon, stripe, bankSample } from '../src/lib/samples'
import {
  parseBank,
  serialize,
  columns,
  transactionErrors,
  mapped,
  formats,
  Tx,
} from '../src/lib/bank'
import { readCSV } from '../src/lib/common'
import { parseItems, Item } from '../src/lib/pdf'
import { sanitize } from '../src/lib/telemetry'

const header =
  'balance_transaction_id,created_utc,gross,fee,net,reporting_category'
const entry = 'txn_1,2026-05-09 12:34:56 UTC,50,2,48,charge'
const input = header + '\n' + entry
describe('journal validation and dates', () => {
  it.each([
    'created_utc',
    'Created (UTC)',
    'Created UTC',
    'created',
    'available_on_utc',
    'available_on',
  ])('reads %s', (key) => {
    const j = journal(input.replace('created_utc', key))
    expect(journalBlocked(j)).toBe(false)
    expect(exportJournal(j, defaults, false)).toContain('05/09/2026')
    expect(exportJournal(j, defaults, true)).toContain('09/05/2026')
  })
  it.each(['2026-05-09', '09.05.2026'])(
    'reads posted-date-time only with %s',
    (date) => {
      const j = journal(
        'amount-type,amount-description,amount,posted-date-time\nItemPrice,Principal,50,' +
          date +
          ' 12:34:56 UTC',
      )
      expect(j.date).toBe('2026-05-09')
      expect(journalBlocked(j)).toBe(false)
    },
  )
  it('uses the best available date across rows', () => {
    expect(
      journal(
        'amount-type,amount-description,amount,posted-date,deposit-date\nItemPrice,Principal,50,2026-05-09,\nItemPrice,Principal,10,,2026-05-11',
      ).date,
    ).toBe('2026-05-11')
  })
  it.each([
    [amazon.replace('120.00', 'bad'), 'Row 3 (Invalid amount'],
    [input.replace(',50,', ',bad,'), 'Row 2 (Invalid amount'],
    [input.replace(',2,', ',bad,'), 'Row 2 (Invalid fee'],
    [input.replace('2026-05-09', '2026-02-30'), 'invalid journal date'],
    ['type,amount\ncharge,5', 'invalid journal date'],
    [amazon.replace('120.00', '119.99'), 'Row 2 settlement total mismatch'],
    [input.replace('48', '49'), 'Row 2 (Net mismatch'],
    [input.replace('charge', 'unknown'), 'Row 2 (Unmapped'],
    [input + ',extra', 'Row 2 (Expected'],
    [
      input + '\n' + entry,
      'Row 3 (Duplicate transaction ID txn_1 also on Row 2',
    ],
    [stripe.replace('txn_101', 'txn_100'), 'Duplicate transaction ID txn_100'],
  ])('blocks full and preview %#', (data, reason) => {
    const j = journal(data)
    expect(j.issues.join()).toContain(reason)
    expect(journalBlocked(j)).toBe(true)
    expect(() => exportJournal(j, defaults, true, 10)).toThrow()
    expect(() => exportJournal(j, defaults, false)).toThrow()
  })
  it('rechecks date and totals before writing', () => {
    const j = journal(stripe)
    for (const invalid of [
      { ...j, date: '' },
      { ...j, date: '2026-02-30' },
      { ...j, lines: j.lines.slice(1) },
    ])
      expect(() => exportJournal(invalid, defaults, false)).toThrow()
  })
  it.each(['payout_failure', 'payout_cancel', 'payout_reversal'])(
    'reverses %s',
    (type) => {
      const j = journal(header + '\ntxn,2026-05-09,50,0,50,' + type)
      expect(j.lines).toMatchObject([
        {
          account: 'Bank',
          credit: 5000,
          description:
            'Payout failed/canceled: funds returned to Stripe balance',
        },
        { account: 'Stripe clearing', debit: 5000 },
      ])
      expect(journalBlocked(j)).toBe(false)
    },
  )
  it('only flags fully identified repeated Amazon items', () => {
    const head =
      'order-id,order-item-code,amount-type,amount-description,amount,posted-date\n'
    const row = 'order1,item1,ItemFees,Commission,-3,2026-05-09'
    const pair = head + row + '\n'
    expect(journal(pair + row).issues.join()).toContain(
      'Duplicate transaction ID order1',
    )
    for (const other of [
      row.replace('item1', 'item2'),
      row.replace('-3,', '-4,'),
      row.replace('order1', ''),
    ])
      expect(journalBlocked(journal(pair + other))).toBe(false)
  })
})

describe('bank and settlement CSV', () => {
  it('keeps Value Date out of amounts', () => {
    expect(
      parseBank('Value Date,Description,Amount\n20260510,Ride,-10')[0],
    ).toMatchObject({ date: '2026-05-10', amount: -10 })
    expect(
      parseBank(
        'Transaction Date,Value Date,Description,Debit,Credit\n20260510,20260511,Ride,10,',
      )[0].amount,
    ).toBe(-10)
    expect(
      columns([
        'Book Date',
        'Balance Amount',
        'Settlement Date',
        'Value',
        'Amount',
      ]).amount,
    ).toBe(4)
  })
  it('allows manual mapping and blocks missing fields', () => {
    const data = readCSV(
      'When,Value Date,Amount Balance,Cost\n20260510,20260510,100,5',
    )
    const map = columns(data.headers)
    expect(map.amount).toBe(-1)
    expect(transactionErrors(mapped(data)).join()).toContain('Map an amount')
    expect(
      transactionErrors(mapped(data, { ...map, date: -1, amount: 3 })).join(),
    ).toContain('Map a date')
    expect(transactionErrors(mapped(data, { ...map, amount: 3 }))).toEqual([])
  })
  it('keeps invalid rows with physical numbers including blank and quoted lines', () => {
    const rows = parseBank(
      'Date,Description,Amount\n20260510,"long\nname",1\n\n,b,bad\n20260230,c,4',
    )
    expect(rows).toHaveLength(3)
    expect(transactionErrors(rows)).toEqual([
      'Row 5: Missing or invalid date',
      'Row 5: Missing or invalid amount',
      'Row 6: Missing or invalid date',
    ])
    expect(() => serialize(rows, 'CSV')).toThrow()
  })
  it.each([
    'Date,Description,Amount\n20260510,Coffee,-7,50',
    'Date;Description;Amount\n20260510;Coffee;-7,50',
    'Date,Description,Amount\n20260510,Coffee,"-7,50"',
  ])('reads decimal comma %#', (s) => {
    expect(parseBank(s)[0].amount).toBe(-7.5)
  })
  it('repairs multiple settlement decimals', () => {
    const j = journal(header + '\ntxn,2026-05-09,50,50,2,10,48,40,charge')
    expect(j.issues).toEqual([])
    expect(j.debit).toBe(5050)
  })
  it.each(['20260510,Coffee,-7,bad', '20260510,Coffee', '20260510,12,30,40'])(
    'blocks unresolved column counts %#',
    (line) => {
      const rows = parseBank('Date,Amount,Balance\n' + line)
      expect(transactionErrors(rows).join()).toContain('Row 2: Expected')
      expect(() => serialize(rows, 'QBO')).toThrow()
    },
  )
})

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 10, y: 800 - i * 20 })))
}
describe('PDF validation', () => {
  it('omits dated and undated summary lines', () => {
    const rows = pdf(
      'Date Description Amount Balance',
      '2026-05-01 Opening Balance 1,000.00',
      'Beginning Balance 1,000.00',
      'Previous Balance 1,000.00',
      'Balance B/F 1,000.00',
      'Balance Brought Forward 1,000.00',
      '2026-05-02 Rent -5.00 995.00',
      'Totals 5.00',
      'Total debits 5.00',
      'Balance C/F 995.00',
      'Balance Carried Forward 995.00',
      'New Balance 995.00',
      'Ending Balance 995.00',
      '2026-05-31 Closing Balance 995.00',
    )
    expect(rows).toHaveLength(1)
    expect(transactionErrors(rows)).toEqual([])
  })
  it.each(['Dec 14', '14 Dec', 'Dec. 14', '12/14'])('infers %s', (date) => {
    expect(
      pdf(
        'Statement Period: December 1, 2026 to December 31, 2026',
        date + ' Rent -5.00',
      )[0].date,
    ).toBe('2026-12-14')
  })
  it('infers day first and handles December rollover', () => {
    expect(pdf('01/12/2026 - 31/12/2026', '05/12 Cafe -4.00')[0].date).toBe(
      '2026-12-05',
    )
    expect(
      pdf(
        'Statement Period: December 1, 2026 to January 31, 2027',
        'Dec 14 Rent -5.00',
        '01/02 Cafe -4.00',
      ).map((t) => t.date),
    ).toEqual(['2026-12-14', '2027-01-02'])
    expect(pdf('Statement 2026', '05/04 Rent -5.00')[0].date).toBe('2026-05-04')
  })
  it('keeps unresolved dates and missing amounts visible', () => {
    const rows = pdf(
      'Date Description Amount',
      '05/04 Rent -5.00',
      'Dec 14 Cafe -4.00',
      '2026-01-01 Missing',
    )
    expect(rows).toHaveLength(3)
    expect(transactionErrors(rows)).toContain(
      'Row 2: date has no year and the statement period was not found',
    )
    expect(transactionErrors(rows).join()).toContain(
      'Row 4: Could not parse transaction amount',
    )
    expect(() => serialize(rows, 'CSV')).toThrow()
  })
  it('checks opening, running and closing balances to a cent', () => {
    const rows = pdf(
      'Opening Balance 100.00',
      '2026-01-01 A -5.00 95.01',
      '2026-01-02 B 1.00 96.00',
      'Closing Balance 96.01',
    )
    expect(transactionErrors(rows)).toHaveLength(3)
    expect(transactionErrors(rows)).toContain('Row 3: Running balance mismatch')
    expect(() => serialize(rows, 'QBO')).toThrow()
  })
  it('reads all 15 bundled transactions with no errors', async () => {
    const lib = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = lib.getDocument({
      data: new Uint8Array(
        readFileSync('public/samples/sample-bank-statement.pdf'),
      ),
      disableFontFace: true,
    })
    try {
      const page = await (await task.promise).getPage(1)
      const items: Item[] = []
      for (const t of (await page.getTextContent()).items)
        if ('str' in t)
          items.push({ x: t.transform[4], y: t.transform[5], str: t.str })
      const rows = parseItems(items)
      expect(rows).toHaveLength(15)
      expect(transactionErrors(rows)).toEqual([])
    } finally {
      await task.destroy()
    }
  })
})

describe('bank exchange formats', () => {
  it('skips pending entries in either status layout and keeps CLBD', () => {
    const entry = (status: string) =>
      '<Ntry><Amt>5.00</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts>' +
      status +
      '</Sts><BookgDt><Dt>2026-01-01</Dt></BookgDt></Ntry>'
    const rows = parseBank(
      '<Document><BkToCstmrStmt><Stmt><Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt>100.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>' +
        ['BOOK', 'PDNG', '<Cd>PDNG</Cd>', 'INFO'].map(entry).join('') +
        '</Stmt></BkToCstmrStmt></Document>',
    )
    expect(rows.notice).toBe('2 pending (PDNG) entries skipped')
    expect(rows).toHaveLength(1)
    expect(rows[0].balance).toBe(100)
  })
  const ids = (rows: Tx[], format: string) =>
    parseBank(serialize(rows, format)).map((t) => t.fitid)
  it.each(['QBO', 'OFX'])('keeps stable unique IDs in %s', (format) => {
    const t = { date: '2026-05-01', description: 'x', amount: 1 }
    const rows = [
      t,
      t,
      { ...t, fitid: 'dup' },
      { ...t, fitid: 'dup' },
      { ...t, fitid: 'source' },
    ]
    const original = ids(rows, format)
    expect(new Set(original).size).toBe(5)
    expect(original).not.toContain('dup')
    expect(original.at(-1)).toMatch(/^source-[a-z0-9]+$/)
    expect(
      ids([{ ...t, description: 'new' }, ...rows], format).slice(1),
    ).toEqual(original)
  })
  it('replaces NONREF and reads MT940 closing balance', () => {
    const rows = parseBank(
      ':61:260501D5,00NTRFNONREF//BANK1\n:61:260501D5,00NTRFNONREF//BANK2\n:62F:C260501USD90,00',
    )
    const refs = ids(rows, 'QBO')
    expect(new Set(refs).size).toBe(2)
    expect(refs).not.toContain('NONREF')
    expect(rows.at(-1)?.balance).toBe(90)
  })
  it.each(formats)('round trips %s without inventing a balance', (format) => {
    const file = serialize(bankSample, format)
    expect(file).not.toMatch(/LEDGERBAL|:60F:|:62F:|<Bal>/)
    expect(transactionErrors(parseBank(file))).toEqual([])
    expect(parseBank(file).at(-1)?.balance).toBeUndefined()
    const known = serialize([{ ...bankSample[0], balance: 0 }], format)
    expect(parseBank(known)[0].balance).toBe(0)
  })
})
it('keeps checkout and license copy clear', () => {
  vi.stubGlobal('React', React)
  try {
    vi.stubEnv('NEXT_PUBLIC_BILLING_SANDBOX', '')
    vi.stubEnv('NEXT_PUBLIC_STRIPE_LINK_SINGLE', '')
    vi.stubEnv('NEXT_PUBLIC_STRIPE_LINK_ALL', '#checkout')
    const pricing = renderToStaticMarkup(React.createElement(Pricing))
    const page = readFileSync('src/app/unlock/page.tsx', 'utf8')
    expect(pricing).toContain('Unlock via Stripe Test Mode')
    expect(pricing).toContain('Early Access Preview')
    expect(page).toContain('No payment will be taken')
    expect(page).toContain('Early Access Preview')
    expect(pricing + page.slice(page.indexOf('return <main'))).not.toMatch(
      /simulated|tri[a]l|[\u2013\u2014]/i,
    )
  } finally {
    vi.unstubAllGlobals()
    vi.unstubAllEnvs()
  }
})
it('keeps validation and alternate fields out of telemetry', () => {
  expect(
    sanitize({
      output: 'CSV',
      errors: ['private'],
      sourceRow: 3,
      format: 'CSV',
    }),
  ).toEqual({ site: 'localledger', format: 'CSV' })
})

it('blocks the complete file on a late error even if the preview is clean', () => {
  const j = journal(stripe.replace('txn_109', 'txn_100'))
  expect(j.lines.length).toBeGreaterThan(10)
  expect(() => exportJournal(j, defaults, false, 10)).toThrow()
  const rows = pdf(
    ...Array.from(
      { length: 11 },
      (_, i) => '2026-05-01 Transfer 1.00 ' + (i === 10 ? 12 : i + 1) + '.00',
    ),
  )
  expect(transactionErrors(rows.slice(0, 10))).toEqual([])
  expect(transactionErrors(rows)).toEqual(['Row 11: Running balance mismatch'])
})
it('keeps both built-in settlement files exportable', () => {
  for (const report of [amazon, stripe]) {
    const j = journal(report)
    expect(journalBlocked(j)).toBe(false)
    expect(exportJournal(j, defaults, false, 10)).toContain('Journal Date')
  }
})
it('uses the month in the statement period for short dates', () => {
  expect(
    pdf(
      'Statement Period: April 1, 2026 to April 30, 2026',
      '05/04 Rent -20.00',
    )[0].date,
  ).toBe('2026-04-05')
})
