import Papa from 'papaparse'
export function readCSV(text:string){
 const {data,errors}=Papa.parse<string[]>(text.trim(),{skipEmptyLines:'greedy',delimitersToGuess:['\t',';',',','|']})
 if(errors.some(e=>e.type==='Quotes')||data.length<2)throw Error('Check the header, quotes and data rows in your file.')
 const [headers,...rows]=data
 return {headers:headers.map(h=>h.trim()),rows}
}
export function csv(rows:(string|number)[][]){return Papa.unparse(rows)}
export function money(raw:string){
 if(!raw?.trim())return NaN
 let s=raw.trim().replace(/[\s$€£']/g,'').replace(/^\((.*)\)$/,'-$1').replace(/^(.+)-$/,'-$1')
 if(/,\d{1,2}$/.test(s)||s.lastIndexOf(',')>s.lastIndexOf('.')&&/,\d{4,}$/.test(s))s=s.replaceAll('.','').replace(',','.')
 return Number(s.replaceAll(',',''))
}
export function dateISO(raw:string,order='auto'){
 const m=raw?.trim().match(/^(\d{4}|\d{1,2})([-./]?)(\d{1,2})\2(\d{4}|\d{2})/)
 if(!m)return ''
 let [,a,sep,b,c]=m
 if(a.length===4)[a,c]=[c,a]
 else if(order==='mdy'||order==='auto'&&sep!=='.'&&+a<=12)[a,b]=[b,a]
 const iso=[c.length===2?'20'+c:c,b.padStart(2,'0'),a.padStart(2,'0')].join('-')
 return !isNaN(Date.parse(iso))&&new Date(iso).toISOString().startsWith(iso)?iso:''
}
