import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { csv, dateISO, money, readCSV, widthError } from './common'
export type Tx = {
  date: string
  amount: number
  description: string
  payee?: string
  balance?: number
  fitid?: string
  sourceRow?: number
  errors?: string[]
}
export type Transactions = Tx[] & { notice?: string }
export function transactionErrors(rows: Tx[]) {
  if (!rows.length) return ['No transactions to export.']
  return rows.flatMap((t, i) => {
    const errors = [...(t.errors || [])]
    if (
      (!t.date || dateISO(t.date) !== t.date) &&
      !errors.some((e) => /date/i.test(e))
    )
      errors.push('Missing or invalid date')
    if (!Number.isFinite(t.amount) && !errors.some((e) => /amount/i.test(e)))
      errors.push('Missing or invalid amount')
    return errors.map((e) => 'Row ' + (t.sourceRow ?? i + 1) + ': ' + e)
  })
}
export const formats = ['CSV', 'OFX', 'QBO', 'MT940', 'CAMT.053']
const patterns = {
  date: /date|booked|(?:^|[^a-z])dt(?:$|[^a-z])/i,
  amount: /amount|(?:^|[ _-])(?:value|sum)(?:$|[ _-])/i,
  debit: /debit|withdraw|paid out/i,
  credit: /credit|deposit|paid in/i,
  description: /description|memo|details|narrative|reference/i,
  payee: /payee|name/i,
  balance: /balance/i,
  fitid: /fitid|transaction id/i,
}
export type Mapping = Record<keyof typeof patterns, number>
export function columns(headers: string[], rows: string[][] = []) {
  const map = Object.fromEntries(
    Object.entries(patterns).map(([key, p]) => [
      key,
      headers.findIndex((h) => p.test(h)),
    ]),
  ) as Mapping
  const eligible = (h: string, i: number) => {
    if (patterns.date.test(h) || patterns.balance.test(h)) return false
    let hasDate = false
    for (const row of rows) {
      const value = row[i]?.trim()
      if (!value) continue
      if (!/^\d{8}$/.test(value) || !dateISO(value)) return true
      hasDate = true
    }
    return !hasDate
  }
  for (const k of ['debit', 'credit'] as const)
    map[k] = headers.findIndex((h, i) => patterns[k].test(h) && eligible(h, i))
  map.amount = headers.findIndex(
    (h, i) => /^amount$/i.test(h) && eligible(h, i),
  )
  if (map.amount < 0)
    map.amount = headers.findIndex(
      (h, i) =>
        patterns.amount.test(h) &&
        eligible(h, i) &&
        !patterns.debit.test(h) &&
        !patterns.credit.test(h),
    )
  return map
}
export function mapped(
  { rows, headers, numbers, delimiter }: ReturnType<typeof readCSV>,
  map = columns(headers, rows),
  order = 'auto',
): Tx[] {
  return rows.map((row, i) => {
    const errors: string[] = []
    const width = widthError(row, headers, delimiter)
    if (width) errors.push(width)
    if (map.date < 0) errors.push('Map a date column')
    if (map.amount < 0 && map.debit < 0 && map.credit < 0)
      errors.push('Map an amount or debit/credit column')
    if (
      map.date >= 0 &&
      (map.amount >= 0 ? [map.amount] : [map.debit, map.credit]).includes(
        map.date,
      )
    )
      errors.push('Map date and amount to different columns')
    if (map.amount < 0 && map.debit >= 0 && map.debit === map.credit)
      errors.push('Map debit and credit to different columns')
    const balance = money(row[map.balance])
    const debit = row[map.debit]?.trim(),
      credit = row[map.credit]?.trim()
    return {
      sourceRow: numbers[i],
      errors,
      date: dateISO(row[map.date], order),
      description: row[map.description] || row[map.payee] || '',
      payee: row[map.payee],
      fitid: row[map.fitid],
      balance: isFinite(balance) ? balance : undefined,
      amount: width
        ? NaN
        : map.amount >= 0
          ? money(row[map.amount])
          : debit || credit
            ? Math.abs(money(credit || '0')) - Math.abs(money(debit || '0'))
            : NaN,
    }
  })
}
export function detect(s: string) {
  return /<OFX>/i.test(s)
    ? /INTU.BID/i.test(s)
      ? 'QBO'
      : 'OFX'
    : /^:61:/m.test(s)
      ? 'MT940'
      : /<(?:\w+:)?(?:Document|BkToCstmrStmt)\b/.test(s)
        ? 'CAMT.053'
        : 'CSV'
}
const xml = (s: string) =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;')
const tag = (s: string, key: string) =>
  (s.match(new RegExp('<' + key + '>([^<\\r\\n]*)', 'i'))?.[1] || '')
    .trim()
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&amp;', '&')
export function parseBank(s: string, format = detect(s)): Transactions {
  if (format === 'CSV') return mapped(readCSV(s))
  if (format === 'MT940') {
    let balance: number | undefined
    const result: Tx[] = []
    let current: Tx | undefined
    for (const [index, line] of s.split(/\r\n?|\n/).entries()) {
      const close = line.match(/^:62[FM]:([CD])\d{6}[A-Z]{3}([\d,]+)/)
      if (close && result.length)
        result.at(-1)!.balance = money(close[2]) * (close[1] === 'D' ? -1 : 1)
      const open = line.match(/^:60[FM]:([CD])\d{6}[A-Z]{3}([\d,]+)/)
      if (open) balance = money(open[2]) * (open[1] === 'D' ? -1 : 1)
      const m = line.match(
        /^:61:(\d{6})(?:\d{4})?(R?[CD])[A-Z]?([\d,]+)[A-Z]\w{3}([^/]*)/,
      )
      if (line.startsWith(':61:')) {
        const date = m
          ? dateISO((+m[1].slice(0, 2) > 69 ? '19' : '20') + m[1])
          : ''
        const amount = m ? money(m[3]) * (/^(D|RC)$/.test(m[2]) ? -1 : 1) : NaN
        if (!m || !date || !Number.isFinite(amount)) {
          current = undefined
          balance = undefined
          result.push({
            date,
            amount,
            sourceRow: index + 1,
            description: line,
            errors: ['Malformed MT940 :61: transaction on line ' + (index + 1)],
          })
          continue
        }
        if (balance !== undefined) balance = +(balance + amount).toFixed(2)
        current = {
          date,
          amount,
          fitid: m[4],
          description: '',
          balance,
          sourceRow: index + 1,
        }
        result.push(current)
      } else if (current && line.startsWith(':86:'))
        current.description = line.slice(4)
      else if (
        current?.description &&
        line &&
        !line.startsWith(':') &&
        line !== '-'
      )
        current.description += ' ' + line.trim()
    }
    return result
  }
  if (format === 'CAMT.053') {
    if (/<!DOCTYPE/i.test(s) || XMLValidator.validate(s) !== true)
      throw Error('Invalid statement XML.')
    const doc = new XMLParser({
      removeNSPrefix: true,
      parseTagValue: false,
      isArray: (name) => name === 'Ntry' || name === 'Stmt' || name === 'Bal',
    }).parse(s)
    const first = (value: any) => (Array.isArray(value) ? value[0] : value)
    const rows: Transactions = []
    let pending = 0,
      entry = 0
    for (const stmt of doc.Document?.BkToCstmrStmt?.Stmt || []) {
      const start = rows.length
      for (const e of stmt.Ntry || []) {
        entry++
        const status = e.Sts?.Cd ?? e.Sts
        if (status === 'PDNG') pending++
        if (status !== 'BOOK') continue
        const tx = first(first(e.NtryDtls)?.TxDtls)
        rows.push({
          sourceRow: entry,
          date: dateISO(e.BookgDt?.Dt || e.BookgDt?.DtTm),
          amount:
            e.CdtDbtInd === 'DBIT'
              ? -money(e.Amt)
              : e.CdtDbtInd === 'CRDT'
                ? money(e.Amt)
                : NaN,
          errors: ['DBIT', 'CRDT'].includes(e.CdtDbtInd)
            ? []
            : ['Missing or invalid CdtDbtInd for amount direction'],
          description: first(tx?.RmtInf?.Ustrd) || e.AddtlNtryInf || '',
          fitid: e.NtryRef || e.AcctSvcrRef,
          payee: tx?.RltdPties?.Dbtr?.Nm || tx?.RltdPties?.Cdtr?.Nm,
        })
      }
      const closing = stmt.Bal?.find((b: any) => b.Tp?.CdOrPrtry?.Cd === 'CLBD')
      if (rows.length > start && closing && isFinite(money(closing.Amt)))
        rows.at(-1)!.balance =
          money(closing.Amt) * (closing.CdtDbtInd === 'DBIT' ? -1 : 1)
    }
    if (pending) rows.notice = pending + ' pending (PDNG) entries skipped'
    return rows
  }
  const result = s
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((piece) => {
      const t = piece.split(/<\/STMTTRN>/i)[0]
      return {
        date: dateISO(tag(t, 'DTPOSTED').slice(0, 8)),
        amount: money(tag(t, 'TRNAMT')),
        description: tag(t, 'MEMO') || tag(t, 'NAME'),
        payee: tag(t, 'NAME'),
        fitid: tag(t, 'FITID'),
      }
    })
  const closing = money(tag(s, 'BALAMT'))
  if (result.length && isFinite(closing))
    Object.assign(result[result.length - 1], { balance: closing })
  return result
}
// FNV-1a over the exported tuple, with a separate counter for identical rows.
function transactionIds(rows: Tx[], currency: string) {
  const occurrences = new Map<string, number>()
  const refs = rows.map((t) => t.fitid?.trim() || '')
  const keys = rows.map((t) =>
    JSON.stringify([
      t.date,
      t.amount.toFixed(2),
      t.description.trim().replace(/\s+/g, ' '),
      currency,
    ]),
  )
  // Rows are chronological. Preserve the latest source reference when
  // earlier distinct rows are inserted. Indistinguishable copies all need IDs.
  const last = new Map<string, number>()
  refs.forEach((ref, i) => last.set(ref, i))
  const repeated = new Set<string>()
  refs.forEach((ref, i) => {
    const owner = last.get(ref)!
    if (owner !== i && keys[owner] === keys[i]) repeated.add(ref)
  })
  const used = new Set(refs)
  return refs.map((ref, i) => {
    if (
      ref &&
      !/^NONREF(?:\/\/.*)?$/i.test(ref) &&
      last.get(ref) === i &&
      !repeated.has(ref)
    )
      return ref
    const key = keys[i]
    const n = (occurrences.get(key) || 0) + 1
    occurrences.set(key, n)
    let hash = 14695981039346656037n
    for (let j = 0; j < key.length; j++)
      hash = BigInt.asUintN(
        64,
        (hash ^ BigInt(key.charCodeAt(j))) * 1099511628211n,
      )
    const base = 'LL' + hash.toString(36) + (n > 1 ? '-' + n : '')
    let id = base,
      suffix = 0
    while (used.has(id)) id = base + '-' + ++suffix
    used.add(id)
    return id
  })
}
export function serialize(
  rows: Tx[],
  format: string,
  currency = 'USD',
  account = '00000000',
  bank = '000000000',
) {
  if (transactionErrors(rows).length)
    throw Error('Export blocked. Resolve transaction errors first.')
  if (format === 'CSV')
    return csv([
      ['Date', 'Description', 'Amount', 'Balance', 'Payee', 'FITID'],
      ...rows.map((t) => [
        t.date,
        t.description,
        t.amount.toFixed(2),
        t.balance?.toFixed(2) ?? '',
        t.payee || '',
        t.fitid || '',
      ]),
    ])
  const list = [...rows].sort((a, b) => a.date.localeCompare(b.date))
  const start = list[0].date,
    end = list.at(-1)!.date,
    compact = (s: string) => s.replaceAll('-', '')
  const sum = list.reduce((a, t) => a + Math.round(t.amount * 100), 0) / 100
  const closing = list.at(-1)!.balance,
    opening = closing === undefined ? undefined : closing - sum
  const ids = transactionIds(list, currency)
  const mark = (n: number) => (n < 0 ? 'D' : 'C'),
    decimal = (n: number) => Math.abs(n).toFixed(2).replace('.', ',')
  if (format === 'MT940') {
    const short = (s: string) => compact(s).slice(2)
    return [
      ':20:LL' + compact(end),
      ':25:' + account,
      ':28C:1/1',
      ...(opening === undefined
        ? []
        : [
            ':60F:' +
              mark(opening) +
              short(start) +
              currency +
              decimal(opening),
          ]),
      ...list.flatMap((t, i) => [
        ':61:' +
          short(t.date) +
          mark(t.amount) +
          decimal(t.amount) +
          'NTRF' +
          ids[i].replace(/[^a-z0-9]/gi, '').slice(-16),
        ':86:' + t.description.replace(/[\r\n]/g, ' '),
      ]),
      ...(closing === undefined
        ? []
        : [':62F:' + mark(closing) + short(end) + currency + decimal(closing)]),
    ].join('\r\n')
  }
  const ref = 'LL' + compact(end),
    stamp = end + 'T00:00:00Z'
  if (format === 'CAMT.053') {
    const amt = (n: number) =>
      '<Amt Ccy="' +
      xml(currency) +
      '">' +
      Math.abs(n).toFixed(2) +
      '</Amt><CdtDbtInd>' +
      mark(n) +
      (n < 0 ? 'BIT' : 'RDT') +
      '</CdtDbtInd>'
    const bal = (code: string, n: number, date: string) =>
      '<Bal><Tp><CdOrPrtry><Cd>' +
      code +
      '</Cd></CdOrPrtry></Tp>' +
      amt(n) +
      '<Dt><Dt>' +
      date +
      '</Dt></Dt></Bal>'
    return (
      '<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><GrpHdr><MsgId>' +
      ref +
      '</MsgId><CreDtTm>' +
      stamp +
      '</CreDtTm></GrpHdr><Stmt><Id>' +
      ref +
      '</Id><CreDtTm>' +
      stamp +
      '</CreDtTm><Acct><Id><Othr><Id>' +
      xml(account) +
      '</Id></Othr></Id><Ccy>' +
      xml(currency) +
      '</Ccy></Acct>' +
      (opening === undefined || closing === undefined
        ? ''
        : bal('OPBD', opening, start) + bal('CLBD', closing, end)) +
      list
        .map(
          (t, i) =>
            '<Ntry><NtryRef>' +
            xml(ids[i].slice(0, 35)) +
            '</NtryRef>' +
            amt(t.amount) +
            '<Sts>BOOK</Sts><BookgDt><Dt>' +
            t.date +
            '</Dt></BookgDt><BkTxCd><Prtry><Cd>TRANSFER</Cd></Prtry></BkTxCd><NtryDtls><TxDtls><RmtInf><Ustrd>' +
            xml(t.description || 'Transfer') +
            '</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>',
        )
        .join('') +
      '</Stmt></BkToCstmrStmt></Document>'
    )
  }
  const status = '<STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>'
  return [
    'OFXHEADER:100',
    'DATA:OFXSGML',
    'VERSION:102',
    'SECURITY:NONE',
    'ENCODING:USASCII',
    'CHARSET:1252',
    'COMPRESSION:NONE',
    'OLDFILEUID:NONE',
    'NEWFILEUID:NONE',
    '',
    '<OFX><SIGNONMSGSRSV1><SONRS>' +
      status +
      '<DTSERVER>' +
      compact(end) +
      '120000</DTSERVER><LANGUAGE>ENG</LANGUAGE>' +
      (format === 'QBO'
        ? '<FI><ORG>LocalLedger</ORG><FID>' +
          xml(bank) +
          '</FID></FI><INTU.BID>' +
          xml(bank) +
          '</INTU.BID>'
        : '') +
      '</SONRS></SIGNONMSGSRSV1>',
    '<BANKMSGSRSV1><STMTTRNRS><TRNUID>' +
      ref +
      '</TRNUID>' +
      status +
      '<STMTRS><CURDEF>' +
      xml(currency) +
      '</CURDEF><BANKACCTFROM><BANKID>' +
      xml(bank) +
      '</BANKID><ACCTID>' +
      xml(account) +
      '</ACCTID><ACCTTYPE>CHECKING</ACCTTYPE></BANKACCTFROM><BANKTRANLIST><DTSTART>' +
      compact(start) +
      '</DTSTART><DTEND>' +
      compact(end) +
      '235959</DTEND>',
    ...list.map(
      (t, i) =>
        '<STMTTRN><TRNTYPE>' +
        (t.amount < 0 ? 'DEBIT' : 'CREDIT') +
        '</TRNTYPE><DTPOSTED>' +
        compact(t.date) +
        '120000</DTPOSTED><TRNAMT>' +
        t.amount.toFixed(2) +
        '</TRNAMT><FITID>' +
        xml(ids[i]) +
        '</FITID><NAME>' +
        xml((t.payee || t.description).slice(0, 32)) +
        '</NAME><MEMO>' +
        xml(t.description) +
        '</MEMO></STMTTRN>',
    ),
    '</BANKTRANLIST>' +
      (closing === undefined
        ? ''
        : '<LEDGERBAL><BALAMT>' +
          closing.toFixed(2) +
          '</BALAMT><DTASOF>' +
          compact(end) +
          '</DTASOF></LEDGERBAL>') +
      '</STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>',
  ].join('\r\n')
}
