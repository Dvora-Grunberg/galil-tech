// node tests/accounts.cjs
'use strict';
const assert=require('node:assert/strict'), test=require('node:test'), fixture=require('./accounts-fixture.cjs');
const school='יסודי לדוגמה', other='חטיבה לדוגמה';
function login(db,extra={}) {
  return db.post({type:'student_login',code:'1234',first:'דנה',...extra});
}
function session({row,student_token,exp}) {
  const {school_id,class_id,track,code}=row;
  return {school_id,class_id,track,code,student_token,exp};
}
function teacher(db,id='a') {
  const t=db.post({type:'login',password:'test-'+id});
  assert.equal(t.ok,true);
  return {teacher_token:t.token};
}
test('login checks whole words, sends one record only and never registers on a mismatch',()=>{
  const db=fixture();
  db.seed({student_name:'דנה לי בדיקה',ls55:16,passport1:'{"done":{"1":1}}'});
  db.seed({student_name:'שם אחר',class_id:'ד2'});
  assert(!login(db,{first:'דנ'}).ok);
  assert(!login(db,{first:'מישהו אחר'}).ok);
  for(const first of ['דנה',' דנה   לי ','דנה לי בדיקה']) {
    const result=login(db,{first});
    assert.equal(result.row.student_name,'דנה לי בדיקה');
    assert.equal(result.row.ls55,16);
    assert(!JSON.stringify(result).includes('שם אחר'));
  }
  assert.equal(db.data('students').length,2);
  db.seed({student_name:'דנה נוספת',school_id:other});
  assert.deepEqual(login(db),{ok:false,error:'choose_class'});
  assert.equal(login(db,{school_id:school,class_id:'ד1'}).row.student_name,'דנה לי בדיקה');
  assert(!db.get({code:'1234'}).ok);
});
test('server allocates registration codes, retries are idempotent, legacy names preserve ownership',()=>{
  const db=fixture(), p={type:'student_register',first:'אור',last:'בדיקה',school_id:school,class_id:'ד1',
    track:'elementary',request_id:'a'.repeat(32)};
  db.seed({student_name:'דנה',ls3:17,group_name:'קבוצה'});
  assert(!db.post({...p,last:''}).ok);
  const row=db.post(p).row;
  assert.equal(row.student_name,'אור בדיקה');
  assert.match(row.code,/^\d{4}$/);
  assert.notEqual(row.code,'1234');
  assert.equal(db.post(p).row.code,row.code);
  assert.equal(db.data('students').length,2);
  assert.equal(login(db).error,'complete_name');
  assert.equal(login(db,{last:'מבחן'}).row.student_name,'דנה מבחן');
  assert.equal(login(db).row.ls3,17);
  assert.equal(login(db).row.group_name,'קבוצה');
  db.seed({code:'4455',student_name:'דנה',name_by_teacher:1});
  assert.equal(login(db,{code:'4455',last:'אחרת'}).row.student_name,'דנה');
});
test('registration, login and reads separate the class lesson from individual access and respect class locks',()=>{
  const db=fixture(), cls={school_id:school,class_id:'ד1'}, staff={...teacher(db),...cls};
  const register={type:'student_register',...cls,first:'דנה',last:'בדיקה',track:'elementary',request_id:'a'.repeat(32)};
  function check(result,classLesson,accessibleThrough) {
    assert.equal(result.ok,true);
    assert.equal(result.row.class_unlocked_through,classLesson);
    assert.equal(result.row.unlocked_through,accessibleThrough);
  }
  const first=db.post(register);
  check(first,0,1);
  const {code}=first.row, read=()=>db.post({type:'student_read',...session(first)});
  assert(db.post({...staff,type:'class_unlock',unlocked_through:3}).ok);
  assert(db.post({...staff,type:'student_unlock',code,unlocked_through:5}).ok);
  check(login(db,{code}),3,5);
  check(read(),3,5);
  check(db.post({...register,first:'אור',request_id:'b'.repeat(32)}),3,3);
  assert(db.post({...staff,type:'class_lock',closed_from:3}).ok);
  check(read(),2,2);
  check(login(db,{code}),2,2);
  assert.equal(db.post({...staff,type:'student_unlock',code,unlocked_through:5}).error,'class_closed');
});
test('student reads, writes, groups and notes cannot cross accounts',()=>{
  const db=fixture();
  db.seed({});db.seed({code:'5678',ls1:7});
  const s=login(db), key=session(s);
  assert(!db.post({type:'student_read',...key,code:'5678'}).ok);
  assert(!db.post({type:'student_read',...key,exp:0}).ok);
  assert(!db.post({type:'student_save',...key,class_id:'ד2',ls1:30}).ok);
  assert(!db.post({...key,ls1:30}).ok);
  assert(!db.post({type:'groups',...key,school_id:other}).ok);
  assert(!db.post({type:'teacher_open',...key}).ok);
  assert.equal(db.data('students').length,2);
  assert(db.post({type:'student_save',...key,ls55:16,student_name:'שינוי',unlocked_through:15,group_name:'שם'}).ok);
  const row=db.data('students')[0];
  assert.equal(row.student_name,'דנה בדיקה');
  assert.equal(row.unlocked_through,1);
  assert.equal(row.ls55,16);
  assert.equal(row.group_name,'');
  db.post({type:'remove_student',...teacher(db),school_id:school,class_id:'ד1',code:'1234'});
  assert(!login(db).ok);
  assert(!db.post({type:'student_read',...key}).ok);
});
test('stale passport rejected without lowering scores or deleting measurements',()=>{
  const db=fixture();db.seed({ls1:10,passport1:'{"measurements":[{"height":11}]}'});
  const s=login(db), p={type:'student_save',...session(s),revision:s.revision};
  const next='{"measurements":[{"height":11},{"height":14}]}';
  assert(db.post({...p,passport1:next,ls1:18}).ok);
  assert.equal(db.post({...p,passport1:s.row.passport1}).error,'conflict');
  assert(db.post({...p,ls1:3}).ok);
  assert.equal(login(db).row.passport1,next);
  assert.equal(login(db).row.ls1,18);
});
test('public lists minimise legacy data and votes belong to a student, not a computer',()=>{
  const db=fixture();db.seed({passport1:'{"measurements":[{"height":12.5}]}'});
  db.seed({code:'5678'});
  const a=session(login(db)),b=session(login(db,{code:'5678'}));
  db.addGallery({id:'g-old',school_id:school,class_id:'ד1',group_name:'דנה בדיקה',title:'אב טיפוס'});
  const entry=db.post({type:'gallery_submit',...a,group_name:'דנה בדיקה',title:'גינה',image_url:'https://example.invalid/garden'});
  assert(entry.ok);
  const h=db.get({type:'heights'}), g=db.get({type:'gallery'});
  assert.equal(h.rows[0].height,12.5);
  assert.equal(g.rows.length,2);
  assert(!/דנה|ד1|יסודי|school_id|class_id|group_name|student_name|1234/.test(JSON.stringify([h,g])));
  assert(!db.post({type:'gallery_vote',id:entry.id}).ok);
  for (const user of [a,a,b]) assert(db.post({type:'gallery_vote',id:entry.id,...user}).ok);
  assert.equal(db.get({type:'gallery'}).rows[0].votes,2);
  assert(db.post({type:'gallery_list',...a}).rows[0].voted);
});
test('teacher-only data needs an active session with the right scope',()=>{
  const db=fixture();db.seed({});
  const a=teacher(db),c=teacher(db,'c'),query={type:'teacher_read',action:'class_progress',school,class:'ד1'};
  assert(!db.post(query).ok);
  assert.equal(db.post({...c,...query}).error,'forbidden');
  assert.equal(db.post({...a,...query}).rows[0].student_name,'דנה בדיקה');
  assert(!db.get({type:'admin_students',...a}).ok);
  const admin=teacher(db,'admin');
  assert(!db.get({type:'admin_students',...admin}).ok);
  assert(!db.get({...query,...a,type:'class_progress'}).ok);
  const adminQuery={type:'teacher_read',action:'admin_students'};
  assert(!db.post({...adminQuery,...a}).ok);
  assert(db.post({...adminQuery,...admin}).ok);
  assert(!db.get({type:'teacher_notes',code:'1234'}).ok);
  const cls={school_id:school,class_id:'ד1'};
  assert(db.post({...a,...cls,type:'class_unlock',unlocked_through:4}).ok);
  assert.equal(login(db).row.unlocked_through,4);
  assert(db.post({...a,...cls,type:'class_lock',closed_from:3}).ok);
  assert.equal(login(db).row.unlocked_through,2);
  assert.equal(login(db).row.class_closed_from,3);
  db.revoke('a');
  assert(!db.post({...a,...query}).ok);
});
test('guide notes and class notebooks are private even between staff sharing a class',()=>{
  const db=fixture();const a=teacher(db),b=teacher(db,'b');
  const note={type:'guide_note',guide:'t5_5bnotes'};
  assert(db.post({...a,...note,note:'פרטי'}).ok);
  assert.equal(db.post({...a,...note}).note,'פרטי');
  assert.equal(db.post({...b,...note}).note,'');
  assert(!db.post(note).ok);
  const cls={school_id:school,class_id:'ד1'};
  const {code}=db.post({...a,type:'teacher_create',...cls});
  const payload={...cls,code,type:'teacher_open'};
  assert(db.post({...payload,...a,type:'teacher_save',notes_json:'{"1":"שלי"}'}).ok);
  assert.equal(db.post({...payload,...a}).notes_json,'{"1":"שלי"}');
  assert(!db.post({...payload,...b}).ok);
  assert(!db.post({...payload,...b,type:'teacher_save',notes_json:'{}'}).ok);
});

