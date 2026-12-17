import {build} from 'esbuild'
const common={bundle:true,loader:{'.wasm':'binary','.txt':'text'},minify:true,platform:'browser',target:'chrome139'}
await build({...common,entryPoints:['src/parallel.ts'],format:'iife',outfile:'work/parallel.txt'})
await build({...common,entryPoints:['src/resume.ts'],format:'esm',outfile:'work/resume.js'})
