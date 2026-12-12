'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {spawn}=require('node:child_process'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),net=require('node:net');
test('two simultaneous events: QR, independent photos, closure, reset and restart',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'maxlive-'));
 const port=await new Promise(resolve=>{const s=net.createServer();s.listen(0,'127.0.0.1',()=>{const p=s.address().port;s.close(()=>resolve(p))})});
 const base='http://127.0.0.1:'+port;let child,cookie='';
 function start(){return new Promise((resolve,reject)=>{child=spawn(process.execPath,['--require',path.join(__dirname,'fake-moderation.cjs'),'server.js'],{cwd:path.join(__dirname,'..'),env:{...process.env,PORT:String(port),DATA_DIR:dir,ADMIN_PASSWORD:'local-testing-password',OPENAI_API_KEY:'local-test-only',RENDER_EXTERNAL_URL:'',NODE_ENV:'test'}});child.stdout.on('data',()=>resolve());child.once('error',reject);child.once('exit',c=>{if(c)reject(Error('server exited '+c))})})}
 async function stop(){if(child&&child.exitCode===null)await new Promise(resolve=>{child.once('exit',resolve);child.kill()})}
 t.after(async()=>{await stop();fs.rmSync(dir,{recursive:true,force:true})});
 const api=async(route,data,admin=true)=>{const r=await fetch(base+route,{headers:{'Content-Type':'application/json',...(admin?{Cookie:cookie}:{})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});return {status:r.status,json:await r.json(),headers:r.headers}};
 const login=async()=>{const r=await api('/api/login',{password:'local-testing-password'});assert.equal(r.status,200);cookie=r.headers.get('set-cookie').split(';')[0]};
 await start();await login();
 const png=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString('base64');
 const a=(await api('/api/create',{name:'Mis 15',theme:'rose',photo:png})).json;
 const b=(await api('/api/create',{name:'Egresados',theme:'ocean'})).json;
 assert.notEqual(a.id,b.id);assert.equal((await api('/api/events',undefined,false)).status,401);
 let r=await api('/api/post',{event:a.id,name:'Invitado',message:'Fotos de la previa',photos:[png,png],consent:true},false);assert.equal(r.json.approved,2);assert.equal(r.json.pending,0);
 assert.equal((await api('/api/posts?e='+a.id,undefined,false)).json.length,2);assert.equal((await api('/api/posts?e='+b.id,undefined,false)).json.length,0);
 const qr=await fetch(base+'/api/qr?url='+encodeURIComponent(base+'/guest?e='+a.id));assert.equal(qr.status,200);assert.equal(qr.headers.get('content-type'),'image/png');
 const album=await fetch(base+'/api/album?e='+a.id,{headers:{Cookie:cookie}});assert.equal(album.status,200);assert.equal(Buffer.from(await album.arrayBuffer()).readUInt32LE(0),0x04034b50);
 await api('/api/event-status',{event:a.id,acceptUploads:false});assert.equal((await api('/api/post',{event:a.id,name:'Invitado',message:'cerrado',consent:true},false)).status,409);
 assert.equal((await api('/api/post',{event:b.id,name:'Otro',message:'Otra previa',consent:true},false)).status,201);
 await stop();await start();await login();assert.equal((await api('/api/event?e='+a.id)).json.background,a.background);assert.equal((await api('/api/event?e='+a.id)).json.acceptUploads,false);assert.equal((await api('/api/posts?e='+a.id)).json.length,2);
 assert.equal((await api('/api/reset',{event:a.id,confirm:a.name})).status,200);assert.equal((await api('/api/posts?e='+b.id)).json.length,1);assert.equal((await api('/api/event?e='+a.id)).json.background,a.background);
});
