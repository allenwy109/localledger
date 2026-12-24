import Papa from 'papaparse'

// Rejoin unquoted decimal commas only when the whole row has a unique
// best alignment. Prefer money columns over incidental adjacent numbers.
function repair(headers: string[], row: string[]) {
  const extra = row.length - headers.length
  if (extra <= 0 || extra > headers.length) return row
  type Path = { score: number; pairs: number[]; ambiguous: boolean }
  let paths = new Map<number, Path>([
    [0, { score: 0, pairs: [], ambiguous: false }],
  ])
  headers.forEach((header, i) => {
    const next = new Map<number, Path>()
    function offer(n: number, path: Path) {
      if (extra - n > headers.length - i - 1) return
      const old = next.get(n)
      if (!old || old.score < path.score) next.set(n, path)
      else if (old.score === path.score)
        next.set(n, { ...old, ambiguous: true })
    }
    for (const [n, path] of paths) {
      const k = i + n
      const monetary =
        /^(?:.*[-_ ])?(?:amount|debit|credit|balance|gross|fee|net|value|withdrawal|deposit)$/i.test(
          header,
        )
      if (!monetary || !row[k].trim() || Number.isFinite(money(row[k])))
        offer(n, path)
      if (
        n < extra &&
        /^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)$/.test(row[k].trim()) &&
        /^\d{2}$/.test(row[k + 1].trim()) &&
        !/date|\bid\b/i.test(header)
      ) {
        offer(n + 1, {
          score: path.score + Number(monetary),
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
  for (const k of best.pairs.reverse())
    result.splice(k, 2, row[k] + ',' + row[k + 1])
  return result
}

export function readCSV(text: string) {
  const data: string[][] = [],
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
        numbers.push(line)
      }
      line += input.slice(cursor, meta.cursor).match(/\r\n?|\n/g)?.length || 0
      cursor = meta.cursor
    },
  })
  if (data.length < 2)
    throw Error('Check the header, quotes and data rows in your file.')
  const headers = data.shift()!.map((h) => h.trim())
  const rows =
    delimiter === ',' ? data.map((row) => repair(headers, row)) : data
  return { headers, rows, numbers: numbers.slice(1) }
}
export function widthError(row: string[], headers: string[]) {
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
