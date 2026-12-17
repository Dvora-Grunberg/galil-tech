// NODE_PATH pointing to jsdom 26.1, as for lesson-progress.cjs. Only local test accounts.
const {open,tick,errors}=require('./lesson-progress.cjs');
const {JSDOM}=require('jsdom');
const assert=require('node:assert/strict'),path=require('node:path'),fs=require('node:fs');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const retry='?retry=1';
const text=el=>el.textContent.trim();
const buttons=a=>[...a.d.querySelectorAll('.gc-retry-options button')];
const dialog=a=>a.d.querySelector('.gc-retry[open]');
const next=a=>a.d.querySelector('.gc-retry-next').click();
const score=(a,n)=>Number(a.cache()['ls'+n]||0);
async function finish(a){
  for(let i=2;i<=a.buttons().length;i++){a.w.goTo(i);await tick();}
  assert.equal(a.state().done,true);
}
function groups(a){
  const result=new Map();
  for(const el of a.d.querySelectorAll('.step-panel [onclick]')){
    const action=el.getAttribute('onclick');
    if(!/^(ansQ|pickQ|pickSc)\(/.test(action)||/q-code[12]/.test(action))continue;
    const grid=el.parentElement;
    const ten=action.startsWith('pick') || (a.w.location.pathname.endsWith('lesson-05.html') && !action.includes('bq_'));
    if(!result.has(grid))result.set(grid,{options:[],points:ten?10:5});
    const question=result.get(grid);
    question.options.push(text(el));
    if(action.includes('true'))question.right=text(el);else question.wrong=el;
  }
  return [...result.values()];
}
async function exercise(track,n){
  let a=await open(track,n);
  try{
    const original=groups(a);
    assert(original.length>0);
    for(const q of original)q.wrong.click();
    assert(a.d.querySelector('.gc-improve').hidden,'no retry before completion');
    await finish(a);
    const stored=a.state().choices;
    assert.equal(Object.keys(a.state().retry).length,original.length);
    await a.w.GC_SYNC.pushNow();
    const row=a.posts.at(-1);
    a.close();a=await open(track,n,{},row,retry);
    assert(dialog(a),'the direct link must open retry, including after a remote pull');
    const goal=a.w.GC.LESSON_GOALS[track][n];
    for(const q of original){
      const choices=buttons(a);
      assert.equal(choices.length,q.options.length);
      assert.deepEqual(choices.map(text).sort(),q.options.slice().sort());
      assert(choices.every((el,i)=>text(el)!==q.options[i]),'all answers should move');
      assert(!dialog(a).querySelector('[onclick],[data-correct],.correct,.wrong,.gc-picked,.is-right,.is-wrong,[aria-label] button'));
      assert(choices.every(el=>!el.className&&!el.disabled));
      assert(text(a.d.querySelector('.gc-retry-title')).length>3);
      assert.equal(text(a.d.querySelector('.gc-retry-status')),'');
      const before=score(a,n),answer=choices.find(el=>text(el)===q.right);
      answer.click();answer.click();
      assert(choices.every(el=>el.disabled));
      assert.equal(score(a,n),Math.min(before+q.points,goal));
      assert.deepEqual(a.state().choices,stored,'original history must not change');
      next(a);
    }
    assert(a.d.querySelector('.gc-improve').hidden);
    assert.equal(buttons(a).length,0);
    assert(Object.values(a.state().retry).every(v=>v==='corrected'));
    const total=score(a,n);
    await a.w.GC_SYNC.pushNow();
    const updated=a.posts.at(-1);
    a.close();a=await open(track,n,{},updated,retry);
    assert(!dialog(a),'a stale retry link cannot award the same leaves again');
    assert(a.d.querySelector('.gc-improve').hidden);
    assert.equal(a.d.querySelectorAll('.gc-corrected').length,original.length);
    assert.equal(a.d.querySelectorAll('.gc-first-choice').length,original.length);
    for(const msg of a.d.querySelectorAll('.gc-corrected')){
      assert(!/מסומנת בירוק|לא בדיוק/.test(msg.nextElementSibling?.textContent || ''));
    }
    assert.equal(score(a,n),total);
    assert.equal(text(a.d.querySelector('#lc')),String(total));
    assert(a.buttons().every(b=>!b.disabled));
    assert.deepEqual(a.state().choices,stored);
    return original.length;
  }finally{a.close()}
}
function list(track,store){
  const index=read('index.html');
  const render=index.slice(index.indexOf('const LESSONS=['),index.indexOf('// ── HERO LEAVES'));
  const d=new JSDOM('<div id="student-lessons-grid"></div>',{url:'https://demo.invalid/',runScripts:'outside-only'});
  const w=d.window;
  try{
    for(const [k,v] of Object.entries(store))w.localStorage.setItem(k,v);
    w.GC_ID={getIdentity:()=>({school:'test',track:'middle'})};
    w.GC_ROSTER={schoolByName:()=>({track})};
    w.eval(read('assets/core.js'));w.eval(render);
    const grid=w.document.getElementById('student-lessons-grid');
    return [...grid.children].map(el=>({status:text(el.querySelector('span')),review:el.querySelector('a')?.getAttribute('href'),retry:el.querySelector('.gc-improve')?.getAttribute('href')}));
  }finally{w.close()}
}
async function edgeCases(){
  let a=await open('elementary',1);
  try{
    a.d.querySelector('#g1 .quiz-opt:not([data-correct])').click();
    a.d.querySelector('#g1b [data-correct]').click();
    assert(!list('elementary',a.cache())[0].retry);
    await finish(a);
    const save=a.cache(),card=list('elementary',save)[0];
    assert.equal(card.status,'הושלם ✅');
    assert.equal(card.review,'elementary/lessons/lesson-01.html');
    assert.equal(card.retry,card.review+retry);
    assert(!list('middle',save)[0].retry);
    for(const ls1 of ['50','70','invalid'])assert(!list('elementary',{...save,ls1})[0].retry);
    assert(!list('elementary',{...save,passport1:'{}'})[0].retry,'a low score alone is not a mistake');
    const previous=a.state().choices;
    a.d.querySelector('#g1 .correct').click();
    assert.deepEqual(a.state().choices,previous);
    a.d.querySelector('.gc-improve').click();
    assert(dialog(a).querySelector('svg'));
    const initial=buttons(a).map(text);
    buttons(a).find(b=>text(b)!=='מספר האנשים').click();
    assert.equal(score(a,1),5);
    next(a);next(a);
    assert.notDeepEqual(buttons(a).map(text),initial);
    assert.equal(text(a.d.querySelector('.gc-retry-status')),'');
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(score(a,1),10);
    assert(!list('elementary',a.cache())[0].retry);
    a.close();a=await open('elementary',1,{...save,ls1:'49'},null,retry);
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    a.close();a=await open('elementary',1,{...save,ls1:'50'},null,retry);
    assert(!dialog(a));
    const old=JSON.parse(save.passport1);delete old.lessonProgress['elementary:1'].retry;
    a.close();a=await open('elementary',1,{...save,passport1:JSON.stringify(old)});
    assert(list('elementary',a.cache())[0].retry,'older saved mistakes are indexed on review');
    a.close();a=await open('elementary',1,save,null,retry);
    const priorScore=score(a,1);
    a.w.GC_ID.wipeLocalProgress();
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(a.cache().passport1,undefined);assert(!score(a,1)&&priorScore>0);
  }finally{a.close()}
  for(const n of [5,6,7]){
    a=await open('middle',n);
    try {
      const bonus=a.d.querySelector('#bq_'+n+'_0 [onclick*=true]');
      bonus.click();bonus.click();assert.equal(score(a,n),5);
      a.w.addLv(5);assert.equal(score(a,n),10,'the first-try bonus must survive the next award');
    } finally {a.close()}
  }
  for(const track of ['elementary','middle']){
    const row={done:true,choices:{'ansQ:w1':'abc'},retry:{'ansQ:w1':'missed'}};
    const lessonProgress={[track+':2']:row};
    const s={ls2:'45',lesson2_completed:'1',passport1:JSON.stringify({lessonProgress})};
    assert.equal(!!list(track,s)[1].retry,track==='middle');
    assert(!list(track,{...s,ls2:'65'})[1].retry);
    row.retry={};assert(!list(track,{...s,ls2:'5',passport1:JSON.stringify({lessonProgress})})[1].retry);
    assert(!list(track,{})[1].review);
  }
}
(async()=>{
  await edgeCases();
  let count=0;
  for(const track of ['elementary','middle'])for(let n=1;n<=(track==='elementary'?4:17);n++){
    try{count+=await exercise(track,n)}
    catch(e){console.error(track,n,e.stack?.slice(0,500));process.exitCode=1}
  }
  assert.equal(errors.length,0,errors.slice(0,3).join('\n'));
  console.log('Verified '+count+' graded question groups, retry links, shuffle, feedback, corrections and caps.');
})().catch(e=>{console.error(e);process.exitCode=1});
