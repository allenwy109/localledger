'use client'
import {useEffect,useState} from 'react'
import {readLicense,licenseKey,License,unlock} from '../../lib/license'
export default function Unlock(){
const [license,setLicense]=useState<License|null>(null),[pending,setPending]=useState<string[]>([]),[message,setMessage]=useState('')
function complete(tier:string,m:string,sim:boolean){
 try{setLicense(unlock(tier,m,sim));setPending([]);setMessage('Unlock complete. Full exports are enabled in this browser.')}catch{setMessage('Enable browser storage to save your pass.')}
}
useEffect(()=>{
 setLicense(readLicense())
 const params=new URLSearchParams(location.search),tier=params.get('tier'),m=params.get('module')||localStorage.getItem('chosen_module')||''
 if(tier==='all'||tier==='single'&&['pdf','settlement'].includes(m)){
 if(params.get('simulated')==='1')setPending([tier,m])
 else complete(tier,m,false)
 }else if(tier)setMessage('Select a module on the pricing page to continue.')
},[])
return <main className="article"><h1>{pending.length?'Early Access Preview':'Your license'}</h1>
{pending.length>0&&<><p>{pending[0]==='all'?'$49 All-Access Lifetime Pass':'$29 Single Module Pass for '+pending[1]}. This preview saves a pass in this browser. No payment will be taken.</p><button className="primary" onClick={()=>complete(pending[0],pending[1],true)}>Complete test unlock</button></>}
<p role="status">{message}</p><h2>Current license</h2><p>{license?license.tier+' · '+license.modules.join(', ')+' · '+(license.mode==='test'?'Stripe Test Mode':'Early Access Preview')+' · '+new Date(license.unlockedAt).toLocaleString():'Free'}</p>
<div className="flex flex-wrap gap-4 items-center"><a className="primary" href={'/#'+(license?.modules.at(-1)==='pdf'&&license.tier==='single'?'pdf':'settlement')}>Back to converter</a><button className="secondary" onClick={()=>{localStorage.removeItem(licenseKey);setLicense(null);setMessage('License reset.')}}>Reset license</button></div></main>
}
