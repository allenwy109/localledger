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
      <section aria-labelledby="coverage">
        <h2 id="coverage">What you can reconcile</h2>
        <div className="grid md:grid-cols-3 gap-6 mt-6">
          <div>
            <h3>Amazon and Stripe</h3>
            <p>
              Separate Amazon refund tax, refund shipping, chargebacks, A-to-z
              Guarantee claims and liquidation proceeds and fees. Trace Stripe
              fees and refunds through clearing.
            </p>
          </div>
          <div>
            <h3>Journal imports</h3>
            <p>
              Export QuickBooks debits and credits or a single signed Amount for
              SaasAnt / Transaction Pro. Xero journals use No Tax and split
              above 300 rows into balanced files.
            </p>
          </div>
          <div>
            <h3>Bank statements</h3>
            <p>
              Read Chase, headerless Wells Fargo and Bank of America (BofA) CSV
              files. Merge multi-line PDF descriptions and check European dates
              in DD/MM/YYYY or DD.MM.YYYY format.
            </p>
          </div>
        </div>
      </section>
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
