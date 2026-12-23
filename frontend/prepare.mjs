import {mkdirSync,copyFileSync,readdirSync} from 'node:fs'
mkdirSync('public/ocr',{recursive:true})
copyFileSync('node_modules/pdfjs-dist/build/pdf.worker.min.mjs','public/pdf.worker.min.mjs')
copyFileSync('node_modules/tesseract.js/dist/worker.min.js','public/ocr/worker.min.js')
copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0/eng.traineddata.gz','public/ocr/eng.traineddata.gz')
for(const file of readdirSync('node_modules/tesseract.js-core')){
 if(file.endsWith('-lstm.wasm.js'))copyFileSync('node_modules/tesseract.js-core/'+file,'public/ocr/'+file)
}
