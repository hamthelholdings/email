import {useEffect,useRef,useState} from 'react';
import {Sparkles,Mic,Square,ArrowUp,Image as ImageIcon,Mail,GitBranch,ChartNoAxesCombined,Upload,ArrowRight,Check,Clock,ShieldCheck,LoaderCircle} from 'lucide-react';
import {api} from './auth';
import {templates} from './templates';
import {BRAND_LINKS} from './email-media';
import type {BrandIdentity} from './email-media';
import type {DeliveryStatus} from './Delivery';
import {clean,validPlan,toCampaign,toSequence,CHOOSE_AUDIENCE} from './ai-plans';
import type {AiCampaign,AiSequence} from './ai-plans';
type Msg={role:'user'|'assistant';text:string;campaign?:AiCampaign;sequence?:AiSequence;image?:string};
type Props={brand:BrandIdentity;tags:string[];audiences:{tag:string;count:number}[];subscribers:number;drafts:number;sequences:number;status:DeliveryStatus|null;saveCampaign:(c:AiCampaign)=>Promise<boolean>;saveSequence:(s:AiSequence)=>Promise<boolean>;openCampaign:(c:AiCampaign)=>void;openSequence:(s:AiSequence)=>void};
const examples=[{icon:Mail,title:'Create a campaign',prompt:'Create a warm festive campaign for Hamthel Holdings with a branded message and a call to visit our website.'},{icon:ImageIcon,title:'Create a visual',prompt:'Generate a premium navy-and-gold festive marketing banner for Hamthel Holdings, without text or logo.'},{icon:GitBranch,title:'Plan follow-ups',prompt:'Create a three-email welcome sequence for new subscribers, with useful follow-ups after 2 and 5 days.'},{icon:ChartNoAxesCombined,title:'Review our performance',prompt:'Summarize our current audience and actual delivery performance, and suggest the next practical steps.'}];
const encode=(blob:Blob)=>new Promise<string>((res,rej)=>{const reader=new FileReader();reader.onload=()=>res(String(reader.result).split(',')[1]||'');reader.onerror=()=>rej(Error('Could not read the recording.'));reader.readAsDataURL(blob)});
export default function HamthelAI(p:Props){
 const [messages,setMessages]=useState<Msg[]>([]),[command,setCommand]=useState(''),[busy,setBusy]=useState(false),[stage,setStage]=useState(''),[error,setError]=useState(''),[recording,setRecording]=useState(false),[seconds,setSeconds]=useState(0);
 const running=useRef(false),live=useRef(true),record=useRef<MediaRecorder|null>(null),stream=useRef<MediaStream|null>(null),timer=useRef<ReturnType<typeof setInterval>|null>(null),file=useRef<HTMLInputElement>(null),tail=useRef<HTMLDivElement>(null),prior=useRef<AiCampaign|null>(null);
 const latest=useRef(p);latest.current=p;
 useEffect(()=>{live.current=true;return()=>{live.current=false;if(timer.current)clearInterval(timer.current);if(record.current?.state==='recording')record.current.stop();stream.current?.getTracks().forEach(t=>t.stop())}},[]);
 useEffect(()=>{tail.current?.scrollIntoView({behavior:'smooth',block:'end'})},[messages,stage]);
 const push=(m:Msg)=>{if(live.current)setMessages(v=>[...v,m])};
 function context(){
  const x=latest.current,s=x.status;
  return JSON.stringify({company:x.brand.company,tagline:x.brand.tagline,website:x.brand.website,brandColor:x.brand.color,publicLinks:BRAND_LINKS.map(([k,label])=>({label,url:x.brand[k]})).filter(v=>v.url),nowLagos:new Date().toLocaleString('en-CA',{timeZone:'Africa/Lagos',hourCycle:'h23'}),timezone:'Africa/Lagos (+01:00)',subscribers:x.subscribers,drafts:x.drafts,sequences:x.sequences,audiences:x.audiences.slice(0,40),delivery:s?{enabled:s.enabled,usedToday:s.usedToday,dailyLimit:s.dailyLimit,totals:s.totals}:null,categories:[...new Set(templates.map(t=>t.tag))],lastAiDraft:prior.current?{subject:prior.current.subject,body:prior.current.body.slice(0,2500),name:prior.current.name,segment:prior.current.segment}:null}).slice(0,6500);
 }
 async function execute(input:string){
  const prompt=input.trim();if(!prompt||running.current||!live.current)return;
  running.current=true;setBusy(true);setError('');setCommand('');push({role:'user',text:prompt});setStage('Understanding your request…');
  try{
   const r=await api<{plan:unknown}>('ai/command',{prompt,context:context()});if(!validPlan(r.plan))throw Error('The AI returned an invalid plan. Try again.');
   const plan=r.plan;let image:string|undefined;let imageNote='';
   const askedImage=/\b(image|images|banner|visual|poster|flyer|graphic|photograph|photo|picture|illustration)\b/i.test(prompt)&&/\b(create|generate|design|add|include|make|with|show|produce)\b/i.test(prompt);
   if(askedImage&&clean(plan.imagePrompt,1000)){
    setStage('Creating your visual…');try{const media=await api<{url:string}>('ai/image',{prompt:clean(plan.imagePrompt,1000)});image=media.url}catch(e){imageNote=' Image generation was unavailable: '+(e as Error).message}
   }
   if(!live.current)return;
   if(plan.action==='campaign'){
    setStage('Saving your branded campaign…');const c=toCampaign(plan,latest.current.brand,latest.current.tags,prompt,image);
    const saved=await latest.current.saveCampaign(c);if(!saved)throw Error('The draft could not be saved. Refresh the workspace before retrying.');
    prior.current=c;push({role:'assistant',text:'Created and saved your branded campaign. '+(c.segment===CHOOSE_AUDIENCE?'Choose the intended audience before sending. ':c.segment+' selected. ')+(c.suggestedSchedule?'I prepared the proposed schedule for approval. ':'')+'Nothing has been sent.'+imageNote,campaign:c,image});
   }else if(plan.action==='sequence'){
    setStage('Saving your follow-up sequence…');const s=toSequence(plan);if(!await latest.current.saveSequence(s))throw Error('The sequence could not be saved. Refresh the workspace before retrying.');
    push({role:'assistant',text:'Created and saved '+s.steps.length+' follow-up emails as an inactive manual sequence. Review and activate it when ready.'+imageNote,sequence:s,image});
   }else push({role:'assistant',text:(clean(plan.reply,4000)||'Your request is ready.')+(image?' Your image is saved to the shared media library.':'')+imageNote,image});
  }catch(e){if(live.current){setError((e as Error).message);setCommand(prompt)}}finally{running.current=false;if(live.current){setBusy(false);setStage('')}}
 }
 async function transcribe(blob:Blob){
  if(running.current||!live.current)return;if(blob.size>1200000){setError('Voice notes must be under 1.2 MB. Try a shorter recording.');return}
  running.current=true;setBusy(true);setError('');setStage('Transcribing your voice note…');let transcript='';
  try{const r=await api<{transcript:string}>('ai/voice',{audio:await encode(blob)});transcript=r.transcript;if(!transcript.trim())throw Error('No speech detected.')}catch(e){if(live.current)setError((e as Error).message)}finally{running.current=false;if(live.current){setBusy(false);setStage('')}}
  if(live.current&&transcript)await execute(transcript);
 }
 function stop(){if(record.current?.state==='recording')record.current.stop()}
 async function start(){
  if(busy||recording)return;setError('');
  if(!navigator.mediaDevices?.getUserMedia||typeof MediaRecorder==='undefined'){setError('Microphone recording is unavailable in this browser. Upload a voice note instead.');return}
  try{
   const s=await navigator.mediaDevices.getUserMedia({audio:true});if(!live.current){s.getTracks().forEach(t=>t.stop());return}stream.current=s;
   const mime=['audio/webm;codecs=opus','audio/mp4','audio/webm','audio/ogg;codecs=opus'].find(x=>MediaRecorder.isTypeSupported(x));
   const recorder=new MediaRecorder(s,{...(mime?{mimeType:mime}:{}),audioBitsPerSecond:32000});record.current=recorder;const chunks:Blob[]=[];let elapsed=0;
   recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
   recorder.onstop=()=>{if(timer.current)clearInterval(timer.current);s.getTracks().forEach(t=>t.stop());stream.current=null;record.current=null;if(live.current){setRecording(false);setSeconds(0);if(chunks.length)void transcribe(new Blob(chunks,{type:recorder.mimeType}));}};
   recorder.start();setRecording(true);setSeconds(0);timer.current=setInterval(()=>{elapsed++;setSeconds(elapsed);if(elapsed>=60)stop()},1000);
  }catch{stream.current?.getTracks().forEach(t=>t.stop());setError('Microphone access was unavailable. Allow it in your browser or upload a voice note.')}
 }
 return <section className="ai-workspace"><div className="page-heading"><div><h1>Hamthel AI</h1><p>Your email marketing assistant.</p></div><span className="ai-status"><span/>Ready for your command</span></div><div className="ai-chat card"><div className="ai-chat-scroll">{messages.length===0?<div className="ai-welcome"><div className="ai-emblem"><Sparkles size={31}/></div><h2>What would you like to create?</h2><p>Give me a command or a voice note. I’ll write, design and save the work for you.</p><div className="ai-starters">{examples.map(x=><button key={x.title} type="button" disabled={busy||recording} onClick={()=>void execute(x.prompt)}><x.icon size={21}/><span>{x.title}</span><ArrowRight size={16}/></button>)}</div></div>:<div className="ai-messages">{messages.map((m,i)=><div className={'ai-message '+m.role} key={i}>{m.role==='assistant'&&<span className="ai-msg-icon"><Sparkles size={17}/></span>}<div className="ai-bubble"><p>{m.text}</p>{m.image&&<img className="ai-result-image" src={m.image} alt="Generated marketing visual"/>}{m.campaign&&<div className="ai-artifact"><div><Check size={16}/><strong>Campaign saved</strong></div><h3>{m.campaign.name}</h3><p>{m.campaign.subject}</p><small>{m.campaign.suggestedSchedule?'Proposed send: '+new Date(m.campaign.suggestedSchedule).toLocaleString('en-NG',{timeZone:'Africa/Lagos'})+' WAT · ':''}Draft · {m.campaign.segment}</small><button className="primary" onClick={()=>p.openCampaign(m.campaign!)}>Open campaign <ArrowRight size={15}/></button></div>}{m.sequence&&<div className="ai-artifact"><div><Check size={16}/><strong>Sequence saved</strong></div><h3>{m.sequence.name}</h3><p>{m.sequence.steps.length} emails · Inactive</p><button className="primary" onClick={()=>p.openSequence(m.sequence!)}>Open sequence <ArrowRight size={15}/></button></div>}</div></div>)}</div>}{stage&&<div className="ai-working"><LoaderCircle size={18}/>{stage}</div>}<div ref={tail}/></div><div className="ai-composer">{error&&<p role="alert" className="auth-error">{error}</p>}{recording&&<div className="ai-recording"><span/>Recording voice note · {seconds}s / 60s <button className="secondary" onClick={stop}><Square size={14}/>Stop & process</button></div>}<form onSubmit={e=>{e.preventDefault();void execute(command)}}><textarea aria-label="Your AI command" value={command} maxLength={4000} onChange={e=>setCommand(e.target.value)} placeholder="Ask Hamthel AI to create, design, schedule, or analyze…" disabled={busy||recording} rows={2}/><div className="ai-compose-actions"><div><button aria-label="Record voice note" type="button" title="Record voice note" disabled={busy||recording} onClick={()=>void start()}><Mic size={20}/></button><button aria-label="Upload voice note" type="button" title="Upload voice note" disabled={busy||recording} onClick={()=>file.current?.click()}><Upload size={18}/></button><input ref={file} type="file" accept="audio/*,.webm,.m4a,.mp3,.wav,.ogg" hidden onChange={e=>{const f=e.target.files?.[0];if(f)void transcribe(f);e.target.value=''}}/></div><button type="submit" className="ai-submit" disabled={busy||recording||!command.trim()} aria-label="Execute command"><ArrowUp size={19}/>Run command</button></div></form><p className="ai-disclosure"><ShieldCheck size={14}/>AI saves drafts and prepares schedules. Only you can approve delivery. Voice audio is sent for transcription; avoid confidential details.</p></div></div><div className="ai-limit"><Clock size={14}/>Shared daily allowance: 25 commands, 15 voice notes and 4 AI images. Usage also depends on the Cloudflare AI allocation.</div></section>;
}
