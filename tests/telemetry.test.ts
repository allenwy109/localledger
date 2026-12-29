import { afterEach, expect, it, vi } from 'vitest'
const ph = vi.hoisted(() => ({
  init: vi.fn(),
  capture: vi.fn(),
  register: vi.fn(),
}))
vi.mock('posthog-js', () => ({ default: ph }))
afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.clearAllMocks()
  vi.resetModules()
})
it.each([undefined, 'disabled', 'custom'])(
  'records sanitized events with key %s',
  async (key) => {
    vi.stubEnv("NEXT_PUBLIC_HQ_ENABLED","true")
  vi.stubEnv("NEXT_PUBLIC_BILLING_SANDBOX","")
  vi.stubGlobal("window",{location:{origin:"https://localledger.aiotfy.com"},navigator:{},localStorage:{getItem:()=>"yes"}})
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', key)
    vi.stubEnv('NEXT_PUBLIC_POSTHOG_HOST', undefined)
    const { init, track } = await import('../src/lib/telemetry')
    await init()
    await init()
    const props = {
      module: 'bank',
      filename: 'private.csv',
      description: 'private',
      contents: 'secret',
      accountNumber: '123',
      amount: 123,
      rows: 2.5,
      format: 'private.csv',
      site: 'bad',
    }
    const events = [
      'sample_try',
      'file_loaded',
      'convert_complete',
      'export_free',
      'pricing_view',
      'checkout_start',
      'unlock_complete',
    ] as const
    for (const name of events) track(name, props)
    const expected = ['$pageview', 'page_view', ...events].map((event, i) => ({
      event,
      properties:
        i < 2
          ? { site: 'localledger' }
          : { site: 'localledger', module: 'bank' },
    }))
    expect(window.__localLedgerEvents).toEqual(expected)
    if (key === 'disabled') {
      expect(ph.init).not.toHaveBeenCalled()
      expect(ph.capture).not.toHaveBeenCalled()
      return
    }
    expect(ph.init).toHaveBeenCalledWith(
      key || 'phc_t7Lzk9Grp6LK95HZPmxLJgjSQNGW9wDmcXEC3d7BowEY',
      expect.objectContaining({
        api_host: 'https://us.i.posthog.com',
        capture_pageview: false,
      }),
    )
    expect(ph.register).toHaveBeenCalledWith({ site: 'localledger' })
    expect(ph.capture.mock.calls).toEqual(
      expected.map((e) => [e.event, e.properties]),
    )
    const options = ph.init.mock.calls[0][1]
    expect(
      options.before_send({
        properties: {
          ...props,
          $current_url: 'secret',
          token: 'key',
          distinct_id: 'id',
        },
      }).properties,
    ).toEqual({
      site: 'localledger',
      module: 'bank',
      token: 'key',
      distinct_id: 'id',
    })
  },
)

it.each(["unset","declined","gpc","dnt","sandbox","wrong origin","withdrawn"])("stops legacy analytics: %s", async mode=>{
  vi.stubEnv("NEXT_PUBLIC_HQ_ENABLED","true")
  vi.stubEnv("NEXT_PUBLIC_BILLING_SANDBOX",mode==="sandbox"?"https://sandbox.invalid":"")
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY","fixture")
  let consent=mode==="unset"?null:mode==="declined"?"no":"yes"
  vi.stubGlobal("window",{location:{origin:mode==="wrong origin"?"https://example.invalid":"https://localledger.aiotfy.com"},navigator:{doNotTrack:mode==="dnt"?"1":"0",globalPrivacyControl:mode==="gpc"},localStorage:{getItem:()=>consent}})
  const mod=await import("../src/lib/telemetry")
  await mod.init()
  if(mode==="withdrawn"){
    consent="no"
    expect(ph.init.mock.calls[0][1].before_send({properties:{}})).toBeNull()
    ph.capture.mockClear()
  } else expect(ph.init).not.toHaveBeenCalled()
  mod.track("sample_try")
  await vi.dynamicImportSettled()
  expect(ph.capture).not.toHaveBeenCalled()
})
