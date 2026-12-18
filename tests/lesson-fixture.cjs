// Local-only jsdom 26.1 harness for the classic lessons. The Phase 2 renderer
// and the two 5.5 activities have different navigation and scoring contracts.
'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole,ResourceLoader}=require('jsdom');
const fixture=require('./accounts-fixture.cjs');
const lessons={elementary:[1,2,3,4,5],middle:[1,2,3,4,5,9,10,11,12,13,14,15,16,17]};
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
const errors=[];
const site='https://demo.invalid';
const epoch='lesson-test',prefix='gc_v2_data.'+epoch+'.';

// Keep document.currentScript.src, loading order and the real lesson gate.
// Never load the production configuration, roster or third-party scripts.
class LocalScripts extends ResourceLoader {
  fetch(url) {
    const {origin,pathname}=new URL(url);
    if(origin!==site || !/^\/assets\/[\w.-]+\.js$/.test(pathname))return null;
    return Promise.resolve(Buffer.from(read(pathname.slice(1))));
  }
}
async function open(track,n,store={},remote,search='') {
  const file=n?(track==='elementary'?'elementary/':'')+'lessons/lesson-'+String(n).padStart(2,'0')+'.html':'index.html';
  const db=remote||fixture();
  if(!remote) {
    // Reload against the previous server snapshot, preserving any unsent edits.
    const baseline=JSON.parse(store.baseline||'null');
    db.seed({...(baseline?.values||store),track,school_id:track==='middle'?'חטיבה לדוגמה':'יסודי לדוגמה',
      unlocked_through:Number(store.gc_unlocked_through)||n||1});
  }
  const {ok,row,student_token,exp}=db.post({type:'student_login',code:'1234',first:'דנה'});
  assert(ok);assert.equal(row.track,track);
  const identity={name:row.student_name,code:String(row.code),school:row.school_id,className:row.class_id,track,epoch,student_token,exp};
  const log=new VirtualConsole();
  log.on('jsdomError',e=>errors.push(file+' '+(e.detail?.stack||e.message).split('\n').slice(0,5).join(' ')));
  const dom=new JSDOM(read(file),{url:site+'/'+file+search,runScripts:'dangerously',pretendToBeVisual:true,
    virtualConsole:log,resources:new LocalScripts(),beforeParse(w){
      w.scrollTo=()=>{};w.HTMLElement.prototype.scrollIntoView=()=>{};
      w.HTMLCanvasElement.prototype.getContext=()=>new Proxy({},{get:()=>()=>{}});
      w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
      w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event('close'))};
      w.SHEETS_CONFIG={enabled:true,accountsV2:true,url:site+'/__demo',token:'fixture'};
      w.GC_ROSTER={schoolByName:name=>name===identity.school?{name,track,classes:[{id:identity.className,name:identity.className}]}:null,
        classesFor:()=>({classes:[{track}]})};
      w.fetch=async (url,opts={})=>{
        const u=new URL(url);
        assert.equal(u.origin+u.pathname,site+'/__demo');
        const body=opts.method==='POST'&&JSON.parse(opts.body);
        // A second computer can receive its student row after the DOM is ready.
        if(remote && body.type==='student_read')await tick();
        const result=body?db.post(body):db.get(Object.fromEntries(u.searchParams));
        return {ok:true,json:async()=>result};
      };
      w.localStorage.setItem('gc_v2_active',epoch);
      w.localStorage.setItem('gc_v2_student',JSON.stringify(identity));
      for(const [k,v] of Object.entries(store))w.localStorage.setItem(prefix+k,v);
      for(const k of ['home','l01','l01e','l02e','l03e','l04e','l05e'])w.localStorage.setItem('gc_tutorial_'+k,'1');
    }});
  const w=dom.window,d=w.document;
  await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
  try {
    const result=await w.GC_SYNC.hydrated;
    assert(result.ok&&!result.conflict,JSON.stringify(result));
    await new Promise(resolve=>setTimeout(resolve,0));
  } catch(e){w.close();throw e}
  const buttons=()=>[...d.querySelectorAll('.gc-stages button')];
  const cache=()=>Object.fromEntries(Object.keys(w.localStorage).filter(k=>k.startsWith(prefix)).map(k=>[k.slice(prefix.length),w.localStorage.getItem(k)]));
  const state=()=>JSON.parse(w.GC_STORE.getItem('passport1')||'{}').lessonProgress?.[track+':'+n];
  async function save(){
    const result=await w.GC_SYNC.flushStudent();
    assert(result.ok,JSON.stringify(result));
    return db;
  }
  async function switchAccount(){
    w.confirm=()=>true;
    const result=await w.GC_SYNC.teacherLogin('test-admin');
    assert(result.ok&&w.GC_ID.staff()&&!w.GC_ID.getIdentity());
    assert.deepEqual(cache(),{});
  }
  return {w,d,buttons,cache,state,save,switchAccount,close:()=>w.close()};
}
const fill=(a,el,value)=>{el.value=value;el.dispatchEvent(new a.w.Event('input',{bubbles:true}));};
const selected=a=>[...a.d.querySelectorAll('.gc-picked')].map(e=>[e.getAttribute('onclick'),e.textContent.trim()]);
const active=a=>a.d.querySelector('.step-panel.active').id;
module.exports={open,tick,fill,selected,active,errors,lessons};
