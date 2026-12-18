// In-memory replacement for Apps Script services. No credentials, network or real classes.
'use strict';
const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), crypto=require('node:crypto');

class Sheet {
  rows=[];
  appendRow(row){ this.rows.push(Array.from(row)); }
  getDataRange(){ return {getValues:()=>structuredClone(this.rows)}; }
  getLastColumn(){ return this.rows[0]?.length||0; }
  getLastRow(){ return this.rows.length; }
  getRange(r,c,h=1,w=1) {
    return {
      getValues:()=>this.rows.slice(r-1,r-1+h).map(a=>a.slice(c-1,c-1+w)),
      setValue:v=>{this.rows[r-1][c-1]=v;},
      setValues:rows=>rows.forEach((row,i)=>row.forEach((x,j)=>{
        if(typeof x==='string'&&x.length>50000) throw Error('oversized cell');
        (this.rows[r-1+i]||=[])[c-1+j]=x;
      }))
    };
  }
  deleteRow(i){ this.rows.splice(i-1,1); }
}
function fixture() {
  const sheets={}, cache=new Map(), properties=new Map([['SHARED_SECRET','fixture']]);
  const spreadsheet={getSheetByName:k=>sheets[k],insertSheet:k=>(sheets[k]=new Sheet())};
  const context=vm.createContext({
    SpreadsheetApp:{getActiveSpreadsheet:()=>spreadsheet},
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>properties.get(k)??null,setProperty:(k,v)=>properties.set(k,v)})},
    CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v)=>cache.set(k,v),remove:k=>cache.delete(k)})},
    LockService:{getScriptLock:()=>({waitLock(){},releaseLock(){}})},
    ContentService:{MimeType:{JSON:null},createTextOutput:s=>({setMimeType:()=>JSON.parse(s)})},
    Utilities:{
      getUuid:crypto.randomUUID,sleep(){},DigestAlgorithm:{},Charset:{},
      base64EncodeWebSafe:b=>Buffer.from(b).toString('base64url'),
      base64Encode:b=>Buffer.from(b).toString('base64'),
      computeDigest:(_,s)=>crypto.createHash('sha256').update(s).digest(),
      computeHmacSha256Signature:(value,key)=>crypto.createHmac('sha256',key).update(value).digest(),
      formatDate:d=>d.toISOString().slice(0,10)
    }
  });
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../data/apps-script/Code.gs'),'utf8'),context);
  function insert(sh,row) {sh.appendRow(context._headersOf(sh).map(h=>row[h]??''));}
  function teacher(id,role,school) {
    const salt=crypto.randomUUID();
    insert(context._authSheet(),{teacher_id:id,name:'staff '+id,role,active:1,salt,
      pw_hash:context._hash(salt,'test-'+id),classes_json:JSON.stringify(role==='coordinator'?'*':[{school,class:'*'}])});
  }
  teacher('a','teacher','יסודי לדוגמה');
  teacher('b','teacher','יסודי לדוגמה');
  teacher('c','teacher','חטיבה לדוגמה');
  teacher('admin','coordinator','');
  teacher('general','general','');
  return {
    post:values=>context.doPost({postData:{contents:JSON.stringify({token:'fixture',...values})}}),
    get:values=>context.doGet({parameter:{token:'fixture',...values}}),
    seed:r=>insert(context._sheet(),{track:'middle',code:'1234',student_name:'דנה בדיקה',school_id:'יסודי לדוגמה',class_id:'ד1',unlocked_through:1,...r}),
    addNotebook:r=>insert(context._teachersSheet(),r),
    addGallery:r=>insert(context._gallerySheet(),r),
    data:k=>sheets[k]?structuredClone(context._rowsAsObjects(sheets[k])):[],
    revoke:id=>{const s=context._authSheet();s.rows.find(r=>r[0]===id)[s.rows[0].indexOf('active')]=0;}
  };
}
module.exports=fixture;
if (require.main===module) {
  let db=fixture();
  require('node:readline').createInterface({input:process.stdin}).on('line',line=>{
    const q=JSON.parse(line);
    if (q.reset) db=fixture();
    if (q.seed) db.seed(q.seed);
    if (q.gallery) db.addGallery(q.gallery);
    if (q.revoke) db.revoke(q.revoke);
    const result=q.post?db.post(q.post):q.get?db.get(q.get):q.table?db.data(q.table):{ok:true};
    console.log(JSON.stringify(result));
  });
}
