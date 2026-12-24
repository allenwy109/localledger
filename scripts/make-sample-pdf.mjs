import {PDFDocument,rgb} from 'pdf-lib'
import {writeFileSync} from 'node:fs'
for(const scanned of [false,true]){
const doc=await PDFDocument.create(),page=doc.addPage([612,792])
page.drawRectangle({x:25,y:125,width:562,height:610,color:rgb(.94,.96,.99)})
if(!scanned){
page.drawText('LocalLedger   /   Sample checking statement',{x:40,y:690,size:20})
const row=(values,y)=>values.forEach((s,i)=>page.drawText(s,{x:[40,126,316,402,498][i],y,size:11}))
row(['Date','Description','Debit','Credit','Balance'],638)
let balance=2000
const fmt=n=>n.toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:2})
;[-35,1234.56,-45,-18.5,300,-9,-60,-28,-14.5,460,-5,-20,-94.25,215,-13].forEach((n,i)=>{
balance+=n
row(['2026-04-'+String(i+1).padStart(2,'0'),['Transit card','Client invoice 04','Office supplies','Courier','Card settlement','Parking','Software','Studio lighting','Postage','Deposit','Account fee','Cloud storage','Printer ink','Invoice 17','Taxi'][i],n<0?fmt(-n):'',n>0?fmt(n):'',fmt(balance)],605-i*30)
})
}
writeFileSync('public/samples/sample-'+(scanned?'scanned':'bank')+'-statement.pdf',await doc.save())
}
