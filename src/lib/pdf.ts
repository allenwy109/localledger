import type { Tx } from './bank'
import { dateISO, money } from './common'
export type Item = { x: number; y: number; str: string; page?: number }
export const scannedMessage =
  'This looks like a scanned or image-only PDF. LocalLedger only reads text-based PDFs in the browser (no OCR).'

const months = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ')
const named = String.raw`\b(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b\.?`
const monthDay = String.raw`(?:${named} \d{1,2}|\d{1,2} ${named})`
const prefix = new RegExp(
  String.raw`^(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{8}|\d{1,2}[-./]\d{1,2}(?:[-./](?:\d{4}|\d{2}))?|${monthDay}(?:,? \d{4})?)(?= |$)`,
  'i',
)
const shortSlash = /^(\d{1,2})\/(\d{1,2})$/
const fullDate = String.raw`(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4}|${monthDay},? \d{4})`
const periodDate = String.raw`(?:${fullDate}|${named} \d{4})`
const periodHeader = new RegExp(
  String.raw`^(?:(?:statement(?: period| date)?|billing (?:period|cycle)|period|date|from)\s*:?\s*)?(${periodDate}(?:\s*(?:[-\u2013\u2014]|to|through|until)\s*${periodDate})?)$`,
  'i',
)
const statementYear =
  /^(?:statement(?: period| date)?|period)\s*:?\s+((?:19|20)\d{2})$/i
const summaryLabel =
  /^((?:opening|beginning|previous|closing|ending|new|available|current|ledger|statement|account) balance|balance (?:forward|brought forward|carried forward|[bc]\/f)|grand total|subtotal|totals?(?: (?:debits?|credits?|withdrawals?|deposits?|fees?|charges?|payments?|amount|balance))?)\b/i
const summaryDate = new RegExp(
  String.raw`^(?:${fullDate}|${monthDay}|\d{1,2}[-/]\d{1,2})(?= |:|$)`,
  'i',
)
function summary(body: string, dated: boolean) {
  const label = body.match(summaryLabel)?.[1]
  // A bare Total after a date can be the entire merchant name.
  if (!label || (dated && /^total$/i.test(label))) return
  const total = /^(?:grand |sub)?total/i.test(label)
  let rest = body.slice(label.length).trim().replace(/^:\s*/, '')
  if (!total)
    rest = rest
      .replace(/^(?:as of|on)[: ]+/i, '')
      .replace(summaryDate, '')
      .replace(/^:?\s*/, '')
  const tokens = rest.split(' ').filter((v) => v && !/^[$€£]$/.test(v))
  // An integer in a dated merchant name (e.g. Total 123) is not a total.
  if (dated && total && tokens.some((v) => !numeric.test(v))) return
  const values = tokens.map(money)
  if (values.every(Number.isFinite))
    return { label, total, value: values.at(-1) }
}
const numeric = /(?:\d[.,]\d\d[-)]?$|[$€£][+-]?\d+$|\d[$€£]$)/
const isAmount = (w: { str: string }) =>
  numeric.test(w.str) && Number.isFinite(money(w.str))

function slashOrder(dateTokens: string[], lines: string[]) {
  let dmy = false,
    mdy = false
  const locale =
    /\b(?:DD\/MM\/(?:YYYY|YY)|EUR|GBP|IBAN|BIC|Sort Code|BSB|AUD|NZD|CHF)\b|[€£]/i
  for (const token of dateTokens) {
    // Exclude the month/day suffix of year-first dates.
    for (const [, a, b] of token.matchAll(
      /(?<![/])\b(\d{1,2})\/(\d{1,2})(?:\/(?:\d{4}|\d{2}))?\b(?!\/)/g,
    )) {
      if (+a > 12) dmy = true
      if (+b > 12) mdy = true
    }
  }
  if (dmy && mdy)
    throw Error(
      'Mixed date order in PDF. Check DD/MM and MM/DD dates before exporting.',
    )
  if (dmy || mdy) return dmy ? 'dmy' : 'mdy'
  return lines.some((line) => locale.test(line)) ? 'dmy' : undefined
}

