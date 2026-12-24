import { describe, expect, it } from 'vitest'
import { parseBank, transactionErrors } from '../src/lib/bank'
import { parseItems } from '../src/lib/pdf'

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 0, y: 800 - i * 12 })))
}

describe('PDF slash date evidence', () => {
  it('keeps the US default when only the merchant suggests day first', () => {
    const rows = pdf(
      'Statement Period: 05/01/2026 - 05/12/2026',
      '05/02/2026 24/7 FITNESS -5.00 95.00',
      '05/10/2026 DINER -10.00 85.00',
    )
    expect(rows.map((row) => row.date)).toEqual(['2026-05-02', '2026-05-10'])
    expect(transactionErrors(rows)).toEqual([])
  })

  it('ignores merchant numbers beside a US date', () => {
    expect(pdf('05/25/2026 24/7 FITNESS CLUB -25.00 75.00')).toMatchObject([
      { date: '2026-05-25', errors: [] },
    ])
  })

  it('ignores page counts after a European date', () => {
    expect(
      pdf('25/05/2026 SUPERMARKET -10,00 90,00', 'Page 1/15'),
    ).toMatchObject([{ date: '2026-05-25', errors: [] }])
  })

  it('blocks conflicting transaction dates', () => {
    expect(() =>
      pdf('25/05/2026 SHOP -5.00 95.00', '05/25/2026 DINER -10.00 85.00'),
    ).toThrow(/Mixed date order in PDF/)
  })
})

describe('CSV trailing cells', () => {
  const checking =
    'Details,Posting Date,Description,Amount,Type,Balance,Check or Slip #'
  const debit = 'DEBIT,05/01/2026,"COFFEE SHOP",-12.34,DEBIT_CARD,987.66,,'
  const split = 'Date,Debit,Credit\n2026-05-10,7,50'

  it('accepts the extra trailing comma in Chase Checking rows', () => {
    const rows = parseBank(
      [
        checking,
        debit,
        'CREDIT,05/02/2026,"PAYROLL",500.00,ACH_CREDIT,1487.66,,',
      ].join('\n'),
    )
    expect(rows.map((row) => row.amount)).toEqual([-12.34, 500])
    expect(transactionErrors(rows)).toEqual([])
  })

  it('repairs a decimal comma before considering the empty credit', () => {
    expect(parseBank(split + ',')).toMatchObject([{ amount: -7.5, errors: [] }])
  })

  it('blocks an ambiguous debit and credit', () => {
    expect(parseBank(split)[0].errors).toContainEqual(
      expect.stringMatching(/Ambiguous amount/),
    )
  })

  it('blocks a nonempty extra column', () => {
    expect(
      parseBank(checking + '\n' + debit + 'extra')[0].errors,
    ).toContainEqual(expect.stringMatching(/Expected 7 columns, found 8/))
  })
})
