import { csv, dateISO, money, readCSV } from './common'
export const defaults: Record<string, string[]> = {
  Sales: ['Sales', '4000'],
  Shipping: ['Shipping income', '4010'],
  Tax: ['Sales tax payable', '2100'],
  'Promotions/Rebates': ['Discounts', '4020'],
  Refunds: ['Sales returns', '4030'],
  'Selling fees': ['Selling fees', '6100'],
  'FBA fees': ['Fulfillment fees', '6110'],
  'Other fees': ['Marketplace fees', '6120'],
  Reserve: ['Reserve', '1150'],
  Other: ['Suspense', '9999'],
  Bank: ['Checking', '1000'],
  'Stripe clearing': ['Stripe clearing', '1100'],
  'Processing fees': ['Processing fees', '6130'],
  Chargebacks: ['Chargebacks', '6140'],
  Adjustments: ['Adjustments', '4900'],
}
export function classify(type: string, desc: string, transaction: string) {
  const key = (type + ' ' + desc + ' ' + transaction).toLowerCase()
  if (type.toLowerCase() === 'other' && desc.toLowerCase() === 'reimbursement')
    return 'Adjustments'
  if (/reserve/.test(key)) return 'Reserve'
  if (/fba|fulfillment/.test(key)) return 'FBA fees'
  if (/commission|selling fee/.test(key)) return 'Selling fees'
  if (/fee/.test(key)) return 'Other fees'
  if (/refund|return/.test(transaction.toLowerCase())) return 'Refunds'
  if (/promotion|rebate|discount/.test(key)) return 'Promotions/Rebates'
  if (/tax/.test(key)) return 'Tax'
  if (/shipping|delivery/.test(key)) return 'Shipping'
  if (/itemprice\s+principal/.test(key)) return 'Sales'
  return 'Other'
}
export type Line = {
  account: string
  debit: number
  credit: number
  description: string
  issue?: string
}
export function totals(lines: Line[]) {
  const debit = lines.reduce((n, l) => n + l.debit, 0),
    credit = lines.reduce((n, l) => n + l.credit, 0)
  return { debit, credit, balanced: debit === credit }
}
export function journal(text: string) {
  const { headers, rows } = readCSV(text)
  const keys = headers.map((h) => h.toLowerCase())
  const amazon = keys.includes('amount-type')
  if (
    !amazon &&
    !(keys.includes('type') || keys.includes('reporting_category'))
  )
    throw Error('Expected Amazon Flat File V2 or Stripe balance headers.')
  const lines: Line[] = [],
    issues: string[] = [],
    categories = new Map<string, number>()
  let id = '',
    date = '',
    currency = '',
    count = 0,
    expected: number | undefined,
    summaryRow = 0,
    deposit = 0
  function post(
    account: string,
    cents: number,
    description: string,
    issue?: string,
  ) {
    if (cents)
      lines.push({
        account,
        credit: Math.max(0, cents),
        debit: Math.max(0, -cents),
        description,
        issue,
      })
  }
  rows.forEach((row, i) => {
    const get = (...names: string[]) =>
      names.map((n) => row[keys.indexOf(n)]?.trim()).find(Boolean) || ''
    const warn = (reason: string) =>
      issues.push(
        'Row ' +
          (i + 2) +
          ' (' +
          reason +
          '): ' +
          row.filter(Boolean).join(' / '),
      )
    const code = get('currency').toUpperCase()
    currency ||= code
    if (currency && code && currency !== code)
      throw Error('Split the report by currency first.')
    id ||= get('settlement-id', 'payout_id', 'id', 'balance_transaction_id')
    date ||= dateISO(
      get(
        'deposit-date',
        'settlement-end-date',
        'posted-date',
        'created (utc)',
        'created',
        'available_on',
      ),
    )
    if (amazon && get('settlement-id') && get('settlement-id') !== id)
      throw Error('Use one settlement ID at a time.')
    if (amazon && get('total-amount')) {
      summaryRow = i + 2
      expected = Math.round(money(get('total-amount')) * 100)
      if (!Number.isSafeInteger(expected)) {
        warn('Invalid settlement total')
        expected = undefined
      }
    }
    const raw = get('amount', 'gross')
    if (amazon && !raw && get('total-amount')) return
    let amount = Math.round(money(raw) * 100)
    if (!Number.isSafeInteger(amount)) {
      warn('Invalid amount')
      return
    }
    count++
    if (amazon) {
      const account = classify(
        get('amount-type'),
        get('amount-description'),
        get('transaction-type'),
      )
      if (account === 'Other') warn('Unmapped')
      categories.set(account, (categories.get(account) || 0) + amount)
      deposit += amount
    } else {
      const type = get('type', 'reporting_category').toLowerCase()
      const description = get('description', 'source', 'id') || type
      const fee = Math.round(money(get('fee') || '0') * 100)
      if (!Number.isSafeInteger(fee)) {
        warn('Invalid fee')
        return
      }
      const account = /payout/.test(type)
        ? 'Bank'
        : /refund/.test(type)
          ? 'Refunds'
          : /dispute|chargeback/.test(type)
            ? 'Chargebacks'
            : /charge|payment|sale/.test(type)
              ? 'Sales'
              : /adjustment/.test(type)
                ? 'Adjustments'
                : /fee/.test(type)
                  ? 'Processing fees'
                  : 'Other'
      if (account === 'Other') warn('Unmapped')
      if (account === 'Bank' || account === 'Refunds')
        amount = -Math.abs(amount)
      let net = get('net')
        ? Math.round(money(get('net')) * 100)
        : amount - Math.abs(fee)
      if (!Number.isSafeInteger(net)) {
        warn('Invalid net')
        return
      }
      if (account === 'Bank' || account === 'Refunds') net = -Math.abs(net)
      const expense =
        net === amount + Math.abs(fee) ? Math.abs(fee) : -Math.abs(fee)
      const difference = Math.abs(net - amount - expense)
      const issue = difference ? `Row ${i + 2} net mismatch` : undefined
      if (difference) warn('Net mismatch of ' + fixed(difference))
      post(account, amount, description, issue)
      post('Processing fees', expense, description, issue)
      post('Stripe clearing', -net, description, issue)
    }
  })
  if (amazon) {
    categories.forEach((value, key) =>
      post(key, value, 'Amazon ' + id + ' ' + key),
    )
    const mismatch = expected !== undefined && expected !== deposit
    post(
      'Bank',
      -deposit,
      'Amazon net deposit',
      mismatch ? `Row ${summaryRow} total mismatch` : undefined,
    )
    if (expected !== undefined && mismatch)
      issues.push(
        `Row ${summaryRow} settlement total mismatch of ${fixed(Math.abs(expected - deposit))}. Report ${fixed(expected)}, calculated ${fixed(deposit)}.`,
      )
  }
  if (!lines.length)
    throw Error('No valid journal entries found. Check the amount columns.')
  if (!date) issues.push('Missing or invalid journal date')
  return {
    format: amazon ? 'Amazon' : 'Stripe',
    id: id || 'Journal',
    date,
    currency,
    count,
    lines,
    issues,
    ...totals(lines),
  }
}
export const fixed = (n: number) => (n / 100).toFixed(2)
export const qboHeader =
  'Journal No,Journal Date,Memo,Account,Debits,Credits,Description,Name'
export const xeroHeader =
  '*Narration,*Date,Description,*AccountCode,*TaxRate,Amount,TrackingName1,TrackingOption1,TrackingName2,TrackingOption2'
export function exportJournal(
  j: ReturnType<typeof journal>,
  map: typeof defaults,
  xero: boolean,
  limit = Infinity,
) {
  const [year, month, day] = j.date.split('-'),
    memo = j.format + ' ' + j.id
  return csv([
    (xero ? xeroHeader : qboHeader).split(','),
    ...j.lines
      .slice(0, limit)
      .map((l) =>
        xero
          ? [
              memo,
              [day, month, year].join('/'),
              l.description,
              map[l.account][1],
              'No Tax',
              fixed(l.debit - l.credit),
              '',
              '',
              '',
              '',
            ]
          : [
              j.id,
              [month, day, year].join('/'),
              memo,
              map[l.account][0],
              l.debit ? fixed(l.debit) : '',
              l.credit ? fixed(l.credit) : '',
              l.description,
              '',
            ],
      ),
  ])
}
