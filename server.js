'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const QR=require('qrcode');
const password=process.env.ADMIN_PASSWORD||'';
if(password.length<12){console.error('Configure ADMIN_PASSWORD (12+ characters) in Render.');process.exit(1)}
const port=Number(process.env.PORT||3000), dataDir=path.resolve(process.env.DATA_DIR||'data'), mediaDir=path.join(dataDir,'media');
fs.mkdirSync(mediaDir,{recursive:true});
const statePath=path.join(dataDir,'state.json');
const state=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,'utf8')):{events:[],posts:[]};
const html=fs.readFileSync(path.join(__dirname,'app.html'));
const sessions=new Map(), limits=new Map();
const secure=!!process.env.RENDER_EXTERNAL_URL||process.env.NODE_ENV==='production';
const id=()=>crypto.randomBytes(16).toString('hex');
const save=()=>{fs.writeFileSync(statePath+'.tmp',JSON.stringify(state));fs.renameSync(statePath+'.tmp',statePath)};
function fail(status,message){throw Object.assign(Error(message),{status})}
function send(res,status,data,type='application/json; charset=utf-8'){res.writeHead(status,{'Content-Type':type,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':"default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"});res.end(type.startsWith('application/json')?JSON.stringify(data):data)}
function base(req){return process.env.RENDER_EXTERNAL_URL||'http://'+(req.headers.host||'localhost:'+port)}
function token(req){return (req.headers.cookie||'').match(/(?:^|;\s*)session=([a-f0-9]{32})(?:;|$)/)?.[1]}
function admin(req){const t=token(req);return !!t&&Number(sessions.get(t))>Date.now()}
function mustAdmin(req){if(!admin(req))fail(401,'Ingresá como administrador.')}
function cookie(res,t,age){res.setHeader('Set-Cookie','session='+t+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+age+(secure?'; Secure':''))}
function equal(a,b){return crypto.timingSafeEqual(crypto.createHash('sha256').update(String(a)).digest(),crypto.createHash('sha256').update(String(b)).digest())}
function rate(req,key,max,ms){const ip=(req.headers['x-forwarded-for']||req.socket.remoteAddress||'').split(',').pop().trim();const k=key+':'+ip;const now=Date.now();let v=limits.get(k);if(!v||v.end<=now)v={n:0,end:now+ms};v.n++;limits.set(k,v);if(v.n>max)fail(429,'Demasiados intentos. Probá más tarde.')}
setInterval(()=>{const n=Date.now();for(const [k,v] of limits)if(v.end<n)limits.delete(k);for(const [k,v] of sessions)if(v<n)sessions.delete(k)},60000).unref();
async function body(req,max=8100000){if(!String(req.headers['content-type']).startsWith('application/json'))fail(415,'Formato no válido');let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>max)fail(413,'Archivo demasiado grande');chunks.push(c)}try{const b=JSON.parse(Buffer.concat(chunks).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b}catch{fail(400,'Datos inválidos')}}
function event(e){const v=state.events.find(x=>x.id===e);if(!v)fail(404,'Evento inexistente');return v}
function field(v,max,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'Completá los campos correctamente');return v.trim()}
function photoData(v){if(typeof v!=='string'||v.length>8000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))fail(400,'Imagen inválida');const b=Buffer.from(v,'base64');if(b.length>6000000||b.length<12)fail(400,'Imagen inválida');let ext;if(b[0]===255&&b[1]===216&&b[2]===255)ext='jpg';else if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')ext='webp';else fail(400,'Usá JPG, PNG o WebP');return {b,ext}}
// ZIP without additional dependencies; original image bytes are preserved.
const crcTable=Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=(n&1)?(0xedb88320^(n>>>1)):(n>>>1);return n>>>0});
function crc32(buf){let c=0xffffffff;for(const byte of buf)c=crcTable[(c^byte)&255]^(c>>>8);return (c^0xffffffff)>>>0}
function zipEntries(entries){
 const chunks=[],central=[];let offset=0,centralSize=0;
 for(const [name,data] of entries){
  const n=Buffer.from(name,'utf8'),crc=crc32(data),h=Buffer.alloc(30),c=Buffer.alloc(46);
  h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(0x800,6);h.writeUInt16LE(33,12);
  h.writeUInt32LE(crc,14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(n.length,26);
  c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(0x800,8);c.writeUInt16LE(33,14);
  c.writeUInt32LE(crc,16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(n.length,28);c.writeUInt32LE(offset,42);
  chunks.push(h,n,data);central.push(c,n);offset+=h.length+n.length+data.length;centralSize+=c.length+n.length;
 }
 const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(entries.length,8);end.writeUInt16LE(entries.length,10);end.writeUInt32LE(centralSize,12);end.writeUInt32LE(offset,16);
 return {chunks:[...chunks,...central,end],size:offset+centralSize+22};
}
function safeMedia(f){return typeof f==='string'&&/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(f)}
function photosOf(p){return Array.isArray(p.photos)?p.photos:(p.photo?[p.photo]:[])}
function mediaBytes(){let used=0;for(const entry of fs.readdirSync(mediaDir))used+=fs.statSync(path.join(mediaDir,entry)).size;return used}
function checkSpace(n){if(mediaBytes()+n>100000000)fail(409,'Almacenamiento de prueba lleno')}
function removeMedia(f){if(!safeMedia(f))fail(500,'Archivo de imagen inválido');try{fs.unlinkSync(path.join(mediaDir,f))}catch(err){if(err.code!=='ENOENT')throw err}}
function mediaType(f){return f.endsWith('.jpg')?'image/jpeg':f.endsWith('.png')?'image/png':'image/webp'}
function writeMedia(files){const names=[];try{for(const f of files){const name=id()+'.'+f.ext;names.push(name);fs.writeFileSync(path.join(mediaDir,name),f.b,{flag:'wx'})}return names}catch(err){for(const name of names)removeMedia(name);throw err}}
let batchesInFlight=0;
function album(res,ev){
 const items=state.posts.filter(p=>p.event===ev.id),entries=[],manifest=[];
 for(const [i,p] of items.entries()){
  const files=[];
  for(const [j,f] of photosOf(p).entries()){if(!safeMedia(f))fail(500,'Archivo de foto inválido');const full=path.join(mediaDir,f);if(!fs.existsSync(full))fail(409,'Faltan fotos en el servidor. No se generó un álbum incompleto.');const file='fotos/'+String(i+1).padStart(3,'0')+'-'+(j+1)+'.'+f.split('.').pop();entries.push([file,fs.readFileSync(full)]);files.push(file)}
  manifest.push({nombre:p.name,dedicatoria:p.message,estado:p.state,fecha:p.createdAt,archivos:files});
 }
 if(ev.cover){if(!safeMedia(ev.cover))fail(500,'Portada inválida');const full=path.join(mediaDir,ev.cover);if(!fs.existsSync(full))fail(409,'Falta la portada en el servidor');entries.push(['portada.'+ev.cover.split('.').pop(),fs.readFileSync(full)])}
 entries.push(['dedicatorias.json',Buffer.from(JSON.stringify({evento:ev.name,publicaciones:manifest},null,2),'utf8')]);
 const archive=zipEntries(entries),slug=ev.name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'-').slice(0,70)||'evento';
 res.writeHead(200,{'Content-Type':'application/zip','Content-Length':archive.size,'Content-Disposition':'attachment; filename="album-'+slug+'.zip"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
 // Respect socket backpressure instead of allocating a second complete archive.
 const stream=require('node:stream').Readable.from(archive.chunks);stream.on('error',()=>res.destroy());res.on('close',()=>stream.destroy());stream.pipe(res);
}
function eraseEvent(ev){
 const items=state.posts.filter(p=>p.event===ev.id);
 for(const p of items)for(const f of photosOf(p))removeMedia(f);
 if(ev.cover)removeMedia(ev.cover);
 state.posts=state.posts.filter(p=>p.event!==ev.id);state.events=state.events.filter(x=>x.id!==ev.id);save();
 return {ok:true,deleted:items.length};
}
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost'), p=u.pathname, get=req.method==='GET', post=req.method==='POST';
 if(post&&req.headers.origin&&req.headers.origin!==base(req))fail(403,'Origen no permitido');
 if(get&&['/','/admin','/guest','/screen'].includes(p))return send(res,200,html,'text/html; charset=utf-8');
 if(get&&p==='/health')return send(res,200,{ok:true});
 if(get&&p==='/api/session')return send(res,200,{admin:admin(req),base:base(req)});
 if(post&&p==='/api/login'){rate(req,'login',8,900000);const b=await body(req);if(!equal(b.password,password))fail(401,'Clave incorrecta');const t=id();sessions.set(t,Date.now()+43200000);cookie(res,t,43200);return send(res,200,{ok:true})}
 if(post&&p==='/api/logout'){sessions.delete(token(req));cookie(res,'',0);return send(res,200,{ok:true})}
 if(get&&p==='/api/events'){mustAdmin(req);return send(res,200,state.events)}
 if(post&&p==='/api/create'){mustAdmin(req);const b=await body(req);if(state.events.length>=100)fail(409,'Límite de eventos de prueba');const e={id:id(),name:field(b.name,100,true)};state.events.push(e);save();return send(res,201,e)}
 if(post&&p==='/api/design'){
  mustAdmin(req);const b=await body(req);const ev=event(b.event),name=field(b.name,100,true);
  if(b.cover!==undefined&&b.cover!==null&&typeof b.cover!=='string')fail(400,'Portada inválida');
  const oldCover=ev.cover,oldName=ev.name;let nextCover=oldCover||null,created=null;
  if(b.cover===null)nextCover=null;
  else if(typeof b.cover==='string'){const f=photoData(b.cover);checkSpace(f.b.length);created=writeMedia([f])[0];nextCover=created}
  ev.name=name;ev.cover=nextCover;
  try{save()}catch(err){ev.name=oldName;ev.cover=oldCover;if(created)removeMedia(created);throw err}
  if(oldCover&&oldCover!==nextCover)removeMedia(oldCover);
  return send(res,200,ev)
 }
 if(get&&p==='/api/cover'){
  const ev=event(u.searchParams.get('e'));if(!ev.cover||!safeMedia(ev.cover))fail(404,'Sin portada');
  const full=path.join(mediaDir,ev.cover);if(!fs.existsSync(full))fail(404,'Sin portada');return send(res,200,fs.readFileSync(full),mediaType(ev.cover))
 }
 if(get&&p==='/api/album'){mustAdmin(req);return album(res,event(u.searchParams.get('e')))}
 if(post&&p==='/api/delete-event'){mustAdmin(req);const b=await body(req);const ev=event(b.event);if(b.confirm!==ev.name)fail(400,'El nombre de confirmación no coincide');return send(res,200,eraseEvent(ev))}
 if(get&&p==='/api/event')return send(res,200,event(u.searchParams.get('e')));
 if(get&&p==='/api/qr'){rate(req,'qr',60,60000);let target;try{target=new URL(u.searchParams.get('url')||'')}catch{fail(400,'Enlace inválido')}if(!['https:','http:'].includes(target.protocol)||target.href.length>500||target.pathname!=='/guest'||(!admin(req)&&target.origin!==new URL(base(req)).origin))fail(400,'Enlace inválido');event(target.searchParams.get('e'));return send(res,200,await QR.toBuffer(target.href,{width:500,margin:3,errorCorrectionLevel:'M'}),'image/png')}
 if(get&&p==='/api/posts'){const e=event(u.searchParams.get('e'));const all=u.searchParams.get('all')==='1';if(all)mustAdmin(req);return send(res,200,state.posts.filter(x=>x.event===e.id&&(all||x.state==='approved')))}
 if(post&&p==='/api/post'){
  rate(req,'post',12,60000);if(batchesInFlight>=2)fail(503,'Hay varios invitados enviando fotos. Probá nuevamente en unos segundos.');batchesInFlight++;
  try{
   const b=await body(req,28000000);event(b.event);if(b.consent!==true)fail(400,'Confirmá el consentimiento');
   const name=field(b.name,60,true),message=field(b.message,350);
   const raw=b.photos!==undefined?b.photos:(b.photo?[b.photo]:[]);
   if(!Array.isArray(raw)||raw.length>5)fail(400,'Podés enviar hasta cinco fotos por grupo');
   if(!raw.length&&!message)fail(400,'Enviá una foto o un mensaje');
   if(state.posts.reduce((n,p)=>n+Math.max(1,photosOf(p).length),0)+Math.max(1,raw.length)>500)fail(409,'Límite de prueba alcanzado');
   const files=raw.map(photoData),total=files.reduce((n,f)=>n+f.b.length,0);if(total>20000000)fail(413,'El grupo supera 20 MB. Elegí fotos más livianas.');
   checkSpace(total);const names=writeMedia(files);
   const item={id:id(),event:b.event,name,message,photos:names,state:'pending',createdAt:new Date().toISOString()};state.posts.push(item);
   try{save()}catch(err){state.posts.pop();for(const f of names)removeMedia(f);throw err}
   return send(res,201,{ok:true,count:names.length})
  }finally{batchesInFlight--}
 }
 if(post&&p==='/api/moderate'){mustAdmin(req);const b=await body(req);const item=state.posts.find(x=>x.id===b.id);if(!item)fail(404,'Publicación inexistente');if(!['approved','rejected'].includes(b.state))fail(400,'Estado inválido');item.state=b.state;save();return send(res,200,{ok:true})}
 if(get&&p.startsWith('/media/')){const f=p.slice(7);if(!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(f))fail(404,'No disponible');const item=state.posts.find(x=>photosOf(x).includes(f));if(!item||(!admin(req)&&item.state!=='approved'))fail(404,'No disponible');const full=path.join(mediaDir,f);if(!fs.existsSync(full))fail(404,'No disponible');return send(res,200,fs.readFileSync(full),f.endsWith('.jpg')?'image/jpeg':f.endsWith('.png')?'image/png':'image/webp')}
 fail(404,'No encontrado')
 }catch(e){if(!res.headersSent&&!res.destroyed)send(res,e.status||500,{error:e.status?e.message:'Error interno'});if(!e.status)console.error(e.message)}
});
server.requestTimeout=120000;server.listen(port,'0.0.0.0',()=>console.log('MAXX LIVE EVENT listening on '+port));
