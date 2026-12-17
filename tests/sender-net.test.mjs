import test from 'node:test';
import assert from 'node:assert/strict';
import {deliveryAction} from '../backend/delivery.ts';
import {cryptKey} from '../backend/delivery-core.ts';
import {createSenderCampaign} from '../backend/sender-net.ts';
const identity={company:'Hamthel Test',from:'accounts@example.invalid',address:'12 Example Street',reply:'',color:'#000000'};
const admin={id:'admin',role:'admin',email:'admin@example.invalid'};
const secret='unit-test-secret';
const token='sender-private-unit-test-token';
function fixture(){
 const config={enabled:true,encrypted_key:'original-brevo',webhook_id:2,sender_test_state:'not_tested'};
 const db=async(path,method='GET',body)=>{
  if(path.startsWith('mr2_delivery_config')){if(method==='PATCH'){if(config.sender_test_state==='sending'&&path.includes('neq.sending'))return [];Object.assign(config,body);}return [config];}
  if(path.startsWith('mr2_config'))return [{data:{settings:identity,contacts:[],campaigns:[],sequences:[]}}];
  if(path.startsWith('mr2_suppressions'))return [];
  return [];
 };
 const ctx={db,current:admin,secret,baseUrl:'https://example.invalid',limit:async()=>{}};
 return {config,ctx,action:(path,body)=>deliveryAction({path:'delivery/sender/'+path,body,method:'POST'},ctx)};
}
test('Sender connection confirms token without sending or overwriting Brevo',async()=>{
 const f=fixture(),original=globalThis.fetch;
 globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://api.sender.net/v2/groups');assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer '+token);return Response.json({data:[]});};
 try{
  const r=await f.action('connect',{key:token});
  assert.equal(r.ok,true);assert.equal(f.config.enabled,true);assert.equal(f.config.encrypted_key,'original-brevo');
  assert.equal(await cryptKey(f.config.sender_encrypted_key,secret,true),token);assert.ok(!JSON.stringify(r).includes(token));
 }finally{globalThis.fetch=original;}
});
test('test campaign targets only admin, never enables automation or edits Brevo',async()=>{
 const f=fixture(),original=globalThis.fetch;
 f.config.sender_encrypted_key=await cryptKey(token,secret);
 const calls=[];
 globalThis.fetch=async(url,opts)=>{
  calls.push(url);const path=url.split('/v2/')[1],body=opts.body?JSON.parse(opts.body):null;
  if(path.startsWith('subscribers/admin%40'))return Response.json({data:{status:{email:'active'}}});
  if(path==='groups')return Response.json({data:{id:'group123'}});
  if(path==='subscribers/groups/group123'){assert.deepEqual(body.subscribers,[admin.email]);assert.equal(body.trigger_automation,false);return Response.json({success:true});}
  if(path==='groups/group123/subscribers')return Response.json({data:[{email:admin.email,status:{email:'active'}}],links:{next:null}});
  if(path==='campaigns'){assert.deepEqual(body.groups,['group123']);assert.equal(body.auto_followup_active,false);assert.ok(body.content.includes('{{unsubscribe_link}}'));return Response.json({data:{id:'campaign123',status:'DRAFT',campaign_groups:['group123'],segments:[],reply_to:identity.from,send_to_all:0}});}
  if(path==='campaigns/campaign123/send')return Response.json({success:true});
  throw Error('Unexpected endpoint');
 };
 try{const r=await f.action('test',{confirmed:true});assert.equal(r.ok,true);assert.equal(f.config.sender_test_state,'accepted');assert.equal(f.config.encrypted_key,'original-brevo');assert.equal(calls.filter(x=>x.endsWith('/send')).length,1);}
 finally{globalThis.fetch=original;}
});
test('Sender opt-outs are never reactivated or put in a group',async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async()=>{calls++;return Response.json({data:{status:{email:'unsubscribed'}}});};
 try{await assert.rejects(()=>createSenderCampaign(token,admin.email,identity,'test','test','test'),/not an active/);assert.equal(calls,1);}
 finally{globalThis.fetch=original;}
});
test('non-admin and unconfirmed test actions send nothing',async()=>{
 const f=fixture();await assert.rejects(()=>f.action('test',{}),/Confirm/);
 await assert.rejects(()=>deliveryAction({path:'delivery/sender/connect',method:'POST',body:{key:token}},{...f.ctx,current:{role:'member'}}),e=>e.status===403);
});
test('unsafe audience verification fails closed before creating a campaign',async()=>{
 const original=globalThis.fetch;let created=false;
 globalThis.fetch=async(url)=>{if(url.includes('/subscribers/admin'))return Response.json({data:{status:{email:'active'}}});if(url.endsWith('/groups'))return Response.json({data:{id:'g'}});if(url.endsWith('/subscribers/groups/g'))return Response.json({success:true});if(url.endsWith('/groups/g/subscribers'))return Response.json({data:[{email:'other@example.invalid',status:{email:'active'}}]});created=true;throw Error('Unexpected call');};
 try{await assert.rejects(()=>createSenderCampaign(token,admin.email,identity,'test','test','test'),/isolated/);assert.equal(created,false);}
 finally{globalThis.fetch=original;}
});
test('1,000-character Sender access token is forwarded intact and stored securely',async()=>{
 const f=fixture(),original=globalThis.fetch;
 const fullToken='a'.repeat(200)+'.'+'b'.repeat(598)+'.'+'c'.repeat(200);
 assert.equal(fullToken.length,1000);
 let called=false;
 globalThis.fetch=async(url,opts)=>{called=true;assert.equal(url,'https://api.sender.net/v2/groups');assert.equal(opts.headers.Authorization,'Bearer '+fullToken);return Response.json({data:[]});};
 try{
  const r=await f.action('connect',{key:fullToken});
  assert.equal(r.ok,true);assert.equal(called,true);assert.equal(await cryptKey(f.config.sender_encrypted_key,secret,true),fullToken);
  await assert.rejects(()=>f.action('connect',{key:'a'.repeat(8193)}),/valid Sender.net API token/);
 }finally{globalThis.fetch=original;}
});
