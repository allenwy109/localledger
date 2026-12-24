import { describe, expect, it } from 'vitest'
import {
  columns,
  parseBank,
  serialize,
  transactionErrors,
} from '../src/lib/bank'
import { readCSV } from '../src/lib/common'
import { parseItems } from '../src/lib/pdf'

describe('US bank CSV exports', () => {
  const checking =
    'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #'
  it('preserves signed Chase amounts, descriptions and check or slip numbers', () => {
    expect(columns(checking.split(','))).toMatchObject({
      date: 1,
      description: 2,
      amount: 3,
      balance: 5,
    })
    const rows = parseBank(
      [
        checking,
        'DEBIT,05/10/2026,Rent,-12.34,ACH_DEBIT,87.66,',
        'CREDIT,05/11/2026,Pay,500.00,ACH_CREDIT,587.66,',
        'CHECK,05/12/2026,Utilities,-20.00,CHECK_PAID,567.66,0042',
        'DSLIP,05/13/2026,Deposit,50.00,ACCT_XFER,617.66,1234',
      ].join('\n'),
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      {
        date: '2026-05-10',
        description: 'Rent',
        amount: -12.34,
        balance: 87.66,
      },
      { amount: 500 },
      { amount: -20, checkNumber: '0042' },
      { amount: 50, checkNumber: '1234' },
    ])
  })
  it('blocks genuine Chase conflicts without changing signs', () => {
    const rows = parseBank(
      checking +
        '\nDEBIT,05/10/2026,A,5.00,DEBIT_CARD,50.00,\nCREDIT,05/11/2026,B,-1.00,ACH_CREDIT,49.00,',
    )
    expect(rows.map((t) => t.amount)).toEqual([5, -1])
    expect(transactionErrors(rows)).toEqual([
      expect.stringMatching(/conflict/),
      expect.stringMatching(/conflict/),
    ])
  })
  it('prefers Chase card transaction dates and falls back to post dates', () => {
    const rows =
      parseBank(`Transaction Date,Post Date,Description,Category,Type,Amount,Memo
05/10/2026,05/11/2026,Store,Shopping,Sale,-42.50,
,05/12/2026,Payment,,Payment,500.00,
05/13/2026,05/14/2026,Store,,Return,42.50,`)
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { date: '2026-05-10', amount: -42.5 },
      { date: '2026-05-12', amount: 500 },
      { amount: 42.5 },
    ])
    expect(
      parseBank(
        'Post Date,Transaction Date,Amount\n05/11/2026,05/10/2026,-5',
      )[0].date,
    ).toBe('2026-05-10')
    expect(parseBank('Post Date,Amount\n05/11/2026,-5')[0].date).toBe(
      '2026-05-11',
    )
  })
  const first = '"05/10/2026","-45.20","*","","COFFEE SHOP"'
  it('recognizes a single headerless Wells Fargo record', () => {
    expect(readCSV(first).headers).toEqual([
      'Date',
      'Amount',
      'Status',
      'Check Number',
      'Description',
    ])
    expect(parseBank(first)).toMatchObject([{ sourceRow: 1, amount: -45.2 }])
  })
  it.each([
    '',
    'Date,Amount,*,Check Number,Description\n',
    'Date,Amount,Empty,Check #,Description\n',
  ])('keeps Wells Fargo rows with header %j', (header) => {
    const rows = parseBank(
      header +
        first +
        '\n"05/11/2026","1500.00","","","PAYROLL DIRECT DEPOSIT"\n"05/12/2026","-120.00","*","1042","CHECK # 1042"',
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { sourceRow: header ? 2 : 1, description: 'COFFEE SHOP', amount: -45.2 },
      { amount: 1500 },
      { checkNumber: '1042', amount: -120 },
    ])
  })
  it.each(['Running Bal.', 'Running Balance'])(
    'reads the BofA table with %s and physical line numbers',
    (label) => {
      const rows = parseBank(`Description,,Summary Amt.
Beginning balance as of 05/01/2026,,"1,250.00"
Total credits,,"2,000.00"
Total debits,,"-450.00"
Ending balance as of 05/31/2026,,"2,800.00"

Date,Description,Amount,${label}
05/01/2026,Beginning balance as of 05/01/2026,,"1,250.00"
05/02/2026,"PAYROLL DEPOSIT","2,000.00","3,250.00"
05/05/2026,"COFFEE SHOP","-450.00","2,800.00"`)
      expect(rows).toMatchObject([
        { sourceRow: 9, amount: 2000, balance: 3250 },
        { sourceRow: 10, amount: -450, balance: 2800 },
      ])
      expect(transactionErrors(rows)).toEqual([])
    },
  )
})

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 0, y: 800 - i * 12 })))
}
describe('PDF transaction boundaries', () => {
  it('joins merchant and reference text, preserving the original row', () => {
    const rows = pdf(
      '05/10/2026 AMAZON MARKETPLACE -42.50 1,257.50',
      ' SEATTLE   WA CARD 4821 ',
      'REF #992817',
      '05/11/2026 SHOP -2.50 1,255.00',
      'STORE #0142',
    )
    expect(rows).toMatchObject([
      {
        description: 'AMAZON MARKETPLACE SEATTLE WA CARD 4821 REF #992817',
        sourceRow: 1,
      },
      { description: 'SHOP STORE #0142', sourceRow: 4 },
    ])
    expect(transactionErrors(rows)).toEqual([])
  })
  it.each([
    'Page 2 of 4',
    '2 of 4',
    'Continued on next page',
    'Available Balance',
    'Date Description Amount Balance',
    'Deposits and Credits',
    'Withdrawals and Debits',
    'Checks Paid',
    'Account Summary',
    'Statement Period',
  ])('ends continuation at %s', (line) => {
    expect(pdf('05/10/2026 Store -1.00', line, 'Other text')).toMatchObject([
      { description: 'Store' },
    ])
  })
  it('caps continuation and stops at page changes', () => {
    expect(
      pdf('05/10/2026 Store -1.00', 'A', 'B', 'C', 'D')[0].description,
    ).toBe('Store A B C')
    expect(
      parseItems([
        { page: 1, x: 0, y: 10, str: '05/10/2026 Store -1.00' },
        { page: 2, x: 0, y: 20, str: 'Other' },
      ])[0].description,
    ).toBe('Store')
  })
  it('still blocks undated transactions after a wrapped description', () => {
    const rows = pdf(
      '05/10/2026 Store -1.00 90.00',
      'CARD 4821',
      'Coffee -3.00 87.00',
    )
    expect(transactionErrors(rows)).toEqual([
      'Row 3: transaction date missing or unreadable',
    ])
    expect(() => serialize(rows, 'CSV')).toThrow(/blocked/)
  })
})
describe('PDF date order and balances', () => {
  it.each(['05.12.2026', '05.12.26'])('always reads %s day first', (date) => {
    expect(pdf(date + ' Rent -5.00')[0].date).toBe('2026-12-05')
  })
  it.each(['.', '/'])('rolls over short dates using %s', (s) => {
    const rows = pdf(
      'Period 01.12.2025 to 31.01.2026'.replaceAll('.', s),
      '25' + s + '12 Store -2.00',
      '05' + s + '01 Tea -1.00',
    )
    expect(rows.map((t) => t.date)).toEqual(['2025-12-25', '2026-01-05'])
  })
  it('uses later slash dates for earlier rows and checks comma decimals', () => {
    const lines = [
      'Date Description Amount Balance',
      'Opening Balance 1.300,00',
      '05/12/2026 Shop -42,50 1.257,50',
      '25/05/2026 Pay 10,00 1.267,50',
      'Closing Balance 1.267,50',
    ]
    const rows = pdf(...lines)
    expect(rows).toMatchObject([
      { date: '2026-12-05', amount: -42.5, balance: 1257.5 },
      { date: '2026-05-25', amount: 10, balance: 1267.5 },
    ])
    expect(transactionErrors(rows)).toEqual([])
    expect(
      transactionErrors(
        pdf(...lines.map((l) => l.replace('1.257,50', '1.257,51'))),
      ),
    ).toEqual([
      'Row 3: Running balance mismatch',
      'Row 4: Running balance mismatch',
    ])
  })
  it.each([
    'EUR',
    'GBP',
    '€',
    '£',
    'DD/MM/YYYY',
    'Sort Code',
    'IBAN',
    'BSB',
    'AUD',
    'NZD',
    'CHF',
    'BIC',
  ])('uses %s for ambiguous dates', (cue) => {
    expect(pdf(cue, '05/12/2026 Shop -5.00')[0].date).toBe('2026-12-05')
  })
  it('prioritizes US dates over currency and ignores year-first suffixes', () => {
    expect(
      pdf('EUR', '05/12/2026 Shop -5.00', '05/25/2026 Pay 5.00')[0].date,
    ).toBe('2026-05-12')
    expect(pdf('2026/05/25 Shop -5.00', '25/05/2026 Pay 5.00')[1].date).toBe(
      '2026-05-25',
    )
  })
  it('keeps ambiguous slash dates independent of dot dates', () => {
    const rows = pdf(
      'Period 01.01.2026 to 31.12.2026',
      '05/12 Shop -5.00',
      '05.12 Tea -1.00',
    )
    expect(rows.map((t) => t.date)).toEqual(['2026-05-12', '2026-12-05'])
  })
  it('treats currency-marked integers as undated amounts', () => {
    const rows = pdf('05/12/2026 Shop -5.00', 'Coffee £ 3')
    expect(transactionErrors(rows)).toEqual([
      'Row 2: transaction date missing or unreadable',
    ])
  })
  it('blocks mixed slash orders', () => {
    expect(() => pdf('25/05/2026 Shop -5.00', '05/25/2026 Pay 5.00')).toThrow(
      /mixed date order/i,
    )
  })
})
