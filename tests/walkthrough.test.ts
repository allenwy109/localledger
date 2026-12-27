import { existsSync, readFileSync } from 'node:fs'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import Home from '../src/app/page'

const html = renderToStaticMarkup(Home())
const name = 'Turn a Stripe or Shopify payout report into a QuickBooks or Xero journal locally'
const description =
  'A 37-second walkthrough showing how LocalLedger loads a sample Stripe or Shopify payout file, maps the columns, previews the journal, and downloads a QuickBooks or Xero journal file, all in your browser.'

it('publishes one VideoObject matching the visible walkthrough', () => {
  const videos = Array.from(
    html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g),
    (match) => JSON.parse(match[1]),
  ).filter((data) => data['@type'] === 'VideoObject')

  expect(videos).toEqual([
    {
      '@context': 'https://schema.org',
      '@type': 'VideoObject',
      name,
      description,
      thumbnailUrl: 'https://localledger.aiotfy.com/yt-walkthrough-poster.webp',
      uploadDate: '2026-12-27',
      duration: 'PT37S',
      embedUrl: 'https://www.youtube-nocookie.com/embed/xgmenXJLToI',
    },
  ])
  expect(videos[0]).not.toHaveProperty('contentUrl')
  expect(JSON.stringify(videos)).not.toMatch(/[\u2013\u2014!]/)
  expect(html).toContain(`<h2 id="walkthrough">${name}</h2><p>${description}</p>`)
})

it('offers a lazy local poster without loading YouTube before play', () => {
  expect(existsSync('public/yt-walkthrough-poster.webp')).toBe(true)
  expect(html).toContain(`type="button" aria-label="Play ${name}"`)
  const poster = html.match(/<img[^>]*src="\/yt-walkthrough-poster.webp"[^>]*>/)?.[0]
  for (const attr of ['width="540"', 'height="960"', 'loading="lazy"']) {
    expect(poster).toContain(attr)
  }
  const initial = html.replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
  expect(initial).not.toMatch(/<iframe|youtube(?:-nocookie)?\.com|ytimg\.com/i)
})

it('keeps the four attribution rewrites in the source and static export', () => {
  const expected = `/yt/profile / 200
/yt/profile/ / 200
/yt/yt-003 / 200
/yt/yt-003/ / 200
`
  expect(readFileSync('public/_redirects', 'utf8')).toBe(expected)
  if (existsSync('out/index.html')) {
    expect(readFileSync('out/_redirects', 'utf8')).toBe(expected)
  }
})
