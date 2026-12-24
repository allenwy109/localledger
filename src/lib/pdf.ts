import type { Tx } from './bank'
import { dateISO, money } from './common'
export type Item = { x: number; y: number; str: string; page?: number }
export const scannedMessage =
  'This looks like a scanned or image-only PDF. LocalLedger only reads text-based PDFs in the browser (no OCR).'
export function parseItems(items: Item[]) {
  if (items.map((i) => i.str.trim()).join('').length < 20)
    throw Error(scannedMessage)
  const lines: Item[][] = []
  for (const item of [...items].sort(
    (a, b) => (a.page || 0) - (b.page || 0) || b.y - a.y,
  )) {
    const last = lines.at(-1)
    if (last && last[0].page === item.page && Math.abs(last[0].y - item.y) <= 3)
      last.push(item)
    else lines.push([item])
  }
  const rows: Tx[] = []
  let debit: number | undefined,
    credit: number | undefined,
    hasBalance = false
  for (const line of lines) {
    const words = line
      .sort((a, b) => a.x - b.x)
      .flatMap((item) =>
        item.str
          .trim()
          .split(/\s+/)
          .filter(Boolean)
          .map((str) => ({ ...item, str })),
      )
    if (!words.length) continue
    const date = dateISO(words[0].str)
    if (!date) {
      for (const w of words) {
        if (/^(debits?|withdrawals?)$/i.test(w.str)) debit = w.x
        if (/^(credits?|deposits?)$/i.test(w.str)) credit = w.x
        if (/^balance$/i.test(w.str)) hasBalance = true
      }
      continue
    }
    const numbers = words
      .slice(1)
      .filter((w) => /\d[.,]\d\d[-)]?$/.test(w.str) && isFinite(money(w.str)))
    if (!numbers.length) continue
    const balance =
      numbers.length > 1 &&
      (hasBalance || debit === undefined || numbers.length === 3)
        ? money(numbers.pop()!.str)
        : undefined
    const field = numbers.at(-1)!
    let amount = money(field.str)
    if (debit !== undefined && credit !== undefined) {
      if (numbers.length === 2)
        amount = Math.abs(amount) - Math.abs(money(numbers[0].str))
      else if (Math.abs(field.x - debit) < Math.abs(field.x - credit))
        amount = -Math.abs(amount)
    }
    rows.push({
      date,
      description: words
        .slice(1, words.indexOf(numbers[0]))
        .map((w) => w.str)
        .join(' '),
      amount,
      balance,
    })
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
