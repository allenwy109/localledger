import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { base, guides, urls } from '../src/lib/seo'

const NEW_SLUGS = [
  'qbo-web-connect-vs-quickbooks-journal-csv',
  'scanned-bank-statement-pdf-text-layer',
] as const

const RED_LINE_PATTERNS: [string, RegExp][] = [
  ['em-dash', /\u2014/],
  ['en-dash', /\u2013/],
  ['exclamation', /!/],
  ['dollar-sign', /\$/],
  ['trial-word', /\btrial\b/i],
  ['pages-dev', /\.pages\.dev/i],
  ['vercel-app', /\.vercel\.app/i],
  ['bare-aiotfy-link', /href="https?:\/\/(?:www\.)?(?:aiotfy\.com|solo\.aiotfy\.com)\/?"/i],
  ['fake-rating', /aggregateRating|"@type"\s*:\s*"Review"/i],
  ['offers-schema', /"offers"\s*:/i],
]

describe('CL-017 LocalLedger GEO Wave 2', () => {
  it('registers both new slugs in guides and sitemap urls', () => {
    for (const slug of NEW_SLUGS) {
      const g = guides.find((x) => x.slug === slug)
      expect(g, slug).toBeDefined()
      expect(urls).toContain(base + '/' + slug + '/')
    }
  })

  it('indexes both new pages and factual Q&A in public/llms.txt', () => {
    const llms = readFileSync(join(process.cwd(), 'public/llms.txt'), 'utf8')
    for (const slug of NEW_SLUGS) {
      expect(llms).toContain('https://localledger.aiotfy.com/' + slug + '/')
    }
    expect(llms).toContain('QBO Web Connect')
    expect(llms).toContain('text-layer bank statement PDFs')
    expect(llms).not.toMatch(/[\u2014\u2013!]/)
  })

  it('verifies built static HTML, JSON-LD verbatim match, and red lines', () => {
    const outDir = join(process.cwd(), 'out')
    expect(existsSync(outDir)).toBe(true)

    const sitemap = readFileSync(join(outDir, 'sitemap.xml'), 'utf8')
    for (const slug of NEW_SLUGS) {
      expect(sitemap).toContain('<loc>https://localledger.aiotfy.com/' + slug + '/</loc>')

      const htmlPath = join(outDir, slug, 'index.html')
      expect(existsSync(htmlPath), htmlPath).toBe(true)
      const html = readFileSync(htmlPath, 'utf8')
      const url = 'https://localledger.aiotfy.com/' + slug + '/'

      expect(html).toContain('<link rel="canonical" href="' + url + '"/>')
      expect(html).toContain('<meta property="og:url" content="' + url + '"/>')
      expect(html).toContain('by Aiotfy')
      expect(html).toContain('mailto:localledger@aiotfy.com')

      // Check JSON-LD blocks
      const blocks = [
        ...html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs),
      ].map((m) => JSON.parse(m[1]))
      const types = blocks.map((b) => b['@type'])
      expect(types).toContain('BreadcrumbList')
      expect(types).toContain('HowTo')
      expect(types).toContain('FAQPage')

      const visible = html
        .split('<body')[1]
        .replace(/<script\b[^>]*>.*?<\/script>/gs, '')
        .replace(/<!--.*?-->/gs, '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&quot;/g, '"')
        .replace(/&#x27;/g, "'")
        .replace(/\s+/g, ' ')

      const faqBlock = blocks.find((b) => b['@type'] === 'FAQPage')
      expect(faqBlock.mainEntity.length).toBeGreaterThanOrEqual(3)
      for (const q of faqBlock.mainEntity) {
        expect(visible).toContain(q.name)
        expect(visible).toContain(q.acceptedAnswer.text)
      }

      const howToBlock = blocks.find((b) => b['@type'] === 'HowTo')
      expect(howToBlock.step.length).toBeGreaterThanOrEqual(3)
      for (const step of howToBlock.step) {
        expect(visible).toContain(step.text)
      }

      // Red lines on visible text + JSON-LD + links
      const bodyOnly = html.split('<body')[1]
      const cleanBody = bodyOnly
        .replace(/<!--.*?-->/gs, '')
        .replace(/<script\b(?![^>]*type="application\/ld\+json")[^>]*>.*?<\/script>/gs, '')
      for (const [label, rx] of RED_LINE_PATTERNS) {
        expect(cleanBody, slug + ' ' + label).not.toMatch(rx)
      }
    }
  })
})
