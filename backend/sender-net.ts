// Sender.net integration. All requests and credentials stay on the server.
import {cryptKey,normalizeEmail,random,reject,DeliveryError,escapeHtml} from './delivery-core.ts';
type DB=(path:string,method?:string,body?:unknown)=>Promise<any>;
type Ctx={db:DB;secret:string;current:any;limit:(key:string,max:number)=>Promise<void>;baseUrl:string};
const Q=encodeURIComponent;
class SenderError extends DeliveryError {
 providerStatus:number;
 constructor(providerStatus:number,message:string){super(providerStatus===401||providerStatus===403?400:502,message);this.providerStatus=providerStatus;}
}
async function request(key:string,path:string,method='GET',body?:unknown){
 let response:Response;
 try{
  response=await fetch('https://api.sender.net/v2/'+path,{method,headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',Accept:'application/json'},body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(10000)});
 }catch{throw new SenderError(0,'Sender.net could not be reached. Check its dashboard before retrying any send.');}
 let result:any=null;try{result=await response.json();}catch{}
 if(!response.ok||!result||result.success===false)throw new SenderError(response.status,'Sender.net rejected the request ('+response.status+'). Check your token, account limits, and sender settings.');
 return result;
}
function providerId(id:unknown){if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,100}$/.test(id))reject(502,'Sender.net did not return a valid identifier.');return id;}
export async function validateSenderToken(key:string){const r=await request(key,'groups');if(!Array.isArray(r.data))reject(502,'Sender.net did not confirm API access.');}
export function senderStatus(config:any){
 return {connected:Boolean(config.sender_encrypted_key),testState:config.sender_test_state||'not_tested',testAt:config.sender_test_at||null,testFrom:config.sender_test_from||null,campaignId:config.sender_test_campaign||null};
}
// Use the actual marketing campaign API (not transactional delivery) for the pilot.
// Never reactivate an unsubscribed address or trigger third-party automations.
async function oneRecipientGroup(key:string,email:string,title:string){
 let subscriber:any;
 try{subscriber=(await request(key,'subscribers/'+Q(email))).data;}
 catch(e){if(!(e instanceof SenderError)||e.providerStatus!==404)throw e;}
 if(subscriber&&subscriber.status?.email!=='active')reject(400,'This email is not an active Sender.net subscriber. It will not be re-subscribed automatically.');
 const group=providerId((await request(key,'groups','POST',{title})).data?.id);
 if(subscriber){
  await request(key,'subscribers/groups/'+Q(group),'POST',{subscribers:[email],trigger_automation:false});
 }else{
  await request(key,'subscribers','POST',{email,groups:[group],trigger_automation:false});
 }
 const list=await request(key,'groups/'+Q(group)+'/subscribers');
 if(!Array.isArray(list.data)||list.data.length!==1||list.links?.next||normalizeEmail(list.data[0]?.email)!==email||list.data[0]?.status?.email!=='active')reject(502,'Sender.net did not confirm an isolated, active test recipient; no email was sent.');
 return group;
}
export async function createSenderCampaign(key:string,email:string,identity:any,subject:string,html:string,title:string){
 const group=await oneRecipientGroup(key,email,title);
 const data=(await request(key,'campaigns','POST',{title,subject,from:identity.company,reply_to:identity.from,content_type:'html',content:html,groups:[group],segments:[],auto_followup_active:false,google_analytics:0})).data;
 const id=providerId(data?.id);
 if(data.status!=='DRAFT'||!Array.isArray(data.campaign_groups)||data.campaign_groups.length!==1||data.campaign_groups[0]!==group||Boolean(data.send_to_all)||data.segments?.length||normalizeEmail(data.reply_to)!==normalizeEmail(identity.from))reject(502,'Sender.net did not confirm a correctly targeted draft; no email was sent.');
 return id;
}
export async function sendSenderCampaign(key:string,id:string){
 const r=await request(key,'campaigns/'+Q(providerId(id))+'/send','POST');
 if(r.success!==true)reject(502,'Sender.net did not explicitly accept the send. Review its dashboard; do not retry automatically.');
}
export async function senderAction(path:string,method:string,b:any,ctx:Ctx,config:any,workspace:any){
 const {db,current,secret,limit}=ctx;
 if(method!=='POST')reject(405,'Method not allowed.');
 if(current.role!=='admin')reject(403,'Only an admin can configure delivery.');
 if(path==='delivery/sender/connect'){
  await limit('sender-connect:'+current.id,8);
  if(typeof b.key!=='string'||b.key.trim().length<16||b.key.trim().length>8192||/\s/.test(b.key.trim()))reject(400,'Enter a valid Sender.net API token.');
  const key=b.key.trim();
  await validateSenderToken(key);
  const saved=await db('mr2_delivery_config?id=eq.1&sender_test_state=neq.sending','PATCH',{sender_encrypted_key:await cryptKey(key,secret),sender_test_state:'not_tested',sender_test_campaign:null,sender_test_from:null,sender_test_at:null});
  if(!saved?.length)reject(409,'A Sender.net test is in progress. Please wait.');
  return {ok:true,message:'Sender.net API access confirmed. Brevo has not been changed.'};
 }
 if(path==='delivery/sender/test'){
  await limit('sender-test:'+current.id,2);
  if(b.confirmed!==true)reject(400,'Confirm the test before sending.');
  const identity=workspace.settings,from=normalizeEmail(identity.from),email=normalizeEmail(current.email);
  if(!config.sender_encrypted_key||!from||!email||!identity.company?.trim()||!identity.address?.trim()||identity.address.trim().length<5)reject(400,'Connect Sender.net and save a valid company identity and postal address first.');
  if((await db('mr2_suppressions?email=eq.'+Q(email))).length)reject(400,'Your account email is suppressed. No test will be sent.');
  // A test is independent of live Brevo delivery. A conditional claim prevents racing clicks.
  const stamp=new Date().toISOString();
  const lock=await db('mr2_delivery_config?id=eq.1&sender_test_state=neq.sending','PATCH',{sender_test_state:'sending',sender_test_at:stamp,sender_test_from:from,sender_test_campaign:null});
  if(!lock?.length)reject(409,'A test is already in progress. Check Sender.net for its result.');
  let id:string|null=null;
  try{
   const key=await cryptKey(config.sender_encrypted_key,secret,true);
   const title='Hamthel Mail Room API test '+random().slice(0,10);
   const html='<!DOCTYPE html><html><head><meta charset="utf-8"><title>Mail Room test</title></head><body><h1>Hamthel Mail Room</h1><p>This is your administrator-requested Sender.net marketing email test. No customer campaign was sent.</p><p>'+escapeHtml(identity.company)+'<br>'+escapeHtml(identity.address)+'</p><p><a href="{{unsubscribe_link}}">Unsubscribe</a></p></body></html>';
   id=await createSenderCampaign(key,email,{...identity,from},'Hamthel Mail Room — Sender.net connection test',html,title);
   await db('mr2_delivery_config?id=eq.1','PATCH',{sender_test_campaign:id});
   await sendSenderCampaign(key,id);
   await db('mr2_delivery_config?id=eq.1','PATCH',{sender_test_state:'accepted'});
   return {ok:true,campaignId:id,message:'Sender.net accepted your test campaign. Check your own inbox and Sender.net campaign reports. Brevo is unchanged.'};
  }catch(e){
   await db('mr2_delivery_config?id=eq.1','PATCH',{sender_test_state:id?'uncertain':'failed'});
   throw e;
  }
 }
 reject(404,'Unknown Sender.net action.');
}
