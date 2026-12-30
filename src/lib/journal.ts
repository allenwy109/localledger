import {
  csv,
  csvParts,
  singleCurrency,
  dateISO,
  isCalendarDate,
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
  'PayPal clearing': ['PayPal clearing', '1110'],
  'Shopify clearing': ['Shopify clearing', '1120'],
  'PayPal fees': ['PayPal fees', '6135'],
  'Currency conversion': ['Currency conversion', '4910'],
  Transfers: ['Transfers / Withdrawals', '1130'],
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
export type Settlement = ReturnType<typeof totals> & {
  format: string
  id: string
  date: string
  currency: string
  count: number
  lines: Line[]
  issues: string[]
  notices: string[]
}

type Report = ReturnType<typeof readCSV>
type Posting = [account: string, cents: number]
type Activity = {
  currency: string
  net: number
  description: string
  postings: Posting[]
}

function checked(n: number) {
  if (!Number.isSafeInteger(n))
    throw Error('Settlement totals exceed the safe range for integer cents.')
  return n
}

function reportRows(report: Report, required: string[]) {
  const { headers, rows, numbers, delimiter, quoted } = report
  const keys = headers.map((h) => h.toLowerCase().replaceAll('_', ' '))
  for (const field of required)
    if (!keys.includes(field)) throw Error('Missing column: ' + field)
  return rows.map((row, i) => {
    const number = numbers[i]
    const error = widthError(row, headers, delimiter, quoted[i])
    if (error) throw Error('Row ' + number + ': ' + error)
    const get = (key: string) => row[keys.indexOf(key)]?.trim() || ''
    const cents = (key: string, fallback?: number) => {
      const raw = get(key)
      if (!raw && fallback !== undefined) return fallback
      const value = Math.round(money(raw.replace(/\p{Sc}/gu, '')) * 100)
      if (!Number.isSafeInteger(value))
        throw Error('Row ' + number + ': Invalid ' + key)
      return value
    }
    const currency = get('currency').toUpperCase()
    return { get, cents, number, currency }
  })
}

// Keep each activity and its net clearing entry together for Xero batching.
function settlement(
  format: string,
  currency: string,
  date: string,
  activities: Activity[],
  notices: string[],
  id: string,
): Settlement {
  const lines: Line[] = []
  const issues: string[] = []
  for (const { postings, net, description } of activities) {
    let sum = 0
    for (const [account, value] of [
      ...postings,
      [format + ' clearing', -net] as Posting,
    ]) {
      sum = checked(sum + value)
      if (value)
        lines.push({
          account,
          description,
          debit: Math.max(0, -value),
          credit: Math.max(0, value),
        })
    }
    if (sum)
      throw Error(description + ': Net mismatch. Check amounts and fees.')
  }
  const sums = totals(lines)
  checked(sums.debit)
  checked(sums.credit)
  if (!lines.length) issues.push('No balance-impacting activity found.')
  if (!date) issues.push('Missing or invalid journal date.')
  return {
    format,
    currency,
    date,
    id: id || format + ' ' + date,
    count: activities.length,
    lines,
    issues,
    notices,
    ...sums,
  }
}

function paypalAccount(type: string, gross: number) {
  if (/currency conversion/i.test(type)) return 'Currency conversion'
  if (/chargeback|dispute|reversal|hold/i.test(type)) return 'Chargebacks'
  if (/withdraw|bank deposit|sweep|transfer/i.test(type)) return 'Transfers'
  if (/refund/i.test(type)) return 'Refunds'
  if (/fee/i.test(type)) return 'PayPal fees'
  if (gross > 0 && /payment|checkout|sale|subscription/i.test(type))
    return 'Sales'
  return 'Adjustments'
}

type PayPalActivity = Activity & { transaction: string; reference: string }
function paypalCurrency(rows: PayPalActivity[]) {
  const codes = [...new Set(rows.map((r) => r.currency))]
  if (codes.length <= 1) return singleCurrency(codes)
  // Only discard fully offset foreign ledgers. Every conversion must have
  // an opposite leg in the same reporting currency, regardless of rate.
  const ledgers = new Map<
    string,
    { net: number; incoming: number; outgoing: number }
  >()
  for (const row of rows) {
    const ledger = ledgers.get(row.currency) || {
      net: 0,
      incoming: 0,
      outgoing: 0,
    }
    ledger.net = checked(ledger.net + row.net)
    if (row.postings[0][0] === 'Currency conversion') {
      if (row.net > 0) ledger.incoming++
      if (row.net < 0) ledger.outgoing++
    }
    ledgers.set(row.currency, ledger)
  }
  const candidates = codes.filter((code) => {
    const home = ledgers.get(code)!
    let incoming = 0,
      outgoing = 0
    for (const [other, l] of ledgers) {
      if (other === code) continue
      if (l.net || !(l.incoming + l.outgoing)) return false
      incoming += l.incoming
      outgoing += l.outgoing
    }
    return home.incoming === outgoing && home.outgoing === incoming
  })
  if (candidates.length !== 1) return singleCurrency(codes)
  // A reference may point to the original sale or the other conversion leg.
  // Check pairs by reference when both sides supply that information.
  const legs = rows.filter(
    (r) => r.postings[0][0] === 'Currency conversion' && r.net,
  )
  if (legs.every((r) => r.reference)) {
    const byId = new Map(legs.map((r) => [r.transaction, r]))
    const pairs = new Map<string, number>()
    for (const leg of legs) {
      const linked = byId.get(leg.reference)
      const ref =
        linked?.reference === leg.transaction
          ? [leg.transaction, leg.reference].sort()[0]
          : linked?.reference || leg.reference
      const key = JSON.stringify([
        ref,
        (leg.currency === candidates[0]) === leg.net > 0,
      ])
      pairs.set(
        key,
        (pairs.get(key) || 0) + (leg.currency === candidates[0] ? 1 : -1),
      )
    }
    if ([...pairs.values()].some(Boolean)) return singleCurrency(codes)
  }
  return candidates[0]
}

export function parsePayPal(text: string): Settlement {
  return paypalReport(readCSV(text))
}
function paypalReport(report: Report) {
  const rows = reportRows(report, [
    'date',
    'type',
    'status',
    'gross',
    'currency',
  ])
  const notices: string[] = []
  const active = rows.filter(
    ({ get }) =>
      /^(completed|settled)$/i.test(get('status')) &&
      !/^(memo|not applicable|n\/a)$/i.test(get('balance impact')),
  )
  if (rows.length !== active.length)
    notices.push(
      'Skipped ' +
        (rows.length - active.length) +
        ' non-completed or memo rows (including Not Applicable).',
    )
  const transactions = new Map<string, number>()
  const european = active.some(({ get }) =>
    /^(?:1[3-9]|[23]\d)\//.test(get('date')),
  )
  let date = ''
  const activities = active.map(
    ({ get, cents, number, currency }): PayPalActivity => {
      if (!currency) throw Error('Row ' + number + ': Missing currency')
      date ||= (european && dateISO(get('date'), 'dmy')) || dateISO(get('date'))
      const gross = cents('gross'),
        fee = cents('fee', 0)
      const type = get('type')
      const net = cents('net', checked(gross + fee))
      const id = get('transaction id')
      if (id) {
        // Use the same signed cents and defaults as posting. Currency separates FX legs.
        const key = JSON.stringify([id, type.toLowerCase(), currency, gross, fee, net])
        const first = transactions.get(key)
        if (first !== undefined)
          throw Error('Row ' + number + ': Duplicate PayPal activity from row ' + first)
        transactions.set(key, number)
      }
      // Validate foreign entries before removing offset currency legs.
      if (net !== gross + fee)
        throw Error('Row ' + number + ': PayPal net mismatch. Gross ' + fixed(gross) + ' plus signed fee ' + fixed(fee) + ' should equal net ' + fixed(net))
      return {
        currency,
        net,
        transaction: get('transaction id'),
        reference: get('reference txn id'),
        description: [
          type,
          get('name'),
          get('transaction id'),
          get('reference txn id'),
        ]
          .filter(Boolean)
          .join(' '),
        postings: [
          [paypalAccount(type, gross), gross],
          ['PayPal fees', fee],
        ],
      }
    },
  )
  const currency = paypalCurrency(activities)
  const home = activities.filter((a) => a.currency === currency)
  if (home.length !== activities.length)
    notices.push(
      'Foreign activity nets to zero. Only ' +
        currency +
        ' activity and conversion legs are posted.',
    )
  return settlement('PayPal', currency, date, home, notices, '')
}

export function parseShopify(text: string): Settlement {
  return shopifyReport(readCSV(text))
}
function shopifyReport(report: Report) {
  const summary = report.headers.some((h) => /^charges$/i.test(h))
  const rows = reportRows(
    report,
    summary
      ? ['payout date', 'charges', 'total', 'currency']
      : ['type', 'amount', 'currency'],
  )
  const currency = singleCurrency(rows.map((r) => r.currency))
  const notices: string[] = []
  const activities: Activity[] = []
  const payouts = new Map<string, { transfer?: number; activity: number }>()
  let skipped = 0,
    date = ''
  for (const { get, cents, number, currency } of rows) {
    if (
      /^(failed|cancelled|canceled|pending|unpaid|voided)$/i.test(
        get('payout status') || get('status'),
      )
    ) {
      skipped++
      continue
    }
    if (!currency) throw Error('Row ' + number + ': Missing currency')
    const type = get('type').toLowerCase().replace(/[ -]/g, '_')
    const key = get('payout id') || get('payout date')
    const payout = payouts.get(key) || { activity: 0 }
    payouts.set(key, payout)
    if (!summary && type === 'payout') {
      const transfer = get('net') ? cents('net') : cents('amount')
      payout.transfer = checked((payout.transfer ?? 0) + transfer)
      continue
    }
    date ||=
      dateISO(get('payout date')) ||
      dateISO(get('transaction date')) ||
      dateISO(get('available on'))
    const description =
      [
        get('payout id'),
        summary ? 'Payout ' + get('payout date') : get('type'),
        get('order'),
      ]
        .filter(Boolean)
        .join(' ') || 'Row ' + number
    let postings: Posting[]
    if (summary) {
      postings = [
        ['Sales', cents('charges', 0)],
        ['Refunds', -Math.abs(cents('refunds', 0))],
        ['Adjustments', cents('adjustments', 0)],
        ['Reserve', cents('reserved funds', 0)],
        ['Chargebacks', cents('disputes', 0)],
      ]
    } else {
      const account = /marketplace_sales_tax/.test(type)
        ? 'Tax'
        : /dispute|chargeback/.test(type)
          ? 'Chargebacks'
          : /reserve/.test(type)
            ? 'Reserve'
            : /refund/.test(type)
              ? 'Refunds'
              : /charge|sale/.test(type)
                ? 'Sales'
                : /fee/.test(type)
                  ? 'Processing fees'
                  : 'Adjustments'
      const amount = cents('amount')
      postings = [[account, account === 'Refunds' ? -Math.abs(amount) : amount]]
    }
    const gross = postings.reduce((sum, [, value]) => checked(sum + value), 0)
    const fee = Math.abs(cents(summary ? 'fees' : 'fee', 0))
    const net = summary ? cents('total') : cents('net', checked(gross - fee))
    postings.push(['Processing fees', net === gross + fee ? fee : -fee])
    activities.push({ currency, net, description, postings })
    payout.activity = checked(payout.activity + net)
  }
  if (skipped)
    notices.push(
      'Skipped ' + skipped + ' failed, canceled or unpaid payout rows.',
    )
  for (const [key, { transfer, activity }] of payouts) {
    if (transfer !== undefined && Math.abs(transfer) !== Math.abs(activity))
      notices.push(
        'Payout mismatch ' +
          key +
          '. Transfer total ' +
          fixed(transfer) +
          ', activity net ' +
          fixed(activity) +
          '. Only activity was posted.',
      )
  }
  const id =
    payouts.size === 1 && report.headers.some((h) => /^payout[ _]id$/i.test(h))
      ? [...payouts.keys()][0]
      : ''
  return settlement('Shopify', currency, date, activities, notices, id)
}

export function journal(text: string): Settlement {
  const report = readCSV(text)
  const { headers, rows, numbers, delimiter, quoted } = report
  const fields = headers.map((h) => h.toLowerCase().replaceAll('_', ' '))
  if (
    fields.includes('gross') &&
    fields.includes('date') &&
    fields.includes('status')
  )
    return paypalReport(report)
  if (
    fields.includes('payout date') ||
    fields.includes('payout status') ||
    (fields.includes('transaction date') &&
      fields.includes('type') &&
      fields.includes('amount'))
  )
    return shopifyReport(report)
  const keys = headers.map((h) => h.toLowerCase())
  const amazon = keys.includes('amount-type')
  if (
    !amazon &&
    !(keys.includes('type') || keys.includes('reporting_category'))
  )
    throw Error(
      'Expected Amazon, Stripe, PayPal Activity or Shopify Payouts headers.',
    )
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
      if (difference) {
        warn('Net mismatch of ' + fixed(difference))
        warn('Source amount ' + fixed(amount) + ' plus signed fee ' + fixed(expense) + ' differs from net ' + fixed(net))
      }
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
    notices: [],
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
    !isCalendarDate(j.date) ||
    !j.lines.length ||
    !j.balanced ||
    !totals(j.lines).balanced ||
    j.lines.some((l) => l.account === 'Other' || l.issue)
  )
}
function balancedPreview(j: Settlement, limit: number) {
  const lines = j.lines.slice(0, limit)
  if (lines.length < j.lines.length) {
    while (lines.length && !totals(lines).balanced) lines.pop()
    if (!lines.length)
      throw Error('No complete journal entry fits this preview.')
  }
  return lines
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
  const lines =
    j.format === 'PayPal' || j.format === 'Shopify'
      ? balancedPreview(j, limit)
      : j.lines.slice(0, limit)
  return csv([
    header.split(','),
    ...lines.map((l) => {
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
  const lines = balancedPreview(j, limit)
  const parts = balancedParts(lines, maxRows)
  return csvParts(
    'localledger-journal',
    parts.map((lines) =>
      exportJournal({ ...j, lines, ...totals(lines) }, map, 'xero'),
    ),
  )
}

export const qboJournal = (j: Settlement, map = defaults) =>
  exportJournal(j, map, 'qbo')
export const xeroJournal = (j: Settlement, map = defaults) =>
  exportJournal(j, map, 'xero')
export const saasantJournal = (j: Settlement, map = defaults) =>
  exportJournal(j, map, 'saasant')
export const xeroJournalParts = (j: Settlement, map = defaults) =>
  exportXeroBatches(j, map)
