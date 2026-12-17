// Same passport1 object and student identity already used by the lessons.
// No lesson flags, leaves, or new student records are created by this editor.
(function (root) {
  'use strict';
  const NUMBERS = ['height','leaves','ph','ec','temp','hum','light'];
  const TEXT = ['color','obs','led'];
  const LABELS = {height:'גובה',leaves:'מספר עלים',ph:'pH',ec:'EC',temp:'טמפרטורה',hum:'לחות אוויר',light:'אור',color:'מצב השתיל',led:'נורת חיווי'};
  const UNITS = {height:' ס"מ',leaves:'',ec:' mS/cm',temp:' °C',hum:'%',light:' לוקס'};
  const COLORS = {green:'ירוק ובריא',light:'ירוק בהיר',yellow:'עלים צהובים',spots:'כתמים',wilted:'נבול'};
  const LEDS = {green:'ירוקה',red:'אדומה',both:'שתיהן'};
  const obj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const present = v => v !== undefined && v !== null && v !== '';
  const str = v => present(v) ? String(v) : '';
  const own = (o,k) => Object.prototype.hasOwnProperty.call(o,k);

  function parse(raw) {
    if (!raw) return {};
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!obj(p)) throw new Error('invalid passport');
    return p;
  }
  function localDate(d = new Date()) {
    return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
  }
  function dateISO(value, ts) {
    const s = str(value).trim();
    let out = '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) out = s;
    else {
      const m = s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);
      if (m) out = m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    }
    if (out && localDate(new Date(out+'T12:00:00')) === out) return out;
    if (present(ts) && Number.isFinite(Number(ts))) {
      const d = new Date(Number(ts));
      if (!isNaN(d.getTime())) return localDate(d);
    }
    return '';
  }
  function displayDate(date) { return date ? date.split('-').reverse().join('/') : 'ללא תאריך'; }
  function refs(list) {
    const counts = new Map();
    const items = Array.isArray(list) ? list : [];
    const reserved = new Set(items.filter(e=>obj(e)&&e.passportRecordKey).map(e=>e.passportRecordKey));
    return items.map((entry,index) => {
      if (!obj(entry)) return {entry,index,key:'raw:'+index+':'+JSON.stringify(entry)};
      if (entry.passportRecordKey) return {entry,index,key:entry.passportRecordKey};
      const base = present(entry.id) ? 'id:'+entry.id : present(entry.ts) ? 'ts:'+entry.ts : 'legacy:'+JSON.stringify(entry);
      let n = (counts.get(base)||0)+1;
      while(reserved.has(base+'#'+n))n++;
      counts.set(base,n);
      return {entry,index,key:base+'#'+n};
    });
  }
  // Merge fields not present on this device, keeping local edits. Measurements and
  // growthData are merged by stable entry identity rather than replacing entire arrays.
  // Existing backend stores a single JSON cell, not concurrent field-level transactions.
  function mergeObjects(remote, local) {
    if (!obj(remote) || !obj(local)) return local;
    // Only accept own keys and don't invoke Object prototype setters on stored content.
    const out = Object.assign(Object.create(null),remote);
    for (const key of Object.keys(local)) {
      if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
      if ((key === 'measurements' || key === 'growthData') && Array.isArray(local[key])) {
        const joined = new Map(refs(out[key]).map(r => [r.key,r.entry]));
        for (const r of refs(local[key])) joined.set(r.key, obj(joined.get(r.key)) && obj(r.entry) ? mergeObjects(joined.get(r.key),r.entry) : r.entry);
        out[key] = [...joined.values()];
      } else if (obj(local[key]) && obj(out[key])) out[key] = mergeObjects(out[key],local[key]);
      else out[key] = local[key];
    }
    return out;
  }
  function recordList(p) {
    const all=[];
    if (obj(p.lesson4) && (present(p.lesson4.height) || present(p.lesson4.obs))) all.push({source:'lesson4',key:'lesson4',entry:p.lesson4,lesson:4});
    for (const source of ['measurements','growthData']) {
      for (const r of refs(p[source])) {
        if (obj(r.entry)) all.push({source,key:r.key,entry:r.entry,lesson:r.entry.lesson || (source==='growthData'?10:null)});
      }
    }
    return all.map((r,i)=>({...r,order:i,date:dateISO(r.entry.date,r.entry.ts)}))
      .sort((a,b)=>b.date.localeCompare(a.date)||b.order-a.order);
  }
  function profile(p) {
    const prior = obj(p.lesson3)?p.lesson3:{};
    const open = k => (obj(p.answers)&&obj(p.answers[k])) ? p.answers[k].text : p[k];
    return {
      name:str(p.plantName ?? prior.name ?? open('l03e_plant_name')),
      species:str(p.plantSpecies),
      date:dateISO(own(p,'plantingDate')?p.plantingDate:p.planted3),
      description:str(prior.desc ?? p.plantDescription ?? open('l03e_passport'))
    };
  }
  function updateOpen(p,key,text) {
    if (own(p,key)) p[key]=text;
    if (obj(p.answers)&&obj(p.answers[key])) p.answers[key]={...p.answers[key],text,ts:Date.now()};
  }
  // An explicit edit here supersedes the draft the lesson saved on input.
  // Do not create a lesson record or mark a step complete from the passport.
  function updateDraft(p,n,id,value) {
    const record=p.lessonProgress && p.lessonProgress['middle:'+n];
    if (!record || !obj(record.fields) || !own(record.fields,id)) return;
    record.fields[id]=str(value);
    record.updated=Date.now();
  }
  function setProfile(p,v) {
    updateDraft(p,3,'plant-name',v.name);
    updateDraft(p,3,'plant-desc',v.description);
    p.plantName=v.name;
    p.plantSpecies=v.species;
    p.plantingDate=v.date;
    p.plantDescription=v.description;
    // Update the lesson's existing record if present, never create a lesson-completion record.
    if (obj(p.lesson3)) p.lesson3={...p.lesson3,name:v.name,desc:v.description};
    updateOpen(p,'l03e_plant_name',v.name);
    updateOpen(p,'l03e_passport',v.description);
    return p;
  }
  function validateMeasurement(data) {
    if (!dateISO(data.date)) throw new Error('יש לבחור תאריך תקין.');
    if (![...NUMBERS,...TEXT].some(k=>present(data[k]))) throw new Error('מלאו לפחות מדידה אחת או תצפית.');
    for (const k of NUMBERS) {
      if (!present(data[k])) continue;
      const n=Number(data[k]);
      if (!Number.isFinite(n) || (k!=='temp'&&n<0) || (k==='leaves'&&!Number.isInteger(n)) || (k==='ph'&&n>14) || (k==='hum'&&n>100)) throw new Error('יש לבדוק את הערך בשדה '+LABELS[k]+'.');
    }
  }
  function addOrEdit(p,ref,data) {
    validateMeasurement(data);
    const normalized={date:dateISO(data.date)};
    for (const k of NUMBERS) normalized[k]=present(data[k])?Number(data[k]):null;
    for (const k of TEXT) normalized[k]=str(data[k]).trim();
    if (!ref) {
      const id=root.crypto&&root.crypto.randomUUID?root.crypto.randomUUID():Date.now()+'-'+Math.random().toString(36).slice(2);
      const entry={...normalized,id,source:'passport',ts:Date.now()};
      p.measurements=Array.isArray(p.measurements)?p.measurements.slice():[];
      p.measurements.push(entry);
      return p;
    }
    if (ref.source==='lesson4') {
      // Keep course-specific fields and original date provenance.
      if (!obj(p.lesson4)) throw new Error('הרשומה השתנתה. טענו מחדש את הדרכון.');
      p.lesson4={...p.lesson4,...normalized};
      updateDraft(p,4,'p4-height',normalized.height);
      updateDraft(p,4,'p4-obs',normalized.obs);
      return p;
    }
    if (!['measurements','growthData'].includes(ref.source)) throw new Error('רשומה לא מוכרת.');
    const hit=refs(p[ref.source]).find(r=>r.key===ref.key);
    if (!hit) throw new Error('הרשומה השתנתה. טענו מחדש את הדרכון.');
    if (ref.source==='measurements' && hit.entry.lesson===4) {
      updateOpen(p,'l04e_height',str(normalized.height));
      updateOpen(p,'l04e_leaves',str(normalized.leaves));
      updateOpen(p,'l04e_observe',normalized.obs);
    }
    p[ref.source]=p[ref.source].slice();
    p[ref.source][hit.index]={...hit.entry,...normalized,passportRecordKey:hit.key};
    return p;
  }
  function noteEntries(p) {
    const records=[];
    // Only intentional passport prose is editable. Answers, badges, and completion
    // markers are not exposed as free-form JSON.
    for (const [key,label] of [['why','למה הצטרפתי לתוכנית'],['curious','מה מסקרן אותי'],['l02e_passport','שיעור 2 · מערכת הכיתה'],['l04e_passport','שיעור 4 · התצפית שלי']]) {
      const value=(obj(p.answers)&&obj(p.answers[key]))?p.answers[key].text:p[key];
      if (typeof value==='string') records.push({key,field:null,label,value});
    }
    const fields={2:[['text','תצפית']],8:[['obs','תצפית'],['idea','רעיון']],9:[['obs','תצפית']],10:[['obs','תצפית']],11:[['obs','תצפית']],12:[['obs','תצפית']],13:[['obs','תצפית']],14:[['progress','התקדמות'],['missing','מה חסר']],15:[['result','תוצאה'],['next','הצעד הבא']],16:[['obs','תצפית']],17:[['final','סיכום']]};
    for(const [n,items] of Object.entries(fields)){
      const key='lesson'+n;
      if (!obj(p[key])) continue;
      for(const [field,label] of items) if(typeof p[key][field]==='string') records.push({key,field,label:'שיעור '+n+' · '+label,value:p[key][field]});
    }
    return records;
  }
  function setNote(p,ref,text) {
    if (ref.field===null) {
      if(!own(p,ref.key) && !(obj(p.answers)&&obj(p.answers[ref.key]))) throw new Error('הרשומה השתנתה.');
      updateOpen(p,ref.key,text);
    } else {
      if (!obj(p[ref.key]) || !own(p[ref.key],ref.field)) throw new Error('הרשומה השתנתה.');
      p[ref.key]={...p[ref.key],[ref.field]:text};
      const n=Number(ref.key.slice(6));
      const id=n===2 ? 'passport-2' : (n===8 && ref.field==='idea') ? 'syn-idea' : 'p'+n+'-'+ref.field;
      updateDraft(p,n,id,text);
    }
    return p;
  }
  const model={parse,localDate,dateISO,displayDate,refs,mergeObjects,recordList,profile,setProfile,addOrEdit,noteEntries,setNote};
  if (typeof module!=='undefined' && module.exports) { module.exports=model; return; }
  root.GC_PASSPORT=model;

  const $=id=>document.getElementById(id);
  const read=()=>parse(localStorage.getItem('passport1')||'{}');
  const PENDING='gc_passport_pending';
  let active=null, editing=null, ready=false, busy=false, pending=false, lastLoaded=false, firstPull=true;
  function identityKey(id) {return id?JSON.stringify([id.school,id.className,id.code,id.track||'middle']):'';}
  function stillMine(){return active&&identityKey(root.GC_ID.getIdentity())===identityKey(active);}
  function status(message,state='',retry=false) {
    $('sync-text').textContent=message;$('sync-status').dataset.state=state;
    $('retry-sync').hidden=!retry;$('retry-sync').disabled=busy;
  }
  function message(id,value=''){const node=$(id);node.textContent=value;node.hidden=!value;}
  function setBusy(value) {
    busy=value;
    $('profile-fields').disabled=!ready||busy;
    $('measurement-fields').disabled=!ready||busy;
    document.querySelectorAll('[data-note-save], [data-note-input], [data-edit]').forEach(el=>el.disabled=!ready||busy);
    $('retry-sync').disabled=busy;
  }
  function saveLocal(p) {
    if (!stillMine()) throw new Error('החשבון השתנה. יש לחזור לעמוד הבית.');
    localStorage.setItem('passport1',JSON.stringify(p));
  }
  function markPending(value) {
    pending=value;
    if(value)localStorage.setItem(PENDING,identityKey(active));
    else localStorage.removeItem(PENDING);
  }
  function matchedRow(resp) {
    return (resp.rows||[]).find(r=>String(r.school_id)===String(active.school)&&String(r.class_id)===String(active.className)&&String(r.code)===String(active.code)&&(r.track||'middle')===(active.track||'middle'));
  }
  async function loadRemote() {
    // pullMine uses the existing scoped code+school+class lookup; never pulls the class.
    const initial=firstPull&&root.GC_SYNC.initialPull;
    firstPull=false;
    const resp=await (initial||root.GC_SYNC.pullMine());
    if(!resp||!resp.ok||!Array.isArray(resp.rows))return false;
    if(!stillMine())return false;
    const row=matchedRow(resp);
    if(!row && resp.rows.length) return false;
    if(row && row.passport1){saveLocal(mergeObjects(parse(row.passport1),read()));}
    return true;
  }
  async function synchronize() {
    if(!stillMine()||busy)return;
    setBusy(true);status('מסנכרנים את הדרכון…');
    try{
      // Pull first to preserve fields/measurements from the other device; push only
      // when the user actually edited something. No data is sent on a simple visit.
      if(!await loadRemote())throw new Error('offline');
      lastLoaded=true;
      const hadPending=pending;
      if(hadPending){
        if(!stillMine())return;
        const resp=await root.GC_SYNC.pushNow();
        if(!resp||!resp.ok)throw new Error('offline');
        markPending(false);
      }
      ready=true;status(hadPending?'השינויים נשמרו בענן':'הדרכון נטען','ok');
    }catch(e){
      if(stillMine()){
        ready=lastLoaded||Object.keys(read()).length>0;
        status(pending?'השינויים נשמרו במחשב, אך עדיין לא סונכרנו. נסו שוב לפני שתתנתקו.':'לא ניתן להתחבר לדרכון בענן כרגע.','error',true);
      }
    }finally{
      setBusy(false);
    }
  }
  function addNode(tag,cls,value){const node=document.createElement(tag);if(cls)node.className=cls;if(value!==undefined)node.textContent=value;return node;}
  function val(id,value){$(id).value=str(value);}
  function populateProfile(p){
    const x=profile(p);val('plant-name',x.name);val('plant-species',x.species);val('plant-date',x.date);val('plant-description',x.description);
  }
  function resetMeasurement(){
    editing=null;$('measurement-form').reset();val('measure-date',localDate());
    $('measure-title').textContent='📏 הוספת מדידה או תצפית';
    $('measure-save').textContent='הוספה לדרכון';$('measure-cancel').hidden=true;$('advanced').open=false;
    // Drop one-off legacy options so they don't become additional default choices.
    for(const id of ['measure-color','measure-led']) $(id).querySelectorAll('[data-legacy]').forEach(n=>n.remove());
    message('measure-error');
  }
  function selectLegacy(id,value) {
    const el=$(id);const v=str(value);
    if(v&&!Array.from(el.options).some(o=>o.value===v)){const option=addNode('option','',v);option.value=v;option.dataset.legacy='1';el.appendChild(option);}
    el.value=v;
  }
  function editMeasurement(r){
    if(!ready||busy)return;
    resetMeasurement();editing=r;
    val('measure-date',r.date);
    for(const key of NUMBERS)val('measure-'+key,r.entry[key]);
    selectLegacy('measure-color',r.entry.color);selectLegacy('measure-led',r.entry.led);val('measure-obs',r.entry.obs);
    $('advanced').open=['ph','ec','temp','hum','light','led'].some(key=>present(r.entry[key]));
    $('measure-title').textContent='📏 עריכת מדידה או תצפית';
    $('measure-save').textContent='שמירת השינויים';$('measure-cancel').hidden=false;$('measure-title').scrollIntoView({block:'center'});$('measure-date').focus();
  }
  function renderHistory(p){
    const list=$('history-list');list.replaceChildren();
    const records=recordList(p);
    if(!records.length){list.appendChild(addNode('div','empty','עוד אין מדידות או תצפיות. אפשר להוסיף את הראשונה כאן.'));return;}
    for(const r of records){
      const card=addNode('article','entry'),head=addNode('div','entry-top'),meta=addNode('div');
      meta.append(addNode('h3','',displayDate(r.date)),addNode('p','entry-source',r.lesson?'שיעור '+r.lesson:'נרשם בדרכון'));
      const button=addNode('button','secondary small','עריכה');button.type='button';button.dataset.edit='';button.disabled=!ready||busy;button.onclick=()=>editMeasurement(r);
      head.append(meta,button);card.appendChild(head);
      const values=addNode('div','values');
      for(const k of [...NUMBERS,'color','led']){
        const raw=r.entry[k];if(!present(raw))continue;
        const display=k==='color'?(COLORS[raw]||raw):k==='led'?(LEDS[raw]||raw):str(raw)+(UNITS[k]||'');
        values.appendChild(addNode('span','value',LABELS[k]+': '+display));
      }
      if(values.childNodes.length)card.appendChild(values);
      if(present(r.entry.obs))card.appendChild(addNode('p','observation',str(r.entry.obs)));
      list.appendChild(card);
    }
  }
  function renderNotes(p){
    const list=$('notes-list');list.replaceChildren();
    const notes=noteEntries(p);
    if(!notes.length){list.appendChild(addNode('div','empty','עמודי הדרכון שייכתבו בשיעורים יופיעו כאן.'));return;}
    for(const ref of notes){
      const detail=addNode('details','note'),summary=addNode('summary','',ref.label),form=addNode('form','note-form');
      const area=addNode('textarea');area.setAttribute('aria-label',ref.label);area.value=ref.value;area.maxLength=2000;area.dataset.noteInput='';area.disabled=!ready||busy;
      const btn=addNode('button','secondary small','שמירת הרשומה');btn.type='submit';btn.dataset.noteSave='';btn.disabled=!ready||busy;
      const error=addNode('p','error');error.hidden=true;error.setAttribute('role','alert');
      form.append(area,btn,error);detail.append(summary,form);list.appendChild(detail);
      form.onsubmit=async ev=>{
        ev.preventDefault();if(!ready||busy)return;
        try{
          const current=setNote(read(),ref,area.value.trim());saveLocal(current);markPending(true);error.hidden=true;
          status('נשמר במחשב. מסנכרנים…');await synchronize();
        }catch(e){error.textContent=e.message;error.hidden=false;}
      };
    }
  }
  function renderAll(){
    if(!stillMine()){$('passport-app').hidden=true;$('guest').hidden=false;return;}
    const p=read();populateProfile(p);renderHistory(p);renderNotes(p);
    const id=root.GC_ID.getIdentity();$('account-name').textContent=id&&id.name?'הדרכון של '+id.name:'';
  }
  $('measure-cancel').onclick=resetMeasurement;
  $('retry-sync').onclick=async()=>{
    const wasReady=ready;
    await synchronize();
    // Refresh the forms only when they were not editable or there were no saved
    // local drafts. Once editable, don't discard text the student is typing.
    if(!wasReady && ready){renderAll();resetMeasurement();}
    else if(ready){renderHistory(read());}
  };
  $('profile-form').onsubmit=async ev=>{
    ev.preventDefault();if(!ready||busy)return;
    try{
      const values={name:$('plant-name').value.trim(),species:$('plant-species').value.trim(),date:$('plant-date').value,description:$('plant-description').value.trim()};
      const p=setProfile(read(),values);saveLocal(p);markPending(true);
      if(values.name)localStorage.setItem('plantName',values.name);else localStorage.removeItem('plantName');
      message('profile-error');status('נשמר במחשב. מסנכרנים…');await synchronize();
    }catch(e){message('profile-error',e.message||'לא ניתן לשמור כרגע.');}
  };
  $('measurement-form').onsubmit=async ev=>{
    ev.preventDefault();if(!ready||busy)return;
    try{
      const values={date:$('measure-date').value};
      for(const key of [...NUMBERS,...TEXT])values[key]=$('measure-'+key).value.trim();
      const p=addOrEdit(read(),editing,values);saveLocal(p);markPending(true);message('measure-error');resetMeasurement();renderHistory(p);
      status('נשמר במחשב. מסנכרנים…');await synchronize();renderHistory(read());
    }catch(e){message('measure-error',e.message||'לא ניתן לשמור כרגע.');}
  };
  async function init(){
    active=root.GC_ID&&root.GC_ID.getIdentity();
    if(!active){
      // Do not adopt identity from URL parameters on this private page. The home
      // page provides normal login and registration, including recovery.
      $('guest').hidden=false;
      return;
    }
    // identity.js automatically displays the shared account control on DOMContentLoaded.
    $('passport-app').hidden=false;
    if(root.addEventListener)root.addEventListener('storage',function(event){
      if(event.key==='gc_identity'&&!stillMine()){
        $('passport-app').hidden=true;$('guest').hidden=false;
      }
    });
    pending=localStorage.getItem(PENDING)===identityKey(active);
    resetMeasurement();
    try { await synchronize();renderAll(); }
    catch(e){ready=false;setBusy(false);status('לא הצלחנו לקרוא את הנתונים. אין לערוך לפני טעינה תקינה.','error',true);}
  }
  init();
})(typeof window!=='undefined'?window:globalThis);
