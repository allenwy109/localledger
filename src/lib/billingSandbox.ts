export { billingOrigin, sandboxApi } from './billingOrigin.mjs'

export function checkMode(value: { sandbox?: unknown }, sandbox: boolean) {
  if (value.sandbox !== sandbox) throw Error('Invalid billing response.')
}

// Keep the buyer's email out of storage while isolating live checkout retries.
export async function buyerKey(base: string, email: string) {
  const bytes = new TextEncoder().encode(email.trim().toLowerCase())
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return base + ':' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('')
}

type Receipt = { id: string; sku: string; claim: string }
type Status = { status: string }
type LiveReturn = { current: string; cached: string }

// Only a retryable order may reuse its claim. A receipt never grants access.
function reconcile(key: string, { status }: Status, returned?: LiveReturn) {
  const terminal = ['paid', 'expired', 'failed', 'refunded'].includes(status)
  // A live return can precede the webhook. Keep polling only in memory.
  if (terminal || (returned && ['pending', 'suspended'].includes(status))) {
    if (!returned || sessionStorage.getItem(key) === returned.cached) {
      sessionStorage.removeItem(key)
      if (returned && sessionStorage.getItem(returned.current) === key)
        sessionStorage.removeItem(returned.current)
    }
  }
  switch (status) {
    case 'pending':
    case 'created':
    case 'open':
    case 'missing':
      return null
    case 'paid':
      return 'Payment received. Verify your email to see purchases.'
    case 'expired':
    case 'failed':
    case 'refunded':
      return `Checkout ${status}. Try again.`
    case 'suspended':
      return 'This order is under review. Please contact support before retrying.'
    default:
      return 'Check your purchase status before retrying.'
  }
}

export async function checkOrder(
  key: string,
  sku: string,
  lookup: (info: Receipt) => Promise<Status>,
) {
  let info: Receipt | null = JSON.parse(sessionStorage.getItem(key) || 'null')
  if (info) {
    const notice = reconcile(key, await lookup(info))
    if (notice) return { notice }
  } else {
    const bytes = crypto.getRandomValues(new Uint8Array(32))
    const claim = btoa(String.fromCharCode(...bytes))
      .replaceAll('+', '-')
      .replaceAll('/', '_')
      .replaceAll('=', '')
    info = { id: crypto.randomUUID(), sku, claim }
    sessionStorage.setItem(key, JSON.stringify(info))
  }
  return { info }
}

export async function pollReturn(
  key: string,
  lookup: () => Promise<Status>,
  signal: AbortSignal,
  returned?: LiveReturn,
) {
  for (let attempt = 0; attempt < 5; attempt++) {
    if (attempt) await new Promise((resolve) => setTimeout(resolve, 2000))
    if (signal.aborted) return ''
    const state = await lookup()
    if (signal.aborted) return ''
    const notice = reconcile(key, state, returned)
    if (notice) return notice
  }
  return returned
    ? 'Your payment is processing. Check your purchases again shortly.'
    : 'Payment pending. Check again shortly.'
}
