import BillingAccount from "./BillingAccount";
import './style.css'
import { TelemetryInit } from './pricing'
import { LockKeyhole, BookOpen } from 'lucide-react'
export const metadata = { icons: { icon: '/favicon.svg' } }
import HqControls, {RelatedTool} from "./HqControls";
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <TelemetryInit />
        <header>
          <nav className="wrap flex items-center">
            <a href="/" className="brand">
              <img width="122" height="32" src="/logo.svg" alt="LocalLedger" />
            </a>
            <a href="/#guides">
              <BookOpen size={17} />
              Guides
            </a>
            <a href="/#pricing">Pricing</a>
            <span className="badge">
              <LockKeyhole size={16} />
              100% Client-Side · 0 Bytes Uploaded
            </span>
          </nav>
        </header>
        {children}
        <RelatedTool /><HqControls />
        <footer className="wrap">
          <div className="footer-row">
            <div className="flex items-center gap-2">
              <img width="122" height="32" src="/logo.svg" alt="LocalLedger" />
              <small className="text-xs text-slate-500">by Aiotfy</small>
            </div>
            <div className="footer-links">
              <a href="/privacy/">Privacy</a>
              <a href="/unlock/">Manage license</a>
              <a href="mailto:localledger@aiotfy.com">localledger@aiotfy.com</a>
            </div>
          </div>
          <div>
            <strong>More tools by Aiotfy</strong>
            <div className="footer-links mt-2">
              <a href="https://tonefolio.aiotfy.com">Tonefolio</a>
              <a href="https://w9ready.aiotfy.com">W9Ready</a>
              <a href="https://kitpick.aiotfy.com">KitPick</a>
              <a href="https://memorialcard.aiotfy.com">MemorialCard</a>
              <a href="https://stocklabel.aiotfy.com">StockLabel</a>
              <a href="https://depositproof.aiotfy.com">DepositProof</a>
              <a href="https://redact.aiotfy.com">RedactLocal</a>
              <a href="https://visatimeline.aiotfy.com">VisaTimeline</a>
              <a href="https://bundleindex.aiotfy.com">BundleIndex</a>
              <a href="https://briefdeck.aiotfy.com">BriefDeck</a>
              <a href="https://seatpatch.aiotfy.com">SeatPatch</a>
              <a href="https://sutravedic.com">Sutra Vedic</a>
            </div>
          </div>
        </footer>
      <BillingAccount product="localledger" origin="https://localledger.aiotfy.com" />
      </body>
    </html>
  )
}