function sectionDirection(text: string) {
  const title = text.replace(/\s*(?:\(?continued\)?|:)\s*$/i, '')
  if (
    /^(?:deposits and (?:other additions|credits)|payments,? credits,? and adjustments|payments and credits)$/i.test(
      title,
    )
  )
    return 1
  if (
    /^(?:withdrawals and (?:other subtractions|debits)|checks(?: paid)?|service fees|(?:standard )?purchases|fees(?: charged)?|transactions|interest charged)$/i.test(
      title,
    )
  )
    return -1
  return 0
}

function sectionSummary(text: string) {
  const label = text
    .replace(/\s+[$€£]?\s*[-+($€£\d][\d,.$€£) -]*$/, '')
    .replace(/^total\s+/i, '')
    .replace(/:$/, '')
  return (
    label !== text &&
    (sectionDirection(label) !== 0 ||
      /^(?:minimum payment due|credit limit|available credit|interest charges|payments|other credits|cash advances|balance transfers)$/i.test(
        label,
      ))
  )
}

const flowBreak =
  /^(?:page\s*\d+|bank of america\b|capital one\b|citi(?:bank)?\b|(?:24\/7 )?customer service\b|trans\.? date\b|billing (?:period|cycle)\b|\d+ of \d+|continued\b|cont'd|statement\b|account (?:summary|activity|number|ending|details)|transaction (?:details|history|activity)|checks? paid|deposits?\b|withdrawals?\b|debits?\b|credits?\b|(?:posting |transaction |post |value )?date\b|description\b|amount\b|balance\b|summary\b|member fdic|end of statement|www\.|iban\b|bic\b|sort code\b|dd\/mm|mm\/dd|\d+$)/i

function period(
  headers: string[],
  lines: string[],
  transactionDates: string[],
) {
  const contexts = headers
    .map((h) => h.match(periodHeader)?.[1] || h.match(statementYear)?.[1] || '')
    .filter((context) => {
      const dates = context.match(
        /\b(?:\d{4}[-./]\d{1,2}[-./]\d{1,2}|\d{1,2}[-./]\d{1,2}[-./]\d{4})\b/g,
      )
      return (
        !dates ||
        dates.every(
          (date) =>
            dateISO(date) || dateISO(date, 'mdy') || dateISO(date, 'dmy'),
        )
      )
    })
  const evidence = [...transactionDates, ...contexts]
  // A yearless prefix must not change the order of year-qualified slash dates.
  const hasFullSlash = evidence.some((token) =>
    /\b\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2})\b/.test(token),
  )
  const order = slashOrder(
    hasFullSlash
      ? evidence.filter((token) => !shortSlash.test(token))
      : evidence,
    lines,
  )
  const text =
    contexts.find((h) => /\d{4}.*\d{4}/.test(h)) || contexts.find(Boolean) || ''
  const years = text.match(/\b(?:19|20)\d{2}\b/g) || []
  const dates = [...text.matchAll(/\b(\d{1,2})([./-])(\d{1,2})\2\d{4}\b/g)]
  const dmy =
    dates[0]?.[2] === '.' ||
    (dates[0]?.[2] === '/' ? order === 'dmy' : dates.some((d) => +d[1] > 12))
  const namedMonths = text.match(new RegExp(named, 'gi'))
  const firstMonth = namedMonths?.[0]
  const start = firstMonth
    ? months.indexOf(firstMonth.slice(0, 3).toLowerCase()) + 1
    : dates.length
      ? +dates[0][dmy ? 3 : 1]
      : Number(text.match(/\d{4}[-./](\d{1,2})/)?.[1] || 12)
  const singleMonth =
    namedMonths?.length === 2 &&
    namedMonths[0].slice(0, 3).toLowerCase() ===
      namedMonths[1].slice(0, 3).toLowerCase()
  // Preserve the named-month hint for short dates, consistently across the PDF.
  const namedDayFirst =
    singleMonth &&
    !hasFullSlash &&
    transactionDates.some((date) => {
      const short = date.match(shortSlash)
      return short && +short[1] !== start && +short[2] === start
    })
  const slash = order ?? (namedDayFirst ? 'dmy' : 'mdy')
  return { year: years[0], end: years.at(-1), start, dmy, singleMonth, slash }
}
function resolveDate(
  raw: string,
  p: ReturnType<typeof period>,
  errors: string[],
) {
  const month = raw.match(/[a-z]+/i)
  if (
    !month &&
    ((raw.length === 8 && !/\D/.test(raw)) || raw.split(/[-./]/).length === 3)
  )
    return dateISO(raw, raw.includes('/') ? p.slash : 'auto')
  const parts = raw.match(/\d+/g)!.map(Number)
  const dayFirst =
    raw.includes('.') ||
    (raw.includes('/')
      ? p.slash === 'dmy'
      : parts[0] > 12 ||
        (parts[1] <= 12 && (p.dmy || (p.singleMonth && parts[1] === p.start))))
  const m = month
    ? months.indexOf(month[0].slice(0, 3).toLowerCase()) + 1
    : parts[dayFirst ? 1 : 0]
  const day = month ? parts[0] : parts[dayFirst ? 0 : 1]
  const year = (month && parts[1]) || (m < p.start ? p.end : p.year)
  if (!year) {
    errors.push('date has no year and the statement period was not found')
    return ''
  }
  return dateISO(`${year}-${m}-${String(day).padStart(2, '0')}`)
}

