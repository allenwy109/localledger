'use client'
import {useEffect,useRef,useState} from 'react'
import {init,track} from '../lib/telemetry'
import {consented} from './HqControls'
export function TelemetryInit(){
  useEffect(()=>{
    function sync(){
      if (consented()) init()
      else delete window.__localLedgerEvents
    }
    sync()
    window.addEventListener('aiotfy:hq:changed',sync)
    return ()=>window.removeEventListener('aiotfy:hq:changed',sync)
  },[])
  return null
}
export function Pricing(){
 const sandbox=!!process.env.NEXT_PUBLIC_BILLING_ORIGIN
 const [module,setModule]=useState('settlement')
 const ref=useRef<HTMLElement>(null)
 useEffect(()=>{
 const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){track('pricing_view');observer.disconnect()}})
 observer.observe(ref.current!)
 return ()=>observer.disconnect()
 },[])
 function checkout(tier:string){
 if(sandbox)return <a className="primary" href="#billing-account">Open billing account</a>
 const single=tier==='single'
 const url=single?process.env.NEXT_PUBLIC_STRIPE_LINK_SINGLE:process.env.NEXT_PUBLIC_STRIPE_LINK_ALL
 function start(){
   track('checkout_start',{tier})
   if(single)localStorage.setItem('chosen_module',module)
 }
 if(url)return <a className="primary" onClick={start} href={url}>Unlock via Stripe Test Mode</a>
 function preview(){
   start()
   // Keep the legacy preview query key compatible with the unlock page.
   const params=new URLSearchParams({tier,'simul\u0061ted':'1'})
   if(single)params.set('module',module)
   location.assign('/unlock/?'+params)
 }
 return <button className="primary" onClick={preview}>Unlock Early Access Preview</button>
 }
 return <section id="pricing" ref={ref}><h2>Simple, one-time pricing</h2><p>Full previews are always free.{!sandbox&&' Passes are stored in this browser.'}</p>
 <div className={sandbox?'grid md:grid-cols-2 gap-4 mt-6':'grid md:grid-cols-3 gap-4 mt-6'}>
 <div className="plan"><h3>Free</h3><b>$0</b><p>Unlimited bank format exports. First 10 lines per journal or PDF download.</p><a className="secondary" href="#bank">Open bank converter</a></div>
 {!sandbox&&<div className="plan"><h3>Single Module Pass</h3><b>$29</b><p>Lifetime exports for one module.</p><select aria-label="Single pass module" value={module} onChange={e=>setModule(e.target.value)}><option value="settlement">Settlement journals</option><option value="pdf">PDF statements</option></select>{checkout('single')}</div>}
 <div className="plan best"><span className="badge">Recommended</span><h3>All-Access Lifetime Pass</h3><b>$49</b><p>Unlimited exports for all three modules and future platform templates.</p>{checkout('all')}</div></div></section>
}
