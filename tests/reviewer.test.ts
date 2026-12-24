import { describe, expect, it } from 'vitest'
import { parseBank, serialize, transactionErrors, Tx } from '../src/lib/bank'
import { journal, journalBlocked } from '../src/lib/journal'
import { parseItems } from '../src/lib/pdf'

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 0, y: 500 - i * 10 })))
}
function blocked(rows: Tx[], reason: RegExp) {
  expect(transactionErrors(rows).join('\n')).toMatch(reason)
  expect(() => serialize(rows, 'OFX')).toThrow(/blocked/)
}

describe('PDF statement rows', () => {
  function positioned(...lines: string[]) {
    return parseItems(
      lines.flatMap((line, i) =>
        line.split('|').map((str, j) => ({ str, x: j * 120, y: 500 - i * 10 })),
      ),
    )
  }
  it('signs unsigned amounts from opening and running balances', () => {
    const rows = positioned(
      'Statement Period: April 1, 2026 to April 30, 2026',
      'Date|Description|Amount|Balance',
      '04/01/2026|Opening balance||1,000.00',
      '04/02/2026|Coffee|35.00|965.00',
      '04/03/2026|Deposit|50.00|1,015.00',
      '04/04/2026|Tea|5.00|1,010.00',
    )
    expect(rows.map((t) => t.amount)).toEqual([-35, 50, -5])
    expect(transactionErrors(rows)).toEqual([])
  })
  it('leaves the first amount alone without an opening balance', () => {
    const rows = positioned(
      'Date|Description|Amount|Balance',
      '04/02/2026|Coffee|35.00|965.00',
      '04/03/2026|Tea|5.00|960.00',
    )
    expect(rows.map((t) => t.amount)).toEqual([35, -5])
    expect(transactionErrors(rows)).toEqual([])
  })
  it.each([
    ['+5.00', '95.00'],
    ['-5.00', '105.00'],
    ['5.00', '95.01'],
  ])('blocks conflicting amount %s and balance %s', (amount, balance) => {
    const rows = positioned(
      'Date|Description|Amount|Balance',
      'Opening balance|||100.00',
      `04/02/2026|Tea|${amount}|${balance}`,
    )
    blocked(rows, /Running balance mismatch/)
  })
  it('keeps dated Total transactions with and without a balance', () => {
    const rows = positioned(
      '05/12/2026|Total|-5.00|84.00',
      '05/12/2026|Total 5.00',
      '05/12/2026|Total Fees Market|-2.00',
      '05/12/2026|Total Fees|2.00',
      'Total 2.00',
    )
    expect(rows).toMatchObject([
      { description: 'Total', amount: -5, balance: 84 },
      { description: 'Total', amount: 5 },
      { description: 'Total Fees Market', amount: -2 },
    ])
    expect(transactionErrors(rows)).toEqual([])
  })
  it('ignores a standalone summary label', () => {
    expect(pdf('Total')).toEqual([])
  })
  it('handles split summaries and still checks closing balances', () => {
    const rows = pdf(
      '2026-05-12 Tea -5.00',
      'Total',
      '-5.00',
      'Closing Balance',
      '$ 84.00',
    )
    expect(rows).toMatchObject([
      { description: 'Tea', amount: -5, balance: 84 },
    ])
    expect(transactionErrors(rows)).toEqual([])
    expect(() => serialize(rows, 'OFX')).not.toThrow()
  })
  it('only consumes the immediately following amount without merchant text', () => {
    blocked(pdf('Total', '-5.00', '-3.00'), /Row 3: transaction date missing/)
    blocked(pdf('Total', 'Tea -5.00'), /Row 2: transaction date missing/)
    blocked(pdf('Total 5.00', '-3.00'), /Row 2: transaction date missing/)
  })
  it('keeps merchants and filters only complete summary labels', () => {
    const rows = pdf(
      'Opening Balance as of May 1, 2026: $100.00',
      '2026-05-01 Beginning Balance: 100.00',
      '2026-05-02 Total Wine -20.00',
      '2026-05-03 New Balance Shoes -35.00',
      '2026-05-04 Previous Balance Transfer -5.00',
      'Total 60.00',
      'Totals 60.00 0.00',
      'Ending Balance on 05/31/2026 40.00',
      '2026-05-31 Closing Balance 40.00',
    )
    expect(rows.map((t) => t.description)).toEqual([
      'Total Wine',
      'New Balance Shoes',
      'Previous Balance Transfer',
    ])
    expect(rows.at(-1)?.balance).toBe(40)
    expect(transactionErrors(rows)).toEqual([])
  })
  it('retains missing dates, ignoring headers, footers and continuation text', () => {
    const rows = pdf(
      'Date Description Amount Balance',
      'Coffee -3.00 87.00',
      'more details',
      'Page 1 of 2',
    )
    expect(rows).toMatchObject([
      { description: 'Coffee', amount: -3, balance: 87 },
    ])
    blocked(rows, /Row 2: transaction date missing or unreadable/)
  })
  it.each([
    '12.50',
    'Tea $12.50',
    '?? Coffee -3.00',
    '2026-02-30 Coffee -3.00',
  ])('blocks unreadable date in %s', (line) => {
    blocked(pdf(line), /Row 1: transaction date missing or unreadable/)
  })
  it.each([
    'Account ending 2024',
    'Card #2024',
    'Account number 4455 2019',
    'Routing 2024',
    'Reference 2024',
    'Statement Account ending 2024',
  ])('ignores %s', (line) => {
    const rows = pdf(line, '05/01 Coffee -3.00')
    expect(rows[0].date).toBe('')
    blocked(rows, /Row 2: date has no year/)
  })
  it.each([
    'Statement Period: May 1, 2026 to May 31, 2026',
    'Statement Date: 05/31/2026',
    'From 2026-05-01 to 2026-05-31',
    'Date: 2026-05-31',
    'May 2026',
    '05/31/2026',
    '2026-05-31',
  ])('uses %s', (line) => {
    const rows = pdf('Account ending 2024', line, '05/01 Coffee -3.00')
    expect(rows[0].date).toBe('2026-05-01')
    expect(transactionErrors(rows)).toEqual([])
  })
  it('handles day-first periods and year rollover', () => {
    expect(
      pdf('Period 01/05/2026 to 31/05/2026', '02/05 Coffee -3.00')[0].date,
    ).toBe('2026-05-02')
    expect(
      pdf(
        'Dec 1, 2025 - Jan 5, 2026',
        '12/30 Coffee -3.00',
        '01/02 Tea -2.00',
      ).map((t) => t.date),
    ).toEqual(['2025-12-30', '2026-01-02'])
  })
  it.each(['Withdrawals', 'Debits'])(
    'signs unsigned %s and checks balances',
    (label) => {
      const rows = pdf(
        'Date Description ' + label + ' Balance',
        '2026-05-01 Coffee 3.00 87.00',
        '2026-05-02 Tea 2.00 85.00',
      )
      expect(rows.map((t) => t.amount)).toEqual([-3, -2])
      expect(transactionErrors(rows)).toEqual([])
      blocked(
        pdf(
          label + ' Balance',
          'Opening Balance 90.00',
          '2026-05-01 Tea 2.00 85.00',
        ),
        /Running balance mismatch/,
      )
    },
  )
})

