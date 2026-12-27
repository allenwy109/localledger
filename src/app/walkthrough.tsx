'use client'

import { Play } from 'lucide-react'
import { useState } from 'react'
import { JsonLd } from './structured'

const poster = '/yt-walkthrough-poster.webp'
const video = {
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: 'Turn a Stripe or Shopify payout report into a QuickBooks or Xero journal locally',
  description:
    'A 37-second walkthrough showing how LocalLedger loads a sample Stripe or Shopify payout file, maps the columns, previews the journal, and downloads a QuickBooks or Xero journal file, all in your browser.',
  thumbnailUrl: 'https://localledger.aiotfy.com' + poster,
  uploadDate: '2026-12-27',
  duration: 'PT37S',
  embedUrl: 'https://www.youtube-nocookie.com/embed/xgmenXJLToI',
}

export function Walkthrough() {
  const [playing, setPlaying] = useState(false)

  return (
    <section
      aria-labelledby="walkthrough"
      className="flex flex-col items-center justify-center gap-6 md:flex-row md:gap-12"
    >
      <div className="max-w-md">
        <h2 id="walkthrough">{video.name}</h2>
        <p>{video.description}</p>
      </div>
      <div className="aspect-[9/16] w-full max-w-[288px] shrink-0">
        {playing ? (
          <iframe
            className="h-full w-full rounded-xl"
            src={video.embedUrl + '?autoplay=1&rel=0'}
            title={video.name}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        ) : (
          <button
            type="button"
            aria-label={'Play ' + video.name}
            className="group relative grid h-full w-full place-items-center overflow-hidden rounded-xl border border-slate-200 shadow-sm"
            onClick={() => setPlaying(true)}
          >
            <img src={poster} width={540} height={960} loading="lazy" alt="" />
            <span className="absolute grid h-16 w-16 place-items-center rounded-full border-2 border-white bg-emerald-700 text-white shadow-lg group-hover:bg-emerald-800">
              <Play aria-hidden="true" fill="currentColor" className="ml-1" />
            </span>
          </button>
        )}
      </div>
      <JsonLd data={video} />
    </section>
  )
}
