import { globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import {
  guides,
  urls,
  homeFAQ,
  homeTitle,
  homeDescription,
} from '../src/lib/seo'
import sitemap from '../src/app/sitemap'

it('keeps the old Pages host out of source and configuration', () => {
  for (const file of globSync([
    'src/**/*.*',
    'tests/**/*.ts',
    'README.md',
    '.env.example',
  ]))
    expect(readFileSync(file, 'utf8'), file).not.toMatch(
      /getlocalledger\.pages\.dev/i,
    )
})

it('credits Aiotfy in the shared footer', () => {
  const layout = readFileSync('src/app/layout.tsx', 'utf8')
  const footer = layout.match(/<footer\b[^>]*>([\s\S]*?)<\/footer>/)?.[1]
  expect(footer).toContain('by Aiotfy')
})

it('publishes all 35 canonical routes', () => {
  const origin = 'https://localledger.aiotfy.com/'
  expect(urls).toHaveLength(35)
  expect(urls.every((url) => url.startsWith(origin))).toBe(true)
  expect(sitemap().map((entry) => entry.url)).toEqual(urls)
  expect(urls.map((url) => url.slice(origin.length)).sort()).toEqual(
    [
      '',
      'privacy/',
      'stripe-to-xero-quickbooks-fee-reconciliation/',
      'stripe-refund-chargeback-payout-matching/',
      'amazon-settlement-to-quickbooks/',
      'amazon-settlement-to-xero/',
      'amazon-new-settlement-report-format/',
      'stripe-payouts-to-quickbooks/',
      'stripe-fees-refunds-journal-entry/',
      'shopify-payouts-to-quickbooks/',
      'etsy-statement-to-quickbooks/',
      'paypal-settlement-to-xero/',
      'paypal-to-quickbooks-journal-csv/',
      'shopify-payouts-to-xero-csv/',
      'bank-of-america-pdf-to-csv/',
      'citi-statement-to-csv/',
      'capital-one-statement-to-csv/',
      'csv-to-qbo/',
      'csv-to-ofx/',
      'ofx-to-csv/',
      'qbo-to-csv/',
      'qbo-web-connect-vs-quickbooks-journal-csv/',
      'scanned-bank-statement-pdf-text-layer/',
      'mt940-to-csv/',
      'mt940-to-qbo/',
      'camt-053-to-csv/',
      'camt-053-to-qbo/',
      'ofx-to-qbo/',
      'bank-statement-format-comparison/',
      'bank-statement-pdf-to-csv/',
      'bank-statement-pdf-to-qbo/',
      'bank-statement-pdf-to-excel/',
      'chase-bank-of-america-wells-fargo-pdf-to-csv/',
      'client-side-financial-converters/',
      'one-time-vs-subscription-bookkeeping-tools/',
    ].sort(),
  )
})

it('provides distinct metadata and questions across 33 guides', () => {
  expect(guides).toHaveLength(33)
  for (const key of ['slug', 'title', 'description', 'summary'] as const)
    expect(new Set(guides.map((g) => g[key])).size).toBe(33)
  const sets = guides.map((g) =>
    g.faq.map(([q]) => q.trim().toLowerCase()).sort(),
  )
  expect(new Set(sets.map((set) => JSON.stringify(set))).size).toBe(33)
  const questions = sets.flat()
  expect(new Set(questions).size).toBe(questions.length)
})

it.each(guides)(
  'has complete mapping and troubleshooting content for $slug',
  (g) => {
    expect(g.headers.length).toBeGreaterThanOrEqual(4)
    expect(g.headers.length).toBeLessThanOrEqual(6)
    expect(g.errors.length).toBeGreaterThanOrEqual(3)
    expect(g.errors.length).toBeLessThanOrEqual(4)
    expect(g.steps.length).toBeGreaterThanOrEqual(3)
    expect(g.steps.length).toBeLessThanOrEqual(4)
    expect(g.faq.length).toBeGreaterThanOrEqual(3)
    expect(g.faq.length).toBeLessThanOrEqual(6)
    const fields = [
      g.summary,
      ...g.steps,
      ...g.headers.flatMap((h) => [h.source, h.target, h.note]),
      ...g.errors.flatMap((e) => [e.error, e.cause, e.fix]),
      ...g.faq.flat(),
    ]
    for (const field of fields) expect(field.trim()).not.toBe('')
  },
)

it('keeps landing copy and structured data free of unsupported wording and hosts', () => {
  const content = JSON.stringify({
    guides,
    homeFAQ,
    homeTitle,
    homeDescription,
    urls,
  })
  for (const pattern of [
    /coming soon/i,
    /simulated/i,
    /\btrial\b/i,
    /\u2014|\u2013/,
    /localledger\.com/i,
    /localledger\.pages\.dev/i,
    /roadmap/i,
  ])
    expect(content).not.toMatch(pattern)
})