const transactionColumn =
  /\b(?:trans?|transaction|sale|purchase)\.? (?:date|dt)\b/i
const postingColumn = /\bpost(?:ing|ed)?\.? (?:date|dt)\b/i
const hasDateColumns = (text: string) =>
  transactionColumn.test(text) && postingColumn.test(text)
const dateShape = (token: string) =>
  token.replace(/\d+/g, '#').replace(/[a-z]+\.?/gi, 'M')

export function parseItems(items: Item[]) {
  const lines: Item[][] = []
  for (const item of [...items]
    .filter((i) => i.str.trim())
    .sort((a, b) => (a.page || 0) - (b.page || 0) || b.y - a.y)) {
    const last = lines.at(-1)
    if (last && last[0].page === item.page && Math.abs(last[0].y - item.y) <= 3)
      last.push(item)
    else lines.push([item])
  }
  const records = lines.map((line, i) => {
    const words: { str: string; x: number }[] = []
    for (const item of line.sort((a, b) => a.x - b.x)) {
      for (let str of item.str.trim().split(/\s+/)) {
        // A currency symbol may be a separate PDF text run.
        const prior = words.at(-1)
        if (prior && /^[$€£]$/.test(prior.str) && Number.isFinite(money(str))) {
          words.pop()
          str = prior.str + str
        }
        const sign = words.at(-1)?.str
        if (
          (sign === '-' || sign === '+') &&
          isAmount({ str }) &&
          !/[+()-]/.test(str)
        ) {
          words.pop()
          str = sign + str
        }
        words.push({ str, x: item.x })
      }
    }
    const last = words.at(-1)!
    if (/^cr$/i.test(last.str) && words.length > 1 && isAmount(words.at(-2)!)) {
      words.pop()
      const amount = words.at(-1)!
      amount.str = '+' + Math.abs(money(amount.str)).toFixed(2)
    } else if (
      /[\d)]cr$/i.test(last.str) &&
      isAmount({ str: last.str.slice(0, -2) })
    )
      last.str = '+' + Math.abs(money(last.str.slice(0, -2))).toFixed(2)
    const text = words.map((w) => w.str).join(' ')
    const hasAmount = words.some(isAmount)
    let raw = words.every(isAmount) ? '' : text.match(prefix)?.[0] || ''
    // Reserve the common merchant phrase, but keep 24/07 and 24/7/26.
    if (raw === '24/7' || (!hasAmount && shortSlash.test(raw))) raw = ''
    const body = text.slice(raw.length).trim()
    const skip =
      !raw && hasAmount && sectionSummary(body)
        ? { label: body, total: true, value: money(last.str) }
        : summary(body, !!raw)
    const header =
      periodHeader.test(text) ||
      statementYear.test(text) ||
      (!raw && !hasAmount)
    return {
      words,
      text,
      raw,
      body,
      header,
      hasAmount,
      skip,
      sourceRow: i + 1,
      page: line[0].page,
    }
  })
  if (
    !records.some((r) => r.raw || r.skip || !r.header) &&
    items.map((i) => i.str.trim()).join('').length < 20
  )
    throw Error(scannedMessage)
  const candidates = records.filter(
    (r) => r.raw && r.hasAmount && !r.header && !r.skip,
  )
  const statement = period(
    records.filter((r) => r.header && !r.skip).map((r) => r.text),
    records.map((r) => r.text),
    candidates.map((r) => r.raw),
  )
  const explicitDual = records.some(({ text }) => hasDateColumns(text))
  function postingToken(raw: string, body: string, date: string) {
    const token = raw && body.match(prefix)?.[0]
    if (
      !token ||
      token === '24/7' ||
      dateShape(raw) !== dateShape(token) ||
      isAmount({ str: token })
    )
      return ''
    const posted = resolveDate(token, statement, [])
    if (!posted) return ''
    if (explicitDual) return token
    // Compare resolved ISO dates so a posting can cross the year boundary.
    const days = (Date.parse(posted) - Date.parse(date)) / 86400000
    return days >= -3 && days <= 14 ? token : ''
  }
  function inferDualLayout() {
    let plausible = 0
    for (const { raw, body } of candidates) {
      const token = postingToken(raw, body, resolveDate(raw, statement, []))
      if (!token) continue
      if (candidates.length === 1) {
        const next = body.slice(token.length).trim().split(' ')[0]
        return !!next && !isAmount({ str: next })
      }
      plausible++
    }
    // A strict majority requires both rows in a two-row statement.
    return plausible >= 2 && plausible > candidates.length / 2
  }
  const dualLayout = explicitDual || inferDualLayout()
  const rows: Tx[] = []
  let debit: number | undefined,
    credit: number | undefined,
    section = 0,
    hasBalance = false
  let continuation: Tx | undefined
  let previous: number | undefined
  const cents = (n: number) => Math.round(n * 100)
  for (const [i, record] of records.entries()) {
    const { words, raw, body, header, sourceRow } = record
    let { skip } = record
    const prior = records[i - 1]?.skip
    if (prior && prior.value === undefined && !raw) {
      // Route a split balance through the same checks as an inline balance.
      const fields = words.filter((w) => !/^[$€£]$/.test(w.str))
      if (fields.length === 1 && isAmount(fields[0]))
        skip = { ...prior, value: money(fields[0].str) }
    }
    if (record.page !== records[i - 1]?.page || skip || !header)
      continuation = undefined
    if (skip) {
      const { label, total, value } = skip
      // Available funds can include holds outside the posted ledger.
      if (total || value === undefined || /^available/i.test(label)) continue
      const balance = cents(value)
      const opening =
        /^(opening|beginning|previous|balance (?:b|forward))/i.test(label)
      if (previous !== undefined && previous !== balance && rows.length) {
        rows
          .at(-1)!
          .errors!.push(
            `${opening ? 'Opening' : 'Closing'} balance mismatch on Row ${sourceRow}`,
          )
      }
      if (opening) previous = balance
      else if (rows.length) rows.at(-1)!.balance ??= value
      continue
    }
    if (header) {
      const direction = sectionDirection(record.text)
      if (direction) {
        section = direction
        debit = credit = undefined
        continuation = undefined
        hasBalance = false
        continue
      }
      if (
        raw ||
        periodHeader.test(body) ||
        shortSlash.test(body) ||
        flowBreak.test(body) ||
        hasDateColumns(body) ||
        summaryLabel.test(body)
      )
        continuation = undefined
      if (continuation) {
        continuation.description = (
          continuation.description +
          ' ' +
          body
        ).trim()
        if (sourceRow - continuation.sourceRow! >= 3) continuation = undefined
        continue
      }
      for (const w of words) {
        if (/^(debits?|withdrawals?)$/i.test(w.str)) debit = w.x
        if (/^(credits?|deposits?)$/i.test(w.str)) credit = w.x
        if (
          /^balance$/i.test(w.str) &&
          /\b(?:date|description|amount|debits?|credits?|withdrawals?|deposits?)\b/i.test(
            body,
          )
        )
          hasBalance = true
      }
      continue
    }
    const errors: string[] = []
    const date = raw ? resolveDate(raw, statement, errors) : ''
    if (!date && !errors.length)
      errors.push('transaction date missing or unreadable')
    const posted = dualLayout && postingToken(raw, body, date)
    const offset = raw
      ? raw.split(' ').length + (posted ? posted.split(' ').length : 0)
      : 0
    const fields = words.slice(offset)
    const numbers = fields.filter(isAmount)
    const description = fields
      .slice(0, numbers.length ? fields.indexOf(numbers[0]) : fields.length)
      .map((w) => w.str)
      .join(' ')
    const balance =
      numbers.length > 1 &&
      (hasBalance ||
        credit === undefined ||
        debit === undefined ||
        numbers.length === 3)
        ? money(numbers.pop()!.str)
        : undefined
    const field = numbers.at(-1)
    function signedAmount(token: string, direction: number) {
      const value = money(token)
      if (/[+()-]/.test(token)) {
        if (
          (debit !== undefined || credit !== undefined) &&
          direction * value < 0
        )
          errors.push('Explicit sign conflicts with debit or credit column')
        return value
      }
      return direction < 0 ? -value : value
    }
    let amount = NaN
    if (!field) errors.push('Could not parse transaction amount')
    else if (debit !== undefined && credit !== undefined) {
      if (numbers.length === 2)
        amount = signedAmount(numbers[0].str, -1) + signedAmount(field.str, 1)
      else {
        const distance = Math.abs(field.x - debit) - Math.abs(field.x - credit)
        amount = signedAmount(field.str, Math.sign(distance))
      }
    } else {
      const direction =
        debit !== undefined ? -1 : credit !== undefined ? 1 : section
      amount = signedAmount(field.str, direction)
      if (
        direction === 0 &&
        !/[+()-]/.test(field.str) &&
        numbers.length === 1 &&
        balance !== undefined &&
        previous !== undefined &&
        Math.abs(cents(balance) - previous) === Math.abs(cents(amount))
      )
        amount = Math.sign(cents(balance) - previous) * Math.abs(amount)
    }
    if (balance !== undefined) {
      if (previous !== undefined && previous + cents(amount) !== cents(balance))
        errors.push('Running balance mismatch')
      previous = cents(balance)
    } else if (hasBalance && field)
      errors.push('Missing running balance or amount')
    else if (previous !== undefined && field) previous += cents(amount)
    const tx = { date, description, amount, balance, sourceRow, errors }
    rows.push(tx)
    if (date && field) continuation = tx
  }
  return rows
}
export async function extract(data: ArrayBuffer) {
  const pdf = await import('pdfjs-dist')
  pdf.GlobalWorkerOptions.workerSrc = '/pdf.worker.min.mjs'
  const task = pdf.getDocument({ data, useWorkerFetch: false })
  const items: Item[] = []
  try {
    const doc = await task.promise
    for (let page = 1; page <= doc.numPages; page++) {
      const content = await (await doc.getPage(page)).getTextContent()
      for (const t of content.items)
        if ('str' in t)
          items.push({ x: t.transform[4], y: t.transform[5], str: t.str, page })
    }
    return parseItems(items)
  } finally {
    await task.destroy()
  }
}
