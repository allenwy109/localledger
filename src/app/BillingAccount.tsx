"use client";
import {useEffect, useState, useRef, useSyncExternalStore} from "react";

type Order = {
  id: string; sku: string; status: string; active: boolean; manageable: boolean;
  amount_minor: number; currency: string; created_at: string; paid_until: string | null;
  cancel_at_period_end: boolean;
};

// In-memory only. A checkout receipt is never sufficient for access.
type Access = { verify:()=>Promise<boolean> };
let access:Access|null=null;
const listeners=new Set<()=>void>();
function publish(next:Access|null){
  access=next;
  listeners.forEach(fn=>fn());
}
function subscribe(fn:()=>void){
  listeners.add(fn);
  return ()=>{listeners.delete(fn)};
}
export function useAccess(){
  return useSyncExternalStore(subscribe,()=>access,()=>null);
}

export default function BillingAccount({product, origin}: {product:string; origin:string}) {
  const api=process.env.NEXT_PUBLIC_BILLING_SANDBOX;
  const [show,setShow]=useState(false);
  const [email,setEmail]=useState("");
  const [code,setCode]=useState("");
  const [sent,setSent]=useState(false);
  const [token,setToken]=useState("");
  const [orders,setOrders]=useState<Order[]>([]);
  const [notice,setNotice]=useState("");
  const [busy,setBusy]=useState(false);
  const [host,setHost]=useState(false);
  const pilot=product==="kitpick"?"pro":product==="localledger"?"all":"";
  useEffect(()=>{
    setHost(window.location.origin===origin);
    if(new URLSearchParams(location.search).has("billing"))setShow(true);
  },[origin]);
  const session=useRef("");
  const revision=useRef(0);
  useEffect(()=>()=>{session.current="";revision.current++;publish(null)},[]);
  useEffect(()=>{
    if(!token)return;
    const check=()=>{void refresh(token).catch(()=>setNotice("Refresh purchases to verify access."))};
    const timer=setInterval(check,30000);
    window.addEventListener("focus",check);
    return ()=>{clearInterval(timer);window.removeEventListener("focus",check)};
  },[token]);
  if(!host||!api||!/^https:\/\/[a-z0-9-]+(?:\.[a-z0-9-]+)*\.aiotfy\.com$/.test(api))return null;
  async function call(path:string, args:Record<string,string>){
    const r=await fetch(api+"/v1/"+path,{method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({...args,product}),credentials:"omit",referrerPolicy:"no-referrer",redirect:"error"});
    if(path==="order-status"&&r.status===404&&(await r.json()).error==="order_not_found")
      return {status:"missing"};
    if(!r.ok)throw Error(r.status===401?"Please verify your email again.":r.status===403?"Check your code or request a new one.":"Unable to complete this request. Please try again later.");
    const value=await r.json();
    if(value.sandbox!==true)throw Error("Invalid billing response.");
    return value;
  }
  async function run(action:()=>Promise<void>){
    setBusy(true);setNotice("");
    try{await action()}catch(e){setNotice(e instanceof Error?e.message:"Please try again.")}finally{setBusy(false)}
  }
  async function checkout(){
    const key="billing:test:"+product+":"+pilot;
    let info=JSON.parse(sessionStorage.getItem(key)||"null");
    if(!info){
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      info={id:crypto.randomUUID(),sku:pilot,claim:btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replaceAll("=","")};
      sessionStorage.setItem(key,JSON.stringify(info));
    }else{
      const state=await call("order-status",info);
      if(state.status==="paid"){setNotice("Payment received. Verify your email to see purchases.");return}
      if(!["missing","pending","created","open","expired"].includes(state.status))
        throw Error("Check your purchase status before retrying.");
      if(state.status==="expired"){sessionStorage.removeItem(key);setNotice("Checkout expired. Try again.");return}
    }
    const data=await call("checkout",info);
    const url=new URL(data.url);
    if(data.id!==info.id||url.origin!=="https://checkout.stripe.com")throw Error("Invalid checkout.");
    location.assign(url.href);
  }
  async function refresh(key:string):Promise<boolean>{
    if(!key||session.current!==key)return false;
    const seq=++revision.current;
    try {
      const data=await call("account/history",{token:key});
      if(seq!==revision.current||session.current!==key)return false;
      const allowed=data.orders.some((o:Order)=>o.sku===pilot&&o.status==="paid"&&o.active===true&&
        (product==="localledger"||(o.paid_until&&Date.parse(o.paid_until)>Date.now())));
      setOrders(data.orders);
      publish(allowed?{verify:()=>refresh(key)}:null);
      return allowed;
    }catch(e){
      if(seq===revision.current){publish(null);setOrders([])}
      throw e;
    }
  }
  function reset(){
    session.current="";revision.current++;publish(null);
    setOrders([]);setToken("");setSent(false);setCode("");setEmail("");setNotice("");
  }
  return <aside aria-label="Sandbox billing" style={{margin:"20px auto",maxWidth:600,padding:16,color:"#172330",background:"white",border:"1px solid #bbc6d2",borderRadius:12}}>
    <button type="button" aria-expanded={show} onClick={()=>setShow(!show)}>Purchases &amp; subscriptions · Sandbox</button>
    {show&&<div style={{display:"grid",gap:12,paddingTop:12}}>
      {pilot&&<button type="button" disabled={busy} onClick={()=>run(checkout)}>
        {pilot==="all"?"Test All-Access · US$49 once":"Test Pro · US$19/month"} + applicable tax
      </button>}
      {!token?<form style={{display:"grid",gap:8}} onSubmit={e=>{e.preventDefault();void run(async()=>{
        if(!sent){await call("account/request",{email});setSent(true);setNotice("Check your test mailbox. Codes expire in 10 minutes.");return}
        const data=await call("account/verify",{email,code});setCode("");session.current=data.token;setToken(data.token);await refresh(data.token);
      })}}>
        <label>Purchase email <input type="email" autoComplete="email" required readOnly={sent} value={email} onChange={e=>setEmail(e.target.value)}/></label>
        {sent&&<label>Verification code <input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" value={code} onChange={e=>setCode(e.target.value)}/></label>}
        <button disabled={busy}>{sent?"Restore purchases":"Email me a code"}</button>
        {sent&&<button type="button" disabled={busy} onClick={reset}>Start again</button>}
      </form>:<>
        <button type="button" disabled={busy} onClick={()=>run(async()=>{await refresh(token)})}>Refresh purchases</button>
        {orders.length===0&&!busy&&!notice&&<p>No purchases found for this product.</p>}
        {orders.map(o=><div key={o.id}>
          <strong>{o.sku} · {o.status}</strong>
          <p>{o.created_at.slice(0,10)} · {o.currency.toUpperCase()} {(o.amount_minor/100).toFixed(2)} before tax · {o.active?"Access active":"Access inactive"}</p>
          {o.paid_until&&<p>{o.cancel_at_period_end?"Ends":"Paid through"} {o.paid_until.slice(0,10)}</p>}
          {o.manageable&&<button type="button" disabled={busy} onClick={()=>run(async()=>{
            const data=await call("account/portal",{token,id:o.id});
            const url=new URL(data.url);
            if(url.origin!=="https://billing.stripe.com")throw Error("Invalid portal.");
            location.assign(url.href);
          })}>Manage subscription</button>}
        </div>)}
        <button type="button" disabled={busy} onClick={()=>run(async()=>{reset();await call("account/logout",{token})})}>Sign out</button>
      </>}
      <span role="status">{busy?"Working…":notice}</span>
    </div>}
  </aside>;
}
