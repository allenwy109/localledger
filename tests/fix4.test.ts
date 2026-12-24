import { describe, expect, it } from 'vitest'
import {
  columns,
  mapped,
  parseBank,
  serialize,
  transactionErrors,
} from '../src/lib/bank'
import { readCSV } from '../src/lib/common'

function statement(headers: string, ...lines: string[]) {
  return parseBank(
    ['Date,' + headers, ...lines.map((s) => '2026-05-10,' + s)].join('\n'),
  )
}

function blocked(rows: ReturnType<typeof statement>, reason: string) {
  expect(rows.at(-1)?.errors).toContain(reason)
  expect(() => serialize(rows, 'CSV')).toThrow(/Export blocked/)
}

describe('unquoted decimal commas at header width', () => {
  const ambiguous = 'Ambiguous amount. Quote decimal commas or use semicolons.'

  it.each([
    ['Debit,Credit', '7,50'],
    ['Withdrawal,Deposit', '7,50'],
    ['Paid Out,Paid In', '7,50'],
    ['Credit,Debit', '7,50'],
    ['Description,Debit,Credit', 'Tea,7,50'],
    ['Debit,Credit,Description', '7,50,Tea'],
    ['Debit,Credit,Balance', '7,50,90.00'],
    ...['Description', 'Memo', 'Type', 'Category'].map((h) => [
      'Amount,' + h,
      '7,50',
    ]),
  ])('blocks %s with %s', (headers, line) => {
    blocked(statement(headers, line), ambiguous)
  })

  it.each([
    ['Debit,Credit', '"7",50', 43],
    ['Debit,Credit', '7,"50"', 43],
    ['Debit,Credit', '"7,50",', -7.5],
    ['Debit,Credit', '7,0', -7],
    ['Debit,Credit', '7,00', -7],
    ['Debit,Credit', '0,50', 50],
    ['Credit,Debit', '0,50', -50],
    ['Debit,Credit,Balance', ',"7",50', 7],
    ['Amount,Balance', '7,"50"', 7],
  ] as const)('accepts %s with %s', (headers, line, amount) => {
    const rows = statement(headers, line)
    expect(transactionErrors(rows)).toEqual([])
    expect(rows[0].amount).toBe(amount)
  })

  it.each([
    ['Amount,Balance', '10.00,100.00', '-5,95'],
    ['Debit,Credit,Balance', ',10.00,43.00', ',7,50'],
    ['Credit,Debit,Balance', '10.00,,100.00', ',5,95'],
    ['D/C,Amount,Balance', 'C,10.00,100.00', 'D,5,95'],
  ])('reconciles %s using the signed amount', (headers, first, second) => {
    const rows = statement(headers, first, second)
    expect(transactionErrors(rows)).toEqual([])
    expect(rows[1].balance).toBe(rows[0].balance! + rows[1].amount)
  })

  it.each([
    ['Debit,Credit,Balance', ',7,50', 7],
    ['Amount,Balance', '7,50', 7],
    ['Debit,Balance', '7,50', -7],
  ] as const)(
    'accepts %s with %s and no prior balance',
    (headers, line, amount) => {
      const rows = statement(headers, line)
      expect(rows).toMatchObject([{ amount, balance: 50, errors: [] }])
      expect(() => serialize(rows, 'CSV')).not.toThrow()
    },
  )

  it('accepts a mismatch against the latest numeric balance', () => {
    const rows = statement(
      'Amount,Balance',
      '10.00,100.00',
      '-1.00,99.00',
      '-5,95',
    )
    expect(transactionErrors(rows)).toEqual([])
    expect(rows[2]).toMatchObject({ amount: -5, balance: 95 })
    expect(() => serialize(rows, 'CSV')).not.toThrow()
  })

  it.each([
    'Date,Amount,Balance\n2026-05-01,-5,95',
    'Date,Description,Amount,Balance\n2026-05-02,Tea,-5,95',
  ])('accepts a first whole-number transaction in %s', (input) => {
    const rows = parseBank(input)
    expect(rows).toMatchObject([{ amount: -5, balance: 95, errors: [] }])
    expect(() => serialize(rows, 'CSV')).not.toThrow()
  })

  it('accepts newest-first transactions with whole-number balances', () => {
    const rows = parseBank(
      'Date,Amount,Balance\n2026-05-03,4,99\n2026-05-02,-5,95\n2026-05-01,10.00,100.00',
    )
    expect(rows).toMatchObject([
      { amount: 4, balance: 99, errors: [] },
      { amount: -5, balance: 95, errors: [] },
      { amount: 10, balance: 100, errors: [] },
    ])
    expect(() => serialize(rows, 'CSV')).not.toThrow()
  })
})

describe('amount direction indicators', () => {
  it.each(['Debit/Credit', 'DR/CR', 'Debit/Credit Indicator', 'D/C'])(
    'reads %s as an indicator',
    (header) => {
      expect(columns(['Date', 'Amount', header])).toMatchObject({
        amount: 1,
        debit: -1,
        credit: -1,
      })
      const rows = statement(
        'Amount,' + header,
        '7.50,D',
        '7.50,C',
        '7.50,DR',
        '7.50,CR',
        '7.50,Debit',
        '7.50,Credit',
        '7.50, d ',
        '-7.50,D',
        '+7.50, c ',
        '-7.50,',
      )
      expect(transactionErrors(rows)).toEqual([])
      expect(rows.map((r) => r.amount)).toEqual([
        -7.5, 7.5, -7.5, 7.5, -7.5, 7.5, -7.5, -7.5, 7.5, -7.5,
      ])
    },
  )

  it.each(['-7.50,C', '+7.50,D', '(7.50),c'])(
    'blocks conflicting %s',
    (line) => {
      blocked(
        statement('Amount,Debit/Credit', line),
        'Amount sign conflicts with debit or credit indicator',
      )
    },
  )

  it('blocks unknown indicators', () => {
    blocked(
      statement('Amount,D/C', '7.50,other'),
      'Unknown debit/credit indicator',
    )
  })

  it('ignores indicators without a separate mapped amount', () => {
    expect(
      transactionErrors(statement('Debit,Credit,D/C', '7.50,,other')),
    ).toEqual([])
    const data = readCSV('Date,D/C\n2026-05-10,7.50')
    const rows = mapped(data, { ...columns(data.headers), amount: 1 })
    expect(transactionErrors(rows)).toEqual([])
    expect(rows[0].amount).toBe(7.5)
  })
})
