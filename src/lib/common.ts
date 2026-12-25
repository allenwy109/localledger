import Papa from 'papaparse'

const monetaryHeader =
  /^(?:.*[-_ ])?(?:amount|debits?|credits?|paid[ _-](?:out|in)|balance|running bal\.?|gross|total|charges|refunds|adjustments|reserved funds|disputes|fees?|net|withdrawals?|deposits?|sum)(?:\s*\([a-z]{3}\))?$/i
const integerPart = /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)$/

// Keep one path per split count, marking ties instead of guessing.
function repair(headers: string[], row: string[], quoted: boolean[]) {
  const extra = row.length - headers.length
  if (extra <= 0 || extra > headers.length) return row
  type Path = { pairs: number[]; ambiguous: boolean }
  let paths = new Map<number, Path>([[0, { pairs: [], ambiguous: false }]])
  headers.forEach((header, i) => {
    const next = new Map<number, Path>()
    function offer(n: number, path: Path) {
      if (extra - n > headers.length - i - 1) return
      const old = next.get(n)
      if (!old) next.set(n, path)
      else next.set(n, { ...old, ambiguous: true })
    }
    for (const [n, path] of paths) {
      const k = i + n
      const monetary = monetaryHeader.test(header)
      if (!monetary || !row[k].trim() || Number.isFinite(money(row[k])))
        offer(n, path)
      if (
        monetary &&
        n < extra &&
        !quoted[k] &&
        !quoted[k + 1] &&
        integerPart.test(row[k].trim()) &&
        /^\d{2}$/.test(row[k + 1].trim())
      ) {
        offer(n + 1, {
          pairs: [...path.pairs, k],
          ambiguous: path.ambiguous,
        })
      }
    }
    paths = next
  })
  const best = paths.get(extra)
  // Only discard an export's trailing comma when no decimal repair fits.
  if (!best && extra === 1 && !row.at(-1)?.trim()) {
    quoted.pop()
    return row.slice(0, -1)
  }
  if (!best || best.ambiguous) return row
  const result = row.slice()
  for (const k of best.pairs.reverse()) {
    quoted.splice(k, 2, false)
    result.splice(k, 2, row[k] + ',' + row[k + 1])
  }
  return result
}

