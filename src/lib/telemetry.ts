// Local diagnostics only. HQ is the sole product analytics transport.
function permitted(): boolean {
  try {
    return typeof window !== "undefined" &&
      process.env.NEXT_PUBLIC_HQ_ENABLED === "true" &&
      !process.env.NEXT_PUBLIC_BILLING_SANDBOX &&
  process.env.NEXT_PUBLIC_BILLING_ORIGIN !== "https://billing-sandbox.aiotfy.com" &&
      window.location.origin === "https://localledger.aiotfy.com" &&
      window.navigator.doNotTrack !== "1" &&
      !(window.navigator as Navigator & {globalPrivacyControl?:boolean}).globalPrivacyControl &&
      window.localStorage.getItem("aiotfy:hq:consent") === "yes";
  } catch { return false; }
}
const values: Record<string, string[]> = {
  module: ['bank', 'pdf', 'settlement'],
  format: [
    'Amazon',
    'Stripe',
    'CSV',
    'QBO',
    'OFX',
    'MT940',
    'CAMT.053',
    'PDF',
    'Xero',
  ],
  tier: ['single', 'all'],
}
export function sanitize(props: Record<string, unknown> = {}) {
  const result: Record<string, string | number> = { site: 'localledger' }
  for (const [key, value] of Object.entries(props)) {
    if (
      key === 'rows' &&
      typeof value === 'number' &&
      Number.isSafeInteger(value) &&
      value >= 0
    )
      result.rows = value
    if (
      typeof value === 'string' &&
      Object.hasOwn(values, key) &&
      values[key].includes(value)
    )
      result[key] = value
  }
  return result
}
type Event =
  | '$pageview'
  | 'page_view'
  | 'sample_try'
  | 'file_loaded'
  | 'convert_complete'
  | 'export_free'
  | 'pricing_view'
  | 'checkout_start'
  | 'unlock_complete'
type Entry = { event: Event; properties: ReturnType<typeof sanitize> }
declare global {
  interface Window {
    __localLedgerEvents?: Entry[]
  }
}
export function track(event: Event, props?: Record<string, unknown>) {
  if (!permitted()) return
  const events = (window.__localLedgerEvents ??= [])
  events.push({ event, properties: sanitize(props) })
}
export function init() {
  if (!permitted() || window.__localLedgerEvents?.some(e => e.event === 'page_view')) return
  track('$pageview')
  track('page_view')
}
