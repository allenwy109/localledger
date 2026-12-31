import { useEffect, useRef } from "react";

export function useBillingPanel(
  host: boolean,
  show: boolean,
  notice: string,
  setShow: (open: boolean) => void,
  setNotice: (message: string) => void,
) {
  const panel = useRef<HTMLElement>(null);

  useEffect(() => {
    const account = panel.current;
    if (!host || !account) return;
    const url = new URL(location.href);
    if (url.searchParams.get("billing") === "cancel") {
      setShow(true);
      setNotice("Checkout cancelled. You have not been charged.");
      url.searchParams.delete("billing");
      history.replaceState(history.state, "", url);
    }

    function openFromPricing() {
      if (location.hash !== "#billing-account" || !account) return;
      history.replaceState(history.state, "", location.pathname + location.search);
      account.focus({ preventScroll: true });
      if (account.querySelector('button[aria-expanded="true"]')) {
        account.scrollIntoView({ block: "center" });
      }
      setShow(true);
    }
    openFromPricing();
    window.addEventListener("hashchange", openFromPricing);
    return () => window.removeEventListener("hashchange", openFromPricing);
  }, [host, setShow, setNotice]);

  // Wait for React to mount the form and for each new status to take up space.
  useEffect(() => {
    const account = panel.current;
    if (!show || !account) return;
    const target = notice ? account.querySelector('[role="status"]') : account;
    target?.scrollIntoView({ block: "center" });
  }, [host, show, notice]);

  return panel;
}
