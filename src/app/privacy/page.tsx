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
      <h2>Anonymous product usage</h2>
      <p>
        PostHog counts anonymous product events such as loading a file or
        completing a conversion. LocalLedger sanitizes product properties before
        sending them. Only site, module, format, tier and row count are allowed.
        The event also carries a project token and an anonymous identifier.
      </p>
      <p>
        We send no file contents, account numbers, transaction descriptions or
        amounts. PostHog uses <code>person_profiles</code> set to{' '}
        <code>identified_only</code>. Autocapture, session recording and surveys
        are disabled.
      </p>
      <h2>Local license</h2>
      <p>
        LocalLedger uses browser localStorage only to remember your local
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
    </main>
  )
}
