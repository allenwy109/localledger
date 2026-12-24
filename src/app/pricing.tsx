'use client'
import {useEffect,useRef,useState} from 'react'
import {init,track} from '../lib/telemetry'
export function TelemetryInit(){useEffect(()=>{void init()},[]);return null}
export function Pricing(){
 const [module,setModule]=useState('settlement')
 const ref=useRef<HTMLElement>(null)
 useEffect(()=>{
 const observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){track('pricing_view');observer.disconnect()}})
 observer.observe(ref.current!)
 return ()=>observer.disconnect()
 },[])
 function checkout(tier:string){
 const single=tier==='single'
 const url=single?process.env.NEXT_PUBLIC_STRIPE_LINK_SINGLE:process.env.NEXT_PUBLIC_STRIPE_LINK_ALL
 return <a className="primary" onClick={()=>{track('checkout_start',{tier});if(single)localStorage.setItem('chosen_module',module)}} href={url||'/unlock/?tier='+tier+(single?'&module='+module:'')+'&simulated=1'}>{url?'Stripe Test Mode checkout':'Test Mode checkout (simulated)'}</a>
 }
 return <section id="pricing" ref={ref}><h2>Simple, one-time pricing</h2><p>Full previews are always free. Passes are stored in this browser.</p>
 <div className="grid md:grid-cols-3 gap-4 mt-6">
 <div className="plan"><h3>Free</h3><b>$0</b><p>Unlimited bank format exports. First 10 lines per journal or PDF download.</p><a className="secondary" href="#bank">Open bank converter</a></div>
 <div className="plan"><h3>Single Module Pass</h3><b>$29</b><p>Lifetime exports for one module.</p><select aria-label="Single pass module" value={module} onChange={e=>setModule(e.target.value)}><option value="settlement">Settlement journals</option><option value="pdf">PDF statements</option></select>{checkout('single')}</div>
 <div className="plan best"><span className="badge">Recommended</span><h3>All-Access Lifetime Pass</h3><b>$49</b><p>Unlimited exports for all three modules and future platform templates.</p>{checkout('all')}</div></div></section>
}
