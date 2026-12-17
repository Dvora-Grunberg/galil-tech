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
    return [...grid.children].map(el=>({status:text(el.querySelector('span')),review:el.querySelector('a')?.getAttribute('href'),retry:el.querySelector('.gc-improve')?.getAttribute('href'),label:el.querySelector('.gc-improve')?.textContent}));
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
    assert.equal(card.label,'לשפר');
    for(const ls1 of ['50','70','invalid'])assert.equal(list('elementary',{...save,ls1})[0].label,'לתקן תשובות');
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
    assert(dialog(a));
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    assert.equal(a.state().retry['ansQ:g1'],'corrected');
    assert(!list('elementary',a.cache())[0].retry);
    const old=JSON.parse(save.passport1);delete old.lessonProgress['elementary:1'].retry;
    a.close();a=await open('elementary',1,{...save,passport1:JSON.stringify(old)});
    assert(list('elementary',a.cache())[0].retry,'older saved mistakes are indexed on review');
    a.close();a=await open('elementary',1,save,null,retry);
    const priorScore=score(a,1);
    a.w.GC_ID.wipeLocalProgress();
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(a.cache().passport1,undefined);assert(!score(a,1)&&priorScore>0);
  }finally{a.close()}
  a=await open('middle',3);
  try {
    for(const id of ['sym-0','sym-1']){
      const label=[...a.d.getElementById(id).querySelectorAll('button')].find(el=>text(el).includes('(דישון)'));
      label.click();
    }
    assert(a.state().choices['symAns:0']&&a.state().choices['symAns:1']);
    assert.deepEqual(a.state().retry,{'symAns:1':'missed'});
  } finally {a.close()}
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
    assert.equal(list(track,s)[1].label,track==='middle'?'לשפר':'לתקן תשובות');
    assert.equal(list(track,{...s,ls2:'65'})[1].label,'לתקן תשובות');
    row.retry={};assert(!list(track,{...s,ls2:'5',passport1:JSON.stringify({lessonProgress})})[1].retry);
    assert(!list(track,{})[1].review);
  }
}
// These groups are graded for participation or for finishing an activity.
// Validate the answers against the lesson, with and without any leaves left.
async function practice(track,n,expected){
  let a=await open(track,n),questions=[];
  const choiceText=el=>el.dataset.retryLabel || text(el);
  function miss(grid){
    const options=[...grid.querySelectorAll('button[onclick]')];
    const prompt=grid.dataset.retryPrompt || text(grid.previousElementSibling);
    const right=options.filter(el=>el.dataset.ok==='1').map(choiceText);
    // Use legacy-representable labels in the migration test. Parenthesized
    // labels are covered separately below, since the old parser skipped those.
    const wrong=options.find(el=>el.dataset.ok!=='1'&&!el.textContent.includes('('));
    assert(right.length&&wrong,prompt);
    questions.push({prompt,right,labels:options.map(choiceText)});
    wrong.click();
  }
  try{
    if(track==='elementary'){
      for(let rung=0;rung<7;rung++){
        miss(a.d.getElementById('ladder-opts'));
        if(rung)miss(a.d.getElementById('ratio-opts'));
        if(rung<6)a.d.getElementById('ladder-next').click();
      }
      for(const id of ['cnt1','cnt2','pl1','pl2','pl3'])miss(a.d.getElementById(id));
    }else{
      const practiceButtons=[...a.d.querySelectorAll('.step-panel button[onclick]')].filter(el=>/^(placeBet|cmpAns|symAns|detectAns|hallAns)\(/.test(el.getAttribute('onclick')));
      for(const grid of new Set(practiceButtons.map(el=>el.parentElement)))miss(grid);
    }
    assert.equal(questions.length,expected);
    assert.equal(Object.keys(a.state().retry).length,expected,'all first attempts are indexed');
    assert(a.d.querySelector('.gc-improve').hidden);
    await finish(a);
    const initial=a.cache(),choices=a.state().choices;
    const card=list(track,initial)[n-1];
    assert.equal(card.label,'לתקן תשובות');
    assert.equal(card.retry,card.review+retry);
    assert.equal(a.w.GC.retryGroups(a.state()).length,expected);
    assert.equal(score(a,n),track==='elementary'?12:n===1?10:n===3?0:5);
    const goal=a.w.GC.LESSON_GOALS[track][n];
    // Some questions only exist for a single rung. Rebuild all of them from
    // the passport in a fresh session; no live student data is accessed.
    await a.w.GC_SYNC.pushNow();
    const remote=a.posts.at(-1);
    a.close();a=await open(track,n,{},remote,retry);
    assert(dialog(a),'a no-points retry must open on another computer');
    const seen=new Set(),before=score(a,n);
    for(let i=0;i<expected;i++){
      const title=text(a.d.querySelector('.gc-retry-title'));
      const q=questions.find(x=>x.prompt===title);
      assert(q,'missing prompt: '+title);assert(!seen.has(title));seen.add(title);
      const options=buttons(a);
      assert.deepEqual(options.map(text).sort(),q.labels.slice().sort());
      assert(options.every((el,k)=>!el.className && text(el)!==q.labels[k]));
      if(title.includes('פי כמה'))assert(text(a.d.querySelector('.gc-retry-context')).includes('תושבים'));
      if(n===12)assert(!/[✅🔴]/u.test(options.map(text).join('')));
      assert(!dialog(a).querySelector('[data-ok],[onclick],.gc-picked,.gc-first-choice'));
      const answer=options.find(el=>text(el)===q.right.at(-1));
      answer.click();answer.click();
      assert.equal(score(a,n),before, 'practice must not award participation leaves again');
      assert.match(text(a.d.querySelector('.gc-retry-status')),/התשובה תוקנה/);
      next(a);
    }
    assert(!text(a.d.querySelector('.gc-retry-status')).includes('עלים'));
    assert.deepEqual(a.state().choices,choices);
    assert(!list(track,a.cache())[n-1].retry);
    await a.w.GC_SYNC.pushNow();const corrected=a.posts.at(-1);
    a.close();a=await open(track,n,{},corrected,retry);
    assert(!dialog(a));assert.equal(score(a,n),before);
    assert.equal(a.d.querySelectorAll('.gc-corrected').length,expected);
    assert(Object.values(a.state().retry).every(v=>v==='corrected'));
    if(track==='elementary'){
      assert.equal(a.d.querySelectorAll('.gc-ladder-history .gc-corrected').length,13);
      assert.match(text(a.d.querySelector('#pl3 + .gc-corrected')),/חושך כל היום/);
    }
    // Prior lesson records contain the selections but no practice status.
    const old=JSON.parse(initial.passport1);
    const previous=old.lessonProgress[track+':'+n];
    previous.retry={};delete previous.practiceIndexed;
    assert.equal(list(track,{...initial,passport1:JSON.stringify(old)})[n-1].label,'לתקן תשובות');
    for(const [group,token] of Object.entries(choices)){
      if(!a.state().retry[group])continue;
      const single={done:true,choices:{[group]:token},retry:{}};
      assert.equal(a.w.GC.retryLabel(track,n,single),'לתקן תשובות','old choice '+group);
      single.choices[group]='unrecognized';
      assert.equal(a.w.GC.retryLabel(track,n,single),'','unknown choices must not be treated as errors');
    }
    a.close();a=await open(track,n,{...initial,passport1:JSON.stringify(old),['ls'+n]:String(goal)},null,retry);
    assert(dialog(a));
    assert.equal(a.w.GC.retryGroups(a.state()).length,expected);
    assert.equal(list(track,a.cache())[n-1].label,'לתקן תשובות');
    const q=questions.find(x=>x.prompt===text(a.d.querySelector('.gc-retry-title')));
    buttons(a).find(el=>text(el)===q.right[0]).click();
    assert.equal(score(a,n),goal);
    assert.equal(a.w.GC.retryGroups(a.state()).length,expected-1);
    return expected;
  } finally {a.close()}
}
async function fullScorePractice(){
  // Legacy completed lesson with no stored answers. The first guess grants
  // participation credit, even when incorrect, and is still correctable.
  let a=await open('elementary',1,{ls1:'50',lesson1_completed:'1'});
  try{
    a.d.querySelector('#ladder-opts [data-ok="0"]').click();
    assert.equal(text(a.d.getElementById('lc')),'50','the header must never flash 51');
    assert.equal(score(a,1),50);
    assert.equal(list('elementary',a.cache())[0].label,'לתקן תשובות');
    const saved=a.cache();
    a.close();a=await open('elementary',1,saved,null,retry);
    buttons(a).find(b=>text(b)==='500').click();
    assert.equal(score(a,1),50);
    assert(!list('elementary',a.cache())[0].retry);
    const corrected=a.cache();
    a.close();a=await open('elementary',1,corrected);
    assert(a.d.querySelector('.gc-ladder-history .gc-corrected'));
    assert.equal(text(a.d.getElementById('lc')),'50');
  }finally{a.close()}
  // Original bonuses can exceed the base goal but not the storage cap.
  for(const track of ['elementary','middle']){
    a=await open(track,2,{ls2:'64',lesson2_completed:'1'});
    try{
      a.w.addLv(5);a.w.addLv(5);
      assert.equal(score(a,2),65);
      assert.equal(text(a.d.getElementById('lc')),'65');
    }finally{a.close()}
  }
}
async function mixed(){
  let a=await open('elementary',1,{ls1:'40'});
  try{
    a.d.querySelector('#g1 [onclick*=false]').click();
    a.d.querySelector('#cnt1 [data-ok="0"]').click();
    a.d.querySelector('#cnt2 [data-ok="1"]').click();
    a.d.querySelector('#pl3 [data-ok="0"]').click();
    await finish(a);
    assert.equal(a.w.GC.retryGroups(a.state()).length,3);
    assert.equal(list('elementary',a.cache())[0].label,'לשפר');
    a.d.querySelector('.gc-improve').click();
    buttons(a).find(el=>text(el)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    assert.equal(list('elementary',a.cache())[0].label,'לתקן תשובות');
    next(a);buttons(a).find(el=>text(el)==='שעה').click();
    next(a);buttons(a).find(el=>text(el).includes('דריכות')).click();
    assert.equal(score(a,1),50);next(a);
    assert.equal(a.w.GC.retryGroups(a.state()).length,1);
    const save=a.cache();a.close();a=await open('elementary',1,save,null,retry);
    assert.equal(buttons(a).length,3);
    buttons(a).find(el=>text(el).includes('11 ימים')).click();
    assert.equal(score(a,1),50);assert(!list('elementary',a.cache())[0].retry);
  }finally{a.close()}
}

(async()=>{
  await fullScorePractice();
  await edgeCases();
  await mixed();
  let practiceCount=0;
  for(const [track,n,size] of [['elementary',1,18],['middle',1,8],['middle',3,3],['middle',9,3],['middle',12,4]]){
    try{practiceCount+=await practice(track,n,size)}
    catch(e){console.error(track,n,e.stack?.slice(0,550));process.exitCode=1}
  }
  let count=0;
  for(const track of ['elementary','middle'])for(let n=1;n<=(track==='elementary'?4:17);n++){
    try{count+=await exercise(track,n)}
    catch(e){console.error(track,n,e.stack?.slice(0,500));process.exitCode=1}
  }
  assert.equal(errors.length,0,errors.slice(0,3).join('\n'));
  assert.equal(count,99);assert.equal(practiceCount,36);
  console.log('Verified '+count+' scored and '+practiceCount+' participation/practice questions, including mixed retries and full scores.');
})().catch(e=>{console.error(e);process.exitCode=1});
