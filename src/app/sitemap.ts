import {urls} from '../lib/seo'
export const dynamic='force-static'
export default function sitemap(){return urls.map(url=>({url}))}
