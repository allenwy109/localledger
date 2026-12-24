import {base} from '../lib/seo'
export const dynamic='force-static'
export default function robots(){return {rules:{userAgent:'*',allow:'/'},sitemap:base+'/sitemap.xml'}}
