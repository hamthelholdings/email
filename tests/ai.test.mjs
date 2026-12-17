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

import {editCampaign,toSavedTemplate,useSavedTemplate,editSavedTemplate,validPlan} from '../src/ai-plans.ts';
test('AI edits the existing draft in place and preserves unchanged fields and media',()=>{
 const current=toCampaign(plan,brand,['Property'],'Send to all subscribers','https://media.example/hero.png');
 const edited=editCampaign(current,{action:'edit_campaign',changes:['subject'],subject:'A warmer subject',body:'Do not overwrite',segment:'Property'},brand,['Property'],'Change the subject');
 assert.equal(edited.id,current.id);assert.equal(edited.subject,'A warmer subject');assert.equal(edited.body,current.body);assert.equal(edited.segment,current.segment);assert.deepEqual(edited.design.blocks,current.design.blocks);
 assert.throws(()=>editCampaign(current,{action:'edit_campaign',changes:['body'],body:'changed'},brand,[],'What is our performance?'));
});
test('generated templates retain an image and design when reused, while creating separate campaign IDs',()=>{
 const t=toSavedTemplate({...plan,action:'template',layout:'property',accent:'#9a7029',category:'Seasonal'},brand,'Create a Christmas template','https://media.example/festive.jpg');
 const c=useSavedTemplate(t);assert.notEqual(c.id,t.id);assert.equal(c.design.templateId,'property');assert.equal(c.design.accent,'#9a7029');assert.equal(c.design.blocks[0].src,'https://media.example/festive.jpg');assert.equal(c.segment,CHOOSE_AUDIENCE);assert.notEqual(c.design.blocks[0].id,t.design.blocks[0].id);
 const revised=editSavedTemplate(t,{action:'edit_template',changes:['title'],title:'Merry Christmas'},brand,'Change the headline');assert.equal(revised.id,t.id);assert.equal(revised.design.title,'Merry Christmas');assert.equal(revised.design.blocks[0].src,t.design.blocks[0].src);
 assert.equal(validPlan({action:'navigate',page:'Templates'}),true);
});
test('worker normalizes alternate model edit formats without permitting arbitrary fields',async()=>{
 const env={AI:{run:async()=>({response:{action:'edit_campaign',targetId:'existing',changes:[{field:'subject',value:'New subject'},{body:'New copy'},{id:'malicious'},{field:'targetId',value:'other'}]}})}};
 const r=await engine.fetch(new Request('https://mailroom-ai.internal/run',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind:'command',prompt:'Edit',context:'{}'})}),env);
 const p=(await r.json()).plan;assert.deepEqual(p.changes,['subject','body']);assert.equal(p.subject,'New subject');assert.equal(p.body,'New copy');assert.equal(p.targetId,'existing');assert.equal(p.id,undefined);
});
test('an AI-generated title provides a safe subject when the model omits a subject',()=>{
 const t=toSavedTemplate({action:'template',title:'A season of joy',body:'Warm holiday wishes to everyone.',layout:'seasonal'},brand,'Create a holiday template','https://media.example/christmas.png');assert.equal(t.subject,'A season of joy');assert.equal(t.design.blocks[0].src,'https://media.example/christmas.png');
});

import {requestsVisual,preservesVisual} from '../src/ai-plans.ts';
test('text-only editing preserves original artwork, even if a model suggests a new image',()=>{
 const prompt='Change only the subject to A Season of Joy. Keep the rest of the content, layout and image unchanged.';
 assert.equal(preservesVisual(prompt),true);
 assert.equal(requestsVisual(prompt,true),false);
 assert.equal(requestsVisual('Change the subject line; the current image looks good.',true),false);
 assert.equal(requestsVisual('Replace the hero image with a gold holiday banner.',true),true);
 assert.equal(requestsVisual('Rewrite the text and add a fresh festive image.',true),true);
 assert.equal(requestsVisual('Generate a premium navy-and-gold festive marketing banner without text or logo.'),true);
 assert.equal(preservesVisual('Create a text-only template without images.'),true);
 const current=toCampaign(plan,brand,[],'Create a campaign','https://media.example/hero.png');
 const revised=editCampaign(current,{action:'edit_campaign',changes:['subject'],subject:'A Season of Joy'},brand,[],prompt,'https://media.example/unwanted.png');
 assert.equal(revised.subject,'A Season of Joy');assert.deepEqual(revised.design.blocks,current.design.blocks);
 const visual=editCampaign(current,{action:'edit_campaign',changes:['imagePrompt'],imagePrompt:'Gold banner'},brand,[],'Replace the hero image with gold artwork','https://media.example/new.png');
 assert.equal(visual.design.blocks[0].src,'https://media.example/new.png');
});

import {exactTextEdit} from '../src/ai-plans.ts';
test('a precise headline edit cannot be confused with the inbox subject',()=>{
 const e=exactTextEdit('Change only the headline to Merry Christmas from Hamthel Holdings. Keep the image and all other elements unchanged.');
 assert.deepEqual(e,{field:'title',value:'Merry Christmas from Hamthel Holdings'});
 const current=toSavedTemplate({...plan,action:'template',title:'Original heading'},brand,'Create a template','https://media.example/original.jpg');
 const revised=editSavedTemplate(current,{action:'edit_template',changes:[e.field],[e.field]:e.value},brand,'Change only the headline');
 assert.equal(revised.subject,current.subject);
 assert.equal(revised.design.title,'Merry Christmas from Hamthel Holdings');
 assert.deepEqual(revised.design.blocks,current.design.blocks);
 assert.deepEqual(exactTextEdit('Set the subject line to A Season of Joy — Hamthel Holdings.'),{field:'subject',value:'A Season of Joy — Hamthel Holdings'});
 assert.equal(exactTextEdit('Change the headline to Hello and add an image'),null);
});
