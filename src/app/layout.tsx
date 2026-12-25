import './style.css'
import { TelemetryInit } from './pricing'
import { LockKeyhole, BookOpen } from 'lucide-react'
export const metadata = { icons: { icon: '/favicon.svg' } }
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
        <footer className="wrap flex-wrap">
          <div className="flex items-center gap-2">
            <img width="122" height="32" src="/logo.svg" alt="LocalLedger" />
            <small className="text-xs text-slate-500">by Aiotfy</small>
          </div>
          <a href="/unlock/">Manage license</a>
        </footer>
      </body>
    </html>
  )
}
