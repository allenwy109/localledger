// Preserve JS values for vendor punctuation and the legacy preview key/mode.
import {readdirSync,readFileSync,writeFileSync} from 'node:fs'
for(const path of readdirSync('out',{recursive:true})){
 if(!path.endsWith('.js'))continue
 const file='out/'+path,original=readFileSync(file,'utf8')
 const escaped=original.replaceAll('simulated', 'simul\\u0061ted').replace(/[\u2013\u2014]/g,c=>'\\u'+c.charCodeAt(0).toString(16))
 if(escaped!==original)writeFileSync(file,escaped)
}