describe('column alignment', () => {
  it('keeps a single-digit memo beside a whole amount', () => {
    const rows = parseBank('Date,Amount,Memo\n2026-05-10,-7,5')
    expect(rows).toMatchObject([{ amount: -7, description: '5' }])
    expect(transactionErrors(rows)).toEqual([])
  })
  it.each([
    'Date,Amount,Description\n2026-05-10,-7,50',
    'Date,Paid Out,Credit\n2026-05-10,-7,50,10',
    'Date,Description,Amount\n2026-05-10,3,50,10.00',
  ])('blocks ambiguous or misplaced fragments %#', (text) => {
    const rows = parseBank(text)
    expect(rows).toHaveLength(1)
    expect(rows[0].amount).toBeNaN()
    blocked(rows, /Row 2: .*Quote decimal commas or use semicolons/)
  })
  it.each([
    'Date,Description,Amount\n2026-05-01,Coffee,-7,50',
    'Date;Description;Amount\n2026-05-01;Coffee;-7,50',
    'Date,Description,Amount\n2026-05-01,Coffee,"-7,50"',
    'Date,Amount,Description\n2026-05-01,-7,50,Coffee',
  ])('accepts decimal commas %#', (text) => {
    const rows = parseBank(text)
    expect(rows).toMatchObject([{ amount: -7.5, description: 'Coffee' }])
    expect(transactionErrors(rows)).toEqual([])
  })
  it.each([
    'Value Dt',
    'Dt',
    'Val Dt',
    'Post Dt',
    'Posting Dt',
    'Trans Dt',
    'Txn Dt',
    'Book Dt',
    'Booking Dt',
    'Eff Dt',
    'Settlement Dt',
    'Value Date',
    'Value',
    'Amount',
  ])('excludes compact dates under %s', (h) => {
    const rows = parseBank('Date,' + h + ',Debit,Credit\n20260510,20260511,10,')
    expect(rows).toMatchObject([{ date: '2026-05-10', amount: -10 }])
    expect(transactionErrors(rows)).toEqual([])
  })
})
it('isolates malformed MT940 entries and their descriptions', () => {
  const rows = parseBank(
    ':61:260501D5,00NTRFA\n:86:Original\n:61:bad\n:86:Wrong\ncontinued\n:61:260502C1,00NTRFB\n:86:Next',
  )
  expect(rows[0].description).toBe('Original')
  expect(rows[2].description).toBe('Next')
  blocked(rows, /Row 3: Malformed MT940 .*line 3/)
})
it.each(['OFX', 'QBO'])(
  'keeps IDs stable after earlier duplicate references in %s',
  (format) => {
    const ids = (rows: Tx[]) =>
      parseBank(serialize(rows, format)).map((t) => t.fitid)
    const earlier = {
      fitid: 'A',
      date: '2026-05-01',
      amount: -10,
      description: 'Tea',
    }
    const later = { ...earlier, date: '2026-05-02', description: 'Coffee' }
    for (const fitid of ['A', undefined, 'NONREF']) {
      const row = { ...later, fitid }
      const original = ids([row])
      const pair = ids([earlier, row])
      expect(pair.slice(1)).toEqual(original)
      expect(new Set(pair).size).toBe(2)
    }
    const blank = { ...later, fitid: undefined }
    expect(ids([blank])).toEqual(ids([{ ...blank, description: ' Coffee  ' }]))
    const collision = ids([
      { ...earlier, fitid: ids([blank])[0] },
      blank,
      blank,
    ])
    expect(new Set(collision).size).toBe(3)
  },
)
it.each([
  'Balance Transaction ID',
  'Transaction ID',
  'transaction_id',
  'BALANCE_TRANSACTION_ID',
])('checks Stripe duplicates under %s', (h) => {
  const row = 'txn_1,charge,50,2026-05-10'
  const result = journal(h + ',Type,Amount,Created\n' + row + '\n' + row)
  expect(journalBlocked(result)).toBe(true)
  expect(result.issues.join()).toContain(
    'Row 3 (Duplicate transaction ID txn_1 also on Row 2',
  )
})
it.each(['', '<CdtDbtInd>OTHER</CdtDbtInd>'])(
  'blocks missing or invalid CAMT direction %#',
  (indicator) => {
    const rows = parseBank(
      '<Document><BkToCstmrStmt><Stmt><Ntry><Amt>15</Amt>' +
        indicator +
        '<Sts>BOOK</Sts><BookgDt><Dt>2026-05-10</Dt></BookgDt></Ntry></Stmt></BkToCstmrStmt></Document>',
    )
    expect(rows[0].amount).toBeNaN()
    blocked(rows, /Row 1: .*CdtDbtInd/)
  },
)
