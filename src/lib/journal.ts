import {
  csv,
  csvParts,
  singleCurrency,
  dateISO,
  money,
  readCSV,
  widthError,
} from './common'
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
  Bank: ['Checking', '1090'],
  'Refund tax': ['Sales tax payable (refunds)', '2105'],
  'Refund shipping': ['Shipping refunds', '4015'],
  'A-to-z Guarantee': ['Amazon A-to-z Guarantee claims', '6145'],
  'Liquidations proceeds': ['Amazon liquidations proceeds', '4040'],
  'Liquidations fees': ['Amazon liquidations fees', '6125'],
  'Stripe clearing': ['Stripe clearing', '1100'],
  'Processing fees': ['Processing fees', '6130'],
  Chargebacks: ['Chargebacks', '6140'],
  Adjustments: ['Adjustments', '4900'],
}
export function classify(type: string, desc: string, transaction: string) {
  const key = (type + ' ' + desc + ' ' + transaction).toLowerCase()
  // ShippingChargeback is a shipping component, not a payment dispute.
  if (/chargeback/.test(key.replaceAll('shippingchargeback', '')))
    return 'Chargebacks'
  if (/guarantee/.test(key)) return 'A-to-z Guarantee'
  if (/liquidation/.test(key))
    return /fee|brokerage|referral|commission/.test(key)
      ? 'Liquidations fees'
      : 'Liquidations proceeds'
  const refund = /refund|return/i.test(transaction)
  const component = type + ' ' + desc
  if (refund && /tax/i.test(component)) return 'Refund tax'
  if (refund && /shipping|delivery/i.test(component)) return 'Refund shipping'
  if (type.toLowerCase() === 'other' && desc.toLowerCase() === 'reimbursement')
    return 'Adjustments'
  if (/reserve/.test(key)) return 'Reserve'
  if (/fba|fulfillment/.test(key)) return 'FBA fees'
  if (/commission|selling fee/.test(key)) return 'Selling fees'
  if (/fee/.test(key)) return 'Other fees'
  if (refund) return 'Refunds'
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
  const { headers, rows, numbers, delimiter, quoted } = readCSV(text)
  const keys = headers.map((h) => h.toLowerCase())
  const amazon = keys.includes('amount-type')
  if (
    !amazon &&
    !(keys.includes('type') || keys.includes('reporting_category'))
  )
    throw Error('Expected Amazon Flat File V2 or Stripe balance headers.')
  const dateKeys = amazon
    ? [
        'deposit-date',
        'settlement-end-date',
        'posted-date',
        'posted-date-time',
        'settlement-start-date',
      ]
    : ['created_utc', 'created', 'available_on_utc', 'available_on']
  const normalized = keys.map((k) => k.replace(/[^a-z0-9]/g, ''))
  const stripeIds = ['balancetransactionid', 'transactionid', 'id'].map(
    (name) => normalized.indexOf(name),
  )
  const dateColumns = dateKeys.flatMap((k) =>
    normalized.flatMap((name, i) =>
      name === k.replace(/[-_]/g, '') ? [i] : [],
    ),
  )
  const currencyColumn = keys.indexOf('currency')
  const currency = singleCurrency(rows.map((row) => row[currencyColumn]))
  const seen = new Map<string, number>()
  let priority = Infinity
  const lines: Line[] = [],
    issues: string[] = [],
    categories = new Map<string, number>()
  let id = '',
    date = '',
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
    const number = numbers[i]
    const warn = (reason: string) => issues.push(`Row ${number} (${reason})`)
    const error = widthError(row, headers, delimiter, quoted[i])
    if (error) {
      warn(error)
      return
    }
    dateColumns.some((col, rank) => {
      if (rank >= priority) return true
      const candidate = dateISO(row[col])
      if (!candidate) return false
      date = candidate
      priority = rank
      return true
    })
    id ||= get('settlement-id', 'payout_id', 'id', 'balance_transaction_id')
    if (amazon && get('settlement-id') && get('settlement-id') !== id)
      throw Error('Use one settlement ID at a time.')
    if (amazon && get('total-amount')) {
      summaryRow = number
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
    const identifier = amazon
      ? get('order-id')
      : stripeIds.map((col) => row[col]?.trim()).find(Boolean) || ''
    const item = get(
      'order-item-code',
      'merchant-order-item-id',
      'merchant order item id',
    )
    if (
      identifier &&
      (!amazon ||
        (item &&
          get('amount-type') &&
          get('amount-description') &&
          get('posted-date', 'posted-date-time')))
    ) {
      const key = amazon
        ? JSON.stringify([
            identifier,
            item,
            get('amount-type'),
            get('amount-description'),
            amount,
            get('posted-date', 'posted-date-time'),
          ])
        : identifier
      const first = seen.get(key)
      if (first)
        warn(`Duplicate transaction ID ${identifier} also on Row ${first}`)
      else seen.set(key, number)
    }
    if (amazon) {
      const account = classify(
        get('amount-type'),
        get('amount-description'),
        get('transaction-type'),
      )
      if (account === 'Other')
        warn(
          'Unmapped Amazon category: ' +
            [get('amount-type'), get('amount-description')].join(' '),
        )
      const subtotal = (categories.get(account) || 0) + amount
      deposit += amount
      if (!Number.isSafeInteger(subtotal) || !Number.isSafeInteger(deposit))
        throw Error(
          'Settlement totals exceed the safe range for integer cents.',
        )
      categories.set(account, subtotal)
      count++
    } else {
      const type = get('type', 'reporting_category').toLowerCase()
      const reversal = /^payout_(failure|cancel|reversal)$/.test(type)
      const description = reversal
        ? 'Payout failed/canceled: funds returned to Stripe balance'
        : get('description', 'source', 'id') || type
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
      if (account === 'Other')
        warn('Unmapped Stripe type: ' + (type || 'missing'))
      if (reversal) amount = Math.abs(amount)
      else if (account === 'Bank' || account === 'Refunds')
        amount = -Math.abs(amount)
      let net = get('net')
        ? Math.round(money(get('net')) * 100)
        : amount - Math.abs(fee)
      if (!Number.isSafeInteger(net)) {
        warn('Invalid net')
        return
      }
      if (reversal) net = Math.abs(net)
      else if (account === 'Bank' || account === 'Refunds') net = -Math.abs(net)
      const expense =
        net === amount + Math.abs(fee) ? Math.abs(fee) : -Math.abs(fee)
      const difference = Math.abs(net - amount - expense)
      const issue = difference ? `Row ${number} net mismatch` : undefined
      if (difference) warn('Net mismatch of ' + fixed(difference))
      count++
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
  const sums = totals(lines)
  if (!Number.isSafeInteger(sums.debit) || !Number.isSafeInteger(sums.credit))
    throw Error('Journal totals exceed the safe range for integer cents.')
  if (!lines.length && !issues.length)
    issues.push('No valid journal entries found. Check the amount columns.')
  if (!date)
    numbers.forEach((n) =>
      issues.push(`Row ${n}: Missing or invalid journal date`),
    )
  if (!sums.balanced)
    issues.push(
      'Debits and credits differ by ' +
        fixed(Math.abs(sums.debit - sums.credit)),
    )
  return {
    format: amazon ? 'Amazon' : 'Stripe',
    id: id || 'Journal',
    date,
    currency,
    count,
    lines,
    issues,
    ...sums,
  }
}
export const fixed = (n: number) => {
  // Dividing large integer cents by 100 can lose a cent before formatting.
  if (!Number.isSafeInteger(n)) return (n / 100).toFixed(2)
  const digits = String(Math.abs(n)).padStart(3, '0')
  return (n < 0 ? '-' : '') + digits.slice(0, -2) + '.' + digits.slice(-2)
}
export const qboHeader =
  'Journal No,Journal Date,Memo,Account,Debits,Credits,Description,Name'
export const saasantHeader =
  'JournalNo,JournalDate,AccountName,Amount,Description,Name,Currency'
export const xeroHeader =
  '*Narration,*Date,Description,*AccountCode,*TaxRate,Amount,TrackingName1,TrackingOption1,TrackingName2,TrackingOption2'
export function journalBlocked(j: ReturnType<typeof journal>) {
  return (
    !!j.issues.length ||
    !j.date ||
    dateISO(j.date) !== j.date ||
    !j.lines.length ||
    !j.balanced ||
    !totals(j.lines).balanced ||
    j.lines.some((l) => l.account === 'Other' || l.issue)
  )
}
export function exportJournal(
  j: ReturnType<typeof journal>,
  map: typeof defaults,
  target: boolean | 'qbo' | 'xero' | 'saasant',
  limit = Infinity,
) {
  if (journalBlocked(j))
    throw Error('Export blocked. Resolve the journal errors first.')
  const [year, month, day] = j.date.split('-'),
    memo = j.format + ' ' + j.id
  const xero = target === true || target === 'xero'
  const usDate = [month, day, year].join('/')
  const header = xero
    ? xeroHeader
    : target === 'saasant'
      ? saasantHeader
      : qboHeader
  return csv([
    header.split(','),
    ...j.lines.slice(0, limit).map((l) => {
      const [name, code] = map[l.account]
      const amount = fixed(l.debit - l.credit)
      if (xero)
        return [
          memo,
          [day, month, year].join('/'),
          l.description,
          code,
          'No Tax',
          amount,
          '',
          '',
          '',
          '',
        ]
      if (target === 'saasant')
        return [
          j.id,
          usDate,
          name,
          amount,
          l.description,
          '',
          j.currency || 'USD',
        ]
      return [
        j.id,
        usDate,
        memo,
        name,
        l.debit ? fixed(l.debit) : '',
        l.credit ? fixed(l.credit) : '',
        l.description,
        '',
      ]
    }),
  ])
}

// Each valid Stripe transaction has two or three nonzero postings, so its
// first return to zero is exactly the end of the transaction.
function balancedParts(lines: Line[], maxRows: number) {
  const parts: Line[][] = []
  let part: Line[] = []
  let group: Line[] = []
  let net = 0
  const bridge = (amount: number): Line => ({
    account: 'Bank',
    description: 'Journal split clearing',
    debit: Math.max(amount, 0),
    credit: Math.max(-amount, 0),
  })
  for (const line of lines) {
    group.push(line)
    net += line.debit - line.credit
    if (net === 0) {
      if (part.length + group.length > maxRows) {
        parts.push(part)
        part = []
      }
      part.push(...group)
      group = []
    } else if (group.length === maxRows) {
      // Reserve the last slot for clearing and reverse it in the next part.
      if (part.length) parts.push(part)
      part = []
      group.pop()
      const carry = net - (line.debit - line.credit)
      parts.push([...group, bridge(-carry)])
      group = [bridge(carry), line]
    }
  }
  if (group.length) throw Error('Unbalanced journal part.')
  if (part.length) parts.push(part)
  return parts
}

export function exportXeroBatches(
  j: ReturnType<typeof journal>,
  map: typeof defaults,
  limit = Infinity,
  maxRows = 300,
) {
  if (journalBlocked(j))
    throw Error('Export blocked. Resolve the journal errors first.')
  if (!Number.isInteger(maxRows) || maxRows < 3 || maxRows > 300)
    throw Error('Choose a journal part size from 3 to 300.')
  const lines = j.lines.slice(0, limit)
  if (!totals(lines).balanced) throw Error('The selected lines do not balance.')
  const parts = balancedParts(lines, maxRows)
  return csvParts(
    'localledger-journal',
    parts.map((lines) =>
      exportJournal({ ...j, lines, ...totals(lines) }, map, 'xero'),
    ),
  )
}
