// Run with Node and jsdom. Test gates use dummy values and a fake transport.
// No external scripts, stored credentials, student data or live requests.
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path');
const {JSDOM,VirtualConsole} = require('jsdom');
const read = file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const tick = ()=>new Promise(r=>setImmediate(r));
const staff={teacher:'1',gc_teacher_pw_ok:'1'};
const school={school:'דוגמה',className:'ד1',teacherName:'דוגמה',code:'0000'};
const stored={gc_teacher_class_identity:JSON.stringify(school),gc_teacher_identity:'{"school":"דוגמה"}'};
const student=JSON.stringify({name:'תלמיד לדוגמה',school:'דוגמה',className:'ד1',code:'0000'});
const errors=[];
async function open(file,{session={},local={},network,answer=()=>true}={}) {
  const name=file.split('?')[0];
  const html=read(name)
    .replace(/const TEACHER_PASSWORD\s*=.*?;/g, "const TEACHER_PASSWORD = 'sample-staff';")
    .replace(/<script\b[^>]*src="([^"]+)"[^>]*><\/script>/g,(_,src)=>{
      const script=path.posix.normalize(path.posix.join(path.posix.dirname(name),src));
      if (!/^assets\/(identity|sheets-sync|core|points\.config)\.js$/.test(script)) return '';
      return '<script>'+read(script).replaceAll('location.replace(','window.navigate(')+'</script>';
    });
  const log=new VirtualConsole();
  log.on('jsdomError',e=>errors.push(name+' '+e.message.slice(0,145)));
  const dom=new JSDOM(html,{runScripts:'dangerously',virtualConsole:log,pretendToBeVisual:true,
    url:'https://example.invalid/galil-tech/'+file,
    beforeParse(w) {
      for(const [k,v] of Object.entries({gc_tutorial_teacher:'1',...local}))w.localStorage.setItem(k,v);
      for(const [k,v] of Object.entries(session))w.sessionStorage.setItem(k,v);
      w.scrollTo=()=>{};
      w.navigate=url=>{w.target=new URL(url,w.location).pathname+new URL(url,w.location).search};
      w.confirm=answer;
      w.GC_ROSTER={findTeacher:v=>v==='sample-dashboard'?{label:'דוגמה',classes:[]}:null,schoolByName:()=>null};
      w.SHEETS_CONFIG={enabled:!!network,url:'https://example.invalid/demo'};
      w.fetch=async (url,opts)=>({json:async()=>network(url,opts)});
    }
  });
  const w=dom.window;
  await new Promise(resolve=>w.addEventListener('load',resolve,{once:true}));
  await tick();
  const el=selector=>w.document.querySelector(selector);
  return {w,el,control:()=>el('#gc-account-control .gc-account-action'),close:()=>w.close()};
}

