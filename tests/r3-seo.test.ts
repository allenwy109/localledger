import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import { guides, urls } from '../src/lib/seo'

it('lists every canonical route in llms.txt without other hosts or restricted copy', () => {
  const content = readFileSync('public/llms.txt', 'utf8')
  expect(content).not.toMatch(
    /coming soon|simulated|\btrial\b|roadmap|localledger\.(?:pages\.dev|com)|[\u2013\u2014]/i,
  )
  const links = content.match(/https?:\/\/[^\s)]+/gi) ?? []
  expect(links.sort()).toEqual([...urls].sort())
  expect(
    links.every(
      (url) => new URL(url).origin === 'https://localledger.aiotfy.com',
    ),
  ).toBe(true)
})

it.each([
  'paypal-settlement-to-xero',
  'shopify-payouts-to-quickbooks',
  'paypal-to-quickbooks-journal-csv',
  'shopify-payouts-to-xero-csv',
])('opens the automated settlement converter for %s', (slug) => {
  const guide = guides.find((g) => g.slug === slug)
  expect(guide).toMatchObject({ index: 0, module: 'settlement' })
  expect(guide?.manual).not.toBe(true)
})

it('reserves manual mapping for Etsy', () => {
  expect(guides.filter((g) => g.manual).map((g) => g.slug)).toEqual([
    'etsy-statement-to-quickbooks',
  ])
})
