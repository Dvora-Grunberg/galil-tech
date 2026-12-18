// Local-only account sandbox. No production config or roster is served.
// Start from the repo root with node tests/serve-accounts.cjs
'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path');
const fixture=require('./accounts-fixture.cjs');
const host='127.0.0.1:4173', origin='http://'+host;
const root=fs.realpathSync(path.join(__dirname,'..'));
const db=fixture();
db.seed({track:'elementary'});
db.seed({track:'elementary',code:'4321',student_name:'אור תרגול',class_id:'ד2'});
if (process.env.TEST_LESSONS === '1') {
  db.seed({track:'elementary',code:'6611',student_name:'ניצן תרגול',unlocked_through:17});
  db.seed({track:'middle',school_id:'חטיבה לדוגמה',class_id:'ז1',code:'6622',student_name:'שחר תרגול',unlocked_through:17});
}
const config="window.SHEETS_CONFIG={enabled:true,accountsV2:true,url:location.origin+'/__demo',token:'fixture'};";
const roster=`window.GC_ROSTER={
    schools:[
      {name:'יסודי לדוגמה',track:'elementary',classes:[{name:'ד1',id:'ד1'},{name:'ד2',id:'ד2'}]},
      {name:'חטיבה לדוגמה',track:'middle',classes:[{name:'ז1',id:'ז1'}]}
    ],
    schoolByName(name){return this.schools.find(s=>s.name===name)},
    classesFor(t){
      return {role:t.role,label:t.name,classes:this.schools.flatMap(s=>
        s.classes.filter(c=>t.classes==='*'||t.classes.some(x=>x.school===s.name&&(x.class==='*'||x.class===c.id)))
          .map(c=>({schoolName:s.name,track:s.track,className:c.name,classId:c.id})))};
    }
  };`;

const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css'};
http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Content-Security-Policy',"connect-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'");
  const send=(code,data,type='text/plain')=>{
    res.writeHead(code,{'Content-Type':type+'; charset=utf-8'});
    res.end(data);
  };
  try {
    if (req.headers.host!==host || (req.headers.origin && req.headers.origin!==origin)) return send(403,'Local only');
    const url=new URL(req.url,origin);
    if (url.origin!==origin) return send(403,'Local only');
    const file=decodeURIComponent(url.pathname).slice(1)||'index.html';
    if (file==='__demo' && ['GET','POST'].includes(req.method)) {
      let output;
      if (req.method==='POST') {
        if(req.headers.origin!==origin) return send(403,'Local only');
        let value='';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          value+=chunk;
          if (value.length>160000) return send(413,'Too large');
        }
        output=db.post(JSON.parse(value));
      } else output=db.get(Object.fromEntries(url.searchParams));
      return send(200,JSON.stringify(output),'application/json');
    }
    if(req.method!=='GET') return send(405,'GET only');
    if(file==='data/sheets-config.js') return send(200,config,mime['.js']);
    if(file==='data/roster.js') return send(200,roster,mime['.js']);
    const allowed=/^(?:(?:(?:elementary|elementary-bilingual)\/)?(?:lessons|teachers|simulators)\/)?[\w-]+\.html$|^assets\/[\w.-]+\.(js|css)$/;
    if(!allowed.test(file)) return send(404,'Not found');
    const full=path.join(root,file);
    if(!fs.existsSync(full)||fs.realpathSync(full)!==full) return send(404,'Not found');
    send(200,fs.readFileSync(full),mime[path.extname(file)]);
  } catch {send(400,'Invalid request');}
}).listen(4173,'127.0.0.1',()=>{
  console.log('Fictional accounts only. Data expires on restart.\n'+origin+'/');
});