async function signIn() {
  const home=await open('index.html');
  home.el('#gc-id-staff').click();
  assert.equal(home.w.target,'/galil-tech/teacher-class.html?entry=staff');
  home.close();
  const fromFooter=await open('index.html',{session:{gc_id_skipped:'1'}});
  fromFooter.el('.home-staff').click();
  assert.equal(fromFooter.w.target,'/galil-tech/teacher-class.html?entry=staff');
  fromFooter.close();
  for (const [guide,expected] of [['elementary/teachers/teacher-04.html','elementary/teachers/teacher-04.html'],
    ['teachers/teacher-intro.html','teachers/teacher-intro.html'],['//example.invalid/teachers/teacher-01.html','index.html'],['','index.html']]) {
    const {el,w,control,close}=await open('teacher-class.html?entry=staff&guide='+encodeURIComponent(guide));
    assert.equal(control().textContent,'כניסה לחשבון');
    control().click();
    assert.equal(el('#pw').type,'password');
    assert.equal(w.document.activeElement,el('#pw'));
    const submit=()=>el('#pw-gate button').click();
    el('#pw').value='invalid';submit();
    assert(!w.target && !w.sessionStorage.getItem('gc_teacher_pw_ok'));
    el('#pw').value='sample-staff';submit();
    assert.equal(w.target,'/galil-tech/'+expected);
    assert.equal(el('#pw').value,'');
    assert.equal(w.sessionStorage.getItem('teacher'),'1');
    assert.equal(w.sessionStorage.getItem('gc_teacher_dash_pw'),null);
    assert(!el('#gc-tc-modal'));
    close();
  }
}
async function guides() {
  for(const folder of ['teachers','elementary/teachers']){
    for (const filename of fs.readdirSync(path.join(__dirname,'..',folder)).filter(f=>f.endsWith('.html'))){
      const file=folder+'/'+filename;
      const local={t1notes:'דוגמה',el_t1notes:'דוגמה'};
      const guest=await open(file,{local});
      assert.equal(guest.control().textContent,'כניסה לחשבון',file);
      assert(!guest.el('#gc-id-modal'));
      const notes=guest.el('[data-guide-notes]');
      if(notes)assert(notes.hidden&&!notes.querySelector('textarea').value);
      guest.control().click();
      assert.equal(guest.w.target,'/galil-tech/teacher-class.html?entry=staff&guide='+encodeURIComponent(file));
      guest.close();
      const user=await open(file,{session:staff,local});
      assert.equal(user.control().textContent,'התנתקות',file);
      if(notes)assert(!user.el('[data-guide-notes]').hidden);
      if(filename==='teacher-01.html')assert.equal(user.el('textarea').value,'דוגמה');
      await user.control().onclick();
      assert.equal(user.w.target,'/galil-tech/index.html');
      assert.equal(user.w.localStorage.getItem('t1notes'),'דוגמה');
      user.close();
    }
  }
}
async function dashboard() {
  const {w,el,control,close}=await open('teacher-dashboard.html',{session:staff});
  assert(el('#page').classList.contains('hidden'));
  assert.equal(control().textContent,'התנתקות');
  el('#pw').value='sample-staff';el('#pw-gate button').click();
  assert(el('#page').classList.contains('hidden'));
  el('#pw').value='sample-dashboard';el('#pw-gate button').click();
  assert(!el('#page').classList.contains('hidden'));
  assert(!el('#gc-staff-gate'));
  assert.equal(el('#pw').value,'');
  assert.equal(w.document.querySelectorAll('#gc-account-control').length,1);
  close();
  const only=await open('teacher-dashboard.html',{session:{gc_teacher_dash_pw:'sample-dashboard'}});
  assert(!only.el('#page').classList.contains('hidden'));
  assert.equal(only.w.sessionStorage.getItem('gc_teacher_pw_ok'),null);
  await only.control().onclick();
  assert(only.el('#page').hidden&&!only.w.sessionStorage.getItem('gc_teacher_dash_pw'));
  only.close();
  const guest=await open('teacher-dashboard.html',{session:{gc_teacher_dash_pw:'invalid'}});
  assert.equal(guest.control().textContent,'כניסה לחשבון');
  guest.close();
}
async function logout() {
  const session={...staff,gc_teacher_dash_pw:'sample-dashboard'};
  for (const file of ['index.html','teacher-dashboard.html','teacher-class.html','passport.html','simulators/simulator.html','lessons/lesson-01.html','elementary/lessons/lesson-01.html','leaves.html','journey.html','gallery.html','cross-school.html']) {
    const local={...stored,gc_teacher_notes:'{"1":"דוגמה"}',gc_identity:student,ls1:'12',passport1:'{}'};
    const {w,control,el,close}=await open(file,{session,local});
    assert.equal(control().textContent,'התנתקות',file);
    assert(!el('#gc-id-modal'));
    w.confirm=()=>false;
    await control().onclick();
    assert(!w.target && w.sessionStorage.getItem('gc_teacher_pw_ok'));
    w.confirm=()=>true;
    await control().onclick();
    assert.equal(w.target,'/galil-tech/index.html',file);
    for (const key of Object.keys(session)) assert.equal(w.sessionStorage.getItem(key),null);
    for (const key of [...Object.keys(stored),'gc_teacher_notes']) assert.equal(w.localStorage.getItem(key),null);
    for (const key of ['gc_identity','ls1','passport1']) assert.equal(w.localStorage.getItem(key),local[key]);
    close();
  }
  const modal=await open('teacher-class.html',{session:staff});
  await modal.el('#gc-tc-logout').onclick();
  assert.equal(modal.w.target,'/galil-tech/index.html');
  modal.close();
}
async function revocation() {
  const session={...staff,gc_teacher_dash_pw:'sample-dashboard'};
  const expired=await open('teacher-dashboard.html',{session,local:{gc_teacher_logout:'next'}});
  assert(expired.el('#page').classList.contains('hidden'));expired.close();
  for(const type of ['storage','pageshow']){
    const {w,el,close}=await open('teacher-dashboard.html',{session});
    if(type==='storage'){
      w.localStorage.setItem('gc_teacher_logout','next');
      w.dispatchEvent(new w.StorageEvent('storage',{key:'gc_teacher_logout'}));
    }else{
      w.sessionStorage.clear();
      w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true}));
    }
    assert.equal(w.target,'/galil-tech/index.html');
    assert(el('#page').hidden);
    close();
  }
}
async function notes() {
  for (const ok of [true,false]){
    const writes=[];
    const {w,el,control,close}=await open('teacher-class.html',{session:staff,local:stored,
      network:(_,opt)=>{if(opt)writes.push(JSON.parse(opt.body));return {ok,rows:[]}},
      answer:msg=>msg.startsWith('להתנתק')});
    const note=el('#notes-list textarea');
    note.value='לפני היציאה';
    note.dispatchEvent(new w.Event('input'));
    await control().onclick();
    assert.equal(writes.length,1);
    assert.equal(JSON.parse(writes[0].notes_json)[1],note.value);
    assert.equal(!!w.target,ok);
    assert.equal(!!w.localStorage.getItem('gc_teacher_notes'),!ok);
    assert.equal(!!w.sessionStorage.getItem('gc_teacher_pw_ok'),!ok);
    close();
  }
  let resolve;
  const pending=new Promise(done=>{resolve=done});
  const delayed=await open('teacher-class.html',{session:staff,local:stored,network:url=>url.includes('teacher_notes')?pending:{ok:true,rows:[]}});
  await delayed.control().onclick();
  resolve({ok:true,rows:[{notes_json:'{"1":"late"}'}]});await tick();
  assert.equal(delayed.w.localStorage.getItem('gc_teacher_notes'),null);
  delayed.close();
}
(async()=>{
  for(const test of [signIn,guides,dashboard,logout,revocation,notes]){
    await test();assert.deepEqual(errors,[]);console.log('PASS',test.name);
  }
})().catch(e=>{console.error(e);process.exitCode=1});
