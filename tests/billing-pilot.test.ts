import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
import { buyerKey } from '../src/lib/billingSandbox'
import BillingSandbox from '../src/app/BillingSandbox'

// Keep hook values across manual renders without a browser DOM.
const slots: unknown[] = []
let cursor = 0
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof React>()),
  useState(initial: unknown) {
    const i = cursor++
    slots[i] ??= initial
    return [slots[i], (value: unknown) => (slots[i] = value)]
  },
  useRef(initial: unknown) {
    return (slots[cursor++] ??= { current: initial })
  },
  useEffect(effect: () => void) {
    effect()
  },
}))

afterEach(() => {
  slots.length = 0
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it.each([
  ['checkout', true],
  ['account/history', true],
  ['checkout', false],
  ['account/history', false],
] as const)(
  'requires verification for checkout and returns to sign-in on %s 401 (sandbox=%s)',
  async (expiredPath, sandbox) => {
    vi.useFakeTimers()
    const api = sandbox ? 'https://billing-sandbox.aiotfy.com' : 'https://billing.aiotfy.com'
    const email = 'buyer@example.org'
    const origin = 'https://localledger.aiotfy.com'
    const product = 'localledger'
    const receipt = { id: 'original', sku: 'all', claim: 'secret' }
    const publish = vi.fn()
    const location = {
      origin,
      href: origin + '/#billing-account',
      assign: vi.fn(),
    }
    vi.stubEnv('NEXT_PUBLIC_BILLING_ORIGIN', api)
    vi.stubGlobal('React', React)
    vi.stubGlobal('window', { location, addEventListener: vi.fn() })
    vi.stubGlobal('document', { getElementById: () => null })
    vi.stubGlobal('location', location)
    vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify(receipt) })
    const ok = (body: object) => Response.json({ sandbox, ...body })
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({ token: 'verified' }))
      .mockResolvedValueOnce(
        ok({
          orders: [
            {
              ...receipt,
              status: 'paid',
              active: true,
              created_at: '2026-01-01',
              currency: 'usd',
              amount_minor: 4900,
            },
          ],
        }),
      )
    vi.stubGlobal('fetch', fetch)

    function render() {
      cursor = 0
      return BillingSandbox({ product, origin, publish })
    }
    render() // host check
    render() // open account from hash
    const html = () => renderToStaticMarkup(render())
    const panel = () => render()!.props.children[1].props.children
    const submit = () => panel()[1].props.onSubmit({ preventDefault() {} })
    expect(html()).toContain('Verify your email before checkout')
    expect(html()).not.toContain('All-Access')
    panel()[1].props.children[1].props.children.at(-1).props.onChange({ target: { value: email } })
    submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(html()).toContain('Verification code')
    expect(html()).not.toContain('All-Access')
    submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(html()).toContain(sandbox ? 'Test All-Access' : 'All-Access')
    expect(html().includes('Sandbox')).toBe(sandbox)
    expect(html()).toContain('Access active')
    const access = publish.mock.lastCall![0]
    const expired = new Response(null, { status: 401 })
    if (expiredPath === 'checkout') {
      fetch
        .mockResolvedValueOnce(ok({ status: 'pending' }))
        .mockResolvedValueOnce(expired)
      await panel()[0].props.onClick()
      const requests = fetch.mock.calls
        .slice(-2)
        .map(([url, init]) => [url, JSON.parse(init.body)])
      expect(requests).toEqual([
        [api + '/v1/order-status', { ...receipt, product }],
        [api + '/v1/checkout', { ...receipt, product, token: 'verified', ...(sandbox ? {} : { email }) }],
      ])
      expect(location.assign).not.toHaveBeenCalled()
    } else {
      fetch.mockResolvedValueOnce(expired)
      await expect(access.verify()).rejects.toThrow('verify your email again')
    }
    expect(publish).toHaveBeenLastCalledWith(null)
    expect(await access.verify()).toBe(false)
    expect(html()).toContain('Email me a code')
    expect(html()).not.toMatch(/All-Access|Access active|Sign out/)
  },
)

it('starts a fresh live checkout after a delayed payment webhook', async () => {
  vi.useFakeTimers()
  const origin = 'https://localledger.aiotfy.com'
  const location = { origin, href: origin + '/?billing=return', assign: vi.fn() }
  const email = 'buyer@example.org'
  const base = 'billing:live:localledger:all'
  const key = await buyerKey(base, email)
  const receipt = { id: 'original', sku: 'all', claim: 'secret' }
  const items = new Map([[key, JSON.stringify(receipt)], [base + ':current', key]])
  vi.stubEnv('NEXT_PUBLIC_BILLING_ORIGIN', 'https://billing.aiotfy.com')
  vi.stubGlobal('React', React)
  vi.stubGlobal('window', { location, addEventListener: vi.fn() })
  vi.stubGlobal('document', { getElementById: () => null })
  vi.stubGlobal('location', location)
  vi.stubGlobal('history', { replaceState: (_: unknown, __: string, href: string) => location.href = href })
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => items.get(k) ?? null,
    setItem: (k: string, v: string) => items.set(k, v),
    removeItem: (k: string) => items.delete(k),
  })

  let status = 'pending'
  const ok = (body: object) => Response.json({ sandbox: false, ...body })
  const checkout = vi.fn(({ id }) => id === receipt.id
    ? Response.json({ error: 'checkout_not_open' }, { status: 409 })
    : ok({ id, url: 'https://checkout.stripe.com/new' }))
  const lookup = vi.fn(() => ok({ status }))
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/order-status')) return lookup()
    if (url.endsWith('/checkout')) return checkout(JSON.parse(String(init.body)))
    if (url.endsWith('/account/history')) return ok({
      orders: [{ ...receipt, status, active: true, created_at: '2026-01-01', currency: 'usd', amount_minor: 4900 }],
    })
    return ok({ token: 'verified' })
  })
  function render() {
    cursor = 0
    return BillingSandbox({ product: 'localledger', origin, publish: vi.fn() })
  }
  render()
  render()
  await vi.advanceTimersByTimeAsync(9000)
  expect(lookup).toHaveBeenCalledTimes(5)
  expect(renderToStaticMarkup(render())).toContain('Your payment is processing. Check your purchases again shortly.')
  expect(items.has(key)).toBe(false)
  expect(items.has(base + ':current')).toBe(false)

  status = 'paid' // The webhook arrives after polling stops.
  const panel = () => render()!.props.children[1].props.children
  const submit = () => panel()[1].props.onSubmit({ preventDefault() {} })
  panel()[1].props.children[1].props.children.at(-1).props.onChange({ target: { value: email } })
  submit()
  await vi.advanceTimersByTimeAsync(0)
  submit()
  await vi.advanceTimersByTimeAsync(0)
  expect(renderToStaticMarkup(render())).toContain('paid')
  await panel()[0].props.onClick()
  expect(checkout.mock.results[0].value.status).toBe(200)
  expect(location.assign).toHaveBeenCalledWith('https://checkout.stripe.com/new')
})
