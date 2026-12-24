import { XMLParser, XMLValidator } from 'fast-xml-parser'
import {
  csv,
  csvParts,
  singleCurrency,
  dateISO,
  money,
  readCSV,
  widthError,
} from './common'
export type Tx = {
  date: string
  amount: number
  description: string
  payee?: string
  balance?: number
  reference?: string
  checkNumber?: string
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
export const exportFormats = [...formats, 'Xero', 'SaasAnt']
export const xeroBankHeader =
  '*Date,*Amount,Payee,Description,Reference,Check Number'
export const saasantBankHeader = 'Date,Description,Amount,Payee,Reference'
const patterns = {
  date: /date|booked|(?:^|[^a-z])dt(?:$|[^a-z])/i,
  amount: /amount|(?:^|[ _-])sum(?:$|[ _-])/i,
  debit: /debit|withdraw|paid out/i,
  credit: /credit|deposit|paid in/i,
  description: /description|memo|details|narrative|reference/i,
  payee: /payee|name/i,
  balance: /balance|^running bal\.?$/i,
  fitid: /fitid|transaction id/i,
}
const valueDate = /^val(?:ue)?$/i
const metadata =
  /account|acct|code|name|number|indicator|flag|type|(?:^|[^a-z])(?:id|no)(?:$|[^a-z])|(?:debit|credit|withdrawal|deposit)id/i
const combined =
  /(?:debit|\bdr)[\W_]*(?:credit|cr\b)|(?:credit|\bcr)[\W_]*(?:debit|dr\b)|^d\s*\/\s*c$/i
export type Mapping = Record<keyof typeof patterns, number>
export function columns(headers: string[], _rows?: string[][]) {
  const map = Object.fromEntries(
    Object.entries(patterns).map(([key, p]) => [
      key,
      headers.findIndex((h) => p.test(h)),
    ]),
  ) as Mapping
  const transaction = headers.findIndex((h) => /^transaction date$/i.test(h))
  if (transaction >= 0 && headers.some((h) => /^post(?:ed)? date$/i.test(h)))
    map.date = transaction
  const description = headers.findIndex((h) => /^description$/i.test(h))
  if (description >= 0 && /^details$/i.test(headers[map.description]))
    map.description = description
  if (map.date < 0) map.date = headers.findIndex((h) => valueDate.test(h))
  const eligible = (h: string) =>
    !patterns.date.test(h) && !patterns.balance.test(h) && !combined.test(h)
  for (const k of ['debit', 'credit'] as const)
    map[k] = headers.findIndex(
      (h) => patterns[k].test(h) && eligible(h) && !metadata.test(h),
    )
  // Prefer a complete debit/credit pair over a redundant value column.
  if (map.debit >= 0 && map.credit >= 0) map.amount = -1
  else {
    map.amount = headers.findIndex((h) => /^amount$/i.test(h))
    if (map.amount < 0)
      map.amount = headers.findIndex(
        (h) =>
          patterns.amount.test(h) &&
          eligible(h) &&
          !patterns.debit.test(h) &&
          !patterns.credit.test(h),
      )
  }
  return map
}
export function bankCsvCurrency(headers: string[], rows: string[][]) {
  const index = headers.findIndex((h) =>
    /^(currency|ccy|currency code)$/i.test(h),
  )
  return index < 0 ? '' : singleCurrency(rows.map((row) => row[index]))
}

export function mapped(
  { rows, headers, numbers, delimiter, quoted }: ReturnType<typeof readCSV>,
  map = columns(headers, rows),
  order = 'auto',
): Tx[] {
  bankCsvCurrency(headers, rows)
  const reference = headers.findIndex((h) => /^reference$/i.test(h))
  const check = headers.findIndex((h) =>
    /^che(?:ck|que) (?:number|no|#|or slip #)$/i.test(h),
  )
  const post = /^transaction date$/i.test(headers[map.date])
    ? headers.findIndex((h) => /^post(?:ed)? date$/i.test(h))
    : -1
  const details =
    headers.some((h) => /^posting date$/i.test(h)) &&
    headers.some((h) => /^type$/i.test(h)) &&
    /^amount$/i.test(headers[map.amount])
      ? headers.findIndex((h) => /^details$/i.test(h))
      : -1
  let indicator = headers.findIndex((h) => combined.test(h))
  if (indicator < 0 && /^transaction amount$/i.test(headers[map.amount]))
    indicator = headers.findIndex((h) => /^transaction type$/i.test(h))
  return rows.map((row, i) => {
    const errors: string[] = []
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
    let amount =
      map.amount >= 0
        ? money(row[map.amount])
        : debit || credit
          ? Math.abs(money(credit || '0')) - Math.abs(money(debit || '0'))
          : NaN
    if (
      row.length === headers.length &&
      map.amount >= 0 &&
      indicator >= 0 &&
      indicator !== map.amount
    ) {
      const label = row[indicator]?.trim()
      const direction = /^(debit|dr|d)$/i.test(label)
        ? -1
        : /^(credit|cr|c)$/i.test(label)
          ? 1
          : 0
      if (label && !direction) errors.push('Unknown debit/credit indicator')
      if (direction && Number.isFinite(amount)) {
        if (!/[+()-]/.test(row[map.amount])) amount *= direction
        else if (direction * amount < 0)
          errors.push('Amount sign conflicts with debit or credit indicator')
      }
    }
    // Chase amounts are already signed, including positive values without a plus.
    if (details >= 0 && row.length === headers.length) {
      const label = row[details].trim()
      if (
        (amount > 0 && /^(debit|check)$/i.test(label)) ||
        (amount < 0 && /^(credit|dslip)$/i.test(label))
      )
        errors.push('Amount sign conflicts with Chase Details')
    }
    const width = widthError(row, headers, delimiter, quoted[i], map)
    if (width) errors.unshift(width)
    return {
      sourceRow: numbers[i],
      errors,
      date: dateISO(row[map.date]?.trim() || row[post], order),
      description: row[map.description] || row[map.payee] || '',
      payee: row[map.payee],
      fitid: row[map.fitid],
      reference: row[reference],
      checkNumber: row[check],
      balance: isFinite(balance) ? balance : undefined,
      amount: width ? NaN : amount,
    }
  })
}
function isMT940(s: string) {
  const input = s.trimStart()
  if (/^(?::\d{2}[A-Z]?:|\{1:)/.test(input)) return true
  const structural = /^:(?:20|25|60[FM]|62F):/m
  if (!structural.test(input)) return false
  const first = input.split(/\r?\n/, 1)[0]
  if (/[,;\t|]/.test(first)) return false
  // Only consider structural tags outside multiline quoted fields.
  let quoted = false
  for (const line of input.split(/\r\n?|\n/)) {
    if (!quoted && structural.test(line)) return true
    for (const ch of line) if (ch === '"') quoted = !quoted
  }
  return false
}
export function detect(s: string) {
  return /<OFX>/i.test(s)
    ? /INTU.BID/i.test(s)
      ? 'QBO'
      : 'OFX'
    : isMT940(s)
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
    singleCurrency(
      Array.from(
        s.matchAll(/^[ \t]*:(?:60[FM]|62[FM]|64|65):[CD]\d{6}([a-z]{3})/gim),
        (m) => m[1],
      ),
    )
    let balance: number | undefined
    const result: Tx[] = []
    let current: Tx | undefined
    for (const [index, rawLine] of s.split(/\r\n?|\n/).entries()) {
      const line = rawLine.trimStart()
      const close = line.match(/^:62[FM]:([CD])\d{6}[A-Za-z]{3}([\d,]+)/)
      if (close && result.length)
        result.at(-1)!.balance = money(close[2]) * (close[1] === 'D' ? -1 : 1)
      const open = line.match(/^:60[FM]:([CD])\d{6}[A-Za-z]{3}([\d,]+)/)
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
    const currencies = new Set<string>()
    const doc = new XMLParser({
      ignoreAttributes: (name) => name !== 'Ccy',
      updateTag(name, _path, attrs = {}) {
        if (attrs['@_Ccy']) currencies.add(attrs['@_Ccy'])
        // Keep amount values as strings for the existing money parser.
        delete attrs['@_Ccy']
        return name
      },
      tagValueProcessor(name, value) {
        if (name === 'Ccy') currencies.add(value)
        return value
      },
      removeNSPrefix: true,
      parseTagValue: false,
      isArray: (name) => name === 'Ntry' || name === 'Stmt' || name === 'Bal',
    }).parse(s)
    singleCurrency(currencies)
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
  singleCurrency(
    Array.from(
      s.matchAll(/<(?:CURDEF|CURSYM|CURRENCY|ORIGCURRENCY)>\s*([a-z]{3})\b/gi),
      (m) => m[1],
    ),
  )
  const result = s
    .split(/<STMTTRN>/i)
    .slice(1)
    .map((piece) => {
      const t = piece.split(/<\/STMTTRN>/i)[0]
      return {
        date: dateISO(tag(t, 'DTPOSTED').slice(0, 8)),
        amount: money(tag(t, 'TRNAMT')),
        description: /<MEMO>/i.test(t) ? tag(t, 'MEMO') : tag(t, 'NAME'),
        payee: tag(t, 'NAME'),
        fitid: tag(t, 'FITID'),
        reference: tag(t, 'REFNUM'),
        checkNumber: tag(t, 'CHECKNUM'),
      }
    })
  const closing = money(tag(s, 'BALAMT'))
  if (result.length && isFinite(closing))
    Object.assign(result[result.length - 1], { balance: closing })
  return result
}
// Hash the same fields that survive an OFX round trip, without substituting MEMO for a missing payee.
const normalized = (text: string) => text.trim().replace(/\s+/g, ' ')
function shortHash(t: Tx, currency: string) {
  const key = JSON.stringify([
    t.date,
    t.amount.toFixed(2),
    normalized(t.payee || ''),
    normalized(t.description),
    currency,
  ])
  let hash = 14695981039346656037n
  for (let j = 0; j < key.length; j++)
    hash = BigInt.asUintN(
      64,
      (hash ^ BigInt(key.charCodeAt(j))) * 1099511628211n,
    )
  return hash.toString(36).padStart(13, '0')
}
function transactionIds(rows: Tx[], currency: string) {
  const groups = new Map<string, number[]>()
  rows.forEach((t, i) => {
    const h = shortHash(t, currency)
    const source = t.fitid?.trim() || ''
    const ref =
      !source || /^NONREF(?:\/\/.*)?$/i.test(source)
        ? 'll'
        : source.replace(/[^a-z0-9_.-]/gi, '_')
    const previous = ref.match(new RegExp('(-' + h + ')(?:-\\d+)?$'))
    const base = previous
      ? ref.slice(0, previous.index) + previous[1]
      : ref + '-' + h
    const indices = groups.get(base) || []
    indices.push(i)
    groups.set(base, indices)
  })
  const ids = new Array<string>(rows.length)
  for (const [base, indices] of groups) {
    // Distinct raw references can sanitize to the same prefix (including NONREF).
    indices.sort((a, b) =>
      (rows[a].fitid || '').localeCompare(rows[b].fitid || '', 'en', {
        numeric: true,
      }),
    )
    indices.forEach((i, n) => {
      ids[i] = n ? base + '-' + (n + 1) : base
    })
  }
  return ids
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
  if (['Xero', 'Xero CSV', 'SaasAnt', 'SaasAnt CSV'].includes(format)) {
    const xero = format.startsWith('Xero')
    return csv([
      (xero ? xeroBankHeader : saasantBankHeader).split(','),
      ...rows.map((t) => {
        const payee = normalized(t.payee || '')
        const reference = normalized(t.reference || t.fitid || '')
        const description = normalized(t.description)
        const amount = t.amount.toFixed(2)
        return xero
          ? [
              t.date,
              amount,
              payee,
              description,
              reference,
              normalized(t.checkNumber || ''),
            ]
          : [t.date, description, amount, payee, reference]
      }),
    ])
  }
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
        '</FITID>' +
        (t.payee ? '<NAME>' + xml(normalized(t.payee)) + '</NAME>' : '') +
        '<MEMO>' +
        xml(t.description.replace(/[\r\n]+/g, ' ')) +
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

export function exportXeroBankBatches(rows: Tx[], maxRows = 300) {
  if (!Number.isInteger(maxRows) || maxRows < 1 || maxRows > 300)
    throw Error('Choose a statement part size from 1 to 300.')
  if (!rows.length) throw Error('No transactions to export.')
  const files: string[] = []
  for (let i = 0; i < rows.length; i += maxRows)
    files.push(serialize(rows.slice(i, i + maxRows), 'Xero'))
  return csvParts('localledger-bank', files)
}
