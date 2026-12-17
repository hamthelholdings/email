import {templates,defaultDesign,safeColor} from './templates.ts';
import {webLink,newBlock,BRAND_LINKS} from './email-media.ts';
import type {BrandIdentity} from './email-media.ts';
import type {EmailDesign} from './templates.ts';
export type AiCampaign={id:string;name:string;subject:string;preview:string;body:string;segment:string;status:'Draft';date:string;design:EmailDesign;suggestedSchedule?:string};
export type AiSequence={id:string;name:string;trigger:string;steps:{subject:string;body:string;days:number}[]};
export type AiPlan={action:'campaign'|'sequence'|'answer';reply?:unknown;name?:unknown;subject?:unknown;preview?:unknown;title?:unknown;kicker?:unknown;body?:unknown;category?:unknown;buttonLabel?:unknown;buttonUrl?:unknown;segment?:unknown;scheduledAt?:unknown;imagePrompt?:unknown;steps?:unknown};
export const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
export const oneLine=(v:unknown,max:number)=>clean(v,max).replace(/[\r\n]+/g,' ');
export const CHOOSE_AUDIENCE='Choose audience';
export function validPlan(v:unknown):v is AiPlan{return !!v&&typeof v==='object'&&['campaign','sequence','answer'].includes((v as AiPlan).action)}
const commandLinks=(prompt:string)=>[...new Set((prompt.match(/https?:\/\/[^\s<>"']+/g)||[]).map(u=>webLink(u.replace(/[.,;!?]+$/,''))).filter(Boolean))].slice(0,8);
export function normalizeSchedule(v:unknown,now=Date.now()){
 const s=clean(v,50);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(s))return undefined;
 const t=Date.parse(s);return Number.isFinite(t)&&t>now&&t<now+366*86400000?new Date(t).toISOString():undefined;
}
export function toCampaign(plan:AiPlan,brand:BrandIdentity,tags:string[],prompt:string,imageUrl?:string):AiCampaign{
 const subject=oneLine(plan.subject,250),body=clean(plan.body,30000);
 if(!subject||!body)throw Error('AI did not provide a complete email. Try giving it more detail.');
 const category=clean(plan.category,100).toLowerCase();
 const template=templates.find(t=>[t.id,t.tag,t.name].some(k=>k.toLowerCase()===category))||templates.find(t=>t.id==='journal')||templates[0];
 const links=commandLinks(prompt);
 const allowed=new Set([...links,...BRAND_LINKS.map(([k])=>webLink(brand[k]))].filter(Boolean));
 const proposed=webLink(plan.buttonUrl);
 const buttonLabel=oneLine(plan.buttonLabel,80);
 const buttonUrl=buttonLabel?(allowed.has(proposed)?proposed:webLink(brand.website)):'';
 const desired=clean(plan.segment,150);
 const found=tags.find(t=>t.toLowerCase()===desired.toLowerCase());
 // A model may suggest an audience, but it cannot broaden to everyone without explicit language.
 const allRequested=/\b(all (?:subscribers|contacts|customers|recipients|clients|members)|everyone|entire (?:list|audience)|whole (?:list|audience))\b/i.test(prompt);
 const segment=found||((desired.toLowerCase()==='all subscribers'&&allRequested)?'All subscribers':CHOOSE_AUDIENCE);
 const blocks=[];
 if(imageUrl&&webLink(imageUrl,true))blocks.push({...newBlock('image'),src:imageUrl,alt:'AI-generated campaign visual',placement:'above' as const});
 for(const url of links.filter(u=>u!==buttonUrl)){
  const isVideo=/^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|vimeo\.com)\//i.test(url);
  const isPhoto=/\.(?:png|jpe?g|webp|gif)(?:\?|$)/i.test(url)&&webLink(url,true);
  if(isVideo)blocks.push({...newBlock('video'),href:url,title:'Watch video'});
  else if(isPhoto)blocks.push({...newBlock('image'),src:url,href:url,alt:'Campaign image'});
  else blocks.push({...newBlock('link'),href:url,title:'Learn more'});
 }
 // Treat suggestion as a reviewable schedule, never a queued send.
 const scheduledAt=/\b(schedule|send|deliver|tomorrow|at \d|on \w+day|next (?:week|month))\b/i.test(prompt)?normalizeSchedule(plan.scheduledAt):undefined;
 return {id:crypto.randomUUID(),name:oneLine(plan.name,140)||subject,subject,body,preview:oneLine(plan.preview,180),segment,status:'Draft',date:'',suggestedSchedule:scheduledAt,design:{...defaultDesign(template),accent:safeColor(brand.color,template.accent),title:oneLine(plan.title,180)||subject,kicker:oneLine(plan.kicker,120),buttonLabel:buttonUrl?buttonLabel:'',buttonUrl,blocks}};
}
export function toSequence(plan:AiPlan):AiSequence{
 const steps=Array.isArray(plan.steps)?plan.steps.slice(0,5).map(s=>({subject:oneLine(s?.subject,250),body:clean(s?.body,15000),days:Number.isInteger(s?.days)?Math.min(365,Math.max(0,s.days)):0})).filter(s=>s.subject&&s.body):[];
 if(!steps.length)throw Error('AI did not provide complete follow-up emails.');
 return {id:crypto.randomUUID(),name:oneLine(plan.name,140)||'AI follow-up sequence',trigger:'Manual enrolment',steps};
}
