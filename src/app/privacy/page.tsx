import { meta } from '../../lib/seo'
import { Breadcrumbs } from '../structured'

export const metadata = meta(
  'Privacy | LocalLedger',
  'How LocalLedger processes financial files 100% in your browser with zero file uploads, plus truthful disclosure of edge and anonymous product telemetry.',
  'privacy',
)

export default function Privacy() {
  return (
    <main className="article">
      <Breadcrumbs trail={[{ name: 'Privacy', path: '/privacy/' }]} />
      <h1>Privacy</h1>
      <p>
        File processing is 100% client-side. Your browser reads, converts and
        exports your files. LocalLedger uploads 0 bytes of bank statements,
        settlement reports, CSVs, OFX, QBO, MT940, CAMT.053 files or PDFs to any
        server.
      </p>
      <h2>Page performance and visits</h2>
      <p>
        Cloudflare Web Analytics uses cookieless edge analytics and real user
        monitoring (RUM) beacons to measure page performance and aggregate
        pageviews. These measurements use no cookies and include no file
        contents.
      </p>
      <p>PostHog is disabled. Usage diagnostics stay in memory with no cookies, person profiles or automatic pageviews.</p>
      <h2>Local license</h2>
      <p>
        LocalLedger uses browser localStorage also to remember your local
        license pass and its module selection in the current browser profile.
        You can review or reset the pass under{' '}
        <a href="/unlock/">Manage license</a>.
      </p>
      <h2>Scope of the converter</h2>
      <p>
        LocalLedger formats financial files into accounting import templates and
        does not provide accounting, tax, or legal advice. Review every journal
        and reconciliation against your chart of accounts before importing.
      </p>
      <section>
        <h2>Optional HQ analytics</h2>
        <p>Your browser saves your choice in localStorage. If you opt in, Aiotfy HQ receives usage events at events.aiotfy.com/v1/events with a random visitor ID valid for up to 30 days in localStorage, a session ID, channel and campaign code. Optional feedback sends only the product, a submission ID, topic, rating and reason to events.aiotfy.com/v1/feedback. Neither request includes filenames or file contents. To withdraw, select HQ analytics · change and then No thanks. Do Not Track and Global Privacy Control block both requests.</p>
      </section>
    </main>
  )
}
