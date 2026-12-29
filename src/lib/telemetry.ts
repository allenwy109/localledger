// Check at collection, after asynchronous SDK loading and again before sending.
function permitted(): boolean {
  try {
    return typeof window !== "undefined" &&
      process.env.NEXT_PUBLIC_HQ_ENABLED === "true" &&
      !process.env.NEXT_PUBLIC_BILLING_SANDBOX &&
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
const key =
  process.env.NEXT_PUBLIC_POSTHOG_KEY ||
  'phc_t7Lzk9Grp6LK95HZPmxLJgjSQNGW9wDmcXEC3d7BowEY'
let client: typeof import('posthog-js').default | undefined
let started = false
let pending: Entry[] | undefined = []
export function track(event: Event, props?: Record<string, unknown>) {
  if (!permitted()) return
  const properties = sanitize(props)
  const events = (window.__localLedgerEvents ??= [])
  events.push({ event, properties: { ...properties } })
  if (key === 'disabled') return
  if (client) client.capture(event, properties)
  else pending?.push({ event, properties })
}
export async function init() {
  if (started || !permitted()) return
  started = true
  // Send both views explicitly so the local hook and SDK see the same events.
  track('$pageview')
  track('page_view')
  if (key === 'disabled') return
  try {
    const { default: ph } = await import('posthog-js')
    if (!permitted()) return
    ph.init(key, {
      respect_dnt: true, request_batching: false,
      api_host:
        process.env.NEXT_PUBLIC_POSTHOG_HOST || 'https://us.i.posthog.com',
      persistence: 'memory',
      capture_pageview: false,
      capture_pageleave: false,
      person_profiles: 'identified_only',
      autocapture: false,
      disable_session_recording: true,
      disable_surveys: true,
      disable_external_dependency_loading: true,
      advanced_disable_feature_flags: true,
      before_send: (event) => {
        if (!permitted() || !event) return null
        // Drop SDK-enriched URLs, referrers and arbitrary properties.
        const { token, distinct_id } = event.properties
        event.properties = { token, distinct_id, ...sanitize(event.properties) }
        return event
      },
    })
    ph.register({ site: 'localledger' })
    client = ph
    if (permitted()) pending?.forEach(({ event, properties }) => ph.capture(event, properties))
  } catch {
    // Analytics is optional and must not block conversion.
  } finally {
    pending = undefined
  }
}