test('unowned legacy notebooks stay private even when another teacher knows the old name and code',()=>{
  const db=fixture(),a=teacher(db),b=teacher(db,'b');
  const key={school_id:school,class_id:'ד1',teacher_name:'staff a',code:'1234'};
  db.addNotebook({...key,notes_json:'{"1":"פרטי"}'});
  for(const account of [a,b]){
    const payload={...account,...key};
    assert.equal(db.post({...payload,type:'teacher_open'}).error,'forbidden');
    assert.equal(db.post({...payload,type:'teacher_save',notes_json:'{}'}).error,'forbidden');
  }
  assert.equal(db.data('teachers')[0].notes_json,'{"1":"פרטי"}');
});
test('ambiguous legacy keys do not bind an authenticated session to another row',()=>{
  const db=fixture();
  db.seed({});
  const auth=session(login(db));
  db.seed({student_name:'אור נפרד',passport1:'{"plantName":"private"}'});
  assert.equal(login(db).error,'ask_teacher');
  assert.equal(login(db,{first:'אור'}).error,'ask_teacher');
  assert.equal(db.post({...auth,type:'student_read'}).error,'student_auth');
  assert.equal(db.post({...auth,type:'student_save',ls1:25}).error,'student_auth');
  assert(!db.data('students').some(r=>r.ls1));
});
