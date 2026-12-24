import {XMLParser,XMLValidator} from 'fast-xml-parser'
import {csv,dateISO,money,readCSV} from './common'
export type Tx={date:string,amount:number,description:string,payee?:string,balance?:number,fitid?:string}
export const formats=['CSV','OFX','QBO','MT940','CAMT.053']
const patterns={date:/date|booked/i,amount:/amount|value|sum/i,debit:/debit|withdraw|paid out/i,credit:/credit|deposit|paid in/i,description:/description|memo|details|narrative|reference/i,payee:/payee|name/i,balance:/balance/i,fitid:/fitid|transaction id/i}
export type Mapping=Record<keyof typeof patterns,number>
export function columns(headers:string[]){
 const map=Object.fromEntries(Object.entries(patterns).map(([key,p])=>[key,headers.findIndex(h=>p.test(h))])) as Mapping
 if(map.amount===map.debit||map.amount===map.credit)map.amount=-1
 return map
}
export function mapped({rows,headers}:ReturnType<typeof readCSV>,map=columns(headers),order='auto'):Tx[]{
 return rows.map(row=>{
 const balance=money(row[map.balance])
 return {date:dateISO(row[map.date],order),description:row[map.description]||row[map.payee]||'',payee:row[map.payee],fitid:row[map.fitid],balance:isFinite(balance)?balance:undefined,amount:map.amount>=0?money(row[map.amount]):row[map.debit]||row[map.credit]?Math.abs(money(row[map.credit]?.trim()||'0'))-Math.abs(money(row[map.debit]?.trim()||'0')):NaN}
 })
}
export function detect(s:string){
 return /<OFX>/i.test(s)?/INTU.BID/i.test(s)?'QBO':'OFX':/:61:\d{6}/.test(s)?'MT940':/<(?:\w+:)?(?:Document|BkToCstmrStmt)\b/.test(s)?'CAMT.053':'CSV'
}
const xml=(s:string)=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&apos;')
const tag=(s:string,key:string)=>(s.match(new RegExp('<'+key+'>([^<\\r\\n]*)','i'))?.[1]||'').trim().replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&quot;','"').replaceAll('&apos;',"'").replaceAll('&amp;','&')
export function parseBank(s:string,format=detect(s)):Tx[]{
 if(format==='CSV')return mapped(readCSV(s))
 if(format==='MT940'){
 let balance:number|undefined
 const result:Tx[]=[]
 for(const line of s.replaceAll('\r','').split('\n')){
 const open=line.match(/^:60[FM]:([CD])\d{6}[A-Z]{3}([\d,]+)/)
 if(open)balance=money(open[2])*(open[1]==='D'?-1:1)
 const m=line.match(/^:61:(\d{6})(?:\d{4})?(R?[CD])[A-Z]?([\d,]+)[A-Z]\w{3}([^/]*)/)
 if(m){
 const amount=money(m[3])*(/^(D|RC)$/.test(m[2])?-1:1)
 if(balance!==undefined)balance=+(balance+amount).toFixed(2)
 result.push({date:dateISO((+m[1].slice(0,2)>69?'19':'20')+m[1]),amount,fitid:m[4],description:'',balance})
 }else if(result.length&&line.startsWith(':86:'))result[result.length-1].description=line.slice(4)
 else if(result.at(-1)?.description&&line&&!line.startsWith(':')&&line!=='-')result[result.length-1].description+=' '+line.trim()
 }
 return result
 }
 if(format==='CAMT.053'){
 if(/<!DOCTYPE/i.test(s)||XMLValidator.validate(s)!==true)throw Error('Invalid statement XML.')
 const doc=new XMLParser({removeNSPrefix:true,parseTagValue:false,isArray:name=>name==='Ntry'||name==='Stmt'}).parse(s)
 const first=(value:any)=>Array.isArray(value)?value[0]:value
 return (doc.Document?.BkToCstmrStmt?.Stmt||[]).flatMap((stmt:any)=>(stmt.Ntry||[]).map((e:any)=>{
 const tx=first(first(e.NtryDtls)?.TxDtls)
 return {date:dateISO(e.BookgDt?.Dt||e.BookgDt?.DtTm),amount:Number(e.Amt)*(e.CdtDbtInd==='DBIT'?-1:1),description:first(tx?.RmtInf?.Ustrd)||e.AddtlNtryInf||'',fitid:e.NtryRef||e.AcctSvcrRef,payee:tx?.RltdPties?.Dbtr?.Nm||tx?.RltdPties?.Cdtr?.Nm}
 }))
 }
 const result=s.split(/<STMTTRN>/i).slice(1).map(piece=>{
 const t=piece.split(/<\/STMTTRN>/i)[0]
 return {date:dateISO(tag(t,'DTPOSTED').slice(0,8)),amount:money(tag(t,'TRNAMT')),description:tag(t,'MEMO')||tag(t,'NAME'),payee:tag(t,'NAME'),fitid:tag(t,'FITID')}
 })
 const closing=money(tag(s,'BALAMT'))
 if(result.length&&isFinite(closing))Object.assign(result[result.length-1],{balance:closing})
 return result
}
export function serialize(rows:Tx[],format:string,currency='USD',account='00000000',bank='000000000'){
 if(!rows.length||rows.some(t=>!t.date||!isFinite(t.amount)))throw Error('Check transaction dates and amounts before exporting.')
 if(format==='CSV')return csv([['Date','Description','Amount','Balance','Payee','FITID'],...rows.map(t=>[t.date,t.description,t.amount.toFixed(2),t.balance?.toFixed(2)??'',t.payee||'',t.fitid||''])])
 const list=[...rows].sort((a,b)=>a.date.localeCompare(b.date))
 const start=list[0].date,end=list.at(-1)!.date,compact=(s:string)=>s.replaceAll('-','')
 const sum=list.reduce((a,t)=>a+Math.round(t.amount*100),0)/100
 const closing=list.at(-1)!.balance??sum,opening=closing-sum
 const id=(t:Tx,i:number)=>t.fitid||compact(t.date)+'LL'+(i+1)
 const mark=(n:number)=>n<0?'D':'C',decimal=(n:number)=>Math.abs(n).toFixed(2).replace('.',',')
 if(format==='MT940'){
 const short=(s:string)=>compact(s).slice(2)
 return [':20:LL'+compact(end),':25:'+account,':28C:1/1',':60F:'+mark(opening)+short(start)+currency+decimal(opening),...list.flatMap((t,i)=>[':61:'+short(t.date)+mark(t.amount)+decimal(t.amount)+'NTRF'+id(t,i).replace(/[^a-z0-9]/gi,'').slice(-16),':86:'+t.description.replace(/[\r\n]/g,' ')]),':62F:'+mark(closing)+short(end)+currency+decimal(closing)].join('\r\n')
 }
 const ref='LL'+compact(end),stamp=end+'T00:00:00Z'
 if(format==='CAMT.053'){
 const amt=(n:number)=>'<Amt Ccy="'+xml(currency)+'">'+Math.abs(n).toFixed(2)+'</Amt><CdtDbtInd>'+mark(n)+(n<0?'BIT':'RDT')+'</CdtDbtInd>'
 const bal=(code:string,n:number,date:string)=>'<Bal><Tp><CdOrPrtry><Cd>'+code+'</Cd></CdOrPrtry></Tp>'+amt(n)+'<Dt><Dt>'+date+'</Dt></Dt></Bal>'
 return '<?xml version="1.0" encoding="UTF-8"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02"><BkToCstmrStmt><GrpHdr><MsgId>'+ref+'</MsgId><CreDtTm>'+stamp+'</CreDtTm></GrpHdr><Stmt><Id>'+ref+'</Id><CreDtTm>'+stamp+'</CreDtTm><Acct><Id><Othr><Id>'+xml(account)+'</Id></Othr></Id><Ccy>'+xml(currency)+'</Ccy></Acct>'+bal('OPBD',opening,start)+bal('CLBD',closing,end)+list.map((t,i)=>'<Ntry><NtryRef>'+xml(id(t,i).slice(0,35))+'</NtryRef>'+amt(t.amount)+'<Sts>BOOK</Sts><BookgDt><Dt>'+t.date+'</Dt></BookgDt><BkTxCd><Prtry><Cd>TRANSFER</Cd></Prtry></BkTxCd><NtryDtls><TxDtls><RmtInf><Ustrd>'+xml(t.description||'Transfer')+'</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>').join('')+'</Stmt></BkToCstmrStmt></Document>'
 }
 const status='<STATUS><CODE>0</CODE><SEVERITY>INFO</SEVERITY></STATUS>'
 return ['OFXHEADER:100','DATA:OFXSGML','VERSION:102','SECURITY:NONE','ENCODING:USASCII','CHARSET:1252','COMPRESSION:NONE','OLDFILEUID:NONE','NEWFILEUID:NONE','','<OFX><SIGNONMSGSRSV1><SONRS>'+status+'<DTSERVER>'+compact(end)+'120000</DTSERVER><LANGUAGE>ENG</LANGUAGE>'+(format==='QBO'?'<FI><ORG>LocalLedger</ORG><FID>'+xml(bank)+'</FID></FI><INTU.BID>'+xml(bank)+'</INTU.BID>':'')+'</SONRS></SIGNONMSGSRSV1>',
 '<BANKMSGSRSV1><STMTTRNRS><TRNUID>'+ref+'</TRNUID>'+status+'<STMTRS><CURDEF>'+xml(currency)+'</CURDEF><BANKACCTFROM><BANKID>'+xml(bank)+'</BANKID><ACCTID>'+xml(account)+'</ACCTID><ACCTTYPE>CHECKING</ACCTTYPE></BANKACCTFROM><BANKTRANLIST><DTSTART>'+compact(start)+'</DTSTART><DTEND>'+compact(end)+'235959</DTEND>',
 ...list.map((t,i)=>'<STMTTRN><TRNTYPE>'+(t.amount<0?'DEBIT':'CREDIT')+'</TRNTYPE><DTPOSTED>'+compact(t.date)+'120000</DTPOSTED><TRNAMT>'+t.amount.toFixed(2)+'</TRNAMT><FITID>'+xml(id(t,i))+'</FITID><NAME>'+xml((t.payee||t.description).slice(0,32))+'</NAME><MEMO>'+xml(t.description)+'</MEMO></STMTTRN>'),
 '</BANKTRANLIST><LEDGERBAL><BALAMT>'+closing.toFixed(2)+'</BALAMT><DTASOF>'+compact(end)+'</DTASOF></LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'].join('\r\n')
}
