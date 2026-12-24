import {
  guides,
  labels,
  homeTitle,
  homeDescription,
  homeFAQ,
  meta,
} from '../lib/seo'
import { FAQ } from './faq'
import { Pricing } from './pricing'
import Converter from './converter'
export const metadata = meta(homeTitle, homeDescription)
export default function Home() {
  return (
    <main className="wrap">
      <div className="hero">
        <div>
          <h1>Financial file converter</h1>
          <p>
            Convert settlements, bank files, and PDFs. Files never leave your
            browser.
          </p>
        </div>
      </div>
      <Converter />
      <Pricing />
      <section id="guides">
        <h2>Conversion guides</h2>
        <div className="grid md:grid-cols-3 gap-7">
          {labels.map((name, index) => (
            <div className="directory" key={name}>
              <h3>{name}</h3>
              {guides
                .filter((g) => g.index === index)
                .map((g) => (
                  <a key={g.slug} href={'/' + g.slug + '/'}>
                    {g.title}
                  </a>
                ))}
            </div>
          ))}
        </div>
      </section>
      <FAQ questions={homeFAQ} />
      <p className="text-center my-12 text-sm">
        100% Client-Side Financial File Conversion Box. Files Never Leave Your
        Browser
      </p>
    </main>
  )
}
