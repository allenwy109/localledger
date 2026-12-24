import {track} from './telemetry'
export const licenseKey='localledger_license'
export type License={tier:string,modules:string[],unlockedAt:string,mode:string}
export function readLicense():License|null{
 try{const l=JSON.parse(localStorage.getItem(licenseKey)||'null')
 return Array.isArray(l?.modules)&&l.modules.every((m:unknown)=>typeof m==='string')?l:null}catch{return null}
}
export function unlock(tier:string,module:string,simulation:boolean){
 const modules=tier==='all'?['settlement','bank','pdf']:Array.from(new Set([...(readLicense()?.modules||[]),module]))
 const license={tier:modules.includes('bank')?'all':tier,modules,unlockedAt:new Date().toISOString(),mode:simulation?'simulated':'test'}
 localStorage.setItem(licenseKey,JSON.stringify(license))
 history.replaceState(null,'','/unlock/')
 track('unlock_complete',{tier})
 return license
}
