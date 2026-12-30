'use client'
import { lazy, Suspense, useSyncExternalStore } from 'react'

const Sandbox = process.env.NEXT_PUBLIC_BILLING_SANDBOX
  ? lazy(() => import('./BillingSandbox'))
  : null

// In-memory only. A checkout receipt is never sufficient for access.
export type Access = { verify: () => Promise<boolean> }
let access: Access | null = null
const listeners = new Set<() => void>()
function publish(next: Access | null) {
  access = next
  listeners.forEach((fn) => fn())
}
function subscribe(fn: () => void) {
  listeners.add(fn)
  return () => {
    listeners.delete(fn)
  }
}
export function useAccess() {
  return useSyncExternalStore(
    subscribe,
    () => access,
    () => null,
  )
}

export default function BillingAccount(props: {
  product: string
  origin: string
}) {
  if (!Sandbox) return null
  return (
    <Suspense fallback={null}>
      <Sandbox {...props} publish={publish} />
    </Suspense>
  )
}
