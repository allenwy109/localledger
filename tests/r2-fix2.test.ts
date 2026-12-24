import { describe, expect, it } from 'vitest'
import { transactionErrors } from '../src/lib/bank'
import { parseItems } from '../src/lib/pdf'

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 0, y: 800 - i * 12 })))
}

describe('PDF yearless slash prefixes', () => {
  it('blocks an undated 24/7 purchase without changing US dates', () => {
    const rows = pdf(
      'Statement Period: 05/01/2026 - 05/12/2026',
      '05/02/2026 COFFEE -5.00 95.00',
      '24/7 FITNESS CLUB -20.00 75.00',
      '05/10/2026 DINER -10.00 65.00',
    )
    expect(rows.map((r) => r.date)).toEqual(['2026-05-02', '', '2026-05-10'])
    expect(rows[1]).toMatchObject({
      description: '24/7 FITNESS CLUB',
      amount: -20,
    })
    expect(transactionErrors(rows)).toEqual([
      'Row 3: transaction date missing or unreadable',
    ])
  })

  it('ignores the service header and keeps wrapped merchant text', () => {
    expect(
      pdf(
        '24/7 Customer Service: 1-800-555-0199',
        '05/02/2026 CARD PURCHASE -5.00 95.00',
        '24/7 FITNESS CLUB',
        '05/10/2026 DINER -10.00 85.00',
      ),
    ).toMatchObject([
      {
        date: '2026-05-02',
        description: 'CARD PURCHASE 24/7 FITNESS CLUB',
        errors: [],
      },
      { date: '2026-05-10', errors: [] },
    ])
  })

  it('keeps a bare page count out of European dates and descriptions', () => {
    expect(
      pdf(
        '25/05/2026 SUPERMARKET -10,00 90,00',
        '05/12/2026 SHOP -5,00 85,00',
        '1/15',
      ),
    ).toMatchObject([
      { date: '2026-05-25', errors: [] },
      { date: '2026-12-05', description: 'SHOP', errors: [] },
    ])
  })

  it('uses the European statement period for yearless dates', () => {
    expect(
      pdf(
        'Period 25/05/2026 - 05/06/2026',
        '28/05 SHOP -3.00',
        '02/06 CAFE -2.00',
      ),
    ).toMatchObject([
      { date: '2026-05-28', errors: [] },
      { date: '2026-06-02', errors: [] },
    ])
  })

  it('rolls yearless dates into January', () => {
    expect(
      pdf(
        'Period 12/01/2025 - 01/31/2026',
        '12/30 SHOP -3.00',
        '01/03 CAFE -2.00',
      ),
    ).toMatchObject([
      { date: '2025-12-30', errors: [] },
      { date: '2026-01-03', errors: [] },
    ])
  })

  it('accepts padded, single-digit and year-qualified dates', () => {
    expect(
      pdf('Statement 2026', '24/07 SHOP -1.00', '5/2 CAFE -2.00'),
    ).toMatchObject([
      { date: '2026-07-24', errors: [] },
      { date: '2026-02-05', errors: [] },
    ])
    expect(pdf('24/7/26 SHOP -1.00')[0].date).toBe('2026-07-24')
  })

  it.each(['26', '2026'])(
    'protects full dates ending in %s from stray evidence',
    (year) => {
      const rows = pdf(
        'Statement 2026',
        `05/02/${year} SHOP -1.00`,
        '23/7 OTHER -2.00',
      )
      expect(rows[0].date).toBe('2026-05-02')
    },
  )

  it('excludes amountless dates from order while reporting missing amounts', () => {
    const rows = pdf('25/05/2026 MISSING', '05/02/2026 SHOP -1.00')
    expect(rows[0].errors).toContain('Could not parse transaction amount')
    expect(rows[1].date).toBe('2026-05-02')
  })
})
