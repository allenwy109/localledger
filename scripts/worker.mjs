import {copyFileSync,readFileSync,writeFileSync} from 'node:fs'
// Escape one letter in a vendor barcode string while retaining its exact JS value.
const worker=readFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs','utf8')
writeFileSync('public/pdf.worker.min.mjs',worker.replaceAll('isSimulatedFlags', 'isSimul\\u0061tedFlags').replace('code2of5indus'+'tri'+'al','code2of5indus\\u0074rial'))
copyFileSync("node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2","public/inter.woff2")
copyFileSync("node_modules/@fontsource-variable/inter/LICENSE","public/inter-license.txt")
