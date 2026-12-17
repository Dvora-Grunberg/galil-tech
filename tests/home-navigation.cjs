// Node 20+ and jsdom 26.1. Use the student scripts with simulated identity
// and storage. No real roster, teacher login, images or remote data.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM,VirtualConsole} = require('jsdom');
const {open,errors,tick} = require('./lesson-progress.cjs');
const base = path.join(__dirname,'..');
const read = name => fs.readFileSync(path.join(base,name),'utf8');
const identity = {name:'דוגמה לבדיקה',school:'דוגמה',className:'ד1',code:'0000',track:'elementary'};
const hrefs = (d,selector) => Array.from(d.querySelectorAll(selector),a=>a.getAttribute('href'));

async function load(name,store={}) {
  const html = read(name)
    .replace(/<script [^>]*src="([^"]+)"[^>]*><\/script>/g,(_,file)=>
      ['assets/core.js','assets/identity.js'].includes(file)?'<script>'+read(file)+'</script>':'')
    .replace(/<link [^>]*href="(assets\/[\w.-]+\.css)"[^>]*>/g,(_,file)=>'<style>'+read(file)+'</style>');
  const log = new VirtualConsole();
  log.on('jsdomError',err=>errors.push(name+' '+err.message));
  const dom = new JSDOM(html,{
    url:'https://example.invalid/galil-tech/'+name,pretendToBeVisual:true,runScripts:'dangerously',virtualConsole:log,
    beforeParse(w) {
      w.sessionStorage.setItem('gc_id_skipped','1');
      for(const [key,value] of Object.entries(store))w.localStorage.setItem(key,value);
      w.GC_ROSTER={schoolByName:()=>({track:'elementary'})};
      w.scrollTo=()=>{};
      w.prompt=()=>null;
    }
  });
  await new Promise(resolve=>dom.window.addEventListener('load',resolve,{once:true}));
  await tick();
  return dom.window;
}

// Rearranging the page should preserve the original colours, type and emoji.
function originalHomeStyle(d){
  const source=JSDOM.fragment(read('index.html'));
  for(const sel of ['nav .student-only a[href="#lessons-section"]','nav .student-only a[href="passport.html"]',
    'nav .student-only a[href="#sims-section"]','.hero > .absolute','.hero .student-only > :first-child',
    '.hero .student-only h1','.hero .student-only > p']){
    assert.equal(d.querySelector(sel).outerHTML,source.querySelector(sel).outerHTML,sel);
  }
  for(const sel of ['nav','nav a[href="index.html"]','.hero','#hero-lv','#hero-lvl','#hero-next-cta','.hero a[href="passport.html"]']){
    const original=source.querySelector(sel), current=d.querySelector(sel);
    for(const cls of original.classList)assert(current.classList.contains(cls),sel+' '+cls);
    assert(current.textContent.trim().startsWith(original.textContent.trim().split(/\s+/)[0]),sel);
  }
  const staff=d.querySelector('footer .home-staff');
  assert(staff.classList.contains('bg-yellow-500')&&staff.textContent.startsWith('👨‍🏫'));
  assert.deepEqual(Array.from(d.querySelectorAll('.home-activities a'),a=>a.firstElementChild.textContent),['🌍','🖼']);
}

