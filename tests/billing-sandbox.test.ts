import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { Pricing } from '../src/app/pricing'
import { checkOrder, pollReturn, billingOrigin, buyerKey, checkMode } from '../src/lib/billingSandbox'

const api = 'https://billing-sandbox.aiotfy.com'
const key = 'billing:test:localledger:all'
const receipt = { id: 'original', sku: 'all', claim: 'secret' }

beforeEach(() => {
  const storage = new Map([[key, JSON.stringify(receipt)]])
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => storage.set(k, v),
    removeItem: (k: string) => storage.delete(k),
  })
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

it.each(['https://buy.stripe.com/example', ''])(
  'routes pricing only to the account with legacy link "%s"',
  (link) => {
    vi.stubGlobal('React', React)
    vi.stubEnv('NEXT_PUBLIC_BILLING_ORIGIN', api)
    vi.stubEnv('NEXT_PUBLIC_STRIPE_LINK_SINGLE', link)
    vi.stubEnv('NEXT_PUBLIC_STRIPE_LINK_ALL', link)
    const html = renderToStaticMarkup(React.createElement(Pricing))
    expect(html).toContain('href="#billing-account"')
    expect(html).not.toMatch(
      /buy\.stripe\.com|<button|Early Access Preview|Single Module Pass/,
    )
  },
)

it('accepts only the exact billing API origin', () => {
  expect(billingOrigin(api)).toBe(api)
  const live = 'https://billing.aiotfy.com'
  expect(billingOrigin(live)).toBe(live)
  for (const value of [
    undefined, '', live + '/', live + '?test', live + '#test', live + ':443',
    live + '@example.org', live + '.example.org', live.replace('https', 'http'),
    'https://other.aiotfy.com',
    api + '.example.org',
    api + '/',
    api + ':443',
    api.replace('https', 'http'),
  ]) {
    expect(billingOrigin(value)).toBe('')
  }
})

it('retries a pending order with the original ID and claim', async () => {
  const lookup = vi.fn(async () => ({ status: 'pending' }))
  expect(await checkOrder(key, 'all', lookup)).toEqual({ info: receipt })
  expect(lookup).toHaveBeenCalledWith(receipt)
  expect(sessionStorage.getItem(key)).toBe(JSON.stringify(receipt))
})

it.each(['expired', 'failed', 'refunded'])(
  'allows a fresh checkout after %s',
  async (status) => {
    const lookup = vi.fn(async () => ({ status }))
    const result = await checkOrder(key, 'all', lookup)
    expect(result.info).toBeUndefined()
    expect(result.notice).toContain(status)
    expect(sessionStorage.getItem(key)).toBeNull()
    const { info } = await checkOrder(key, 'all', lookup)
    expect(lookup).toHaveBeenCalledTimes(1)
    expect(info?.id).toBeTruthy()
    expect(info?.id).not.toBe(receipt.id)
    expect(info?.claim).toHaveLength(43)
    expect(sessionStorage.getItem(key)).toBe(JSON.stringify(info))
  },
)

it('holds suspended orders for review', async () => {
  const result = await checkOrder(key, 'all', async () => ({
    status: 'suspended',
  }))
  expect(result.info).toBeUndefined()
  expect(result.notice).toMatch(/review/)
  expect(sessionStorage.getItem(key)).toBe(JSON.stringify(receipt))
})

it('confirms payment and releases the retry lock without starting checkout', async () => {
  const result = await checkOrder(key, 'all', async () => ({ status: 'paid' }))
  expect(result.info).toBeUndefined()
  expect(result.notice).toMatch(/Payment received/)
  expect(sessionStorage.getItem(key)).toBeNull()
})

it.each([true, false])(
  'stops return polling on payment or at the cap (paid=%s)',
  async (paid) => {
    vi.useFakeTimers()
    const lookup = vi
      .fn(async () => ({ status: paid ? 'paid' : 'pending' }))
      .mockResolvedValueOnce({ status: 'pending' })
    const result = pollReturn(key, lookup, new AbortController().signal)
    await vi.runAllTimersAsync()
    expect(await result).toContain(paid ? 'Payment received' : 'pending')
    expect(lookup).toHaveBeenCalledTimes(paid ? 2 : 5)
    expect(sessionStorage.getItem(key)).toBe(
      paid ? null : JSON.stringify(receipt),
    )
  },
)

it('stops return polling immediately and keeps suspended receipts for review', async () => {
  const lookup = vi.fn(async () => ({ status: 'suspended' }))
  const notice = await pollReturn(key, lookup, new AbortController().signal)
  expect(lookup).toHaveBeenCalledTimes(1)
  expect(notice).toMatch(/review/)
  expect(sessionStorage.getItem(key)).toBe(JSON.stringify(receipt))
})

it.each([true, false])('requires the configured response mode (sandbox=%s)', sandbox => {
  expect(() => checkMode({ sandbox }, sandbox)).not.toThrow()
  expect(() => checkMode({ sandbox: !sandbox }, sandbox)).toThrow()
  expect(() => checkMode({}, sandbox)).toThrow()
})

it('isolates live retries by normalized buyer without storing the address', async () => {
  const base = 'billing:live:localledger:all'
  const key = await buyerKey(base, ' Buyer@Example.org ')
  expect(key).toBe(await buyerKey(base, 'buyer@example.org'))
  expect(key).not.toBe(await buyerKey(base, 'other@example.org'))
  expect(key).toMatch(/^billing:live:localledger:all:[a-f0-9]{64}$/)
})
