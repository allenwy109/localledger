import { describe, it, expect } from 'vitest'
import { parseBank, serialize, transactionErrors } from '../src/lib/bank'
import { parseItems } from '../src/lib/pdf'

describe('US CSV layouts', () => {
  it.each(['', ',Member Name,Account Number'])(
    'Citi handles signed and unsigned credits %s',
    (suffix) => {
      const rows = parseBank(
        [
          'Status,Date,Description,Debit,Credit' + suffix,
          ...[
            'Store,45.20,',
            'Payment,,-200.00',
            'Return,,12.00',
            'Shop,-5.00,',
          ].map((r) => 'Cleared,03/04/2026,' + r + (suffix ? ',Sam,1234' : '')),
        ].join('\n'),
      )
      expect(transactionErrors(rows)).toEqual([])
      expect(rows.map((t) => t.amount)).toEqual([-45.2, 200, 12, -5])
    },
  )
  it('Capital One card uses transaction dates and falls back to posted dates', () => {
    const rows =
      parseBank(`Transaction Date,Posted Date,Card No.,Description,Category,Debit,Credit
2026-03-04,2026-03-05,1234,Store,Merchandise,42.19,
,2026-03-06,1234,Payment,Payment,,120.00`)
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { date: '2026-03-04', amount: -42.19 },
      { date: '2026-03-06', amount: 120 },
    ])
  })
  it('Capital One 360 applies transaction direction to unsigned amounts', () => {
    const rows =
      parseBank(`Account Number,Transaction Description,Transaction Date,Transaction Type,Transaction Amount,Balance
1234,Utilities,03/04/2026,Debit,22.19,77.81
1234,Payroll,03/05/2026,CREDIT,500.00,577.81`)
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { amount: -22.19, description: 'Utilities', balance: 77.81 },
      { amount: 500 },
    ])
  })
  it('keeps Bank of America signed amounts', () => {
    expect(
      parseBank(
        'Date,Description,Amount,Running Bal.\n03/04/2026,Cafe,-4.99,100.00',
      ),
    ).toMatchObject([{ amount: -4.99, balance: 100 }])
  })
})

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ x: 0, y: 800 - i * 12, str })))
}
describe('US statement text', () => {
  const january = 'Statement Period: 01/01/2026 - 01/31/2026'
  it.each(['between', 'after'])(
    'parses January 15 in either date column with footers %s purchases',
    (position) => {
      const footer = ['1/15', 'Page 1/15']
      const rows = pdf(
        january,
        'Standard Purchases',
        '1/14 1/15 WHOLE FOODS 42.50',
        ...(position === 'between' ? footer : []),
        '1/15 1/16 TARGET STORE 28.00',
        ...(position === 'after' ? footer : []),
      )
      expect(rows).toMatchObject([
        {
          date: '2026-01-14',
          description: 'WHOLE FOODS',
          amount: -42.5,
          errors: [],
        },
        {
          date: '2026-01-15',
          description: 'TARGET STORE',
          amount: -28,
          errors: [],
        },
      ])
      expect(transactionErrors(rows)).toEqual([])
      expect(serialize(rows, 'CSV')).toContain('TARGET STORE')
    },
  )
  const rollover = 'Statement Period: 12/20/2025 - 01/19/2026'
  it.each([
    [
      'Statement Period: 03/01/2026 - 03/31/2026',
      '03/05',
      '03/06',
      '2026-03-05',
      '2026-03-06',
    ],
    [january, '01/14', '01/15', '2026-01-14', '2026-01-15'],
    [rollover, '12/23', '12/24', '2025-12-23', '2025-12-24'],
  ])(
    'preserves 1/15 MARKET in a single date column for %s',
    (period, first, second, marketDate, coffeeDate) => {
      expect(
        pdf(period, first + ' 1/15 MARKET -12.00', second + ' COFFEE -4.00'),
      ).toMatchObject([
        {
          date: marketDate,
          description: '1/15 MARKET',
          amount: -12,
          errors: [],
        },
        { date: coffeeDate, description: 'COFFEE', amount: -4, errors: [] },
      ])
    },
  )
  it.each([
    [january, '01/01 01/16', '2026-01-01'],
    [rollover, '12/31 01/02', '2025-12-31'],
  ])(
    'honors explicit transaction and posting columns for %s',
    (period, dates, date) => {
      const rows = pdf(
        period,
        'Standard Purchases',
        'Trans Date  Post Date  Description  Amount',
        dates + ' WHOLE FOODS 42.50',
      )
      expect(rows).toMatchObject([
        { date, description: 'WHOLE FOODS', amount: -42.5, errors: [] },
      ])
    },
  )
  it('requires a strict majority and keeps distant dates in merchant names', () => {
    const lines = [
      january,
      '1/14 1/15 STORE -12.00',
      '1/15 1/16 CAFE -4.00',
      '1/31 1/15 MARKET -5.00',
    ]
    expect(pdf(...lines).map((row) => row.description)).toEqual([
      'STORE',
      'CAFE',
      '1/15 MARKET',
    ])
    expect(pdf(...lines, '1/31 COFFEE -3.00')[0].description).toBe('1/15 STORE')
  })
  it('requires merchant text to infer two columns from one row', () => {
    expect(pdf(january, '1/14 1/15 42.50')[0].description).toBe('1/15')
    expect(pdf(january, '1/14 1/15 STORE 42.50')[0].description).toBe('STORE')
    expect(pdf(january, '1/31 1/15 MARKET 42.50')[0].description).toBe(
      '1/15 MARKET',
    )
  })
  it('accepts January 15 as the only date on a purchase', () => {
    const rows = pdf(january, 'Standard Purchases', '1/15 STORE 10.00')
    expect(rows).toMatchObject([
      { date: '2026-01-15', description: 'STORE', amount: -10, errors: [] },
    ])
  })
  it('keeps short slash dates followed only by an amount as transactions', () => {
    const rows = pdf(
      january,
      'Standard Purchases',
      '1/14 STORE 10.00',
      '1/15 12.00',
      '2/15 13.00',
      '1/15',
      'Page 1/15',
    )
    expect(rows).toMatchObject([
      { date: '2026-01-14', description: 'STORE', amount: -10, errors: [] },
      { date: '2026-01-15', description: '', amount: -12, errors: [] },
      { date: '2026-02-15', description: '', amount: -13, errors: [] },
    ])
    expect(transactionErrors(rows)).toEqual([])
  })
  it('Bank of America changes sections, ignores totals and wraps descriptions', () => {
    const rows = pdf(
      'Bank of America',
      'Statement Period: Dec 18, 2025 - Jan 17, 2026',
      'Deposits and other additions',
      'Date Description Amount',
      '12/20 Payroll 500.00',
      'Total deposits and other additions $500.00',
      'Withdrawals and other subtractions',
      '12/31 24/7 FITNESS 45.00',
      'CARD 1234',
      'Page 1 of 2',
      'Checks',
      '01/02 Check 453 40.00',
      'Service fees',
      '01/03 Maintenance 8.00',
      'Total service fees $8.00',
      'End of statement',
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { date: '2025-12-20', amount: 500 },
      {
        date: '2025-12-31',
        description: '24/7 FITNESS CARD 1234',
        amount: -45,
      },
      { date: '2026-01-02', amount: -40 },
      { amount: -8 },
    ])
  })
  it('Citi reads two numeric dates and keeps explicit signs', () => {
    const rows = pdf(
      'Citi',
      'Statement 2026',
      'Payments, Credits and Adjustments',
      'Trans Date Post Date Description Amount',
      '03/01 03/02 Payment 50.00',
      '03/02 03/03 Correction -2.00',
      'Standard Purchases',
      '03/04 03/05 MERCHANT NAME 42.19',
      'NEW YORK NY',
      '03/05/26 03/06/26 1/15 MARKET 10.00 CR',
      'Fees Charged',
      '03/06/26 03/07/26 LATE FEE 5.00',
      'Total Fees Charged $5.00',
      'Page 1/15',
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { amount: 50 },
      { amount: -2 },
      {
        date: '2026-03-04',
        description: 'MERCHANT NAME NEW YORK NY',
        amount: -42.19,
      },
      { date: '2026-03-05', description: '1/15 MARKET', amount: 10 },
      { amount: -5 },
    ])
  })
  it('Capital One handles named months across years and attached CR', () => {
    const rows = pdf(
      'Capital One',
      'Dec 18, 2025 - Jan 17, 2026',
      'Payments, Credits and Adjustments',
      'Dec 23 Dec 24 Online payment $89.20',
      'Transactions',
      'Dec 31 Jan 2 24/7 MARKET $42.19',
      'Jan 4 Jan 5 RETURN $3.99CR',
      'Fees',
      'Jan 5 Jan 6 Account fee $2.99',
      'Account Summary',
      'Minimum Payment Due $25.00',
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows).toMatchObject([
      { amount: 89.2 },
      { description: '24/7 MARKET', amount: -42.19, date: '2025-12-31' },
      { amount: 3.99, date: '2026-01-04' },
      { description: 'Account fee', amount: -2.99 },
    ])
  })
  it('blocks a dateless MARKET 12.00 line', () => {
    const rows = pdf('Statement 2026', 'Transactions', 'MARKET 12.00')
    expect(transactionErrors(rows)).toEqual([
      'Row 3: transaction date missing or unreadable',
    ])
    expect(() => serialize(rows, 'CSV')).toThrow(/blocked/)
  })
  it.each(['24/7 FITNESS', 'Coffee'])(
    'blocks dateless %s and preserves merchant text',
    (merchant) => {
      const rows = pdf(
        'Statement 2026',
        'Transactions',
        '03/04 ' + merchant + ' 9.99',
        merchant + ' 12.00',
      )
      expect(rows[0].description).toBe(merchant)
      expect(transactionErrors(rows)).toEqual([
        'Row 4: transaction date missing or unreadable',
      ])
      expect(() => serialize(rows, 'CSV')).toThrow(/blocked/)
    },
  )
})

it('respects separate minus and currency text runs in a credit section', () => {
  const rows = parseItems([
    { x: 0, y: 50, str: 'Payments, Credits, and Adjustments' },
    { x: 0, y: 30, str: '03/04/26' },
    { x: 50, y: 30, str: '03/05/26' },
    { x: 100, y: 30, str: 'Adjustment' },
    { x: 210, y: 30, str: '-' },
    { x: 220, y: 30, str: '$' },
    { x: 230, y: 30, str: '20.13' },
  ])
  expect(rows).toMatchObject([
    { description: 'Adjustment', amount: -20.13, errors: [] },
  ])
})