// Papa removes quotes. Walk the same raw record, skipping escaped quotes
// and embedded commas or newlines, to retain field boundaries for validation.
function quotedCells(raw: string, row: string[]) {
  let offset = 0
  return row.map((value) => {
    const quoted = raw[offset] === '"'
    if (quoted) {
      offset += value.length + (value.match(/"/g)?.length || 0) + 2
      while (/\s/.test(raw[offset] || '')) offset++
    } else offset += value.length
    offset++
    return quoted
  })
}

export function readCSV(text: string) {
  const data: string[][] = [],
    quoted: boolean[][] = [],
    numbers: number[] = []
  let cursor = 0,
    line = 1,
    delimiter = ''
  const input = text.replace(/^\uFEFF/, '')
  Papa.parse<string[]>(input, {
    delimitersToGuess: ['\t', ';', ',', '|'],
    step({ data: row, errors, meta }) {
      if (errors.some((e) => e.type === 'Quotes'))
        throw Error('Row ' + line + ': check CSV quotes.')
      delimiter = meta.delimiter
      if (row.length > 1 || row[0]?.trim()) {
        data.push(row)
        quoted.push(
          delimiter === ','
            ? quotedCells(input.slice(cursor, meta.cursor), row)
            : [],
        )
        numbers.push(line)
      }
      line += input.slice(cursor, meta.cursor).match(/\r\n?|\n/g)?.length || 0
      cursor = meta.cursor
    },
  })
  // Keep physical line numbers and quote flags aligned with the original records.
  const first = data[0]?.map((cell) => cell.trim()) || []
  const headerless =
    first.length === 5 &&
    dateISO(first[0]) &&
    Number.isFinite(money(first[1])) &&
    (first[2] === '*' || !first[2]) &&
    !!first[4]
  const runningTable = (row: string[]) =>
    /^date,description,amount,running (?:bal\.?|balance)$/i.test(
      row.map((cell) => cell.trim()).join(','),
    )
  let headerIndex = 0
  if (/^description,,summary (?:amt\.?|amount)$/i.test(first.join(','))) {
    const table = data.findIndex(runningTable)
    if (table >= 0) headerIndex = table
  }
  const headers = headerless
    ? ['Date', 'Amount', 'Status', 'Check Number', 'Description']
    : data[headerIndex]?.map((h) => h.trim())
  let start = headerless ? 0 : headerIndex + 1
  if (data.length <= start)
    throw Error('Check the header, quotes and data rows in your file.')
  const opening = data[start]
  if (
    runningTable(headers) &&
    opening.length === headers.length &&
    /^beginning balance as of\b/i.test(opening[1].trim()) &&
    !opening[2].trim()
  )
    start++
  const rows = data.slice(start)
  if (delimiter === ',')
    rows.forEach((row, i) => {
      rows[i] = repair(headers, row, quoted[start + i])
    })
  return {
    headers,
    rows,
    quoted: quoted.slice(start),
    delimiter,
    numbers: numbers.slice(start),
  }
}
export function widthError(
  row: string[],
  headers: string[],
  delimiter: string,
  quoted: boolean[] = [],
  bank?: { amount: number; debit: number; credit: number; balance: number },
) {
  function possibleSplit(i: number) {
    if (!bank)
      return (
        monetaryHeader.test(headers[i - 1]) && !monetaryHeader.test(headers[i])
      )
    const { debit, credit, balance } = bank
    if ((i - 1 === debit && i === credit) || (i - 1 === credit && i === debit))
      return money(row[debit]) !== 0 && money(row[credit]) !== 0
    const monetary = [bank.amount, debit, credit, balance]
    return (
      monetary.includes(i - 1) &&
      !monetary.includes(i) &&
      !monetaryHeader.test(headers[i])
    )
  }
  if (
    delimiter === ',' &&
    row.length === headers.length &&
    headers.some(
      (_, i) =>
        i > 0 &&
        !quoted[i] &&
        !quoted[i - 1] &&
        integerPart.test(row[i - 1].trim()) &&
        (bank ? /^\d{2}$/ : /^\d{1,2}$/).test(row[i].trim()) &&
        possibleSplit(i),
    )
  )
    return 'Ambiguous amount. Quote decimal commas or use semicolons.'

  return row.length === headers.length
    ? ''
    : `Expected ${headers.length} columns, found ${row.length}. Quote decimal commas or use semicolons.`
}
export function csv(rows: (string | number)[][]) {
  return Papa.unparse(rows)
}
export function money(raw: string) {
  if (!raw?.trim()) return NaN
  let s = raw
    .trim()
    .replace(/[\s$€£']/g, '')
    .replace(/^\((.*)\)$/, '-$1')
    .replace(/^(.+)-$/, '-$1')
  if (/^[+-]?\d+(?:\.\d{3})*,(?:\d{1,2}|\d{4,})$/.test(s))
    s = s.replaceAll('.', '').replace(',', '.')
  if (
    !/^[+-]?(?:\d+(?:,\d{3})*(?:\.\d*)?|\.\d+)$/.test(s) &&
    !/^[+-]?\d+,$/.test(s)
  )
    return NaN
  return Number(s.replaceAll(',', ''))
}
// Export dates are calendar days. Validate without converting to a local instant.
export function isCalendarDate(value: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
    return false
  const [year, month, day] = value.split('-').map(Number)
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return year > 0 && day > 0 && day <= days[month - 1]
}

export function dateISO(raw: string, order = 'auto') {
  const m = raw
    ?.trim()
    .match(/^(\d{4}|\d{1,2})([-./]?)(\d{1,2})\2(\d{4}|\d{2})(?=$|[T\s])/)
  if (!m) return ''
  let [, a, sep, b, c] = m
  if (a.length === 4) [a, c] = [c, a]
  else if (order === 'mdy' || (order === 'auto' && sep !== '.' && +a <= 12))
    [a, b] = [b, a]
  const iso = [
    c.length === 2 ? '20' + c : c,
    b.padStart(2, '0'),
    a.padStart(2, '0'),
  ].join('-')
  return isCalendarDate(iso) ? iso : ''
}

export function singleCurrency(values: Iterable<string | undefined>) {
  const codes = new Set<string>()
  for (const value of values) {
    const code = value?.trim().toUpperCase()
    if (code) codes.add(code)
  }
  if (codes.size > 1)
    throw Error(
      `Mixed currencies detected (${[...codes].join(', ')}). Split the report by currency before exporting.`,
    )
  return [...codes][0] || ''
}

export function csvParts(base: string, files: string[]) {
  return files.map((csv, i) => ({
    filename:
      base +
      (files.length > 1 ? `_part${i + 1}of${files.length}` : '') +
      '.csv',
    csv,
  }))
}
