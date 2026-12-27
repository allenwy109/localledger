import {
  guides,
  base,
  homeHowToSteps,
  labels,
  homeTitle,
  homeDescription,
  homeFAQ,
  meta,
} from '../lib/seo'
import { softwareApplicationJsonLd, howToJsonLd } from '../lib/schema'
import { Breadcrumbs, JsonLd } from './structured'
import { FAQ } from './faq'
import { Pricing } from './pricing'
import Converter from './converter'
import { Walkthrough } from './walkthrough'
export const metadata = meta(homeTitle, homeDescription)
export default function Home() {
  return (
    <main className="wrap">
      <div className="hero">
        <div>
          <Breadcrumbs />
          <h1>Financial file converter</h1>
          <p>{homeDescription}</p>
        </div>
      </div>
      <Converter />
      <section aria-labelledby="coverage">
        <h2 id="coverage">What you can reconcile</h2>
        <div className="grid md:grid-cols-3 gap-6 mt-6">
          <div>
            <h3>Settlement reports</h3>
            <p>
              Separate Amazon refund tax and shipping from sales. Trace Stripe
              fees and PayPal refunds through clearing. Match Shopify Payouts to
              bank deposits after fees and reserves.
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
              Read CSVs from Chase, Wells Fargo (headerless), Bank of America,
              Citi and Capital One. Check wrapped descriptions and date formats
              in US and European PDF statements.
            </p>
          </div>
        </div>
      </section>
      <section aria-labelledby="how-it-works">
        <h2 id="how-it-works">How it works</h2>
        <ol className="list-decimal pl-6 mt-4 space-y-2 text-slate-600">
          {homeHowToSteps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </section>
      <Walkthrough />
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
      <JsonLd data={softwareApplicationJsonLd()} />
      <JsonLd
        data={howToJsonLd({
          name: 'How it works',
          description: homeDescription,
          url: base + '/',
          steps: homeHowToSteps,
        })}
      />
      <FAQ questions={homeFAQ} />
      <p className="text-center my-12 text-sm">
        100% Client-Side Financial File Conversion Box. Files Never Leave Your
        Browser
      </p>
    </main>
  )
}
