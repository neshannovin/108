(async()=>{
 const report=t=>{document.title=t;host('verify',t)}
 try{
  for(let i=0;i<3;i++){
   try{await download(5,new AbortController().signal,()=>{});break}
   catch(e){if(i===2)throw e;await new Promise(resolve=>setTimeout(resolve,3000))}
  }
  // All inference below uses the local cache.
  const a=engine('asr.js')
  await speech(a)
  await a.call('push',[new Float32Array(16000)])
  await a.call('finish')
  a.close()
  const w=engine('worker/translator-worker.js')
  await translation(w)
  const text=await translate(w,'تهران پایتخت ایران است.')
  if(!/iran/i.test(text)||!/teh[er]*an/i.test(text))throw Error('Unexpected translation '+text)
  w.close()
  report('PASS '+text)
 }catch(e){report('FAIL '+e.message)}
})()
