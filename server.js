'use strict';
const http=require('node:http'), fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto');
const QR=require('qrcode');
const {review}=require('./moderation');
const {sendAlbum}=require('./album');
const storageLimit=5_000_000_000,eventStorageLimit=1_000_000_000;
const password=process.env.ADMIN_PASSWORD||'';
if(password.length<12){console.error('Configure ADMIN_PASSWORD (12+ characters) in Render.');process.exit(1)}
const port=Number(process.env.PORT||3000), dataDir=path.resolve(process.env.DATA_DIR||'data'), mediaDir=path.join(dataDir,'media');
fs.mkdirSync(mediaDir,{recursive:true});
const statePath=path.join(dataDir,'state.json');
const state=fs.existsSync(statePath)?JSON.parse(fs.readFileSync(statePath,'utf8')):{events:[],posts:[]};
const html=fs.readFileSync(path.join(__dirname,'app.html'));
const sessions=new Map(), operatorSessions=new Map(), limits=new Map();
state.operators ||= [];
function operator(req){const v=operatorSessions.get(token(req));return v&&v.expires>Date.now()&&state.operators.some(x=>x.event===v.event&&x.version===v.version)?v:null}
function canOperate(req,e){return admin(req)||operator(req)?.event===e}
function mustOperate(req,e){if(!canOperate(req,e))fail(403,'Acceso al evento cerrado o no autorizado.')}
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
setInterval(()=>{const n=Date.now();for(const [k,v] of limits)if(v.end<n)limits.delete(k);for(const [k,v] of sessions)if(v<n)sessions.delete(k);for(const [k,v] of operatorSessions)if(v.expires<n)operatorSessions.delete(k)},60000).unref();
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))fail(415,'Formato no válido');let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>41000000)fail(413,'Archivo demasiado grande');chunks.push(c)}try{const b=JSON.parse(Buffer.concat(chunks).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b}catch{fail(400,'Datos inválidos')}}
function event(e){const v=state.events.find(x=>x.id===e);if(!v)fail(404,'Evento inexistente');return v}
function field(v,max,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'Completá los campos correctamente');return v.trim()}
function photoData(v){if(typeof v!=='string'||v.length>8000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))fail(400,'Imagen inválida');const b=Buffer.from(v,'base64');if(b.length>6000000||b.length<12)fail(400,'Imagen inválida');let ext;if(b[0]===255&&b[1]===216&&b[2]===255)ext='jpg';else if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')ext='webp';else fail(400,'Usá JPG, PNG o WebP');return {b,ext}}
const themeOf=v=>{if(v===undefined)return 'violet';if(!['violet','rose','gold','ocean'].includes(v))fail(400,'Elegí un tema válido');return v};
const photosOf=item=>item.photos||(item.photo?[item.photo]:[]);
function removeMedia(name){fs.rmSync(path.join(mediaDir,name),{force:true})}
function storageUsed(){return fs.readdirSync(mediaDir).reduce((n,f)=>n+fs.statSync(path.join(mediaDir,f)).size,0)}
function checkStorage(extra,eventId){
 if(storageUsed()+extra>storageLimit)fail(409,'Almacenamiento lleno. Descargá y verificá los álbumes antes de liberar espacio.');
 if(eventId){const names=state.posts.filter(x=>x.event===eventId).flatMap(photosOf);const background=event(eventId).background;if(background)names.push(background);const used=names.reduce((n,f)=>{const file=path.join(mediaDir,f);return n+(fs.existsSync(file)?fs.statSync(file).size:0)},0);if(used+extra>eventStorageLimit)fail(409,'Este evento alcanzó 1 GB. Descargá y verificá su álbum antes de liberar espacio.')}
}
const server=http.createServer(async(req,res)=>{try{
 const u=new URL(req.url,'http://localhost'), p=u.pathname, get=req.method==='GET', post=req.method==='POST';
 if(post&&req.headers.origin&&req.headers.origin!==base(req))fail(403,'Origen no permitido');
 if(get&&['/','/admin','/guest','/screen','/operator'].includes(p))return send(res,200,html,'text/html; charset=utf-8');
 if(get&&p==='/health')return send(res,200,{ok:true});
 if(get&&p==='/api/session')return send(res,200,{admin:admin(req),operator:operator(req)?.event||null,base:base(req)});
 if(post&&p==='/api/login'){rate(req,'login',8,900000);const b=await body(req);if(!equal(b.password,password))fail(401,'Clave incorrecta');const t=id();sessions.set(t,Date.now()+43200000);cookie(res,t,43200);return send(res,200,{ok:true})}
 if(post&&p==='/api/logout'){sessions.delete(token(req));operatorSessions.delete(token(req));cookie(res,'',0);return send(res,200,{ok:true})}
 if(post&&p==='/api/operator-login'){rate(req,'operator-login',8,900000);const b=await body(req),username=field(b.username,80,true);const entry=state.operators.find(x=>x.username===username);if(!entry||!equal(crypto.scryptSync(String(b.password),entry.salt,32).toString('hex'),entry.hash))fail(401,'Usuario o clave incorrectos');const t=id();operatorSessions.set(t,{event:entry.event,version:entry.version,expires:Date.now()+43200000});cookie(res,t,43200);return send(res,200,{event:entry.event})}
 if(post&&p==='/api/operator-access'){mustAdmin(req);const b=await body(req),e=event(b.event);state.operators=state.operators.filter(x=>x.event!==e.id);if(b.revoke===true){save();return send(res,200,{ok:true})}const username='salon-'+id().slice(0,12),pass=id().slice(0,16),salt=id();state.operators.push({event:e.id,username,salt,hash:crypto.scryptSync(pass,salt,32).toString('hex'),version:id()});save();return send(res,201,{username,password:pass,url:base(req)+'/operator'})}
 if(get&&p==='/api/operator-access'){mustAdmin(req);const e=event(u.searchParams.get('e'));return send(res,200,{enabled:state.operators.some(x=>x.event===e.id)})}
 if(get&&p==='/api/whatsapp-qr'){rate(req,'whatsapp-qr',60,60000);return send(res,200,await QR.toBuffer('https://wa.me/5491122379069',{width:500,margin:3,errorCorrectionLevel:'M'}),'image/png')}
 if(get&&p==='/api/events'){mustAdmin(req);return send(res,200,state.events.map(e=>({...e,pendingCount:state.posts.filter(p=>p.event===e.id&&p.state==='pending').length})))}
 if(post&&p==='/api/create'){mustAdmin(req);const b=await body(req);const e={id:id(),name:field(b.name,100,true),theme:themeOf(b.theme),background:null,acceptUploads:true,createdAt:new Date().toISOString()};const file=b.photo==null?null:photoData(b.photo);if(file){checkStorage(file.b.length);e.background=id()+'.'+file.ext;fs.writeFileSync(path.join(mediaDir,e.background),file.b)}try{state.events.push(e);save()}catch(err){state.events=state.events.filter(x=>x!==e);if(e.background)removeMedia(e.background);throw err}return send(res,201,e)}
 if(get&&p==='/api/event')return send(res,200,event(u.searchParams.get('e')));
 if(get&&p==='/api/qr'){rate(req,'qr',60,60000);let target;try{target=new URL(u.searchParams.get('url')||'')}catch{fail(400,'Enlace inválido')}if(!['https:','http:'].includes(target.protocol)||target.href.length>500||target.pathname!=='/guest'||(!admin(req)&&target.origin!==new URL(base(req)).origin))fail(400,'Enlace inválido');event(target.searchParams.get('e'));return send(res,200,await QR.toBuffer(target.href,{width:500,margin:3,errorCorrectionLevel:'M'}),'image/png')}
 if(get&&p==='/api/posts'){const e=event(u.searchParams.get('e'));const all=u.searchParams.get('all')==='1';if(all)mustOperate(req,e.id);return send(res,200,state.posts.filter(x=>x.event===e.id&&(all||x.state==='approved')).map(x=>all?x:{id:x.id,event:x.event,name:x.name,message:x.message,photos:photosOf(x),state:x.state,createdAt:x.createdAt}))}
 if(post&&p==='/api/post'){rate(req,'post',12,60000);const b=await body(req);const selectedEvent=event(b.event);if(selectedEvent.acceptUploads===false)fail(409,'Este evento cerró la recepción de fotos.');if(b.consent!==true)fail(400,'Confirmá el consentimiento');const name=field(b.name,60,true),message=field(b.message,350);
 const input=b.photos===undefined?(b.photo?[b.photo]:[]):b.photos;if(!Array.isArray(input)||input.length>5)fail(400,'Podés enviar hasta 5 fotos por grupo');if(!input.length&&!message)fail(400,'Enviá fotos o un mensaje');if(state.posts.filter(x=>x.event===b.event).length+Math.max(1,input.length)>5000)fail(409,'Este evento alcanzó el límite de publicaciones');const files=input.map(photoData);checkStorage(files.reduce((n,f)=>n+f.b.length,0),b.event);const photos=files.map(f=>id()+'.'+f.ext);
 const groupId=id(),createdAt=new Date().toISOString();
 // Persistir primero como pendientes: una interrupción no publica fotos sin analizar.
 const items=(photos.length?photos:[null]).map(photo=>({id:id(),groupId,event:b.event,name,message,photos:photo?[photo]:[],state:'pending',reviewReason:'Análisis pendiente',createdAt}));
 try{files.forEach((f,i)=>fs.writeFileSync(path.join(mediaDir,photos[i]),f.b));state.posts.push(...items);save()}catch(err){state.posts=state.posts.filter(x=>!items.includes(x));photos.forEach(removeMedia);throw err}
 // Revisar cada foto por separado; una foto retenida no frena las demás.
 for(const item of items){
  const inputs=[{type:'text',text:name+(message?'\n'+message:'')}];
  if(item.photos.length){const f=files[photos.indexOf(item.photos[0])];inputs.push({type:'image_url',image_url:{url:'data:image/'+(f.ext==='jpg'?'jpeg':f.ext)+';base64,'+f.b.toString('base64')}})}
  const result=await review(inputs);
  // Un administrador puede haber revisado/reiniciado el evento mientras esperaba la API.
  if(state.posts.includes(item)&&item.reviewReason==='Análisis pendiente'){item.state=result.state;item.reviewReason=result.reason;save()}
 }
 const current=items.filter(x=>state.posts.includes(x));
 return send(res,201,{ok:true,count:photos.length,approved:current.filter(x=>x.state==='approved').length,pending:current.filter(x=>x.state==='pending').length})}
 if(get&&p==='/api/system'){mustAdmin(req);return send(res,200,{automaticModeration:!!process.env.OPENAI_API_KEY,persistentStorage:process.env.STORAGE_PERSISTENT==='true'&&fs.statSync(dataDir).dev!==fs.statSync(__dirname).dev,storageUsed:storageUsed(),storageLimit,eventStorageLimit,events:state.events.length,pending:state.posts.filter(x=>x.state==='pending').length})}
 if(post&&p==='/api/event-status'){mustAdmin(req);const b=await body(req),e=event(b.event);if(typeof b.acceptUploads!=='boolean')fail(400,'Estado inválido');e.acceptUploads=b.acceptUploads;save();return send(res,200,e)}

 if(post&&p==='/api/background'){mustAdmin(req);const b=await body(req),e=event(b.event),name=field(b.name,100,true),theme=themeOf(b.theme===undefined?e.theme:b.theme);const file=b.photo==null?null:photoData(b.photo);if(file)checkStorage(file.b.length,e.id);const previous=e.background,background=b.photo===undefined?previous:file?id()+'.'+file.ext:null;if(file)fs.writeFileSync(path.join(mediaDir,background),file.b);e.background=background;e.name=name;e.theme=theme;save();if(previous&&previous!==background)removeMedia(previous);return send(res,200,e)}
 if(post&&p==='/api/reset'){mustAdmin(req);const b=await body(req),e=event(b.event);if(b.confirm!==e.name)fail(400,'Escribí el nombre del evento para confirmar');const removed=state.posts.filter(x=>x.event===e.id);state.posts=state.posts.filter(x=>x.event!==e.id);save();removed.flatMap(photosOf).forEach(removeMedia);return send(res,200,{ok:true,removed:removed.length})}
 if(get&&p==='/api/photo'){mustAdmin(req);const name=u.searchParams.get('name');if(!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(name||''))fail(404,'Foto no disponible');if(!state.posts.some(x=>photosOf(x).includes(name)))fail(404,'Foto no disponible');const full=path.join(mediaDir,name);if(!fs.existsSync(full))fail(404,'Foto no disponible');res.setHeader('Content-Disposition','attachment; filename="foto-'+name+'"');return send(res,200,fs.readFileSync(full),name.endsWith('.jpg')?'image/jpeg':name.endsWith('.png')?'image/png':'image/webp')}
 if(get&&p==='/api/album'){mustAdmin(req);const e=event(u.searchParams.get('e')),items=state.posts.filter(x=>x.event===e.id&&(u.searchParams.get('approved')!=='1'||x.state==='approved'));const entries=[];for(const item of items)for(const [i,photo] of photosOf(item).entries()){const full=path.join(mediaDir,photo);if(fs.existsSync(full))entries.push({name:item.id+'-'+(i+1)+'.'+photo.split('.').pop(),file:full})}entries.push({name:'mensajes.json',data:Buffer.from(JSON.stringify({event:e.name,posts:items},null,2))});res.setHeader('Content-Disposition','attachment; filename="album-'+e.id+'.zip"');res.writeHead(200,{'Content-Type':'application/zip','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});await sendAlbum(res,entries);return}
 if(post&&p==='/api/moderate'){const b=await body(req);const item=state.posts.find(x=>x.id===b.id);if(!item)fail(404,'Publicación inexistente');mustOperate(req,item.event);if(!['approved','rejected'].includes(b.state))fail(400,'Estado inválido');item.state=b.state;item.reviewReason='Revisión manual';save();return send(res,200,{ok:true})}
 if(get&&p.startsWith('/media/')){const f=p.slice(7);if(!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(f))fail(404,'No disponible');const background=state.events.some(x=>x.background===f),item=state.posts.find(x=>photosOf(x).includes(f));if(!background&&(!item||(!canOperate(req,item.event)&&item.state!=='approved')))fail(404,'No disponible');const full=path.join(mediaDir,f);if(!fs.existsSync(full))fail(404,'No disponible');return send(res,200,fs.readFileSync(full),f.endsWith('.jpg')?'image/jpeg':f.endsWith('.png')?'image/png':'image/webp')}
 fail(404,'No encontrado')
 }catch(e){if(!res.headersSent&&!res.destroyed)send(res,e.status||500,{error:e.status?e.message:'Error interno'});if(!e.status)console.error(e.message)}
});
server.requestTimeout=120000;server.listen(port,'0.0.0.0',()=>console.log('MAXX LIVE EVENT listening on '+port));

