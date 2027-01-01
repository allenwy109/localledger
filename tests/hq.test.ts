// @vitest-environment jsdom
// @vitest-environment-options {"url":"https://localledger.aiotfy.com/pricing/?utm_source=reddit"}
import { afterEach, beforeEach, it, expect, vi } from "vitest";
import React, { act, createElement as el } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";

const prefix = "aiotfy:hq:";
let root: Root;
const post = vi.fn(async (_url: string, _options: RequestInit) => ({
  ok: true,
}));
const bodies = () =>
  post.mock.calls.map(([, opts]) => JSON.parse(String(opts.body)));
beforeEach(() => {
  vi.resetModules();
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("fetch", post);
  vi.stubEnv("NEXT_PUBLIC_HQ_ENABLED", "true");
  vi.stubEnv("NEXT_PUBLIC_BILLING_SANDBOX", "");
  localStorage.clear();
  sessionStorage.clear();
  root = createRoot(document.body.appendChild(document.createElement("div")));
});
afterEach(() => {
  act(() => root.unmount());
  document.body.replaceChildren();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  post.mockReset();
});
async function mount() {
  const mod = await import("../src/app/HqControls");
  await act(async () =>
    root.render(el(React.Fragment, null, el(mod.default), el(mod.RelatedTool))),
  );
  return mod.hqEvent;
}
const sync = () =>
  act(() => {
    window.dispatchEvent(new StorageEvent("storage"));
  });
async function click(selector: string) {
  await act(async () => {
    document.querySelector<HTMLButtonElement>(selector)!.click();
  });
}
it("hides feedback before opt-in and after refusal", async () => {
  const record = await mount();
  expect(document.querySelector("form")).toBeNull();
  expect(document.querySelector("a")?.href).toBe(
    "https://w9ready.aiotfy.com/?utm_source=aiotfy&utm_campaign=HQ-001",
  );
  await click("aside button:last-of-type");
  record("sample");
  await Promise.resolve();
  expect(document.querySelector("form")).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it.each(["no", "dnt", "gpc"])(
  "rechecks %s even for an open form",
  async (mode) => {
    localStorage.setItem(prefix + "consent", "yes");
    const record = await mount();
    expect(document.querySelector("form")).toBeTruthy();
    post.mockClear();
    if (mode === "no") localStorage.setItem(prefix + "consent", "no");
    else
      vi.stubGlobal(
        "navigator",
        mode === "dnt" ? { doNotTrack: "1" } : { globalPrivacyControl: true },
      );
    await click("form button");
    record("sample");
    await sync();
    expect(document.querySelector("form")).toBeNull();
    expect(post).not.toHaveBeenCalled();
  },
);
it("records pricing on opt-in and retries only the same enum submission", async () => {
  await mount();
  await click("aside button");
  expect(bodies().map((b) => b.event)).toEqual(["visit", "pricing"]);
  expect(document.querySelector("textarea")).toBeNull();
  post.mockClear();
  post.mockRejectedValueOnce(Error("offline"));
  for (let i = 0; i < 3; i++) await click("form button");
  const [first, retry, next] = bodies();
  expect(first).toEqual({
    product: "localledger",
    topic: "Experience",
    rating: 5,
    reason: "None",
    submission_id: expect.stringMatching(/^[a-f0-9-]{36}$/),
  });
  expect(retry).toEqual(first);
  expect(next.submission_id).not.toBe(first.submission_id);
  expect(post.mock.calls[0][0]).toBe("https://events.aiotfy.com/v1/feedback");
});
it("blocks queued and later events even if storage stays yes", async () => {
  localStorage.setItem(prefix + "consent", "yes");
  const record = await mount();
  post.mockClear();
  const write = Storage.prototype.setItem;
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(function (
    this: Storage,
    k: string,
    v: string,
  ) {
    if (this === localStorage) throw Error("full");
    write.call(this, k, v);
  });
  const remove = vi
    .spyOn(Storage.prototype, "removeItem")
    .mockImplementation(() => {
      throw Error("denied");
    });
  act(() => {
    record("sample");
    document.querySelector<HTMLButtonElement>("aside button")!.click();
  });
  await sync();
  record("export");
  await Promise.resolve();
  expect(remove).toHaveBeenCalledWith(prefix + "consent");
  expect(document.body.textContent).toContain("Save failed");
  expect(post).not.toHaveBeenCalled();
});
it("rebuilds the session for a new visitor before storage notification", async () => {
  localStorage.setItem(prefix + "consent", "yes");
  const record = await mount();
  const old = bodies()[0];
  localStorage.setItem(prefix + "visitor", crypto.randomUUID());
  sessionStorage.setItem(prefix + "source", JSON.stringify({ channel: "old" }));
  record("sample");
  await act(async () => {});
  const last = bodies().at(-1);
  expect(last.visitor).not.toBe(old.visitor);
  expect(last.session).not.toBe(old.session);
  expect(last.channel).toBe("reddit");
  localStorage.setItem(prefix + "consent", "no");
  await sync();
  expect(sessionStorage.getItem(prefix + "session")).toBeNull();
  expect(document.querySelector("form")).toBeNull();
  expect(document.body.textContent).toContain("off");
});
it("disables analytics for the current sandbox origin even with prior consent", async () => {
  vi.stubEnv("NEXT_PUBLIC_BILLING_ORIGIN", "https://billing-sandbox.aiotfy.com");
  localStorage.setItem(prefix + "consent", "yes");
  const record = await mount();
  record("checkout_click");
  expect(document.querySelector("form")).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it("blocks sandbox builds", async () => {
  vi.stubEnv("NEXT_PUBLIC_BILLING_SANDBOX", "false");
  localStorage.setItem(prefix + "consent", "yes");
  const record = await mount();
  record("sample");
  expect(document.querySelector("form")).toBeNull();
  expect(post).not.toHaveBeenCalled();
});
it.each(["src/app/privacy/page.tsx", "public/llms.txt"])(
  "discloses optional data in %s",
  (file) => {
    const text = readFileSync(file, "utf8");
    for (const word of [
      "events.aiotfy.com",
      "30 days",
      "session",
      "channel",
      "campaign",
      "feedback",
      "withdraw",
    ])
      expect(text).toContain(word);
  },
);
it("initializes diagnostics on first consent and clears them on withdrawal without SDK retries", async () => {
  const { TelemetryInit } = await import("../src/app/pricing");
  const { default: Controls } = await import("../src/app/HqControls");
  const sdk = vi.fn();
  vi.stubGlobal("posthog", { capture: sdk });
  vi.stubEnv("NEXT_PUBLIC_POSTHOG_KEY", "fixture");
  post.mockRejectedValueOnce(Error("offline"));
  await act(async () =>
    root.render(el(React.Fragment, null, el(TelemetryInit), el(Controls))),
  );
  expect(window.__localLedgerEvents).toBeUndefined();
  await click("aside button");
  expect(window.__localLedgerEvents?.map((e) => e.event)).toEqual([
    "$pageview",
    "page_view",
  ]);
  await click("aside button");
  expect(window.__localLedgerEvents).toBeUndefined();
  expect(sdk).not.toHaveBeenCalled();
  await click("aside button");
  expect(window.__localLedgerEvents).toHaveLength(2);
  await click("aside button");
});
