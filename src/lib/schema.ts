import { base, homeDescription } from './seo'

export function softwareApplicationJsonLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'LocalLedger',
    applicationCategory: 'FinanceApplication',
    operatingSystem: 'Web Browser',
    url: base + '/',
    description: homeDescription,
    publisher: { '@type': 'Organization', name: 'Aiotfy' },
  }
}

export function howToJsonLd({
  name,
  description,
  url,
  steps,
}: {
  name: string
  description: string
  url: string
  steps: readonly string[]
}) {
  return {
    '@context': 'https://schema.org',
    '@type': 'HowTo',
    name,
    description,
    url,
    step: steps.map((text) => ({ '@type': 'HowToStep', text })),
  }
}

export function breadcrumbJsonLd(items: { name: string; url: string }[]) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(({ name, url }, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: url,
    })),
  }
}
