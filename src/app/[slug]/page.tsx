import {guides,labels,meta} from '../../lib/seo'
import {FAQ} from '../faq'
export const dynamicParams=false
export function generateStaticParams(){return guides.map(({slug})=>({slug}))}
type Props={params:Promise<{slug:string}>}
async function guide({params}:Props){const {slug}=await params;return guides.find(g=>g.slug===slug)!}
export async function generateMetadata(p:Props){const g=await guide(p);return meta(g.title,g.description,g.slug)}
export default async function Guide(p:Props){
 const g=await guide(p)
 return <main className="article"><a href="/">LocalLedger</a> / {labels[g.index]}<h1>{g.title}</h1><p>{g.description}</p>
 {g.roadmap&&<strong>Coming soon. This platform template is on the roadmap. Today the converter accepts Amazon and Stripe only.</strong>}
 <a className="primary" href={'/#'+g.module}>Open {labels[g.index].toLowerCase()} →</a>
 <h2>How to review your file</h2><ol>{g.steps.map(step=><li key={step}>{step}</li>)}</ol>
 <h2>File privacy</h2><p>LocalLedger runs the conversion in browser memory. No statement is uploaded. Close the tab to clear the working copy and store downloaded files somewhere private.</p>
 <FAQ questions={g.faq}/><h2>Related guides</h2>{guides.filter(other=>g!==other&&g.module===other.module).map(other=><a className="block" key={other.slug} href={'/'+other.slug+'/'}>{other.title}</a>)}</main>
}
