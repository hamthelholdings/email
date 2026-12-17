import test from 'node:test';
import assert from 'node:assert/strict';
import engine from '../cloudflare/ai-engine.js';
import proxy from '../public/_worker.js';
import {toCampaign,toSequence,normalizeSchedule,CHOOSE_AUDIENCE} from '../src/ai-plans.ts';
const brand={company:'Hamthel Holdings',address:'Lagos',color:'#0b3c5c',website:'https://hamthelholdings.com/'};
const plan={action:'campaign',name:'Test',subject:'Hello',body:'Hi {{name}}!',category:'Newsletter',segment:'All subscribers',buttonLabel:'Visit us',buttonUrl:'https://untrusted.example/',scheduledAt:'2099-12-24T09:00:00+01:00'};
test('AI drafts cannot broaden an unspecified audience or use hallucinated links',()=>{
 const c=toCampaign(plan,brand,['Property'],'Create a newsletter');assert.equal(c.segment,CHOOSE_AUDIENCE);assert.equal(c.design.buttonUrl,brand.website);assert.equal(c.status,'Draft');assert.equal(c.suggestedSchedule,undefined);
 assert.equal(toCampaign(plan,brand,[],'Send to all subscribers').segment,'All subscribers');
 assert.equal(toCampaign({...plan,segment:'PROPERTY'},brand,['Property'],'For Property leads').segment,'Property');
 assert.equal(toCampaign({...plan,buttonUrl:'javascript:alert(1)'},brand,[],'Create campaign').design.buttonUrl,brand.website);
});
test('AI proposed schedules are future ISO times only and sequences start inactive/manual',()=>{
 assert.equal(normalizeSchedule('2027-01-03T09:00:00+01:00',Date.parse('2026-12-17T09:00:00Z')),'2027-01-03T08:00:00.000Z');
 assert.equal(normalizeSchedule('2027-01-03 09:00'),undefined);
 assert.equal(toSequence({action:'sequence',steps:[{subject:'Hi',body:'Welcome',days:2}]}).trigger,'Manual enrolment');
});
test('AI service rejects public routes and normalizes structured model response',async()=>{
 const env={AI:{run:async()=>({response:JSON.stringify(plan)})}};
 assert.equal((await engine.fetch(new Request('https://hamthel-mailroom-ai.workers.dev/run',{method:'POST',body:'{}'}),env)).status,404);
 const r=await engine.fetch(new Request('https://mailroom-ai.internal/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'command',prompt:'Create a draft',context:'{}'})}),env);
 assert.equal(r.status,200);assert.equal((await r.json()).plan.action,'campaign');
});
test('AI proxy requires session and backend daily authorization before inference',async()=>{
 const original=globalThis.fetch;let invoked=false;
 const env={MAILROOM_PROXY_KEY:'test',MAILROOM_BACKEND_URL:'https://example.com/backend',AI_ENGINE:{fetch:async()=>{invoked=true;return Response.json({plan})}}};
 const req=session=>new Request('https://example.com/api/ai/command',{method:'POST',headers:{'Content-Type':'application/json',...(session?{Cookie:'__Host-mailroom='+session}:{})},body:JSON.stringify({prompt:'Make a draft',context:'{}'})});
 try{assert.equal((await proxy.fetch(req(''),env)).status,401);assert.equal(invoked,false);
 globalThis.fetch=async(_u,init)=>{assert.equal(JSON.parse(init.body).path,'ai/authorize');return Response.json({error:'Limit reached'},{status:429})};
 assert.equal((await proxy.fetch(req('abcdef'),env)).status,429);assert.equal(invoked,false);
 globalThis.fetch=async()=>Response.json({allowed:true});
 assert.equal((await proxy.fetch(req('abcdef'),env)).status,200);assert.equal(invoked,true);
 }finally{globalThis.fetch=original}
});
