import { describe, expect, it } from 'vitest'
import {
  columns,
  detect,
  mapped,
  parseBank,
  serialize,
  transactionErrors,
  Tx,
} from '../src/lib/bank'
import { readCSV } from '../src/lib/common'
import { parseItems } from '../src/lib/pdf'

function blocked(rows: Tx[], reason: RegExp) {
  expect(transactionErrors(rows).join()).toMatch(reason)
  expect(() => serialize(rows, 'OFX')).toThrow(/blocked/)
}

describe('bank column roles', () => {
  it.each(['Value', 'Val', 'Val Date', 'Value Dt', 'Value Date'])(
    'treats %s as a date',
    (header) => {
      const rows = parseBank(
        'Date,' + header + ',Debit\n20260510,20260511,10.00',
      )
      expect(rows).toMatchObject([{ date: '2026-05-10', amount: -10 }])
      expect(serialize(rows, 'OFX')).toContain('<TRNAMT>-10.00</TRNAMT>')
      expect(columns([header, 'Debit']).date).toBe(0)
    },
  )
  it('requires manual selection for a numeric Value amount', () => {
    const data = readCSV('Date,Value\n20260510,7.50')
    blocked(mapped(data), /Map an amount/)
    expect(
      mapped(data, { ...columns(data.headers), amount: 1 })[0].amount,
    ).toBe(7.5)
  })
  it.each([
    'Account',
    'Acct',
    'Code',
    'ID',
    'Name',
    'Number',
    'No',
    'Indicator',
    'Flag',
    'Type',
  ])('excludes debit and credit %s metadata', (label) => {
    const header = 'Date,Amount,Debit ' + label + ',Credit ' + label
    expect(columns(header.split(','))).toMatchObject({
      amount: 1,
      debit: -1,
      credit: -1,
    })
    expect(
      serialize(parseBank(header + '\n2026-05-10,-7.50,1000,4000'), 'OFX'),
    ).toContain('<TRNAMT>-7.50</TRNAMT>')
  })
  it.each(['Debit/Credit', 'DR/CR', 'Debit / Credit Indicator'])(
    'applies %s without reversing signed amounts',
    (header) => {
      const input = 'Date,Amount,' + header + '\n'
      const rows = parseBank(
        input +
          ['5,Debit', '5,Credit', '5,DR', '5,CR', '-5,DR', '+5,CR', '(5),Debit']
            .map((r) => '20260510,' + r)
            .join('\n'),
      )
      expect(transactionErrors(rows)).toEqual([])
      expect(rows.map((r) => r.amount)).toEqual([-5, 5, -5, 5, -5, 5, -5])
      for (const conflict of ['-5,CR', '+5,DR', '(5),Credit'])
        blocked(parseBank(input + '20260510,' + conflict), /Row 2: .*conflict/)
    },
  )
})

describe('decimal boundaries', () => {
  const header = 'Date,Amount,Balance,Description\n2026-05-01,'
  it('blocks split balances at header width', () => {
    blocked(parseBank(header + '-2.50,97,50'), /Ambiguous/)
    for (const pair of ['"97",50', '97,"50"'])
      expect(transactionErrors(parseBank(header + '-2.50,' + pair))).toEqual([])
  })
  it('repairs only unique extra-width splits', () => {
    blocked(parseBank(header + '-2,50,97,50'), /Expected 4 columns/)
    expect(parseBank(header + '-2.50,97,50,Tea')).toMatchObject([
      { balance: 97.5, description: 'Tea' },
    ])
  })
  it('keeps whole amounts beside balances', () => {
    const rows = parseBank(
      'Date,Amount,Balance\n2026-05-01,10.00,100.00\n2026-05-02,-5,95',
    )
    expect(rows).toMatchObject([
      { amount: 10, balance: 100 },
      { amount: -5, balance: 95 },
    ])
    expect(transactionErrors(rows)).toEqual([])
    expect(serialize(rows, 'OFX')).toContain('<BALAMT>95.00</BALAMT>')
  })
})

