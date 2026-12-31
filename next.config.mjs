import { billingOrigin } from './src/lib/billingOrigin.mjs'

// Define the absent flag too so webpack can eliminate the optional billing import.
export default {
  env: {
    NEXT_PUBLIC_BILLING_ORIGIN: billingOrigin(
      process.env.NEXT_PUBLIC_BILLING_ORIGIN ?? process.env.NEXT_PUBLIC_BILLING_SANDBOX,
    ),
  },
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  devIndicators: false,
  experimental: { cpus: 3 },
}
