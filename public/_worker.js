const MAX_BODY=2100000;
const cookieName='__Host-mailroom';
const securityHeaders={
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(self), geolocation=()',
 'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self'; frame-src 'self' about:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
};
const respond=(status,value,cookie)=>new Response(JSON.stringify(value),{status,headers:{...securityHeaders,'Cache-Control':'no-store','Content-Type':'application/json; charset=utf-8',...(cookie?{'Set-Cookie':cookie}:{})}});
export default {async fetch(request,env){
 const url=new URL(request.url);
 if(!url.pathname.startsWith('/api/'))return env.ASSETS.fetch(request);
 try{
  const method=request.method;
  if(!['GET','POST','PUT'].includes(method))return respond(405,{error:'Method not allowed.'});
  const origin=request.headers.get('Origin');
  if((origin&&origin!==url.origin)||request.headers.get('Sec-Fetch-Site')==='cross-site')return respond(403,{error:'Request origin not allowed.'});
  const key=env.MAILROOM_PROXY_KEY,backend=env.MAILROOM_BACKEND_URL;
  if(!key||!backend)return respond(503,{error:'The account service is awaiting secure hosting configuration.'});
  const path=url.pathname.slice(5);
  if(!/^[a-z/-]+$/.test(path))return respond(400,{error:'Invalid route.'});
  let body={};
  if(method!=='GET'){
   if(!request.headers.get('Content-Type')?.includes('application/json'))return respond(415,{error:'JSON content required.'});
   if(Number(request.headers.get('Content-Length'))>MAX_BODY)return respond(413,{error:'Request is too large.'});
   const reader=request.body?.getReader();let total=0;const chunks=[];
   if(reader){for(;;){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>MAX_BODY){await reader.cancel();return respond(413,{error:'Request is too large.'});}chunks.push(value);}}
   const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   try{body=total?JSON.parse(new TextDecoder().decode(bytes)):{};}catch{return respond(400,{error:'Invalid JSON.'});}
  }
  const session=(request.headers.get('Cookie')||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(cookieName+'='))?.slice(cookieName.length+1)||'';
  const ip=request.headers.get('CF-Connecting-IP')||'unknown';
  const callBackend=(p,m,b)=>fetch(backend,{method:'POST',headers:{'Content-Type':'application/json','x-mailroom-proxy':key},body:JSON.stringify({path:p,method:m,body:b,session,ip}),redirect:'manual'});
  if(['ai/command','ai/voice','ai/image'].includes(path)){
   if(method!=='POST')return respond(405,{error:'Method not allowed.'});
   if(!session)return respond(401,{error:'Please sign in to continue.'});
   if(!env.AI_ENGINE)return respond(503,{error:'Hamthel AI is awaiting hosting configuration.'});
   const kind=path.split('/')[1];
   if(kind==='command'&&(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>4000||typeof body.context!=='string'||body.context.length>24000))return respond(400,{error:'Enter a command under 4,000 characters.'});
   if(kind==='voice'&&(typeof body.audio!=='string'||body.audio.length>1600000||body.audio.length<30))return respond(400,{error:'Choose a short recording under 1.2 MB.'});
   if(kind==='image'&&(typeof body.prompt!=='string'||!body.prompt.trim()||body.prompt.length>1000))return respond(400,{error:'Enter an image description.'});
   const permit=await callBackend('ai/authorize','POST',{kind});const allowance=await permit.json();
   if(!permit.ok||allowance.allowed!==true)return respond(permit.status>=400?permit.status:403,{error:allowance.error||'AI access is not available.'});
   const result=await env.AI_ENGINE.fetch('https://mailroom-ai.internal/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,...(kind==='voice'?{audio:body.audio}:kind==='image'?{prompt:body.prompt}:{prompt:body.prompt,context:body.context})})});
   const answer=await result.json();
   if(!result.ok)return respond(result.status,{error:answer.error||'AI could not complete this request.'});
   if(kind==='image'){
    const saved=await callBackend('media/upload','POST',{data:answer.data,mime:answer.mime});
    const media=await saved.json();return respond(saved.status,saved.ok?{url:media.url}:{error:media.error||'Could not save the generated image.'});
   }
   return respond(200,answer);
  }
  if(path==='ai/authorize')return respond(404,{error:'Not found.'});
  const upstream=await callBackend(path,method,body);
  if(upstream.status>=300&&upstream.status<400)return respond(502,{error:'The account service is temporarily unavailable. Please retry.'});
  const data=await upstream.json();
  let cookie;
  if(data.__session&&typeof data.__session==='string'&&/^[a-f0-9]+$/i.test(data.__session))cookie=cookieName+'='+data.__session+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800';
  if(data.__clear)cookie=cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
  delete data.__session;delete data.__clear;
  return respond(upstream.status,data,cookie);
 }catch{return respond(502,{error:'The account service is temporarily unavailable. Please retry.'});}
}};
