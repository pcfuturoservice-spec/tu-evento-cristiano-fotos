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
async function body(req){if(!String(req.headers['content-type']).startsWith('application/json'))fail(415,'Formato no válido');let chunks=[],n=0;for await(const c of req){n+=c.length;if(n>8100000)fail(413,'Archivo demasiado grande');chunks.push(c)}try{const b=JSON.parse(Buffer.concat(chunks).toString());if(!b||typeof b!=='object'||Array.isArray(b))throw Error();return b}catch{fail(400,'Datos inválidos')}}
function event(e){const v=state.events.find(x=>x.id===e);if(!v)fail(404,'Evento inexistente');return v}
function field(v,max,required=false){if(typeof v!=='string'||v.length>max||(required&&!v.trim()))fail(400,'Completá los campos correctamente');return v.trim()}
function photoData(v){if(typeof v!=='string'||v.length>8000000||!/^[A-Za-z0-9+/]+={0,2}$/.test(v))fail(400,'Imagen inválida');const b=Buffer.from(v,'base64');if(b.length>6000000||b.length<12)fail(400,'Imagen inválida');let ext;if(b[0]===255&&b[1]===216&&b[2]===255)ext='jpg';else if(b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))ext='png';else if(b.toString('ascii',0,4)==='RIFF'&&b.toString('ascii',8,12)==='WEBP')ext='webp';else fail(400,'Usá JPG, PNG o WebP');return {b,ext}}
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
 if(get&&p==='/api/event')return send(res,200,event(u.searchParams.get('e')));
 if(get&&p==='/api/qr'){rate(req,'qr',60,60000);let target;try{target=new URL(u.searchParams.get('url')||'')}catch{fail(400,'Enlace inválido')}if(!['https:','http:'].includes(target.protocol)||target.href.length>500||target.pathname!=='/guest'||(!admin(req)&&target.origin!==new URL(base(req)).origin))fail(400,'Enlace inválido');event(target.searchParams.get('e'));return send(res,200,await QR.toBuffer(target.href,{width:500,margin:3,errorCorrectionLevel:'M'}),'image/png')}
 if(get&&p==='/api/posts'){const e=event(u.searchParams.get('e'));const all=u.searchParams.get('all')==='1';if(all)mustAdmin(req);return send(res,200,state.posts.filter(x=>x.event===e.id&&(all||x.state==='approved')))}
 if(post&&p==='/api/post'){rate(req,'post',12,60000);const b=await body(req);event(b.event);if(b.consent!==true)fail(400,'Confirmá el consentimiento');const name=field(b.name,60,true),message=field(b.message,350);if(!b.photo&&!message)fail(400,'Enviá una foto o un mensaje');if(state.posts.length>=500)fail(409,'Límite de prueba alcanzado');let photo=null;
 if(b.photo){const f=photoData(b.photo);let used=0;for(const entry of fs.readdirSync(mediaDir))used+=fs.statSync(path.join(mediaDir,entry)).size;if(used+f.b.length>100000000)fail(409,'Almacenamiento de prueba lleno');photo=id()+'.'+f.ext;fs.writeFileSync(path.join(mediaDir,photo),f.b)}
 const item={id:id(),event:b.event,name,message,photo,state:'pending',createdAt:new Date().toISOString()};state.posts.push(item);save();return send(res,201,{ok:true})}
 if(post&&p==='/api/moderate'){mustAdmin(req);const b=await body(req);const item=state.posts.find(x=>x.id===b.id);if(!item)fail(404,'Publicación inexistente');if(!['approved','rejected'].includes(b.state))fail(400,'Estado inválido');item.state=b.state;save();return send(res,200,{ok:true})}
 if(get&&p.startsWith('/media/')){const f=p.slice(7);if(!/^[a-f0-9]{32}\.(jpg|png|webp)$/.test(f))fail(404,'No disponible');const item=state.posts.find(x=>x.photo===f);if(!item||(!admin(req)&&item.state!=='approved'))fail(404,'No disponible');const full=path.join(mediaDir,f);if(!fs.existsSync(full))fail(404,'No disponible');return send(res,200,fs.readFileSync(full),f.endsWith('.jpg')?'image/jpeg':f.endsWith('.png')?'image/png':'image/webp')}
 fail(404,'No encontrado')
 }catch(e){if(!res.headersSent&&!res.destroyed)send(res,e.status||500,{error:e.status?e.message:'Error interno'});if(!e.status)console.error(e.message)}
});
server.requestTimeout=30000;server.listen(port,'0.0.0.0',()=>console.log('MAXX LIVE EVENT listening on '+port));
