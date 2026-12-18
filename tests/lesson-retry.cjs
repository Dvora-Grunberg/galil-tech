// NODE_PATH pointing to jsdom 26.1, as for lesson-progress.cjs. Only local test accounts.
const {open,tick,errors,lessons}=require('./lesson-fixture.cjs');
const assert=require('node:assert/strict');
const retry='?retry=1';
const text=el=>el.textContent.trim();
const buttons=a=>[...a.d.querySelectorAll('.gc-retry-options button')];
const dialog=a=>a.d.querySelector('.gc-retry[open]');
const next=a=>a.d.querySelector('.gc-retry-next').click();
const score=(a,n)=>Number(a.w.GC_STORE.getItem('ls'+n));
async function finish(a){
  for(let i=2;i<=a.buttons().length;i++){a.w.goTo(i);await tick();}
  assert.equal(a.state().done,true);
}
function groups(a){
  const result=new Map();
  for(const el of a.d.querySelectorAll('.step-panel [onclick]')){
    const action=el.getAttribute('onclick');
    if(!/^(ansQ|pickQ|pickSc)\(/.test(action))continue;
    const grid=el.parentElement;
    const ten=action.startsWith('pick') || (a.w.location.pathname==='/lessons/lesson-05.html' && !action.includes('bq_'));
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
    const row=await a.save();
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
    const updated=await a.save();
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
async function list(track,store){
  const a=await open(track,null,store);
  try{
    const grid=a.d.getElementById('student-lessons-grid');
    // The optional 5.5 card is inserted after 5 when the class reaches lesson 6.
    const cards=[...grid.children].filter(el=>!el.querySelector('a[href*="lesson-05-5"]'));
    assert.equal(cards.length,17);
    return cards.map(el=>({status:text(el.querySelector('span')),review:el.querySelector('a')?.getAttribute('href'),
      retry:el.querySelector('.gc-improve')?.getAttribute('href'),label:el.querySelector('.gc-improve')?.textContent}));
  }finally{a.close()}
}
async function homeLinks(){
  const missed=key=>({done:true,choices:{[key]:'first'},retry:{[key]:'missed'}});
  for(const track of ['elementary','middle']){
    const el=track==='elementary';
    const lessonProgress={
      [track+':55']:missed('p2:1:0'),
      [track+':6']:missed('p2:1:1'),
      'middle:5.5':missed('pickPractice:g1')
    };
    const a=await open(track,null,{gc_unlocked_through:6,passport1:JSON.stringify({lessonProgress}),ls55:el?45:85});
    try{
      const grid=a.d.querySelector('#student-lessons-grid');
      const links=[...grid.querySelectorAll('a.gc-improve')].map(link=>[link.getAttribute('href'),text(link)]);
      const expected=el?[['elementary/lessons/lesson-05-5.html?retry=1','לתקן תשובות']]:
        [['lessons/lesson-05-5-basic.html?retry=1','לתקן תשובות'],['lessons/lesson-05-5.html?retry=1','לתקן תשובות']];
      expected.push([(el?'elementary/':'')+'lessons/lesson-06.html?retry=1','לשפר']);
      assert.deepEqual(links,expected);
      assert.equal(a.d.querySelector('#home-meter').value,1,'side quests must not alter the completed lesson count');
      assert.equal(text(grid.children[0].querySelector('span')),'פתוח - התחילו!');
    }finally{a.close()}
  }
}
async function edgeCases(){
  let a=await open('elementary',1);
  try{
    a.d.querySelector('#g1 .quiz-opt:not([data-correct])').click();
    a.d.querySelector('#g1b [data-correct]').click();
    assert(!(await list('elementary',a.cache()))[0].retry);
    await finish(a);
    const save=a.cache(),card=(await list('elementary',save))[0];
    assert.equal(card.status,'הושלם ✅');
    assert.equal(card.review,'elementary/lessons/lesson-01.html');
    assert.equal(card.retry,card.review+retry);
    assert(!(await list('middle',save))[0].retry);
    assert.equal(card.label,'לשפר');
    for(const ls1 of ['50','70','invalid'])assert.equal((await list('elementary',{...save,ls1}))[0].label,'לתקן תשובות');
    assert(!(await list('elementary',{...save,passport1:'{}'}))[0].retry,'a low score alone is not a mistake');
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
    assert(!(await list('elementary',a.cache()))[0].retry);
    a.close();a=await open('elementary',1,{...save,ls1:'49'},null,retry);
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    a.close();a=await open('elementary',1,{...save,ls1:'50'},null,retry);
    assert(dialog(a));
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    assert.equal(a.state().retry['ansQ:g1'],'corrected');
    assert(!(await list('elementary',a.cache()))[0].retry);
    const old=JSON.parse(save.passport1);delete old.lessonProgress['elementary:1'].retry;
    a.close();a=await open('elementary',1,{...save,passport1:JSON.stringify(old)});
    assert((await list('elementary',a.cache()))[0].retry,'older saved mistakes are indexed on review');
    a.close();a=await open('elementary',1,save,null,retry);
    const priorScore=score(a,1);
    // Another tab changed the passport after this retry opened.
    const updated=JSON.stringify({...JSON.parse(a.cache().passport1),plantName:'תצפית חדשה'});
    a.w.localStorage.setItem('gc_v2_data.'+a.w.GC_ID.epoch()+'.passport1',updated);
    buttons(a).find(b=>text(b)==='מספר האנשים').click();
    assert(a.d.querySelector('#gc-stale-lesson[open]'));
    assert.equal(score(a,1),priorScore);
    assert.equal(a.w.GC_STORE.getItem('passport1'),updated);
    a.close();a=await open('elementary',1,save,null,retry);
    const stale=buttons(a).find(b=>text(b)==='מספר האנשים');
    await a.switchAccount();
    stale.click();
    assert.deepEqual(a.cache(),{});
    assert.equal(a.w.GC_STORE.getItem('passport1'),null);
    assert(!score(a,1)&&priorScore>0);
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
  {
    const n=5;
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
    assert.equal((await list(track,s))[1].label,track==='middle'?'לשפר':'לתקן תשובות');
    assert.equal((await list(track,{...s,ls2:'65'}))[1].label,'לתקן תשובות');
    row.retry={};assert(!(await list(track,{...s,ls2:'5',passport1:JSON.stringify({lessonProgress})}))[1].retry);
    assert(!(await list(track,{}))[1].review);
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
    const card=(await list(track,initial))[n-1];
    assert.equal(card.label,'לתקן תשובות');
    assert.equal(card.retry,card.review+retry);
    assert.equal(a.w.GC.retryGroups(a.state()).length,expected);
    assert.equal(score(a,n),track==='elementary'?12:n===1?10:n===3?0:5);
    const goal=a.w.GC.LESSON_GOALS[track][n];
    // Some questions only exist for a single rung. Rebuild all of them from
    // the passport in a fresh session; no live student data is accessed.
    const remote=await a.save();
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
    assert(!(await list(track,a.cache()))[n-1].retry);
    const corrected=await a.save();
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
    assert.equal((await list(track,{...initial,passport1:JSON.stringify(old)}))[n-1].label,'לתקן תשובות');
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
    assert.equal((await list(track,a.cache()))[n-1].label,'לתקן תשובות');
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
    assert.equal((await list('elementary',a.cache()))[0].label,'לתקן תשובות');
    const saved=a.cache();
    a.close();a=await open('elementary',1,saved,null,retry);
    buttons(a).find(b=>text(b)==='500').click();
    assert.equal(score(a,1),50);
    assert(!(await list('elementary',a.cache()))[0].retry);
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
    assert.equal((await list('elementary',a.cache()))[0].label,'לשפר');
    a.d.querySelector('.gc-improve').click();
    buttons(a).find(el=>text(el)==='מספר האנשים').click();
    assert.equal(score(a,1),50);
    assert.equal((await list('elementary',a.cache()))[0].label,'לתקן תשובות');
    next(a);buttons(a).find(el=>text(el)==='שעה').click();
    next(a);buttons(a).find(el=>text(el).includes('דריכות')).click();
    assert.equal(score(a,1),50);next(a);
    assert.equal(a.w.GC.retryGroups(a.state()).length,1);
    const save=a.cache();a.close();a=await open('elementary',1,save,null,retry);
    assert.equal(buttons(a).length,3);
    buttons(a).find(el=>text(el).includes('11 ימים')).click();
    assert.equal(score(a,1),50);assert(!(await list('elementary',a.cache()))[0].retry);
  }finally{a.close()}
}

(async()=>{
  await homeLinks();
  await fullScorePractice();
  await edgeCases();
  await mixed();
  let practiceCount=0;
  for(const [track,n,size] of [['elementary',1,18],['middle',1,8],['middle',3,3],['middle',9,3],['middle',12,4]]){
    try{practiceCount+=await practice(track,n,size)}
    catch(e){console.error(track,n,e.stack?.slice(0,550));process.exitCode=1}
  }
  let count=0;
  for(const [track,ids] of Object.entries(lessons))for(const n of ids){
    try{count+=await exercise(track,n)}
    catch(e){console.error(track,n,e.stack?.slice(0,500));process.exitCode=1}
  }
  assert.equal(errors.length,0,errors.slice(0,3).join('\n'));
  assert.equal(count,88);assert.equal(practiceCount,36);
  console.log('Verified '+count+' scored and '+practiceCount+' participation/practice questions, including mixed retries and full scores.');
})().catch(e=>{console.error(e);process.exitCode=1});
