'use client'
import { useEffect, useState, useRef } from 'react'

import type { Access } from './BillingAccount'
import { billingOrigin, sandboxApi, checkMode, buyerKey, checkOrder, pollReturn } from '../lib/billingSandbox'

type Order = {
  id: string
  sku: string
  status: string
  active: boolean
  manageable: boolean
  amount_minor: number
  currency: string
  created_at: string
  paid_until: string | null
  cancel_at_period_end: boolean
}

export default function BillingSandbox({
  product,
  origin,
  publish,
}: {
  product: string
  origin: string
  publish: (access: Access | null) => void
}) {
  const api = billingOrigin(process.env.NEXT_PUBLIC_BILLING_ORIGIN)
  const sandbox = api === sandboxApi
  const [show, setShow] = useState(false)
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [sent, setSent] = useState(false)
  const [token, setToken] = useState('')
  const [orders, setOrders] = useState<Order[]>([])
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [host, setHost] = useState(false)
  const pilot =
    product === 'kitpick' ? 'pro' : product === 'localledger' ? 'all' : ''
  const base = `billing:${sandbox ? 'test' : 'live'}:${product}:${pilot}`
  useEffect(() => {
    setHost(window.location.origin === origin && !!api)
  }, [origin, api])
  useEffect(() => {
    if (!host) return
    function open() {
      setShow(true)
      document.getElementById('billing-account')?.scrollIntoView()
    }
    function onHashChange() {
      if (location.hash === '#billing-account') open()
    }
    window.addEventListener('hashchange', onHashChange)
    const url = new URL(location.href)
    const returning = url.searchParams.get('billing') === 'return'
    if (url.searchParams.has('billing') || url.hash === '#billing-account')
      open()
    const controller = new AbortController()
    if (returning) {
      url.searchParams.delete('billing')
      history.replaceState(history.state, '', url)
      void run(async () => {
        const orderKey = sandbox ? base : sessionStorage.getItem(base + ':current')
        if (!orderKey || (!sandbox && !orderKey.startsWith(base + ':'))) return
        const cached = sessionStorage.getItem(orderKey)
        const info = cached && JSON.parse(cached)
        if (cached && info)
          setNotice(
            await pollReturn(
              orderKey,
              () => call('order-status', info),
              controller.signal,
              sandbox ? undefined : { current: base + ':current', cached },
            ),
          )
      })
    }
    return () => {
      controller.abort()
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [host, base, sandbox])
  const session = useRef('')
  const revision = useRef(0)
  useEffect(
    () => () => {
      session.current = ''
      revision.current++
      publish(null)
    },
    [],
  )
  useEffect(() => {
    if (!token) return
    const check = () => {
      void refresh(token).catch(() => {
        if (session.current === token)
          setNotice('Refresh purchases to verify access.')
      })
    }
    const timer = setInterval(check, 30000)
    window.addEventListener('focus', check)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', check)
    }
  }, [token])
  if (!host) return null
  async function call(path: string, args: Record<string, string>) {
    const r = await fetch(api + '/v1/' + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...args, product }),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      redirect: 'error',
    })
    if (
      path === 'order-status' &&
      r.status === 404 &&
      (await r.json()).error === 'order_not_found'
    )
      return { status: 'missing' }
    if (r.status === 401) {
      const message = 'Please verify your email again.'
      if (args.token && args.token === session.current) {
        reset()
        setNotice(message)
      }
      throw Error(message)
    }
    if (!r.ok) {
      const failure = await r.json().catch(() => ({}))
      const code = typeof failure?.error === 'string' ? failure.error : ''
      throw Error(
        code === 'commitment_mismatch'
          ? 'This workspace belongs to different material. Activate a new slot or contact support for audited reissue.'
          : code === 'manual_reissue_required'
            ? 'This historical workspace cannot be restored automatically. Contact support for audited reissue or retirement.'
            : code === 'commitment_required'
              ? 'Material commitment required to activate this workspace.'
              : r.status === 403
                ? 'Check your code or request a new one.'
                : 'Unable to complete this request. Please try again later.',
      )
    }
    const value = await r.json()
    checkMode(value, sandbox)
    return value
  }
  async function run(action: () => Promise<void>) {
    setBusy(true)
    setNotice('')
    try {
      await action()
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'Please try again.')
    } finally {
      setBusy(false)
    }
  }
  async function checkout() {
    if (!token || session.current !== token) return
    const orderKey = sandbox ? base : await buyerKey(base, email)
    const { info, notice } = await checkOrder(orderKey, pilot, (info) =>
      call('order-status', info),
    )
    if (session.current !== token) return
    if (!info) {
      setNotice(notice)
      return
    }
    const data = await call('checkout', sandbox ? { ...info, token } : { ...info, token, email })
    const url = new URL(data.url)
    if (data.id !== info.id || url.origin !== 'https://checkout.stripe.com')
      throw Error('Invalid checkout.')
    if (!sandbox) sessionStorage.setItem(base + ':current', orderKey)
    location.assign(url.href)
  }
  async function refresh(key: string): Promise<boolean> {
    if (!key || session.current !== key) return false
    const seq = ++revision.current
    try {
      const data = await call('account/history', { token: key })
      if (seq !== revision.current || session.current !== key) return false
      const allowed = data.orders.some(
        (o: Order) =>
          o.sku === pilot &&
          o.status === 'paid' &&
          o.active === true &&
          (product === 'localledger' ||
            (o.paid_until && Date.parse(o.paid_until) > Date.now())),
      )
      setOrders(data.orders)
      publish(allowed ? { verify: () => refresh(key) } : null)
      return allowed
    } catch (e) {
      if (seq === revision.current) {
        publish(null)
        setOrders([])
      }
      throw e
    }
  }
  function reset() {
    session.current = ''
    revision.current++
    publish(null)
    setOrders([])
    setToken('')
    setSent(false)
    setCode('')
    setEmail('')
    setNotice('')
  }
  return (
    <aside
      id="billing-account"
      aria-label={sandbox ? 'Sandbox billing' : 'Billing'}
      style={{
        margin: '20px auto',
        maxWidth: 600,
        padding: 16,
        color: '#172330',
        background: 'white',
        border: '1px solid #bbc6d2',
        borderRadius: 12,
      }}
    >
      <button
        type="button"
        aria-expanded={show}
        onClick={() => {
          if (show && location.hash === '#billing-account')
            history.replaceState(
              history.state,
              '',
              location.pathname + location.search,
            )
          setShow(!show)
        }}
      >
        Purchases &amp; subscriptions{sandbox && ' · Sandbox'}
      </button>
      {show && (
        <div style={{ display: 'grid', gap: 12, paddingTop: 12 }}>
          {pilot && token && (
            <button type="button" disabled={busy} onClick={() => run(checkout)}>
              {sandbox && 'Test '}{pilot === 'all'
                ? 'All-Access · US$49 once'
                : 'Pro · US$19/month'}{' '}
              + applicable tax
            </button>
          )}
          {!token ? (
            <form
              style={{ display: 'grid', gap: 8 }}
              onSubmit={(e) => {
                e.preventDefault()
                void run(async () => {
                  if (!sent) {
                    await call('account/request', { email })
                    setSent(true)
                    setNotice(
                      'Check your email. Codes expire in 10 minutes.',
                    )
                    return
                  }
                  const data = await call('account/verify', { email, code })
                  setCode('')
                  session.current = data.token
                  setToken(data.token)
                  await refresh(data.token)
                })
              }}
            >
              {pilot && <p>Verify your email before checkout.</p>}
              <label>
                Purchase email{' '}
                <input
                  type="email"
                  autoComplete="email"
                  required
                  readOnly={sent}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </label>
              {sent && (
                <label>
                  Verification code{' '}
                  <input
                    required
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{8}"
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                  />
                </label>
              )}
              <button disabled={busy}>
                {sent ? 'Restore purchases' : 'Email me a code'}
              </button>
              {sent && (
                <button type="button" disabled={busy} onClick={reset}>
                  Start again
                </button>
              )}
            </form>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await refresh(token)
                  })
                }
              >
                Refresh purchases
              </button>
              {orders.length === 0 && !busy && !notice && (
                <p>No purchases found for this product.</p>
              )}
              {orders.map((o) => (
                <div key={o.id}>
                  <strong>
                    {o.sku} · {o.status}
                  </strong>
                  <p>
                    {o.created_at.slice(0, 10)} · {o.currency.toUpperCase()}{' '}
                    {(o.amount_minor / 100).toFixed(2)} before tax ·{' '}
                    {o.active ? 'Access active' : 'Access inactive'}
                  </p>
                  {o.paid_until && (
                    <p>
                      {o.cancel_at_period_end ? 'Ends' : 'Paid through'}{' '}
                      {o.paid_until.slice(0, 10)}
                    </p>
                  )}
                  {o.manageable && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const data = await call('account/portal', {
                            token,
                            id: o.id,
                          })
                          const url = new URL(data.url)
                          if (url.origin !== 'https://billing.stripe.com')
                            throw Error('Invalid portal.')
                          location.assign(url.href)
                        })
                      }
                    >
                      Manage subscription
                    </button>
                  )}
                </div>
              ))}
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    reset()
                    await call('account/logout', { token })
                  })
                }
              >
                Sign out
              </button>
            </>
          )}
          <span role="status">{busy ? 'Working…' : notice}</span>
        </div>
      )}
    </aside>
  )
}
