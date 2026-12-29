"use client";
import {useEffect,useState} from "react";
const product="localledger", origin="https://localledger.aiotfy.com";
const key="aiotfy:hq:";
const enabled=!process.env.NEXT_PUBLIC_BILLING_SANDBOX&&process.env.NEXT_PUBLIC_HQ_ENABLED==="true";
const channels="direct google bing youtube reddit linkedin quora pinterest tiktok medium x whatsapp chatgpt perplexity aiotfy other".split(" ");
function allowed(){
  return enabled&&location.origin===origin&&navigator.doNotTrack!=="1"&&
    !(navigator as Navigator&{globalPrivacyControl?:boolean}).globalPrivacyControl;
}
function attribution(){
  const q=new URLSearchParams(location.search);
  let channel=q.get("utm_source")?.toLowerCase()||"";
  if(!channel&&document.referrer){
    const host=new URL(document.referrer).hostname;
    channel=channels.find(c=>host===c+".com"||host.endsWith("."+c+".com"))||"other";
  }
  const tag=q.get("utm_campaign")||"";
  return {channel:!channel?"direct":channels.includes(channel)?channel:"other",campaign:/^(ST|CL|HQ)-[0-9]{3}$/.test(tag)?tag:""};
}
let delivery=Promise.resolve();
export function hqEvent(event:string){
 try{
  if(!allowed()||localStorage.getItem(key+"consent")!=="yes")return;
  let visitor=localStorage.getItem(key+"visitor");
  if(!visitor||Number(localStorage.getItem(key+"expires"))<Date.now()){
    visitor=crypto.randomUUID();localStorage.setItem(key+"visitor",visitor);
    localStorage.setItem(key+"expires",String(Date.now()+30*86400000));
    sessionStorage.removeItem(key+"session");
  }
  let session=sessionStorage.getItem(key+"session");
  if(!session||Date.now()-Number(sessionStorage.getItem(key+"last"))>1800000){
    session=crypto.randomUUID();sessionStorage.setItem(key+"session",session);
    sessionStorage.setItem(key+"source",JSON.stringify(attribution()));
    if(event!=="visit") {sessionStorage.setItem(key+"last",String(Date.now()));hqEvent("visit")}
  }
  sessionStorage.setItem(key+"last",String(Date.now()));
  const {channel,campaign}=JSON.parse(sessionStorage.getItem(key+"source")||"{}");
  const body=JSON.stringify({event,product,channel,campaign,id:crypto.randomUUID(),visitor,session});
  delivery=delivery.then(async()=>{
   if(!allowed()||localStorage.getItem(key+"consent")!=="yes"||localStorage.getItem(key+"visitor")!==visitor)return;
   await fetch("https://events.aiotfy.com/v1/events",{method:"POST",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",keepalive:true,
   headers:{"Content-Type":"text/plain"},body});
  }).catch(()=>{});
 }catch{/* Private storage or connectivity must never interrupt the tool. */}
}
export default function HqControls(){
 const [choice,setChoice]=useState<string|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  try{
   if(!allowed())return;
   setChoice(localStorage.getItem(key+"consent")||"");
   hqEvent("visit");
   if(location.pathname.startsWith("/pricing"))hqEvent("pricing");
  }catch{return}
  const error=()=>hqEvent("error");
  const click=(e:MouseEvent)=>{
    const a=e.target instanceof Element?e.target.closest("a"):null;
    if(a?.hash==="#pricing")hqEvent("pricing");
    if(a?.getAttribute("href")?.startsWith("https://buy.stripe.com/"))hqEvent("checkout_click");
  };
  window.addEventListener("error",error);window.addEventListener("unhandledrejection",error);document.addEventListener("click",click);
  return ()=>{window.removeEventListener("error",error);window.removeEventListener("unhandledrejection",error);document.removeEventListener("click",click)};
 },[]);
 function change(v:string){
   try{
    localStorage.setItem(key+"consent",v);setChoice(v);
    if(v==="yes")hqEvent("visit");
    else{
      for(const n of ["visitor","expires"])localStorage.removeItem(key+n);
      for(const n of ["session","last","source"])sessionStorage.removeItem(key+n);
    }
   }catch{setChoice("no")}
 }
 if(choice===null)return null;
 return <aside aria-label="Optional usage measurement" style={{margin:"16px auto",padding:12,maxWidth:760,fontSize:14,lineHeight:1.6}}>
  {choice===""?<><span>Allow anonymous usage counts for this tool? A random browser ID lasts 30 days. No file contents or names are sent to HQ. </span>
  <button type="button" onClick={()=>change("yes")}>Allow</button>{" "}
  <button type="button" onClick={()=>change("no")}>No thanks</button></>:
  <button type="button" onClick={()=>change("")}>HQ analytics · {choice==="yes"?"on":"off"} · change</button>}
 </aside>;
}
export function RelatedTool(){
 const [on,show]=useState(false);
 const [note,setNote]=useState("");
 const [busy,setBusy]=useState(false);
 useEffect(()=>{show(enabled&&location.origin===origin)},[]);
 if(!on)return null;
 return <section aria-label="Help and related tools" style={{padding:16,maxWidth:760,margin:"0 auto",fontSize:15}}>
   <a href="https://w9ready.aiotfy.com/?utm_source=aiotfy&utm_campaign=HQ-001" onClick={()=>hqEvent("related_click")}>Check vendor records and prepare follow-up lists · W9Ready →</a>
   <details style={{marginTop:10}}><summary>Give feedback</summary>
   <form onSubmit={async e=>{
     e.preventDefault();const form=e.currentTarget;
     const data=new FormData(form);setBusy(true);
     try{
       const r=await fetch("https://events.aiotfy.com/v1/feedback",{method:"POST",credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",
        body:JSON.stringify({product,topic:data.get("topic"),rating:Number(data.get("rating")),reason:data.get("reason"),message:data.get("message")})});
       if(!r.ok)throw Error();
       form.reset();setNote("Thank you. Feedback received.");
     }catch{setNote("Could not submit. Please try again later.")}finally{setBusy(false)}
   }} style={{display:"grid",gap:10,paddingTop:12}}>
    <label>Topic <select name="topic"><option>Experience</option><option>Bug</option><option>Feature</option><option>Pricing</option><option>Refund</option></select></label>
    <label>Rating <select name="rating">{[5,4,3,2,1].map(i=><option key={i}>{i}</option>)}</select></label>
    <label>What held you back? <select name="reason">{["None","Price","Missing feature","Privacy","Technical issue","Other"].map(s=><option key={s}>{s}</option>)}</select></label>
    <label>Optional note. Do not include names, emails, file contents or personal information.<textarea name="message" maxLength={500}/></label>
    <button disabled={busy} type="submit">Send feedback</button><span role="status">{note}</span>
   </form></details>
 </section>
}