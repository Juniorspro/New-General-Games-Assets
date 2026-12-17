// Only the embedded interface is executed here. System blocks are checked
// against the embedded SHA-256 index before the runtime is instantiated.
try{
 const raw=Uint8Array.from(atob('@CODE@'),x=>x.charCodeAt(0))
 const [style,contents,js]=await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).json()
 const css=document.createElement('style')
 css.textContent=style.replace('##COVER##','@COVER@').replace('##FONT##','@FACE@').replace('##FJORD##','@FJORD@').replace('##MOON##','@MOON@')
 document.head.append(css)
 document.getElementById('init').remove()
 document.body.insertAdjacentHTML('afterbegin',contents)
 const url=URL.createObjectURL(new Blob([js],{type:'text/javascript'}))
 try{await import(url)}finally{URL.revokeObjectURL(url)}
}catch(e){
 const hint=document.getElementById('hint')||document.getElementById('init')||document.body.appendChild(document.createElement('p'))
 hint.textContent='Abrí el HTML en Chrome o Edge actualizado. Aura necesita WebAssembly y descompresión nativa.'
 const go=document.getElementById('go')
 if(go)go.disabled=true
 console.error(e)
}
