import { describe, expect, it } from 'vitest'
import { parseBank, serialize, transactionErrors, Tx } from '../src/lib/bank'
import { parseItems } from '../src/lib/pdf'

function pdf(...lines: string[]) {
  return parseItems(lines.map((str, i) => ({ str, x: 0, y: 500 - i * 10 })))
}
function blocked(rows: Tx[], reason: RegExp) {
  expect(transactionErrors(rows).join('\n')).toMatch(reason)
  expect(() => serialize(rows, 'QBO')).toThrow(/blocked/)
}

describe('CSV amount boundaries', () => {
  it.each([
    ['Debit,Credit', '20240501,0', -20240501],
    ['Debit,Credit', '0,20240501', 20240501],
    ['Amount', '20240501', 20240501],
    ['Amount (USD)', '20240501', 20240501],
  ] as const)('exports compact integers in %s (%s)', (header, data, amount) => {
    const rows = parseBank('Date,' + header + '\n2026-05-10,' + data)
    expect(rows[0].amount).toBe(amount)
    expect(serialize(rows, 'OFX')).toContain(
      '<TRNAMT>' + amount.toFixed(2) + '</TRNAMT>',
    )
  })
  it('retains a quoted numeric description', () => {
    const rows = parseBank('Date,Amount,Description\n2026-05-01,7,"50"')
    expect(rows).toMatchObject([{ amount: 7, description: '50' }])
    expect(transactionErrors(rows)).toEqual([])
  })
  it('tracks quotes across escaped quotes, commas, blank lines and multiline fields', () => {
    const rows = parseBank(
      'Date,Memo,Amount,Type\r\n\r\n2026-05-01,"a, ""b""\r\nc",7,"50"\r\n2026-05-02,d,7,50',
    )
    expect(transactionErrors(rows.slice(0, 1))).toEqual([])
    blocked(rows, /Row 5: Ambiguous/)
  })
  it.each([
    'Amount,Type',
    'Amount,Category',
    'Amount (USD),Type',
    'Debit,Category',
    'Credit,Code',
  ])('checks unquoted fragments in %s', (header) => {
    const input = 'Date,' + header + '\n2026-05-01,7,'
    blocked(parseBank(input + '50'), /Ambiguous amount/)
    expect(transactionErrors(parseBank(input + '"50"'))).toEqual([])
  })
  it('accepts adjacent whole monetary values in Amount,Amount (USD)', () => {
    for (const second of ['50', '"50"']) {
      const rows = parseBank('Date,Amount,Amount (USD)\n2026-05-01,7,' + second)
      expect(transactionErrors(rows)).toEqual([])
      expect(rows[0].amount).toBe(7)
    }
  })
  // Superseded by review round 4: unquoted Debit 7 next to Credit 50 is an EU split.
  it('blocks an unquoted EU split across Debit and Credit but keeps a quoted 50', () => {
    blocked(parseBank('Date,Debit,Credit\n2026-05-01,7,50'), /Ambiguous amount/)
    const rows = parseBank('Date,Debit,Credit\n2026-05-01,7,"50"')
    expect(transactionErrors(rows)).toEqual([])
    expect(rows[0].amount).toBe(43)
  })
  it('never merges a quoted fragment into an extra-width amount', () => {
    blocked(
      parseBank('Date,Amount,Category\n2026-05-01,7,"50",Food'),
      /Expected 3 columns/,
    )
  })
})

