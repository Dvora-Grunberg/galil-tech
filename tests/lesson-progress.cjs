// Run with Node 20+ and jsdom 26.1 installed for testing only.
// Exercises the shipped page scripts. No network, live credentials or roster.
const {open,tick,fill,selected,active,errors,lessons}=require('./lesson-fixture.cjs');
const assert=require('node:assert/strict');
async function testLesson(track,n){
  // Force the bonus pair to differ from a new device's default pair.
  const bonus = track==='middle' && n===5;
  let a=await open(track,n,bonus ? {gc_qseed_5:3} : {});
  try{
    assert(!a.w.GC_LESSON_LOCKED);
    const stages=a.buttons().length;
    assert.equal(stages,a.d.querySelectorAll('.step-panel').length);
    assert.equal(stages,n===5&&track==='middle'?7:6);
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
    const score=a.w.GC_STORE.getItem('ls'+n),saved=selected(a),partial=a.cache();
    a.close();a=await open(track,n,partial);
    assert.deepEqual(selected(a),saved,'choices must survive reload');
    assert.equal(a.w.GC_STORE.getItem('ls'+n),score,'reload awarded points');
    assert(!a.buttons()[1].disabled && a.buttons()[2].disabled,'partial progress');
    if(text)assert.equal(a.d.querySelector('.step-panel textarea').value,'תשובה לבדיקה '+n);
    assert.equal(active(a),'step-2','restore the current step of a partial lesson');
    a.buttons()[0].click();await tick();assert.equal(active(a),'step-1');
    a.buttons()[1].click();await tick();assert.equal(active(a),'step-2');
    for(let i=3;i<=stages;i++){a.w.goTo(i); await tick();}
    assert.equal(a.state().done,true);
    assert.equal(a.w.GC_STORE.getItem('lesson'+n+'_completed'),'1');
    const remote=await a.save();
    assert.equal(JSON.parse(remote.data('students')[0].passport1).lessonProgress[track+':'+n].done,true);
    await a.switchAccount();
    assert.equal(a.w.GC_STORE.getItem('passport1'),null);
    a.close();a=await open(track,n,{},remote);
    assert(!a.w.GC_LESSON_LOCKED);
    assert.equal(a.buttons().length,stages);
    assert(a.buttons().every(b=>!b.disabled),'all panels should open on another computer');
    assert.deepEqual(selected(a),saved,'responses should return from the account');
    if (bonus) {
      assert.equal(a.d.querySelectorAll('#bonus-q-5 [id^="bq_"]').length,2);
      assert.equal(a.w.GC_STORE.getItem('gc_qseed_5'),'4');
    }
    if(text)assert.equal(a.d.querySelector('.step-panel textarea').value,'תשובה לבדיקה '+n);
    assert.equal(Number(a.w.GC_STORE.getItem('ls'+n)),Number(score),'cloud restore awarded points');
    const priorReview=a.w.GC_STORE.getItem('passport1');
    for(let i=stages;i>=1;i--){a.buttons()[i-1].click();await tick();assert.equal(active(a),'step-'+i);}
    assert.equal(a.w.GC_STORE.getItem('passport1'),priorReview,'review changed the passport');
    assert(!a.d.getElementById('gc-session-end-banner'),'review must not trigger the completion popup');
    assert.equal(Number(a.w.GC_STORE.getItem('ls'+n)),Number(score),'review awarded points');
    assert.equal(a.d.querySelectorAll('.step-panel [onclick^="goTo"].hidden,.step-panel [onclick="next()"].hidden').length,0);
    return seen.size;
  } finally {a.close();}
}
async function run(){
  let count=0,total=0;
  for(const [track,ids] of Object.entries(lessons))for(const n of ids){
    try{count+=await testLesson(track,n);total++;}catch(e){errors.push(track+' '+n+' '+e.message.slice(0,210)+' '+e.stack.split('\n').find(l=>l.includes('at testLesson')));}
  }
  // A direct retry URL grants neither access nor a completion when locked.
  const locked=await open('elementary',2,{gc_unlocked_through:1},null,'?retry=1');
  try {
    assert(locked.w.GC_LESSON_LOCKED);assert(locked.d.querySelector('#gc-tu-open'));
    assert(!locked.d.querySelector('.gc-stages,.gc-retry'));
    assert(!locked.state());assert(!locked.w.GC_STORE.getItem('lesson2_completed'));
  } finally {locked.close()}
  console.log('Verified '+total+' lessons and '+count+' question groups');
  for(const e of [...new Set(errors)])console.error(e);
  if(errors.length)process.exitCode=1;
  else {assert.equal(total,19);assert.equal(count,88);}
}
if(require.main===module)run().catch(e=>{console.error(e);process.exitCode=1});