async function home(){
  const w=await load('index.html'),d=w.document;
  const el=sel=>d.querySelector(sel);
  const shown=sel=>w.getComputedStyle(el(sel)).display!=='none';
  try{
    assert.deepEqual(hrefs(d,'nav .student-only a'),['#lessons-section','passport.html','#sims-section']);
    originalHomeStyle(d);
    assert.equal(el('.home-brand').getAttribute('href'),'index.html');
    assert.equal(el('nav #gc-account-control button').textContent,'כניסה לחשבון');
    assert(!el('nav [onclick="switchToTeacher()"]'));
    assert.deepEqual(hrefs(d,'.home-actions a'),['lessons/lesson-01.html','passport.html']);
    assert(!el('a[href="wall.html"],a[href="shop.html"]'));
    assert.equal(el('#home-meter').value,0);
    assert(el('a[href="leaves.html"] #hero-lv'));
    assert.deepEqual(hrefs(d,'.home-activities a'),['cross-school.html','gallery.html']);
    for(const a of d.querySelectorAll('nav a,.home-actions a,.home-summary a')){
      const target=a.getAttribute('href');
      assert(target.startsWith('#')?el(target):fs.existsSync(path.join(base,target)),target);
    }
    for(let i=1;i<4;i++){
      w.localStorage.setItem('lesson'+i+'_completed','1');
      w.localStorage.setItem('ls'+i,'40');
    }
    w.GC_ID.setIdentity(identity);await tick();
    assert.equal(el('#gc-account-control button').textContent,'התנתקות');
    assert.equal(el('#hero-lv').textContent,'120');
    assert.equal(el('#home-meter').value,3);
    assert.equal(el('#home-meter').max,17);
    assert.equal(el('#hero-next-cta').getAttribute('href'),'elementary/lessons/lesson-04.html');
    w.localStorage.setItem('lesson4_completed','1');
    w.renderStudentLessons();await tick();
    assert.equal(el('#hero-next-cta').getAttribute('href'),'#lessons-section');
    assert(shown('.home-links')&&!shown('nav .teacher-only'));
    const staff=el('footer .home-staff');
    assert.equal(el('nav #gc-account-control').getAttribute('aria-label'),'חשבון משתמש');
    assert(d.body.classList.contains('mode-student'));
    w.sessionStorage.setItem('gc_teacher_pw_ok','1');
    staff.click();
    assert(d.body.classList.contains('mode-teacher'));
    assert.equal(el('nav .gc-staff-control button').textContent,'התנתקות');
    assert(shown('nav .gc-staff-control'));
    assert.equal(d.activeElement,el('.home-intro .teacher-only h1'));
    assert(!shown('.home-links')&&!shown('.home-summary')&&!shown('.home-staff'));
    assert(shown('nav .teacher-only'));
    el('nav [onclick="switchToStudent()"]').click();
    assert(shown('nav .gc-staff-control'));
    assert.equal(w.sessionStorage.getItem('gc_teacher_pw_ok'),'1');
    assert(shown('.home-links')&&shown('.home-summary')&&shown('.home-staff'));
  }finally{w.close()}
}
async function hiddenFeatures(){
  const pages=['index.html','leaves.html','journey.html','cross-school.html','gallery.html','passport.html',
    'wall.html','shop.html','teacher-dashboard.html','teacher-class.html'];
  for (const dir of ['lessons','elementary/lessons','simulators']){
    for (const f of fs.readdirSync(path.join(base,dir))) if(f.endsWith('.html'))pages.push(dir+'/'+f);
  }
  for(const file of pages){
    if(file!=='index.html')assert(!/(?:wall|shop)\.html|לקיר המלא|קיר הכיתה/.test(read(file)),file);
  }
  for(const name of ['wall.html','shop.html','leaves.html']){
    const w=await load(name,{ls1:'30',leaves_spent:'5',wallPhotos:'[]',gc_identity:JSON.stringify(identity)});
    try{
      const d=w.document;
      if(name==='leaves.html'){
        assert.equal(d.getElementById('earned-count').textContent,'30');
        assert(d.querySelector('a[href="journey.html"]'));
      }else{
        assert(d.querySelector('main a[href="index.html"]'));
        assert(!d.querySelector('#catalog,#photoUrl'));
        assert.equal(typeof w.uploadPhoto,'undefined');
        assert.equal(typeof w.buyItem,'undefined');
      }
      assert.equal(w.localStorage.getItem('leaves_spent'),'5');
      assert.equal(w.localStorage.getItem('wallPhotos'),'[]');
    }finally{w.close()}
  }
  return pages.length;
}
async function measurements(){
  for(const [n,fields] of [[5,{dh:12,dn:8,dc:'green'}],[6,{dt:24,dh:65,dl:450}],[7,{'d-ph':6.1,'d-ec':1.7,'d-led':'green'}]]){
    const a=await open('middle',n);
    try{
      assert.equal(a.d.getElementById('feed'),null);
      for(const [key,value] of Object.entries(fields))a.d.getElementById(key).value=value;
      a.d.querySelector('[onclick="submitData()"]').click();await tick();
      const saved=JSON.parse(a.cache().passport1).measurements;
      assert.equal(saved.length,1);
      assert.equal(saved[0].lesson,n);
      assert.equal(saved[0][({5:'height',6:'temp',7:'ph'})[n]],Object.values(fields)[0]);
      assert.equal(a.cache()['ls'+n],'20');
    }finally{a.close()}
  }
}
(async()=>{
  await home();const count=await hiddenFeatures();await measurements();
  assert.deepEqual(errors,[]);
  console.log('Verified navigation, student and teacher views, old bookmarks, '+count+' pages and measurements in lessons 5–7.');
})().catch(e=>{console.error(e); console.error(errors.slice(0,3)); process.exitCode=1});
