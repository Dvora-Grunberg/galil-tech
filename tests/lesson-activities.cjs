const {open,tick,fill,selected,active,errors}=require('./lesson-progress.cjs');
const assert=require('node:assert/strict');
const savedScore=(a,n)=>Number(a.w.localStorage.getItem('ls'+n));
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
  for(const [track,nums] of [['elementary',[1,2,3]],['middle',[1,2,3,5,6,7]]]){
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
  await check({track:'middle',n:7,act(a){
    const blank=a.d.querySelector('#blank1');fill(a,blank,'1.2');
    blank.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter'}));a.d.querySelector('#m1 input').click();
  },after(a){
    assert(a.d.querySelector('#blank1').readOnly);assert(a.d.querySelector('#m1 input').checked);
    assert(a.d.querySelector('#m1').classList.contains('done'));
  }});
  await check({track:'middle',n:8,act(a){
    a.d.querySelector('#q-code1 .quiz-opt').click();
    a.d.querySelector('#q-code2 [data-correct]').click();
  },after(a){
    assert(a.d.querySelector('#q-code1 .wrong.gc-picked'));
    a.d.querySelector('#q-code1 [data-correct]').click();
    assert(a.d.querySelector('#q-code1 .correct.gc-picked'));
    assert(!a.d.querySelector('#q-code1 .wrong'));
    assert(!a.d.getElementById('btn4').classList.contains('hidden'));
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
  const editor=require('../assets/passport.js');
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
  const early=await open('elementary',2,{gc_unlocked_through:'5'});
  try{assert(early.buttons()[1].disabled);early.d.querySelector('#w1 [data-correct]').click();await tick();
    const newer=await open('elementary',2,early.cache());assert(newer.buttons()[1].disabled);newer.close();
    const sibling=await open('middle',2,early.cache());assert(sibling.buttons()[1].disabled);assert.equal(selected(sibling).length,0);sibling.close();
    const legacy=await open('elementary',2,{lesson2_completed:'1'});assert(legacy.buttons().every(b=>!b.disabled));assert.equal(selected(legacy).length,0);legacy.close();
    const late=await open('elementary',2,{passport1:'{"plantName":"נענע"}'}, {passport1:early.cache().passport1});
    assert.equal(selected(late).length,1);assert.equal(late.w.GC.getPassport('plantName'),'נענע');late.close();
  }finally{early.close();}
  assert.deepEqual(errors,[]);
  console.log('Verified ladder, multiple choices, feedback, tasks, measurement, all 9 matching games, shuffled answers, code, checkboxes, old completions, partial lessons and track isolation.');
}
run().catch(e=>{console.error(e);console.error(errors.slice(0,4));process.exitCode=1});
