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
const summary =
  /^(?:(?:opening|beginning|previous|closing|ending|new) balance|balance (?:brought forward|carried forward|[bc]\/f)|totals?)\b/i
const numeric = /\d[.,]\d\d[-)]?$/

function period(headers: string[]) {
  const text =
    headers.find((h) => /\b(?:19|20)\d{2}\b.*\b(?:19|20)\d{2}\b/.test(h)) ||
    headers.find(
      (h) => /period|statement/i.test(h) && /\b(?:19|20)\d{2}\b/.test(h),
    ) ||
    headers.find((h) => /\b(?:19|20)\d{2}\b/.test(h)) ||
    ''
  const years = text.match(/\b(?:19|20)\d{2}\b/g) || []
  const dates = [...text.matchAll(/\b(\d{1,2})[./-](\d{1,2})[./-]\d{4}\b/g)]
  const dmy = dates.some((d) => +d[1] > 12)
  const namedMonths = text.match(new RegExp(named, 'gi'))
  const firstMonth = namedMonths?.[0]
  const start = firstMonth
    ? months.indexOf(firstMonth.slice(0, 3).toLowerCase()) + 1
    : dates.length
      ? +dates[0][dmy ? 2 : 1]
      : Number(text.match(/\d{4}[-./](\d{1,2})/)?.[1] || 12)
  const singleMonth =
    namedMonths?.length === 2 &&
    namedMonths[0].slice(0, 3).toLowerCase() ===
      namedMonths[1].slice(0, 3).toLowerCase()
  return { year: years[0], end: years.at(-1), start, dmy, singleMonth }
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
    return dateISO(raw)
  const parts = raw.match(/\d+/g)!.map(Number)
  const dayFirst =
    parts[0] > 12 ||
    (parts[1] <= 12 && (p.dmy || (p.singleMonth && parts[1] === p.start)))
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
    const words = line
      .sort((a, b) => a.x - b.x)
      .flatMap((item) =>
        item.str
          .trim()
          .split(/\s+/)
          .map((str) => ({ str, x: item.x })),
      )
    const text = words.map((w) => w.str).join(' ')
    const raw = text.match(prefix)?.[0] || ''
    const body = text.slice(raw.length).trim()
    const header =
      !raw ||
      (!body && /\d{4}/.test(raw)) ||
      (prefix.test(body.replace(/^(?:-|to|through)\s+/i, '')) &&
        /^(?:-|to|through)\s/i.test(body))
    return { words, text, raw, body, header, sourceRow: i + 1 }
  })
  if (
    !records.some((r) => r.raw) &&
    items.map((i) => i.str.trim()).join('').length < 20
  )
    throw Error(scannedMessage)
  const statement = period(
    records.filter((r) => r.header && !summary.test(r.body)).map((r) => r.text),
  )
  const rows: Tx[] = []
  let debit: number | undefined,
    credit: number | undefined,
    hasBalance = false
  let previous: number | undefined
  const cents = (n: number) => Math.round(n * 100)
  for (const { words, raw, body, header, sourceRow } of records) {
    const label = body.match(summary)?.[0]
    if (label) {
      if (/^total/i.test(label)) continue
      const value = body.split(' ').map(money).filter(Number.isFinite).at(-1)
      if (value === undefined) continue
      const balance = cents(value)
      const opening = /^(opening|beginning|previous|balance b)/i.test(label)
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
      for (const w of words) {
        if (/^(debits?|withdrawals?)$/i.test(w.str)) debit = w.x
        if (/^(credits?|deposits?)$/i.test(w.str)) credit = w.x
        if (
          /^balance$/i.test(w.str) &&
          /\b(?:date|description|amount|debits?|credits?)\b/i.test(body)
        )
          hasBalance = true
      }
      continue
    }
    const errors: string[] = []
    const date = resolveDate(raw, statement, errors)
    const fields = words.slice(raw.split(' ').length)
    const numbers = fields.filter(
      (w) => numeric.test(w.str) && isFinite(money(w.str)),
    )
    const description = fields
      .slice(0, numbers.length ? fields.indexOf(numbers[0]) : fields.length)
      .map((w) => w.str)
      .join(' ')
    const balance =
      numbers.length > 1 &&
      (hasBalance || debit === undefined || numbers.length === 3)
        ? money(numbers.pop()!.str)
        : undefined
    const field = numbers.at(-1)
    let amount = field ? money(field.str) : NaN
    if (!field) errors.push('Could not parse transaction amount')
    else if (debit !== undefined && credit !== undefined) {
      if (numbers.length === 2)
        amount = Math.abs(amount) - Math.abs(money(numbers[0].str))
      else if (Math.abs(field.x - debit) < Math.abs(field.x - credit))
        amount = -Math.abs(amount)
    }
    if (balance !== undefined) {
      if (previous !== undefined && previous + cents(amount) !== cents(balance))
        errors.push('Running balance mismatch')
      previous = cents(balance)
    } else if (hasBalance && field)
      errors.push('Missing running balance or amount')
    else if (previous !== undefined && field) previous += cents(amount)
    rows.push({ date, description, amount, balance, sourceRow, errors })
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
