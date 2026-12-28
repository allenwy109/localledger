import { readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import Home from '../src/app/page'
import Guide from '../src/app/[slug]/page'
import Privacy, { metadata } from '../src/app/privacy/page'
import sitemap from '../src/app/sitemap'
import {
  base,
  guides,
  homeDescription,
  homeFAQ,
  homeHowToSteps,
  urls,
} from '../src/lib/seo'
import {
  breadcrumbJsonLd,
  howToJsonLd,
  softwareApplicationJsonLd,
} from '../src/lib/schema'
import { defaults, exportXeroBatches, journal } from '../src/lib/journal'
import { exportXeroBankBatches } from '../src/lib/bank'
import { readCSV } from '../src/lib/common'

function schemas(html: string) {
  return Array.from(
    html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    (m) => JSON.parse(m[1]),
  )
}

function visible(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<[^>]*>/g, '')
    .replaceAll('&#x27;', "'")
    .replaceAll('&quot;', '"')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
}

function checkTrail(html: string, items: { name: string; url: string }[]) {
  const trail =
    html.match(/aria-label="Breadcrumb"[^>]*>(.*?)<\/div>/)?.[1] ?? ''
  expect(visible(trail)).toBe(items.map((i) => i.name).join(' / '))
  const data = schemas(html).find((d) => d['@type'] === 'BreadcrumbList')
  expect(data).toEqual(breadcrumbJsonLd(items))
  expect(data.itemListElement).toEqual(
    items.map(({ name, url }, i) => ({
      '@type': 'ListItem',
      name,
      item: url,
      position: i + 1,
    })),
  )
}

const root = { name: 'LocalLedger', url: base + '/' }
it('discloses processing, analytics, storage and scope on the canonical privacy page', () => {
  const html = renderToStaticMarkup(Privacy())
  expect(metadata.title).toBe('Privacy | LocalLedger')
  expect(metadata.description).toBe(
    'How LocalLedger processes financial files 100% in your browser with zero file uploads, plus truthful disclosure of edge and anonymous product telemetry.',
  )
  expect(metadata.alternates.canonical).toBe(base + '/privacy/')
  for (const term of [
    '100% client-side',
    '0 bytes',
    'Cloudflare Web Analytics',
    'cookieless',
    'RUM',
    'PostHog',
    'site, module, format, tier and row count',
    'identified_only',
    'Autocapture, session recording and surveys are disabled',
    'no file contents, account numbers, transaction descriptions or amounts',
    'localStorage',
    '/unlock/',
    'does not provide accounting, tax, or legal advice',
    'chart of accounts',
  ])
    expect(html).toContain(term)
  checkTrail(html, [root, { name: 'Privacy', url: base + '/privacy/' }])
})

const slugs = [
  'stripe-to-xero-quickbooks-fee-reconciliation',
  'stripe-refund-chargeback-payout-matching',
]
it.each(slugs)('provides detailed settlement checks for %s', (slug) => {
  const g = guides.find((g) => g.slug === slug)!
  expect(g).toMatchObject({ module: 'settlement', index: 0 })
  expect([
    g.headers.length,
    g.steps.length,
    g.errors.length,
    g.faq.length,
  ]).toEqual([6, 4, 4, 3])
  expect(JSON.stringify(g)).not.toMatch(
    /[!\u2013\u2014]|coming soon|simulated|trial|roadmap/i,
  )
  const questions = guides.flatMap((g) =>
    g.faq.map(([q]) => q.trim().toLowerCase()),
  )
  expect(new Set(questions).size).toBe(102)
})

function checkContent(
  html: string,
  how: Parameters<typeof howToJsonLd>[0],
  questions: string[][],
) {
  const data = schemas(html)
  expect(JSON.stringify(data)).not.toMatch(
    /"(aggregateRating|review|offers|price)":/i,
  )
  const task = data.find((d) => d['@type'] === 'HowTo')
  expect(task).toEqual(howToJsonLd(how))
  expect(visible(html)).toContain(task.name)
  expect(visible(html)).toContain(task.description)
  const list = html.match(/<ol[^>]*>(.*?)<\/ol>/)?.[1] ?? ''
  expect(task.step).toEqual(
    Array.from(list.matchAll(/<li>(.*?)<\/li>/g), (m) => ({
      '@type': 'HowToStep',
      text: visible(m[1]),
    })),
  )
  const faq = data.find((d) => d['@type'] === 'FAQPage')
  const pairs = Array.from(
    html.matchAll(
      /<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g,
    ),
    (m) => [visible(m[1]), visible(m[2])],
  )
  expect(pairs).toEqual(questions)
  expect(faq.mainEntity).toEqual(
    pairs.map(([name, text]) => ({
      '@type': 'Question',
      name,
      acceptedAnswer: { '@type': 'Answer', text },
    })),
  )
}

