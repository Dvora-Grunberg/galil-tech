// Run with Node 20+ and jsdom 26.1 installed for testing only.
// Exercises the shipped page scripts. No network, live credentials or roster.
const { JSDOM, VirtualConsole } = require('jsdom');
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root,file),'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const identity = {name:'דוגמה בדיקה',code:'0000',school:'דוגמה',className:'ד1',track:'middle'};
const base = {gc_identity:JSON.stringify(identity)};
const errors = [];
async function open(track,n,store={},remote,search='') {
  const file = (track==='elementary'?'elementary/':'')+'lessons/lesson-'+String(n).padStart(2,'0')+'.html';
  let html=read(file).replace(/<script [^>]*src="([^"]+)"[^>]*><\/script>/g,(_,file)=>{
    const src=file.replace(/^(\.\.\/)+/,'');
    return /^assets\/[\w.-]+\.js$/.test(src)?'<script>'+read(src).replace(/<\/script/gi,'<\\/script')+'\n</script>':'';
  });
  const log=new VirtualConsole();
  log.on('jsdomError',e=>errors.push(file+' '+(e.detail?.stack||e.message).split('\n').slice(0,2).join(' ')));
  const posts=[];
  const dom = new JSDOM(html,{url:'https://demo.invalid/'+file+search,runScripts:'dangerously',pretendToBeVisual:true,virtualConsole:log,
    beforeParse(w){
      w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
      w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>()=>{}});
      w.SHEETS_CONFIG={enabled:true,url:'https://mock.invalid/'};
      w.fetch=async (url,opts={})=>{
        if (opts.method==='POST') posts.push(JSON.parse(opts.body));
        const response=remote ? await remote : null;
        return {ok:true,json:async()=>({ok:true,rows:response?[response]:[]})};
      };
      for(const [k,v] of Object.entries({...base,...store}))w.localStorage.setItem(k,v);
      for(const v of ['01','02','03','04'])w.localStorage.setItem('gc_tutorial_l'+v+'e','1');
      w.localStorage.setItem('gc_tutorial_l01','1');
    }});
  const w=dom.window,d=w.document;
  await new Promise(r=>w.addEventListener('load',r,{once:true}));await tick();
  const buttons=()=>[...d.querySelectorAll('.gc-stages button')];
  const cache=()=>Object.fromEntries(Object.keys(w.localStorage).map(k=>[k,w.localStorage.getItem(k)]));
  const state=()=>JSON.parse(w.localStorage.getItem('passport1')||'{}').lessonProgress?.[track+':'+n];
  return {w,d,buttons,cache,state,posts,close:()=>w.close()};
}
const fill=(a,el,value)=>{el.value=value;el.dispatchEvent(new a.w.Event('input',{bubbles:true}));};
const selected=a=>[...a.d.querySelectorAll('.gc-picked')].map(e=>[e.getAttribute('onclick'),e.textContent.trim()]);
const active=a=>a.d.querySelector('.step-panel.active').id;
async function testLesson(track,n){
  let a=await open(track,n);
  try{
    const stages=a.buttons().length;
    assert.equal(stages,a.d.querySelectorAll('.step-panel').length);
    assert.equal(stages,n===5?7:n===6||n===7?8:6);
    assert(a.buttons().slice(1).every(b=>b.disabled),'unvisited panels must stay locked');
    const cards=[...a.d.querySelectorAll('.step-panel [onclick]')];
    const seen=new Set();
    for(const el of cards){
      const code=el.getAttribute('onclick');
      const id=code.match(/^ansQ\(this,\s*(?:true|false),\s*'([^']+)'/)?.[1]
        ||code.match(/^pickQ\('([^']+)'/)?.[1]||code.match(/^pickSc\((\d+)/)?.[1];
      if(!id||seen.has(id))continue;
      seen.add(id);el.click();
    }
    assert(seen.size>0,'missing quiz controls');
    assert.equal(selected(a).length,seen.size,'missing selections');
    const text=a.d.querySelector('.step-panel textarea');
    if(text)fill(a,text,'תשובה לבדיקה '+n);
    a.w.goTo(2); await tick();
    assert.equal(a.state().reached,2);
    assert(a.buttons()[2].disabled);
    const score=a.w.localStorage.getItem('ls'+n),saved=selected(a),partial=a.cache();
    a.close();a=await open(track,n,partial);
    assert.deepEqual(selected(a),saved,'choices must survive reload');
    assert.equal(a.w.localStorage.getItem('ls'+n),score,'reload awarded points');
    assert(!a.buttons()[1].disabled && a.buttons()[2].disabled,'partial progress');
    if(text)assert.equal(a.d.querySelector('.step-panel textarea').value,'תשובה לבדיקה '+n);
    a.buttons()[1].click();await tick();assert.equal(active(a),'step-2');
    for(let i=3;i<=stages;i++){a.w.goTo(i); await tick();}
    assert.equal(a.state().done,true);
    assert.equal(a.w.localStorage.getItem('lesson'+n+'_completed'),'1');
    await a.w.GC_SYNC.pushNow();
    const remote=a.posts.at(-1);
    assert.equal(JSON.parse(remote.passport1).lessonProgress[track+':'+n].done,true);
    a.w.GC_ID.wipeLocalProgress();
    assert.equal(a.w.localStorage.getItem('passport1'),null);
    a.close();a=await open(track,n,{},remote);
    assert(a.buttons().every(b=>!b.disabled),'all panels should open on another computer');
    assert.deepEqual(selected(a),saved,'responses should return from the account');
    if(text)assert.equal(a.d.querySelector('.step-panel textarea').value,'תשובה לבדיקה '+n);
    assert.equal(Number(a.w.localStorage.getItem('ls'+n)),Number(score),'cloud restore awarded points');
    for(let i=stages;i>=1;i--){a.buttons()[i-1].click();await tick();assert.equal(active(a),'step-'+i);}
    assert(!a.d.getElementById('gc-session-end-banner'),'review must not trigger the completion popup');
    assert.equal(Number(a.w.localStorage.getItem('ls'+n)),Number(score),'review awarded points');
    assert.equal(a.d.querySelectorAll('.step-panel [onclick^="goTo"].hidden,.step-panel [onclick="next()"].hidden').length,0);
    return seen.size;
  } finally {a.close();}
}
async function run(){
  let count=0,total=0;
  for(const track of ['elementary','middle'])for(let n=1;n<=(track==='elementary'?4:17);n++){
    try{count+=await testLesson(track,n);total++;}catch(e){errors.push(track+' '+n+' '+e.message.slice(0,210)+' '+e.stack.split('\n').find(l=>l.includes('at testLesson')));}
  }
  console.log('Verified '+total+' lessons and '+count+' question groups');
  for(const e of [...new Set(errors)])console.error(e);
  if(errors.length)process.exitCode=1;
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
module.exports={open,tick,fill,selected,active,errors};
