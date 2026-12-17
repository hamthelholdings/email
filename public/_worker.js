const MAX_BODY=2100000;
const cookieName='__Host-mailroom';
const securityHeaders={
 'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(), microphone=(), geolocation=()',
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
  const upstream=await fetch(backend,{method:'POST',headers:{'Content-Type':'application/json','x-mailroom-proxy':key},body:JSON.stringify({path,method,body,session,ip}),redirect:'manual'});
  if(upstream.status>=300&&upstream.status<400)return respond(502,{error:'The account service is temporarily unavailable. Please retry.'});
  const data=await upstream.json();
  let cookie;
  if(data.__session&&typeof data.__session==='string'&&/^[a-f0-9]+$/i.test(data.__session))cookie=cookieName+'='+data.__session+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=604800';
  if(data.__clear)cookie=cookieName+'=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0';
  delete data.__session;delete data.__clear;
  return respond(upstream.status,data,cookie);
 }catch{return respond(502,{error:'The account service is temporarily unavailable. Please retry.'});}
}};
