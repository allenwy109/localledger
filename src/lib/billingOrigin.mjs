export const sandboxApi = 'https://billing-sandbox.aiotfy.com'

/** @param {string | undefined} value */
export function billingOrigin(value) {
  return value === sandboxApi || value === 'https://billing.aiotfy.com' ? value : ''
}
