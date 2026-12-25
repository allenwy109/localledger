import { base } from '../lib/seo'
import { breadcrumbJsonLd } from '../lib/schema'

export function JsonLd({ data }: { data: object }) {
  return (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{
        __html: JSON.stringify(data).replace(/</g, '\\u003c'),
      }}
    />
  )
}

export function Breadcrumbs({
  trail = [],
}: {
  trail?: { name: string; path: string }[]
}) {
  const items = [{ name: 'LocalLedger', path: '/' }, ...trail]
  return (
    <>
      <div role="navigation" aria-label="Breadcrumb" className="text-sm">
        {items.map(({ name, path }, i) => (
          <span key={path}>
            {i > 0 && ' / '}
            {i === items.length - 1 ? (
              <span aria-current="page">{name}</span>
            ) : (
              <a href={path}>{name}</a>
            )}
          </span>
        ))}
      </div>
      <JsonLd
        data={breadcrumbJsonLd(
          items.map(({ name, path }) => ({ name, url: base + path })),
        )}
      />
    </>
  )
}
