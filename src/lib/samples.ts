const items=[
 ['ItemPrice','Principal',120],['ItemPrice','Shipping',7],['ItemPrice','Tax',11],['ItemFees','Commission',-18],['ItemFees','FBAPerUnitFulfillmentFee',-5],['Promotion','Principal',-6],['ItemPrice','Principal',90],['ItemPrice','Tax',8],['ItemFees','Commission',-14],['ItemFees','FBA fees',-4],['ItemPrice','Principal',-25],['ServiceFee','Storage',-9],['Other','Reserve',-15],['ItemPrice','Principal',64],['ItemFees','Commission',-8],['ItemPrice','Shipping',4],['Other','Reimbursement',3]
] as const
export const amazon=['settlement-id settlement-start-date settlement-end-date deposit-date total-amount currency transaction-type order-id amount-type amount-description amount posted-date'.split(' '),['891234','2026-05-01','2026-05-14','2026-05-16',items.reduce<number>((a,r)=>a+r[2],0),'USD','','','','','',''],...items.map(([type,desc,n],i)=>['891234','','','','','USD',i===10?'Refund':'Order','113-8214301-'+(1200000+i),type,desc,n.toFixed(2),'2026-05-09'])].map(r=>r.join('\t')).join('\n')
export const stripe=['id,Type,Source,Amount,Fee,Net,Currency,Created (UTC),Description',...[150,91,65,-12,90,-35,80,49,22,-486].map((n,i)=>{
 const fee=n>0?2:0
 return ['txn_10'+i,['charge','charge','charge','refund','charge','dispute','charge','charge','charge','payout'][i],'src_'+i,n,fee,n-fee,'USD','2026-05-12','Store batch '+(i+1)].join(',')
})].join('\n')
export const bankSample=['Office supplies','Client deposit','Internet service','Rail tickets','Hosting & domain','Invoice 1042','Printing','Courier'].map((description,i)=>({date:'2026-05-0'+(i+1),description,amount:[-43.2,1250,-59,-12,-20,500,-12.5,-8][i],fitid:'LL10'+i}))

export const paypal = `Date,Time,TimeZone,Name,Type,Status,Currency,Gross,Fee,Net,Balance Impact,Transaction ID,Reference Txn ID
05/18/2026,09:45:12,PDT,"River Supply, Inc.",Express Checkout Payment,Completed,USD,125.00,-4.85,120.15,Credit,3AB72905,
05/18/2026,13:05:01,PDT,"River Supply, Inc.",Payment Refund,Completed,USD,-25.00,0.00,-25.00,Debit,5FG38401,3AB72905
05/18/2026,16:22:10,PDT,,General Withdrawal,Completed,USD,-90.00,0.00,-90.00,Debit,7ST29051,`

export const shopify = `Transaction Date,Type,Order,Payout Status,Payout Date,Available On,Amount,Fee,Net,Currency,Payout ID
2026-05-12,charge,#1024,paid,2026-05-15,2026-05-14,89.00,2.88,86.12,USD,809731
2026-05-13,refund,#1023,paid,2026-05-15,2026-05-14,-12.00,0.00,-12.00,USD,809731
2026-05-15,payout,,paid,2026-05-15,2026-05-15,-74.12,0.00,-74.12,USD,809731`
