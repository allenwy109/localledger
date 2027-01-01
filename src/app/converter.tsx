'use client'
import {hqEvent} from "../app/HqControls";
import { useEffect, useMemo, useState, useRef } from 'react'
import { useAccess } from "./BillingAccount"
import {
  ArrowRightLeft,
  CloudOff,
  FileText,
  Landmark,
  Upload,
  Download,
  LockKeyhole,
  FileSpreadsheet,
  CheckCircle2,
  X,
  ReceiptText,
  ChevronDown,
} from 'lucide-react'
import { readCSV } from '../lib/common'
import {
  journal,
  defaults,
  exportJournal,
  exportXeroBatches,
  journalBlocked,
} from '../lib/journal'
import { amazon, stripe, paypal, shopify, bankSample } from '../lib/samples'
import {
  bankCsvCurrency,
  columns,
  exportFormats,
  exportXeroBankBatches,
  formats,
  parseBank,
  serialize,
  Transactions,
  transactionErrors,
  detect,
  mapped,
  Mapping,
} from '../lib/bank'
import { extract } from '../lib/pdf'
import { track } from '../lib/telemetry'
import { readLicense } from '../lib/license'
const settlementSamples: Record<string, string> = {
  'Amazon V2': amazon,
  Stripe: stripe,
  'PayPal Activity': paypal,
  'Shopify Payouts': shopify,
}
const tabs = [
  {
    id: 'settlement',
    label: 'Settlements',
    icon: ReceiptText,
    title: 'Settlement to journal entries',
    text: 'Turn Amazon, Stripe, PayPal and Shopify reports into journal entries for QuickBooks Online, Xero, SaasAnt or Transaction Pro.',
    accept: '.csv,.tsv,.txt',
    samples: Object.keys(settlementSamples),
  },
  {
    id: 'bank',
    label: 'Bank formats',
    icon: Landmark,
    title: 'Bank statement converter',
    text: 'Convert between CSV, OFX, QBO, MT940 and CAMT.053. Full exports are free.',
    accept: '.csv,.tsv,.ofx,.qbo,.mt940,.sta,.txt,.xml,.053',
    samples: formats,
  },
  {
    id: 'pdf',
    label: 'PDF statements',
    icon: FileText,
    title: 'PDF statement converter',
    text: 'Text-based PDFs only (no scanned image OCR)',
    accept: '.pdf',
    samples: ['Try Sample PDF'],
  },
]
const decimal = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})
function Amount({ value }: { value?: number }) {
  return (
    <td className={value !== undefined && value < 0 ? 'negative' : ''}>
      {value === undefined
        ? ''
        : Number.isFinite(value)
          ? decimal.format(value || 0)
          : 'Check amount'}
    </td>
  )
}
function isCsvPreset(format: string) {
  return ['CSV', 'Xero', 'SaasAnt'].includes(format)
}
function exportLabel(format: string, journal: boolean) {
  if (format === 'SaasAnt') return 'SaasAnt / Transaction Pro CSV'
  if (format === 'Xero')
    return journal ? 'Xero Manual Journal CSV' : 'Xero Bank CSV'
  return journal ? 'QuickBooks Journal CSV' : format
}
function save(data: string, filename: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([data], { type: 'application/octet-stream' }),
  )
  a.download = filename
  a.click(); hqEvent('export')
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export default function Converter() {
  const [active, setActive] = useState(0)
  useEffect(() => {
    const sync = () => {
      const i = tabs.findIndex((t) => '#' + t.id === location.hash)
      if (i >= 0) {
        setActive(i)
        document.querySelector('#converter')?.scrollIntoView()
      }
    }
    sync()
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  return (
    <div id="converter">
      <div className="workspace">
        <div className="tabs">
          {tabs.map(({ id, label, icon: Icon }, i) => (
            <a
              key={id}
              href={'#' + id}
              aria-current={active === i ? 'page' : undefined}
              onClick={(e) => {
                e.preventDefault()
                history.pushState(null, '', '#' + id)
                setActive(i)
              }}
            >
              <Icon size={21} />
              {label}
            </a>
          ))}
        </div>
        <Panel key={active} tab={tabs[active]} />
      </div>
      <div className="trust">
        <LockKeyhole size={15} />
        100% client-side
        <span /> <CloudOff size={16} />
        No file uploads
        <span />
        <CheckCircle2 size={15} />
        No sign-up
      </div>
    </div>
  )
}
function Panel({ tab }: { tab: (typeof tabs)[number] }) {
  const module = tab.id,
    bank = module === 'bank',
    settlement = module === 'settlement'
  const input = useRef<HTMLInputElement>(null)
  const [drag, setDrag] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [name, setName] = useState('')
  const [j, setJournal] = useState<ReturnType<typeof journal>>(),
    [mapping, setMapping] = useState(defaults)
  const [transactions, setTx] = useState<Transactions>([]),
    [source, setSource] = useState<ReturnType<typeof readCSV>>(),
    [fields, setFields] = useState<Mapping>(),
    [order, setOrder] = useState('auto')
  const access = useAccess()
  const [legacyUnlocked, setUnlocked] = useState(bank),
    [output, setOutput] = useState('CSV')
  const [currency, setCurrency] = useState('USD'),
    [account, setAccount] = useState(''),
    [institution, setInstitution] = useState('')
  useEffect(() => {
    if (process.env.NEXT_PUBLIC_BILLING_ORIGIN) return
    function refresh() {
      setUnlocked(bank || !!readLicense()?.modules.includes(module))
    }
    refresh()
    window.addEventListener('pageshow', refresh)
    return () => window.removeEventListener('pageshow', refresh)
  }, [module, bank])
  const rows = useMemo(
    () => (source && fields ? mapped(source, fields, order) : transactions),
    [source, fields, order, transactions],
  )
  const issues = j ? j.issues : transactionErrors(rows)
  const blocked = j ? journalBlocked(j) : issues.length > 0
  const unlocked = bank || !!access || (!process.env.NEXT_PUBLIC_BILLING_ORIGIN && legacyUnlocked)
  const limit = unlocked ? Infinity : 10
  const partial = (j?.lines.length ?? rows.length) > limit
  const largeXero =
    (j || output === 'Xero') && (j?.lines.length ?? rows.length) > 300
  const parts = useMemo(() => {
    if (blocked || partial || !largeXero) return []
    return j ? exportXeroBatches(j, mapping) : exportXeroBankBatches(rows)
  }, [blocked, partial, largeXero, j, mapping, rows])
  function reset() {
    setJournal(undefined)
    setTx([])
    setSource(undefined)
    setError('')
    setName('')
    setOrder('auto')
  }
  async function load(file?: File, sample = '') {
    if (busy || (!file && !sample)) return
    reset()
    setBusy(true)
    hqEvent(sample?'sample':'import'); if (sample) track('sample_try', { module })
    try {
      let format = 'PDF',
        count = 0
      if (module === 'pdf') {
        const data = file
          ? await file.arrayBuffer()
          : await (
              await fetch('/samples/sample-bank-statement.pdf')
            ).arrayBuffer()
        const list = await extract(data)
        count = list.length
        setTx(list)
      } else {
        const text = file
          ? await file.text()
          : settlement
            ? settlementSamples[sample]
            : serialize(bankSample, sample)
        if (settlement) {
          const result = journal(text)
          format = result.format
          count = result.count
          setJournal(result)
        } else {
          format = sample || detect(text)
          if (format === 'CSV') {
            const data = readCSV(text)
            bankCsvCurrency(data.headers, data.rows)
            setSource(data)
            setFields(columns(data.headers, data.rows))
            count = data.rows.length
          } else {
            const list = parseBank(text, format)
            setTx(list)
            count = list.length
          }
          setOutput(format === 'CSV' ? 'QBO' : 'CSV')
        }
      }
      if (!count && !settlement && format !== 'CAMT.053')
        throw Error(
          'No transaction rows found. Check the file format and dates.',
        )
      setName(file?.name || format + ' sample')
      track('file_loaded', { module, format, rows: count })
      hqEvent('result'); track('convert_complete', { module, format })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read this file.')
    } finally {
      setBusy(false)
    }
  }
  async function download(format: string, part?: (typeof parts)[number]) {
    if (blocked || busy) return
    setBusy(true)
    try {
      if (!bank && access && !(await access.verify())) throw Error('Access expired. Review your purchases.')
      setError('')
      const preset =
        format === 'Xero' ? 'xero' : format === 'SaasAnt' ? 'saasant' : 'qbo'
      const data = part
        ? part.csv
        : j
          ? exportJournal(j, mapping, preset, limit)
          : serialize(
              rows.slice(0, limit),
              format,
              currency,
              account || undefined,
              institution || undefined,
            )
      const extension =
        j || isCsvPreset(format)
          ? 'csv'
          : format === 'CAMT.053'
            ? 'xml'
            : format.toLowerCase()
      save(
        data,
        part?.filename ??
          (partial ? 'localledger-preview.' : 'localledger.') + extension,
      )
      if (!unlocked || bank) track('export_free', { module, format })
    } catch (e) {
      setError(String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="panel">
      <h2>{tab.title}</h2>
      <p>{tab.text}</p>
      <input
        type="file"
        hidden
        accept={tab.accept}
        ref={input}
        onChange={(e) => {
          load(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {!name ? (
        <>
          <div
            className={'drop ' + (drag ? 'drag' : '')}
            onDragOver={(e) => {
              e.preventDefault()
              setDrag(true)
            }}
            onDragLeave={() => setDrag(false)}
            onDrop={(e) => {
              e.preventDefault()
              setDrag(false)
              load(e.dataTransfer.files[0])
            }}
          >
            <div className="upload">
              <Upload size={26} />
            </div>
            <h3>
              {busy ? 'Reading locally...' : 'Drag and drop your file here'}
            </h3>
            <p>
              {settlement
                ? 'Amazon V2 (TSV or CSV), Stripe, PayPal Activity or Shopify Payouts CSV'
                : bank
                  ? 'CSV, OFX, QBO, MT940 or CAMT.053 XML'
                  : 'Select a PDF with selectable text'}
            </p>
            <button
              className="primary"
              disabled={busy}
              onClick={() => input.current?.click()}
            >
              Browse files
            </button>
          </div>
          <div className="samples">
            <span>Try a sample</span>
            {tab.samples.map((s) => (
              <button
                className="secondary"
                key={s}
                disabled={busy}
                onClick={() => load(undefined, s)}
              >
                <FileSpreadsheet size={16} />
                {s}
              </button>
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="file">
            <strong>{name}</strong>
            <button className="secondary" onClick={reset}>
              <X size={16} />
              Clear
            </button>
          </div>
          {j?.notices.map((message) => (
            <p key={message} role="status">
              {message}
            </p>
          ))}
          {transactions.notice && <p role="status">{transactions.notice}</p>}
          {blocked && (
            <section role="alert" className="bad validation">
              <h3>Export blocked</h3>
              <ul>
                {issues.map((message, i) => (
                  <li key={i}>{message}</li>
                ))}
              </ul>
            </section>
          )}
          {j ? (
            <>
              <div className="flex gap-3 items-center flex-wrap mb-4">
                <span className={blocked ? 'bad' : 'badge'}>
                  {!blocked ? (
                    <>
                      <CheckCircle2 size={16} />
                      Balanced · Debits = Credits
                    </>
                  ) : (
                    'Journal needs review'
                  )}
                </span>
                <span className="mono">
                  {j.id} · {j.date}
                </span>{' '}
                · {j.currency} · {j.lines.length} lines
              </div>
              <details>
                <summary>
                  Account mapping <ChevronDown size={16} />
                </summary>
                <div className="scroll">
                  <table>
                    <thead>
                      <tr>
                        <th>Category</th>
                        <th>QuickBooks / SaasAnt account name</th>
                        <th>Xero account code</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Array.from(new Set(j.lines.map((l) => l.account))).map(
                        (k) => (
                          <tr key={k}>
                            <td>{k}</td>
                            {mapping[k].map((v, i) => (
                              <td key={i}>
                                <input
                                  className={i ? 'mono' : ''}
                                  aria-label={k + (i ? ' Xero' : ' QBO')}
                                  value={v}
                                  onChange={(e) =>
                                    setMapping({
                                      ...mapping,
                                      [k]: mapping[k].map((old, n) =>
                                        i === n ? e.target.value : old,
                                      ),
                                    })
                                  }
                                />
                              </td>
                            ))}
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </details>
              <div className="scroll">
                <details open>
                  <summary>Settlement check · {j.currency}</summary>
                  <p>Debit less credit: {decimal.format((j.debit-j.credit)/100)}. A nonzero difference blocks export. Check the source amounts and fee signs.</p>
                  {['Refunds','PayPal fees','Processing fees','Stripe clearing','PayPal clearing'].map(account=>{
                    const lines=j.lines.filter(line=>line.account===account)
                    return lines.length ? <p key={account}>{account} (debit less credit): {decimal.format(lines.reduce((n,l)=>n+l.debit-l.credit,0)/100)}</p>:null
                  })}
                </details>
                <table className="journal">
                  <thead>
                    <tr>
                      <th>Account</th>
                      <th>Debit</th>
                      <th>Credit</th>
                      <th>Description</th>
                    </tr>
                  </thead>
                  <tbody>
                    {j.lines.map((l, i) => (
                      <tr
                        key={i}
                        className={
                          l.issue || l.account === 'Other' ? 'bad' : ''
                        }
                      >
                        <td>
                          {l.issue
                            ? l.issue + ' · '
                            : l.account === 'Other'
                              ? 'Unmapped · '
                              : ''}
                          {mapping[l.account][0]}
                        </td>
                        <Amount value={l.debit / 100} />
                        <Amount value={l.credit / 100} />
                        <td>{l.description}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <th>Total</th>
                      <th>{decimal.format(j.debit / 100)}</th>
                      <th>{decimal.format(j.credit / 100)}</th>
                      <th />
                    </tr>
                  </tfoot>
                </table>
              </div>
            </>
          ) : (
            <>
              {source && fields && (
                <details open>
                  <summary>CSV column mapping</summary>
                  <div className="controls">
                    {Object.entries(fields).map(([field, n]) => (
                      <label key={field}>
                        {field}
                        <select
                          value={n}
                          onChange={(e) =>
                            setFields({ ...fields, [field]: +e.target.value })
                          }
                        >
                          <option value={-1}>None</option>
                          {source.headers.map((h, i) => (
                            <option key={i} value={i}>
                              {h}
                            </option>
                          ))}
                        </select>
                      </label>
                    ))}
                    <label>
                      Date order
                      <select
                        value={order}
                        onChange={(e) => setOrder(e.target.value)}
                      >
                        <option value="auto">Auto</option>
                        <option value="mdy">MM/DD/YYYY</option>
                        <option value="dmy">DD/MM/YYYY</option>
                      </select>
                    </label>
                  </div>
                  <p>
                    Set Amount to None to use separate debit and credit fields.
                  </p>
                </details>
              )}
              <h3>{rows.length} transactions</h3>
              <div className="scroll">
                <table className="transactions">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Description</th>
                      <th>Amount</th>
                      <th>Balance</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((t, i) => (
                      <tr
                        key={i}
                        className={
                          t.errors?.length || !t.date || !isFinite(t.amount)
                            ? 'bad'
                            : ''
                        }
                      >
                        <td className="mono">{t.date || 'Check date'}</td>
                        <td>{t.description}</td>
                        <Amount value={t.amount} />
                        <Amount value={t.balance} />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="controls">
                <label>
                  Output format
                  <select
                    value={output}
                    onChange={(e) => setOutput(e.target.value)}
                  >
                    {exportFormats.map((f) => (
                      <option value={f} key={f}>
                        {exportLabel(f, false)}
                      </option>
                    ))}
                  </select>
                </label>
                {!isCsvPreset(output) && (
                  <>
                    <label>
                      Currency
                      <input
                        value={currency}
                        maxLength={3}
                        onChange={(e) =>
                          setCurrency(e.target.value.toUpperCase())
                        }
                      />
                    </label>
                    <label>
                      Account ID
                      <input
                        className="mono"
                        value={account}
                        placeholder="00000000"
                        onChange={(e) => setAccount(e.target.value)}
                      />
                    </label>
                    {['QBO', 'OFX'].includes(output) && (
                      <label>
                        Institution ID
                        <input
                          className="mono"
                          value={institution}
                          placeholder="000000000"
                          onChange={(e) => setInstitution(e.target.value)}
                        />
                      </label>
                    )}
                  </>
                )}
              </div>
            </>
          )}
          {blocked && (
            <p className="bad">
              Fix the listed errors before exporting any rows, including a free
              preview.
            </p>
          )}
          {!blocked && !unlocked && (
            <p>
              {partial && j ? (
                <>
                  <strong>Free preview only.</strong> Includes up to 10 lines.
                  Do not import this partial journal.
                </>
              ) : (
                'Free exports include up to 10 ' + (j ? 'lines.' : 'rows.')
              )}{' '}
              <a href={process.env.NEXT_PUBLIC_BILLING_ORIGIN ? '#billing-account' : '#pricing'}>Unlock full exports</a>
            </p>
          )}
          {j?.lines.some((l) => l.account === 'Bank') && (
            <p>
              For Xero manual journals, map Bank to a clearing account (default
              1090). Xero does not accept direct postings to a bank account.
            </p>
          )}
          {!blocked && largeXero && (
            <section role="alert" className="bad validation">
              <h3>Xero export exceeds 300 rows</h3>
              {partial ? (
                'The full export will be split into separate files.'
              ) : (
                <>
                  Download and import all {parts.length} files once each, in
                  order. {j && 'Each journal file balances independently.'}
                </>
              )}
            </section>
          )}
          <div className="flex gap-3 flex-wrap mt-4">
            {(j ? ['QBO', 'Xero', 'SaasAnt'] : [output]).map((f) =>
              f === 'Xero' && parts.length ? (
                parts.map((part, index) => (
                  <button
                    className="primary"
                    key={part.filename}
                    onClick={() => download(f, part)}
                  >
                    <Download size={17} />
                    {exportLabel(f, !!j)} part {index + 1} of {parts.length}
                  </button>
                ))
              ) : (
                <button
                  className="primary"
                  key={f}
                  disabled={blocked}
                  onClick={() => download(f)}
                >
                  <Download size={17} />
                  {partial && j ? 'Preview' : 'Export'} {exportLabel(f, !!j)}
                </button>
              ),
            )}
          </div>
        </>
      )}
      {error && (
        <p role="alert" className="bad">
          {error}
        </p>
      )}
      {settlement && (
        <div className="road">
          <ArrowRightLeft size={16} />
          Settlement guides
          <a href="/shopify-payouts-to-quickbooks/">Shopify</a>
          <a href="/etsy-statement-to-quickbooks/">Etsy</a>
          <a href="/paypal-settlement-to-xero/">PayPal</a>
        </div>
      )}
    </div>
  )
}