it('renders the application and visible home instructions without commercial claims', () => {
  const html = renderToStaticMarkup(Home())
  const app = softwareApplicationJsonLd()
  expect(app).toEqual({
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'LocalLedger',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web Browser',
    url: root.url,
    description: homeDescription,
    publisher: { '@type': 'Organization', name: 'Aiotfy' },
  })
  expect(schemas(html)).toContainEqual(app)
  expect(homeHowToSteps).toHaveLength(4)
  checkTrail(html, [root])
  checkContent(
    html,
    {
      name: 'How it works',
      description: homeDescription,
      url: root.url,
      steps: homeHowToSteps,
    },
    homeFAQ,
  )
})

it.each(guides)(
  'matches visible steps, breadcrumb and FAQ for $slug',
  async (g) => {
    const html = renderToStaticMarkup(
      await Guide({ params: Promise.resolve({ slug: g.slug }) }),
    )
    const url = base + '/' + g.slug + '/'
    checkTrail(html, [
      root,
      { name: 'Guides', url: base + '/#guides' },
      { name: g.title, url },
    ])
    checkContent(
      html,
      { name: g.title, description: g.summary, url, steps: g.steps },
      g.faq,
    )
  },
)

it('limits the shared footer to the approved links', () => {
  const footer = readFileSync('src/app/layout.tsx', 'utf8').match(
    /<footer[\s\S]*?<\/footer>/,
  )![0]
  expect(footer).toContain('by Aiotfy')
  expect(
    Array.from(footer.matchAll(/href="([^"]+)"/g), (m) => m[1]).sort(),
  ).toEqual(
    [
      '/privacy/',
      '/unlock/',
      'mailto:localledger@aiotfy.com',
      ...'tonefolio w9ready kitpick memorialcard stocklabel depositproof redact visatimeline bundleindex briefdeck seatpatch'
        .split(' ')
        .map((site) => 'https://' + site + '.aiotfy.com'),
      'https://sutravedic.com',
    ].sort(),
  )
})

it('indexes exactly 35 pages with scope and Q&A', () => {
  const content = readFileSync('public/llms.txt', 'utf8')
  expect(new Set(urls).size).toBe(35)
  expect(sitemap().map((entry) => entry.url)).toEqual(urls)
  expect(content.match(/https:\/\/[^)\s]+/g)?.sort()).toEqual([...urls].sort())
  expect(content).toContain('Q&A')
  expect(content).toContain('does not provide accounting, tax, or legal advice')
})

const settlement = journal(
  'id,created,type,amount,fee\na,2024-02-29,charge,10,1\nb,2024-02-29,charge,20,2',
)
const transactions = [
  '2024-02-29',
  '2026-03-08',
  '2026-11-01',
  '2027-01-01',
].map((date) => ({ date, description: 'Deposit', amount: 10 }))
it.each(transactions)(
  'preserves $date in every Xero journal part',
  ({ date }) => {
    const parts = exportXeroBatches(
      { ...settlement, date },
      defaults,
      Infinity,
      3,
    )
    expect(parts).toHaveLength(2)
    expect(parts.flatMap((p) => readCSV(p.csv).rows.map((r) => r[1]))).toEqual(
      Array(6).fill(date.split('-').reverse().join('/')),
    )
  },
)
it('preserves each calendar date across Xero bank parts', () => {
  const parts = exportXeroBankBatches(transactions, 2)
  expect(parts).toHaveLength(2)
  expect(parts.flatMap((p) => readCSV(p.csv).rows.map((r) => r[0]))).toEqual(
    transactions.map((t) => t.date),
  )
})
it.each([
  '',
  '2026-02-30',
  '2026-02-29',
  '2100-02-29',
  '2026-04-31',
  '2026-13-01',
  '2026-03-08T23:00:00-08:00',
])('blocks invalid journal and late bank batch dates (%s)', (date) => {
  expect(() =>
    exportXeroBatches({ ...settlement, date }, defaults, Infinity, 3),
  ).toThrow(/blocked/i)
  expect(() =>
    exportXeroBankBatches([...transactions, { ...transactions[0], date }], 2),
  ).toThrow(/blocked/i)
})
