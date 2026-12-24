import Papa from 'papaparse'

const monetaryHeader =
  /^(?:.*[-_ ])?(?:amount|debits?|credits?|paid[ _-](?:out|in)|balance|gross|fees?|net|withdrawals?|deposits?|sum)(?:\s*\([a-z]{3}\))?$/i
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
  if (data.length < 2)
    throw Error('Check the header, quotes and data rows in your file.')
  const headers = data.shift()!.map((h) => h.trim())
  quoted.shift()
  const rows =
    delimiter === ','
      ? data.map((row, i) => repair(headers, row, quoted[i]))
      : data
  return { headers, rows, quoted, delimiter, numbers: numbers.slice(1) }
}
export function widthError(
  row: string[],
  headers: string[],
  delimiter: string,
  quoted: boolean[] = [],
  bank?: { amount: number; debit: number; credit: number; balance: number },
  previousBalance = NaN,
  amount = NaN,
) {
  function possibleSplit(i: number) {
    if (!bank)
      return (
        monetaryHeader.test(headers[i - 1]) && !monetaryHeader.test(headers[i])
      )
    const { debit, credit, balance } = bank
    if (
      (i - 1 === debit && i === credit) ||
      (i - 1 === credit && i === debit)
    )
      return money(row[debit]) !== 0 && money(row[credit]) !== 0
    if (i === balance && [bank.amount, debit, credit].includes(i - 1))
      return (
        !Number.isFinite(previousBalance) ||
        !Number.isFinite(amount) ||
        Math.round((previousBalance + amount) * 100) !==
          Math.round(Number(row[i]) * 100)
      )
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
  return !isNaN(Date.parse(iso)) && new Date(iso).toISOString().startsWith(iso)
    ? iso
    : ''
}
