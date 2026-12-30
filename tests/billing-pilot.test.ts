import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, it, vi } from 'vitest'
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

it.each(['checkout', 'account/history'])(
  'requires verification for checkout and returns to sign-in on %s 401',
  async (expiredPath) => {
    vi.useFakeTimers()
    const api = 'https://billing-sandbox.aiotfy.com'
    const origin = 'https://localledger.aiotfy.com'
    const product = 'localledger'
    const receipt = { id: 'original', sku: 'all', claim: 'secret' }
    const publish = vi.fn()
    const location = {
      origin,
      href: origin + '/#billing-account',
      assign: vi.fn(),
    }
    vi.stubEnv('NEXT_PUBLIC_BILLING_SANDBOX', api)
    vi.stubGlobal('React', React)
    vi.stubGlobal('window', { location, addEventListener: vi.fn() })
    vi.stubGlobal('document', { getElementById: () => null })
    vi.stubGlobal('location', location)
    vi.stubGlobal('sessionStorage', { getItem: () => JSON.stringify(receipt) })
    const ok = (body: object) => Response.json({ sandbox: true, ...body })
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
    expect(html()).not.toContain('Test All-Access')
    submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(html()).toContain('Verification code')
    expect(html()).not.toContain('Test All-Access')
    submit()
    await vi.advanceTimersByTimeAsync(0)
    expect(html()).toContain('Test All-Access')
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
        [api + '/v1/checkout', { ...receipt, product, token: 'verified' }],
      ])
      expect(location.assign).not.toHaveBeenCalled()
    } else {
      fetch.mockResolvedValueOnce(expired)
      await expect(access.verify()).rejects.toThrow('verify your email again')
    }
    expect(publish).toHaveBeenLastCalledWith(null)
    expect(await access.verify()).toBe(false)
    expect(html()).toContain('Email me a code')
    expect(html()).not.toMatch(/Test All-Access|Access active|Sign out/)
  },
)