describe('PDF statements', () => {
  it.each(['-', '\u2013', '\u2014', 'to', 'through', 'until'])(
    'rolls December into January with separator %s',
    (sep) => {
      const rows = pdf(
        'Statement Period: Dec 1, 2025 ' + sep + ' Jan 5, 2026',
        '12/30 Tea -3.00',
        '01/02 Coffee -5.00',
      )
      expect(rows.map((t) => t.date)).toEqual(['2025-12-30', '2026-01-02'])
      expect(transactionErrors(rows)).toEqual([])
    },
  )
  it.each([
    ['Withdrawals', '+5.00', '95.00', 5],
    ['Withdrawals', '+5.00', '105.00', 5],
    ['Deposits', '-5.00', '95.00', -5],
  ] as const)(
    'preserves conflicting signs in %s (%s, %s)',
    (label, value, end, amount) => {
      const rows = pdf(
        'Date Description ' + label + ' Balance',
        'Opening Balance 100.00',
        '2026-05-01 Tea ' + value + ' ' + end,
      )
      expect(rows[0].amount).toBe(amount)
      blocked(rows, /Explicit sign/)
      if (+end !== 100 + amount) blocked(rows, /Running balance mismatch/)
    },
  )
  it('checks explicitly signed amounts in paired columns', () => {
    const rows = pdf(
      'Date Description Debit Credit Balance',
      'Opening Balance 100.00',
      '2026-05-01 Tea +5.00 0.00 95.00',
    )
    expect(rows[0].amount).toBe(5)
    blocked(rows, /Explicit sign/)
  })
  it.each([
    'Available Balance',
    'Current Balance',
    'Ledger Balance',
    'Statement Balance',
    'Account Balance',
    'Ending Balance',
    'Closing Balance',
    'Opening Balance',
    'Beginning Balance',
    'Previous Balance',
    'New Balance',
    'Balance Forward',
    'Total Deposits',
    'Total Withdrawals',
    'Total Debits',
    'Total Credits',
    'Total Fees',
    'Total Charges',
    'Total Payments',
    'Total Amount',
    'Total Balance',
    'Subtotal',
    'Grand Total',
    'Total',
  ])('skips footer %s', (label) => {
    const rows = pdf(
      'Opening Balance 100.00',
      '2026-05-10 Tea -3.00',
      label + ' $97.00',
    )
    expect(rows).toHaveLength(1)
    expect(transactionErrors(rows)).toEqual([])
  })
  it('checks the ledger closing balance independently of available funds', () => {
    const rows = pdf(
      '2026-05-10 Tea -3.00 97.00',
      'Available Balance $92.00',
      'Ledger Balance $97.00',
    )
    expect(transactionErrors(rows)).toEqual([])
    blocked(
      pdf('2026-05-10 Tea -3.00 97.00', 'Statement Balance $96.00'),
      /Closing balance mismatch/,
    )
  })
  it.each(['05/10', '2026-05-10'])('keeps Total merchants dated %s', (date) => {
    const rows = pdf(
      'May 2026',
      date + ' Total 123 -5.00',
      date + ' Total Wine -3.00',
      date + ' Total Withdrawals 8.00',
    )
    expect(rows).toMatchObject([
      { description: 'Total 123', amount: -5 },
      { description: 'Total Wine', amount: -3 },
    ])
    expect(transactionErrors(rows)).toEqual([])
  })
})

it.each(['OFX', 'QBO'])('assigns stable row-local IDs in %s', (format) => {
  const a = { date: '2026-05-01', amount: 5, description: 'Tea', fitid: 'A' }
  const b = { ...a, description: 'Coffee' }
  const later = { ...a, date: '2026-05-02' }
  const ids = (rows: Tx[], currency = 'USD') =>
    parseBank(serialize(rows, format, currency)).map((t) => t.fitid!)
  const [first] = ids([a])
  expect(first).toMatch(/^A-[a-z0-9]+$/)
  expect(ids([a, later])[0]).toBe(first)
  expect(ids([a, b])).toEqual(ids([b, a]).reverse())
  expect(ids([a, b, a, a])).toEqual([
    first,
    ids([b])[0],
    first + '-2',
    first + '-3',
  ])
  expect(ids([b, a, a, a]).sort()).toEqual(ids([a, b, a, a]).sort())
  const missing = { ...a, fitid: undefined }
  const placeholder = { ...a, fitid: 'NONREF' }
  expect(ids([missing, placeholder])).toEqual(
    ids([placeholder, missing]).reverse(),
  )
  const distinct = ids([
    a,
    b,
    later,
    { ...a, amount: -5 },
    { ...a, fitid: 'A!' },
    { ...a, fitid: 'A?' },
    { ...a, fitid: 'NONREF' },
    { ...a, fitid: undefined },
  ])
  expect(new Set([...distinct, ...ids([a], 'EUR')]).size).toBe(9)
})
it('isolates indented MT940 errors and narratives', () => {
  const rows = parseBank(
    '  :61:260501D5,00NTRFA\n  :86:Original\n  :61:invalid\n  :86:Wrong\n  :61:260502C1,00NTRFB\n  :86:Next',
  )
  expect(rows[0].description).toBe('Original')
  expect(rows[2].description).toBe('Next')
  blocked(rows, /Row 3: Malformed MT940 .*line 3/)
})
