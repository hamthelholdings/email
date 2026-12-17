import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../public/_worker.js';
const env={MAILROOM_PROXY_KEY:'test-bridge',MAILROOM_BACKEND_URL:'https://example.com/account'};
test('Cloudflare bridge protects session and forwards trusted IP',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async(url,init)=>{
  assert.equal(url,env.MAILROOM_BACKEND_URL);
  assert.equal(init.headers['x-mailroom-proxy'],env.MAILROOM_PROXY_KEY);
  assert.deepEqual(JSON.parse(init.body),{path:'auth/login',method:'POST',body:{username:'test'},session:'abcdef',ip:'192.0.2.1'});
  return new Response(JSON.stringify({user:{name:'test'},__session:'deadbeef'}),{status:200});
 };
 try{
  const r=await worker.fetch(new Request('https://mailroom.example/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json','Origin':'https://mailroom.example','CF-Connecting-IP':'192.0.2.1','Cookie':'__Host-mailroom=abcdef'},body:JSON.stringify({username:'test'})}),env);
  assert.equal(r.status,200);assert.match(r.headers.get('Set-Cookie'),/HttpOnly; Secure; SameSite=Strict/);assert.deepEqual(await r.json(),{user:{name:'test'}});assert.equal(r.headers.get('Cache-Control'),'no-store');
 }finally{globalThis.fetch=original;}
});
test('Cloudflare bridge denies cross-origin and missing secrets',async()=>{
 const r=await worker.fetch(new Request('https://mailroom.example/api/auth/status',{headers:{Origin:'https://other.example'}}),env);assert.equal(r.status,403);
 const unavailable=await worker.fetch(new Request('https://mailroom.example/api/auth/status'),{});assert.equal(unavailable.status,503);
});
test('Cloudflare bridge rejects malformed or oversized JSON',async()=>{
 const make=(body,headers={})=>new Request('https://mailroom.example/api/auth/login',{method:'POST',headers:{'Content-Type':'application/json',...headers},body});
 assert.equal((await worker.fetch(make('{'),env)).status,400);
 assert.equal((await worker.fetch(make('{}',{'Content-Length':'2100001'}),env)).status,413);
});
