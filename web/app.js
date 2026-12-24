const $=id=>document.getElementById(id)
const host=(cmd,value='')=>{
 const msg=cmd+'|'+value
 if(window.Android) Android.send(msg)
 else window.chrome?.webview?.postMessage(msg)
}
const statusText=t=>$('status').textContent=t
let dual=false, busy=false, ready=false, controller, run
const count=()=>dual?5:2
function controls(){
 $('record').disabled=busy||(!run&&!ready)
 $('both').disabled=$('dict').disabled=busy||!!run
 $('check').disabled=busy||!!run||!ready
 $('save').disabled=!!run
 $('get').disabled=(busy&&!controller)||!!run
 $('fa').readOnly=!!run
 $('record').classList.toggle('live',!!run)
 $('record').textContent=run?'■  پایان ضبط':'●  شروع ضبط'
}
async function refresh(){
 let n=0,total=0
 for(const f of files.slice(0,count())){
  n+=(await db(f.key))?.size||0
  total+=f.size
 }
 ready=n===total
 $('info').textContent='مدل‌های این حالت · '+(n/1e6).toFixed(1)+' از '+(total/1e6).toFixed(1)+' مگابایت'
 $('settings').open=!ready
 $('get').hidden=ready
 controls()
}
async function mode(on){
 dual=on
 document.querySelector('main').classList.toggle('dual',on)
 $('dict').classList.toggle('active',!on)
 $('both').classList.toggle('active',on)
 $('english').hidden=!on
 statusText('')
 await refresh()
 if(!ready) statusText('برای راه‌اندازی اولیه، مدل‌ها را دریافت کنید')
}
$('dict').onclick=()=>mode(false)
$('both').onclick=()=>mode(true)
async function manage(check){
 if(controller){controller.abort();return}
 busy=true
 if(!check){controller=new AbortController();$('get').textContent='توقف'}
 controls()
 try{
  statusText('در حال بررسی…')
  if(check) for(let i=0;i<count();i++)await readModel(i)
  else await download(count(),controller.signal,n=>statusText('دریافت و بررسی مدل‌ها · '+n+'٪'))
  statusText('مدل‌ها آماده‌اند')
 }catch(e){statusText(e.name==='AbortError'?'متوقف شد، امکان ادامه وجود دارد':'خطا در دریافت یا بررسی مدل · '+e.message)}
 finally{
  controller=null;busy=false;$('get').textContent='دانلود یا ادامه'
  await refresh()
 }
}
$('get').onclick=()=>manage(false)
$('check').onclick=()=>manage(true)
$('copy').onclick=()=>host('copy',$('fa').value)
$('copyEn').onclick=()=>host('copy',$('en').value)
$('save').onclick=()=>host('save',$('fa').value)
$('keys').hidden=!window.chrome?.webview
$('shortcut').onchange=()=>host('key',String($('shortcut').selectedIndex))
window.keyIndex=i=>$('shortcut').selectedIndex=i
window.notice=statusText
const join=words=>words.map((w,i)=>(i&&!w.join?' ':'')+w.text).join('')
function update(r,events){
 if(run!==r)return
 for(const e of events){
  if(e.type==='partial')r.open=e.open.concat(e.tail)
  else if(e.type==='commit'||e.type==='replace'){
   if(e.type==='replace')r.words=[]
   r.words.push(...e.words)
   r.open=[]
  }
 }
 const text=join(r.words.concat(r.open)).trim()
 if(r.text===text)return
 r.text=text
 $('fa').value=r.prefix+text
 $('fa').scrollTop=$('fa').scrollHeight
 if(r.mt&&!r.timer&&!r.ending)scheduleEnglish(r)
}
function scheduleEnglish(r){
 r.timer=setTimeout(async()=>{
  const snapshot=r.text
  try{
   await renderEnglish(r)
   r.timer=null
   if(run===r&&!r.ending&&snapshot!==r.text)scheduleEnglish(r)
  }catch(e){fail(r,e)}
 },550)
}
async function renderEnglish(r){
 const text=$('fa').value.trim()
 const parts=text.match(/[^.!?؟\n]+[.!?؟]*|[.!?؟]+/gu)||[]
 let output=[]
 for(const part of parts){
  if(!part.trim())continue
  const words=part.trim().split(/\s+/)
  for(let i=0;i<words.length;i+=55){
   if(run!==r)return
   const chunk=words.slice(i,i+55).join(' ')
   if(!r.cache.has(chunk)) r.cache.set(chunk,await translate(r.mt,chunk))
   output.push(r.cache.get(chunk))
  }
 }
 if(run===r&&(!r.ending||text===$('fa').value.trim())){
  $('en').value=output.join(' ')
  $('en').scrollTop=$('en').scrollHeight
 }
}
function release(r){
 clearTimeout(r.timer)
 r.stream?.getTracks().forEach(t=>t.stop())
 r.ctx?.close().catch(()=>{})
 r.asr?.close();r.mt?.close()
 run=null;busy=false;controls()
}
function fail(r,e){
 if(run!==r)return
 release(r)
 statusText('خطای ضبط یا پردازش · '+e.message)
 if(r.global){completeInsert(false);host('error',e.message)}
 refresh()
}
async function start(global=false){
 if(run||busy||(!ready&&!global)){
  if(global)host('error','ابتدا مدل گفتار را آماده کنید')
  return
 }
 const r=run={global,words:[],open:[],cache:new Map(),text:'',prefix:global?'':$('fa').value.trim()}
 if(r.prefix)r.prefix+='\n'
 busy=true;controls();statusText('در حال آماده‌سازی…')
 try{
  r.ctx=new AudioContext()
  await r.ctx.resume()
  await r.ctx.audioWorklet.addModule('mic.js')
  r.asr=engine('asr.js')
  await speech(r.asr)
  if(dual&&!global){
   r.mt=engine('worker/translator-worker.js')
   await translation(r.mt)
  }
  r.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1}})
  r.node=new AudioWorkletNode(r.ctx,'microphone')
  r.flushed=new Promise(resolve=>r.node.port.onmessage=({data})=>{
   if(!data)return resolve()
   if(run===r)r.asr.call('push',[data],[data.buffer]).then(ev=>update(r,ev)).catch(e=>fail(r,e))
  })
  r.source=r.ctx.createMediaStreamSource(r.stream)
  r.source.connect(r.node).connect(r.ctx.destination)
  r.stream.getAudioTracks()[0].onended=()=>{if(run===r&&!busy)stop()}
  if(global){
   draft=[$('fa').value,$('en').value]
   $('fa').value=''
  }
  $('en').value=''
  busy=false;controls();statusText('در حال شنیدن…')
  if(global)host('listening')
  if(r.stopRequested)stop()
 }catch(e){fail(r,e)}
}
async function stop(){
 const r=run
 if(!r)return
 if(busy){r.stopRequested=true;return}
 r.ending=true
 busy=true;controls();statusText('در حال نهایی‌سازی…')
 try{
  r.node.port.postMessage('flush')
  await Promise.race([r.flushed,new Promise(resolve=>setTimeout(resolve,800))])
  if(run!==r)return
  r.stream.getTracks().forEach(t=>t.stop())
  update(r,await r.asr.call('finish'))
  clearTimeout(r.timer)
  if(r.mt)await renderEnglish(r)
  if(run!==r)return
  release(r)
  statusText(r.text?'ضبط پایان یافت':'گفتاری تشخیص داده نشد')
  if(r.global)host('insert',r.text)
 }catch(e){fail(r,e)}
}
$('record').onclick=()=>run?stop():start()
let draft
window.completeInsert=ok=>{
 if(!draft)return
 $('fa').value=ok?draft[0]:[draft[0],$('fa').value].filter(Boolean).join('\n')
 $('en').value=draft[1]
 draft=null
}
window.quick=async()=>{
 try{
  if(run||busy){host('error','ابتدا عملیات جاری را تمام کنید');return}
  const available=await Promise.all(files.slice(0,2).map(async f=>(await db(f.key))?.size===f.size))
  if(!available.every(Boolean)){host('error','ابتدا مدل گفتار را دریافت کنید');return}
  start(true)
 }catch(e){host('error',e.message)}
}
window.tile=()=>run?stop():start()
window.halt=stop
mode(false).then(()=>host('ready')).catch(e=>statusText(e.message))
