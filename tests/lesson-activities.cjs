const {open,tick,fill,selected,errors}=require('./lesson-fixture.cjs');
const assert=require('node:assert/strict');
const savedScore=(a,n)=>Number(a.w.GC_STORE.getItem('ls'+n));
async function check({track='elementary',n,store={},act,after}){
  let a=await open(track,n,store);
  try{
    await act(a);await tick();
    const save=a.cache(),score=savedScore(a,n);
    a.close();a=await open(track,n,save);
    assert.equal(savedScore(a,n),score,'No points for restoring earlier work');
    await after(a); await tick();
  }finally{a.close();}
}
async function run(){
  const editor=require('../assets/passport.js');
  await check({n:1,act(a){
    const click=s=>a.d.querySelector(s).click();
    click('#ladder-opts button');click('#ladder-next');click('#ladder-opts button');
    click('#ratio-opts button');click('#ladder-next');click('#ladder-opts button');
    fill(a,a.d.querySelector('#p-why'),'התשובה הראשונה');
  },after(a){
    assert.equal(a.d.getElementById('ladder-q').dataset.rung,'2');
    assert.equal(a.d.querySelectorAll('.gc-ladder-history p').length,4);
    assert.equal(a.d.querySelector('#p-why').value,'התשובה הראשונה');
    assert(!a.d.querySelector('.gc-stages button[aria-current]').disabled);
  }});
  await check({n:2,act(a){
    const opts=a.d.querySelectorAll('[onclick*="ansQ"][onclick*="w1"]');
    opts[0].click();opts[1].click();
    a.d.querySelector('[onclick*="ansQ"][onclick*="w2"][data-correct]').click();
    a.d.querySelector('#sys-choice button:last-child').click();
    a.d.querySelector('#no-list .mission-card').click();
  },after(a){
    assert(a.d.querySelector('#w1 .wrong.gc-picked'));assert(a.d.querySelector('#w1 .correct:not(.gc-picked)'));
    assert(!a.d.querySelector('#btn1').classList.contains('hidden'));
    assert(!a.d.querySelector('#sys-no').classList.contains('hidden'));
    assert(a.d.querySelector('#no-list .done-card'));
    assert(a.buttons()[2].disabled);
  }});
  await check({n:3,act(a){
    for(const card of a.d.querySelectorAll('#needs .need-card'))card.click();
    fill(a,a.d.getElementById('plant-name'),'אלון');
  },after(a){
    assert.equal(a.d.querySelectorAll('#needs .open').length,4);assert(a.d.querySelector('#nd1-wrap').classList.contains('show'));
    assert.equal(a.d.getElementById('plant-name').value,'אלון');
  }});
  await check({n:4,act(a){
    a.d.getElementById('day-fri').click();a.d.getElementById('day-mon').click();
    a.d.querySelector('#status [data-val="בריא"]').click();fill(a,a.d.getElementById('m-height'),'7');
    a.d.querySelector('[onclick^="saveMeasure"]').click();
  },after(a){
    assert(a.d.getElementById('day-mon').classList.contains('ok'));
    assert.equal(a.d.getElementById('m-height').value,'7');assert(a.d.querySelector('#status .ok'));
    assert.equal(a.w.GC.getPassport('measurements').length,1);
    const points=savedScore(a,4);
    a.d.querySelector('[onclick^="saveMeasure"]').click();
    assert.equal(a.w.GC.getPassport('measurements').length,1);assert.equal(savedScore(a,4),points);
  }});
  // A passport edit supersedes previously selected status and draft inputs.
  let page=await open('elementary',4);
  try {
    page.d.querySelector('#status [data-val="בריא"]').click();
    fill(page,page.d.getElementById('m-height'),'7');
    page.d.querySelector('[onclick^="saveMeasure"]').click();
    await tick();
    const cache=page.cache(),p=JSON.parse(cache.passport1);
    editor.addOrEdit(p,editor.recordList(p)[0],{date:'2026-12-07',height:'8',color:'yellow',obs:'תצפית מעודכנת'});
    page.close();page=await open('elementary',4,{...cache,passport1:JSON.stringify(p)});
    assert.equal(page.d.querySelector('#m-height').value,'8');
    assert.equal(page.d.querySelector('#m-obs').value,'תצפית מעודכנת');
    assert.equal(page.d.querySelector('#status .ok').dataset.val,'yellow');
    assert.equal(savedScore(page,4),Number(cache.ls4));
  } finally {page.close()}
  await check({n:5,act(a){
    const slider=a.d.getElementById('ph-slider');
    fill(a,slider,'6');fill(a,slider,'8');
    fill(a,a.d.getElementById('m-height'),'9');
    fill(a,a.d.getElementById('m-ph'),'6.2');
    fill(a,a.d.getElementById('m-ec'),'1.5');
    a.d.querySelector('[onclick^="saveMeasure"]').click();
  },after(a){
    const points=savedScore(a,5);
    assert.equal(points,5);
    assert.equal(a.d.getElementById('ph-slider').value,'8');
    assert(a.d.getElementById('ph1-wrap').classList.contains('show'));
    assert.equal(a.d.getElementById('m-ph').value,'6.2');
    assert.equal(a.d.getElementById('m-ec').value,'1.5');
    a.d.querySelector('[onclick^="saveMeasure"]').click();
    assert.equal(a.w.GC.getPassport('measurements').length,1);
    assert.equal(savedScore(a,5),points);
  }});
  for(const [track,nums] of [['elementary',[1,2,3,5]],['middle',[1,2,3,5]]]){
    for(const n of nums){
      let count=0;
      await check({track,n,act(a){
        for(const z of a.d.querySelectorAll('[ondrop][data-correct],.code-slot[data-answer],.drop-zone[data-answer]')){
          if(z.restoreMatch)z.restoreMatch();
          else if(z.classList.contains('code-slot'))a.w.dropOnSlot(z,z.dataset.answer);
          else {
            const src=[...z.closest('.step-panel').querySelectorAll('[draggable="true"]')].find(el=>el.dataset.val===z.dataset.correct);
            assert(src,track+n+' '+z.dataset.correct);
            src.dispatchEvent(new a.w.Event('dragstart',{bubbles:true}));
            z.ondrop(new a.w.Event('drop'));
          }
          assert(z.dataset.filled);count++;
        }
        assert(count>0);
      },after(a){assert.equal(a.d.querySelectorAll('[data-filled]').length,count,track+n+' matches');}});
    }
  }
  await check({track:'middle',n:1,act(a){
    for(const row of a.d.querySelectorAll('.cmp-row'))row.querySelector('[data-val="אנכי"]').click();
  },after(a){
    for(const row of a.d.querySelectorAll('.cmp-row'))assert.equal(row.querySelector('.gc-picked').dataset.val,'אנכי');
  }});
  await check({track:'middle',n:9,act(a){
    const canvas=a.d.getElementById('macro-canvas');
    canvas.getBoundingClientRect=()=>({left:0,top:0,width:600,height:280});
    canvas.setPointerCapture=()=>{};
    for(const [type,x] of [['pointerdown',10],['pointermove',100],['pointerup',100]]){
      const e=new a.w.MouseEvent(type,{clientX:x,clientY:16});
      Object.defineProperty(e,'isPrimary',{value:true});canvas.dispatchEvent(e);
    }
    a.d.querySelector('[onclick^="saveDrawing"]').click();
    a.d.querySelector('#q-macro [data-correct]').click();
  },after(a){
    assert.equal(a.w.GC.getPassport('lesson9Sketch').strokes.length,1);
    assert(a.d.getElementById('q-macro-wrap').classList.contains('show'));
    assert(a.d.querySelector('#q-macro .gc-picked'));
    assert(!a.d.getElementById('drawing-saved').classList.contains('hidden'));
  }});
  await check({n:2,act(a){
    fill(a,a.d.querySelector('#p-water'),'מים מהמאגר');
    a.d.querySelector('[onclick^="savePassport2"]').click();
  },after(a){
    const points=savedScore(a,2);
    assert(points>0);
    fill(a,a.d.querySelector('#p-water'),'מים מהמאגר לצינורות');
    a.d.querySelector('[onclick^="savePassport2"]').click();
    assert.equal(savedScore(a,2),points);
    assert.equal(a.w.GC.getOpenAnswer('l02e_passport'),'מים מהמאגר לצינורות');
  }});

  const passport={lesson2:{text:'א'},lessonProgress:{'middle:2':{fields:{'passport-2':'א'}}}};
  editor.setNote(passport,{key:'lesson2',field:'text'},'ב');
  assert.equal(passport.lessonProgress['middle:2'].fields['passport-2'],'ב');
  const edited=await open('middle',2,{passport1:JSON.stringify(passport)});
  assert.equal(edited.d.querySelector('#passport-2').value,'ב');edited.close();
  // An existing three-lesson streak used to pay ten extra leaves whenever
  // a correct answer was replayed. A genuinely new streak still pays once.
  await check({n:2,store:{ls1:50,ls2:40,ls3:30,gc_unlocked_through:4},act(a){
    a.d.querySelector('#w1 [data-correct]').click();
    assert.equal(savedScore(a,2),45);
  },after(a){
    assert.equal(savedScore(a,2),45);
    assert.equal(a.d.getElementById('lc').textContent,'45');
    a.d.querySelector('#w2 [data-correct]').click();assert.equal(savedScore(a,2),50);
  }});
  await check({n:2,store:{ls1:5,ls3:5},act(a){
    a.d.querySelector('#w1 [data-correct]').click();assert.equal(savedScore(a,2),15);
    assert.equal(a.d.getElementById('lc').textContent,'15');
  },after(a){assert.equal(savedScore(a,2),15);}});
  const early=await open('elementary',2,{gc_unlocked_through:'5',passport1:'{"plantName":"נענע"}'});
  try{assert(early.buttons()[1].disabled);early.d.querySelector('#w1 [data-correct]').click();await tick();
    const newer=await open('elementary',2,early.cache());assert(newer.buttons()[1].disabled);newer.close();
    const sibling=await open('middle',2,early.cache());assert(sibling.buttons()[1].disabled);assert.equal(selected(sibling).length,0);sibling.close();
    const legacy=await open('elementary',2,{lesson2_completed:'1'});assert(legacy.buttons().every(b=>!b.disabled));assert.equal(selected(legacy).length,0);legacy.close();
    const late=await open('elementary',2,{},await early.save());
    try {
      assert.equal(selected(late).length,1);assert.equal(late.w.GC.getPassport('plantName'),'נענע');
    } finally {late.close()}
  }finally{early.close();}
  assert.deepEqual(errors,[]);
  console.log('Verified ladder, multiple choices, feedback, tasks, measurement, matching activities in 8 lessons, shuffled answers, old completions, partial lessons and track isolation.');
}
run().catch(e=>{console.error(e);console.error(errors.slice(0,4));process.exitCode=1});
