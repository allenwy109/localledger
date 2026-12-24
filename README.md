# LocalLedger

Use Node 24 and run `npm install`, `npm run typecheck`, `npm test`, then `npm run build`. Run `npm run dev` for development. Regenerate the bundled PDF examples only with `npm run assets`. The build copies Inter and the matching PDF.js worker from npm packages. No external asset host is required.

## Static hosting

For Cloudflare Pages use the repository root, Node 24, build command `npm run build`, and output directory `out`. Serve directory indexes with trailing slashes and JavaScript MIME types for .mjs files. The public origin is https://getlocalledger.pages.dev. Check /robots.txt and /sitemap.xml after publishing. No functions or API credentials are needed.

## Optional build variables

- `NEXT_PUBLIC_SITE_URL` sets the public origin for page metadata, sitemap and robots.txt. It defaults to https://getlocalledger.pages.dev. See `.env.example` for all build variables.

- NEXT_PUBLIC_POSTHOG_KEY and NEXT_PUBLIC_POSTHOG_HOST configure a dedicated analytics project. The host defaults to https://us.i.posthog.com. An unset or empty key uses the bundled public write key `phc_t7Lzk9Grp6LK95HZPmxLJgjSQNGW9wDmcXEC3d7BowEY`. Set `NEXT_PUBLIC_POSTHOG_KEY=disabled` before building to disable PostHog. Browser events remain available in memory at `window.__localLedgerEvents` with only the site, module, format, tier and row count allowed.
- NEXT_PUBLIC_STRIPE_LINK_SINGLE and NEXT_PUBLIC_STRIPE_LINK_ALL accept Stripe test payment links. Configure success redirects to /unlock/?tier=single or /unlock/?tier=all on the public origin. A single pass uses the selected module saved before navigation, or a module query parameter of settlement or pdf. Without a link the site offers an Early Access Preview.
- This static test license trusts query parameters and browser storage. Clearing site data removes it. A paid production service would need independent payment verification.

## Conversion limits

All five bank formats export all rows for free. The other two tools include 10 export lines for free. A partial journal may be unbalanced. Only import a complete reviewed journal. Use one account and currency per statement. Confirm the output currency, account and institution IDs before importing. Blank identifiers use example values. When the closing balance is unknown, exports omit OFX/QBO `LEDGERBAL`, MT940 `:60F:` and `:62F:`, and CAMT `Bal` elements. Some importers require these fields. Use a source with balances for those importers. The converter preserves core transaction data, not every bank-specific field. QBO import eligibility depends on the institution and software. PDF extraction uses position and statement header dates to resolve missing years. Check signs and totals against the original.
