"use client";
import { useEffect, useState, useRef } from "react";
const product = "localledger",
  origin = "https://localledger.aiotfy.com";
const key = "aiotfy:hq:";
const enabled =
  !process.env.NEXT_PUBLIC_BILLING_SANDBOX &&
  process.env.NEXT_PUBLIC_BILLING_ORIGIN !== "https://billing-sandbox.aiotfy.com" &&
  process.env.NEXT_PUBLIC_HQ_ENABLED === "true";
const channels =
  "direct google bing youtube reddit linkedin quora pinterest tiktok medium x whatsapp chatgpt perplexity aiotfy other".split(
    " ",
  );
function allowed() {
  return (
    enabled &&
    location.origin === origin &&
    navigator.doNotTrack !== "1" &&
    !(navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl
  );
}
let blocked = false;
let saveFailed = false;
const changed = "aiotfy:hq:changed";
export function consented() {
  try {
    return (
      !blocked && allowed() && localStorage.getItem(key + "consent") === "yes"
    );
  } catch {
    return false;
  }
}
function clearSession() {
  for (const field of ["session", "last", "source", "owner"])
    sessionStorage.removeItem(key + field);
}
function pageEvents() {
  hqEvent("visit");
  if (location.pathname.startsWith("/pricing")) hqEvent("pricing");
}
function attribution() {
  const q = new URLSearchParams(location.search);
  let channel = q.get("utm_source")?.toLowerCase() || "";
  if (!channel && document.referrer) {
    const host = new URL(document.referrer).hostname;
    channel =
      channels.find(
        (c) => host === c + ".com" || host.endsWith("." + c + ".com"),
      ) || "other";
  }
  const tag = q.get("utm_campaign") || "";
  return {
    channel: !channel
      ? "direct"
      : channels.includes(channel)
        ? channel
        : "other",
    campaign: /^(ST|CL|HQ)-[0-9]{3}$/.test(tag) ? tag : "",
  };
}
let delivery = Promise.resolve();
export function hqEvent(event: string) {
  try {
    if (!consented()) return;
    let visitor = localStorage.getItem(key + "visitor");
    if (
      !visitor ||
      Number(localStorage.getItem(key + "expires")) < Date.now()
    ) {
      visitor = crypto.randomUUID();
      localStorage.setItem(key + "visitor", visitor);
      localStorage.setItem(key + "expires", String(Date.now() + 30 * 86400000));
    }
    if (sessionStorage.getItem(key + "owner") !== visitor) {
      clearSession();
      sessionStorage.setItem(key + "owner", visitor);
    }
    let session = sessionStorage.getItem(key + "session");
    if (
      !session ||
      Date.now() - Number(sessionStorage.getItem(key + "last")) > 1800000
    ) {
      session = crypto.randomUUID();
      sessionStorage.setItem(key + "session", session);
      sessionStorage.setItem(key + "source", JSON.stringify(attribution()));
      if (event !== "visit") {
        sessionStorage.setItem(key + "last", String(Date.now()));
        hqEvent("visit");
      }
    }
    sessionStorage.setItem(key + "last", String(Date.now()));
    const { channel, campaign } = JSON.parse(
      sessionStorage.getItem(key + "source") || "{}",
    );
    const body = JSON.stringify({
      event,
      product,
      channel,
      campaign,
      id: crypto.randomUUID(),
      visitor,
      session,
    });
    delivery = delivery
      .then(async () => {
        if (!consented() || localStorage.getItem(key + "visitor") !== visitor)
          return;
        await fetch("https://events.aiotfy.com/v1/events", {
          method: "POST",
          credentials: "omit",
          redirect: "error",
          referrerPolicy: "no-referrer",
          keepalive: true,
          headers: { "Content-Type": "text/plain" },
          body,
        });
      })
      .catch(() => {});
  } catch {
    /* Private storage or connectivity must never interrupt the tool. */
  }
}
export default function HqControls() {
  const [choice, setChoice] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    if (!allowed()) return;
    function sync() {
      try {
        const value = localStorage.getItem(key + "consent");
        if (!saveFailed) blocked = value !== "yes";
        setChoice(saveFailed ? "failed" : value || "");
        if (
          !consented() ||
          sessionStorage.getItem(key + "owner") !==
            localStorage.getItem(key + "visitor")
        )
          clearSession();
      } catch {
        blocked = true;
        setChoice("failed");
      }
      window.dispatchEvent(new Event(changed));
    }
    sync();
    window.addEventListener("storage", sync);
    pageEvents();
    const error = () => hqEvent("error");
    const click = (e: MouseEvent) => {
      const a = e.target instanceof Element ? e.target.closest("a") : null;
      if (a?.hash === "#pricing") hqEvent("pricing");
      if (a?.getAttribute("href")?.startsWith("https://buy.stripe.com/"))
        hqEvent("checkout_click");
    };
    window.addEventListener("error", error);
    window.addEventListener("unhandledrejection", error);
    document.addEventListener("click", click);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("error", error);
      window.removeEventListener("unhandledrejection", error);
      document.removeEventListener("click", click);
    };
  }, []);
  function change(v: string) {
    blocked = true;
    try {
      localStorage.setItem(key + "consent", v);
      saveFailed = false;
      blocked = v !== "yes";
      setChoice(v);
    } catch {
      saveFailed = true;
      try {
        localStorage.removeItem(key + "consent");
      } catch {
        /* Keep blocking this tab. */
      }
      setChoice("failed");
    }
    if (blocked) {
      for (const field of ["visitor", "expires"]) {
        try {
          localStorage.removeItem(key + field);
        } catch {
          /* Storage unavailable. */
        }
      }
      try {
        clearSession();
      } catch {
        /* Storage unavailable. */
      }
    } else pageEvents();
    window.dispatchEvent(new Event(changed));
  }
  if (choice === null) return null;
  return (
    <aside
      aria-label="Optional usage measurement"
      style={{
        margin: "16px auto",
        padding: 12,
        maxWidth: 760,
        fontSize: 14,
        lineHeight: 1.6,
      }}
    >
      {choice === "failed" && (
        <span role="alert">
          Save failed. HQ requests are blocked in this tab. Check browser
          storage and try again.{" "}
        </span>
      )}
      {choice === "" || choice === "failed" ? (
        <>
          <span>
            Allow HQ usage counts and optional feedback? We store a random
            visitor ID for up to 30 days and record session, channel and
            campaign. Withdraw with HQ analytics · change. No file contents or
            names are sent to HQ.{" "}
          </span>
          <button type="button" onClick={() => change("yes")}>
            Allow
          </button>{" "}
          <button type="button" onClick={() => change("no")}>
            No thanks
          </button>
        </>
      ) : (
        <button type="button" onClick={() => change("")}>
          HQ analytics · {choice === "yes" ? "on" : "off"} · change
        </button>
      )}
    </aside>
  );
}
const topics = ["Experience", "Bug", "Feature", "Pricing", "Refund"];
const reasons = [
  "None",
  "Price",
  "Missing feature",
  "Privacy",
  "Technical issue",
  "Other",
];
export function RelatedTool() {
  const [on, show] = useState(false);
  const [feedback, setFeedback] = useState(false);
  useEffect(() => {
    function sync() {
      setFeedback(consented());
    }
    sync();
    window.addEventListener(changed, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(changed, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);
  useEffect(() => {
    show(enabled && location.origin === origin);
  }, []);
  if (!on) return null;
  return (
    <section
      aria-label="Help and related tools"
      style={{ padding: 16, maxWidth: 760, margin: "0 auto", fontSize: 15 }}
    >
      <a
        href="https://w9ready.aiotfy.com/?utm_source=aiotfy&utm_campaign=HQ-001"
        onClick={() => hqEvent("related_click")}
      >
        Check vendor records and prepare follow-up lists · W9Ready →
      </a>
      {feedback && <Feedback />}
    </section>
  );
}
function Feedback() {
  const retry = useRef<{ fields: string; id: string } | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <details style={{ marginTop: 10 }}>
      <summary>Give feedback</summary>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          if (!consented() || busy) return;
          const data = new FormData(form);
          const topic = String(data.get("topic")),
            reason = String(data.get("reason")),
            rating = Number(data.get("rating"));
          if (
            !topics.includes(topic) ||
            !reasons.includes(reason) ||
            ![1, 2, 3, 4, 5].includes(rating)
          )
            return;
          const fields = JSON.stringify([topic, reason, rating]);
          setBusy(true);
          try {
            if (retry.current?.fields !== fields)
              retry.current = { fields, id: crypto.randomUUID() };
            const r = await fetch("https://events.aiotfy.com/v1/feedback", {
              method: "POST",
              credentials: "omit",
              referrerPolicy: "no-referrer",
              redirect: "error",
              body: JSON.stringify({
                product,
                submission_id: retry.current.id,
                topic,
                rating,
                reason,
              }),
            });
            if (!r.ok) throw Error();
            retry.current = null;
            form.reset();
            setNote("Thank you. Feedback received.");
          } catch {
            setNote("Could not submit. Please try again later.");
          } finally {
            setBusy(false);
          }
        }}
        style={{ display: "grid", gap: 10, paddingTop: 12 }}
      >
        <label>
          Topic{" "}
          <select name="topic">
            {topics.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Rating{" "}
          <select name="rating">
            {[5, 4, 3, 2, 1].map((i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
        <label>
          What held you back?{" "}
          <select name="reason">
            {reasons.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button disabled={busy} type="submit">
          Send feedback
        </button>
        <span role="status">{note}</span>
      </form>
    </details>
  );
}
