import { Breadcrumbs, JsonLd } from '../structured'
import { howToJsonLd } from '../../lib/schema'
import { base, guides, labels, meta } from '../../lib/seo'
import { FAQ } from '../faq'
export const dynamicParams = false
export function generateStaticParams() {
  return guides.map(({ slug }) => ({ slug }))
}
type Props = { params: Promise<{ slug: string }> }
async function guide({ params }: Props) {
  const { slug } = await params
  return guides.find((g) => g.slug === slug)!
}
export async function generateMetadata(p: Props) {
  const g = await guide(p)
  return meta(g.title, g.description, g.slug)
}
export default async function Guide(p: Props) {
  const g = await guide(p)
  const heading = g.comparison
    ? 'Workflow comparison'
    : 'Source fields and import mapping'
  return (
    <main className="article">
      <Breadcrumbs
        trail={[
          { name: 'Guides', path: '/#guides' },
          { name: g.title, path: '/' + g.slug + '/' },
        ]}
      />
      <h1>{g.title}</h1>
      <p>{g.summary}</p>
      {g.manual && (
        <p className="manual-note">
          Automated settlement parsing supports Amazon Flat File V2, Stripe
          balance exports, PayPal activity CSVs, and Shopify Payouts CSVs. Use
          this mapping to prepare the journal manually. Bank Formats can convert
          your bank payout CSV now to QBO, OFX, Xero Bank CSV or SaasAnt CSV.
        </p>
      )}
      {g.slug === 'one-time-vs-subscription-bookkeeping-tools' ? (
        <a className="primary" href="/#pricing">
          Compare passes
        </a>
      ) : (
        <a className="primary" href={'/#' + (g.manual ? 'bank' : g.module)}>
          Open {g.manual ? 'Bank Formats' : labels[g.index].toLowerCase()} →
        </a>
      )}
      <h2 id="mapping">{heading}</h2>
      <p className="table-scroll-hint">
        Swipe table horizontally to view all columns
      </p>
      <div
        className="table-wrap"
        role="region"
        aria-labelledby="mapping"
        tabIndex={0}
      >
        <table>
          <thead>
            <tr>
              <th scope="col">{g.comparison ? 'Option' : 'Source'}</th>
              <th scope="col">{g.comparison ? 'Comparison' : 'Target'}</th>
              <th scope="col">What to check</th>
            </tr>
          </thead>
          <tbody>
            {g.headers.map(({ source, target, note }) => (
              <tr key={source}>
                <th scope="row">{source}</th>
                <td>{target}</td>
                <td>{note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <h2>Verification steps</h2>
      <ol>
        {g.steps.map((step) => (
          <li key={step}>{step}</li>
        ))}
      </ol>
      <h2>Common import errors &amp; troubleshooting</h2>
      <ul className="error-list">
        {g.errors.map(({ error, cause, fix }) => (
          <li key={error}>
            <h3>{error}</h3>
            <p>{cause}</p>
            <p>
              <strong>Fix</strong> {fix}
            </p>
          </li>
        ))}
      </ul>
      <JsonLd
        data={howToJsonLd({
          name: g.title,
          description: g.summary,
          url: base + '/' + g.slug + '/',
          steps: g.steps,
        })}
      />
      <FAQ questions={g.faq} slug={g.slug} />
      <h2>Related guides</h2>
      {guides
        .filter((other) => g !== other && g.module === other.module)
        .map((other) => (
          <a className="block" key={other.slug} href={'/' + other.slug + '/'}>
            {other.title}
          </a>
        ))}
    </main>
  )
}