it.each(['Deposits', 'Credits', 'Withdrawals', 'Debits', 'Amount'])(
  'respects PDF %s polarity',
  (label) => {
    const debit = ['Withdrawals', 'Debits'].includes(label)
    const rows = parseItems(
      [
        'Date Description ' + label + ' Balance',
        'Opening Balance 100.00',
        '2026-05-01 Tea 5.00 ' + (debit ? '105.00' : '95.00'),
      ].map((str, i) => ({ str, x: 0, y: 500 - i * 10 })),
    )
    expect(rows[0].amount).toBe(debit || label === 'Amount' ? -5 : 5)
    if (label === 'Amount') expect(transactionErrors(rows)).toEqual([])
    else blocked(rows, /Running balance mismatch/)
  },
)

it.each([',', '\t'])(
  'keeps multiline tags in delimited descriptions (%j)',
  (sep) => {
    for (const line of [
      '  :61:260501D5,00NTRFA',
      ':20:reference',
      ':60F:balance',
    ]) {
      const input =
        ['Date', 'Amount', 'Description'].join(sep) +
        '\n' +
        ['20260501', '-5', '"Tea\n' + line + '"'].join(sep)
      expect(detect(input)).toBe('CSV')
      expect(parseBank(input)).toMatchObject([
        { amount: -5, description: 'Tea\n' + line },
      ])
    }
  },
)
it('requires MT940 structure after a preamble', () => {
  expect(detect('Report\n  :61:entry')).toBe('CSV')
  expect(detect('Report\n"memo\n:25:inside"')).toBe('CSV')
  for (const tag of [':20:', ':25:', ':60F:', ':60M:', ':62F:'])
    expect(detect('Report\n' + tag + 'x')).toBe('MT940')
  for (const start of [':61:', ':28C:', '{1:'])
    expect(detect('\n  ' + start + 'x')).toBe('MT940')
})

describe.each(['OFX', 'QBO'])('%s FITIDs', (format) => {
  const a = {
    date: '2026-05-10',
    amount: -5,
    fitid: 'A',
    description: 'Tea',
    payee: 'Cafe',
  }
  const ids = (rows: Tx[]) =>
    parseBank(serialize(rows, format)).map((t) => t.fitid!)
  it('stays identical through three reimports', () => {
    let rows: Tx[] = [
      a,
      a,
      { ...a, description: '' },
      {
        ...a,
        payee: undefined,
        description: 'Long multiline\n' + 'memo '.repeat(10),
        fitid: undefined,
      },
      { ...a, fitid: 'NONREF' },
    ]
    const initial = ids(rows)
    for (let i = 0; i < 3; i++) {
      rows = parseBank(serialize(rows, format))
      expect(ids(rows)).toEqual(initial)
    }
  })
  it('ignores earlier and later insertions sharing the source ID', () => {
    const rows = [a, { ...a, amount: 10 }]
    const before = { ...a, date: '2026-05-09' },
      after = { ...a, date: '2026-05-11' }
    expect(ids([...rows, before]).slice(1)).toEqual(ids(rows))
    expect(ids([after, ...rows]).slice(0, 2)).toEqual(ids(rows))
  })
  it('distinguishes payees independently of order', () => {
    const b = { ...a, payee: 'Shop' }
    const pair = ids([a, b])
    expect(pair[0]).not.toBe(pair[1])
    expect(ids([b, a])).toEqual(pair.reverse())
  })
  it('keeps missing payees distinct from payees equal to the memo', () => {
    const rows = [
      { ...a, payee: undefined },
      { ...a, payee: a.description },
    ]
    const pair = ids(rows)
    expect(pair[0]).not.toBe(pair[1])
    expect(ids(rows.reverse())).toEqual(pair.reverse())
  })
  it('numbers identical occurrences independently of order', () => {
    const [first] = ids([a])
    const pair = [a, { ...a }]
    expect(ids(pair)).toEqual([first, first + '-2'])
    expect(ids(pair.reverse()).sort()).toEqual([first, first + '-2'])
    const other = { ...a, payee: 'Shop' }
    const all = ids([a, other, a, a])
    expect(all).toEqual([first, ids([other])[0], first + '-2', first + '-3'])
    expect(ids([a, a, a, other]).sort()).toEqual(all.sort())
    expect(ids([{ ...a, fitid: first + '-3' }])).toEqual([first])
  })
  it('keeps source outside the hash and normalizes placeholders', () => {
    const hash = ids([a])[0].slice(2)
    for (const fitid of [undefined, 'NONREF'])
      expect(ids([{ ...a, fitid }])).toEqual(['ll-' + hash])
    expect(ids([{ ...a, fitid: 'B' }])).toEqual(['B-' + hash])
  })
})
