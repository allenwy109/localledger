import { base } from '../lib/seo'
export function FAQ({
  questions,
  slug,
}: {
  questions: string[][]
  slug?: string
}) {
  return (
    <section>
      <h2>Frequently asked questions</h2>
      {questions.map(([q, a]) => (
        <details key={q}>
          <summary>{q}</summary>
          <p>{a}</p>
        </details>
      ))}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify({
            '@context': 'https://schema.org',
            url: base + '/' + (slug ? slug + '/' : ''),
            '@type': 'FAQPage',
            mainEntity: questions.map(([name, text]) => ({
              '@type': 'Question',
              name,
              acceptedAnswer: { '@type': 'Answer', text },
            })),
          }),
        }}
      />
    </section>
  )
}
