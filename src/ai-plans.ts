import {templates,defaultDesign,safeColor} from './templates.ts';
import {webLink,newBlock,BRAND_LINKS,mediaBlocks,MAX_BLOCKS,validMediaDesign} from './email-media.ts';
import type {BrandIdentity} from './email-media.ts';
import type {EmailDesign} from './templates.ts';
export type AiCampaign={id:string;name:string;subject:string;preview:string;body:string;segment:string;status:'Draft';date:string;design:EmailDesign;suggestedSchedule?:string};
export type AiSequence={id:string;name:string;trigger:string;steps:{subject:string;body:string;days:number}[]};
export type SavedTemplate={id:string;name:string;subject:string;preview:string;body:string;category:string;description:string;design:EmailDesign;createdAt:string};
export type DraftForAI=Omit<AiCampaign,'status'|'design'>&{status:string;design?:EmailDesign};
export type AiPlan={action:'campaign'|'sequence'|'answer'|'template'|'edit_campaign'|'edit_template'|'edit_sequence'|'navigate';targetId?:unknown;page?:unknown;layout?:unknown;accent?:unknown;changes?:unknown;description?:unknown;reply?:unknown;name?:unknown;subject?:unknown;preview?:unknown;title?:unknown;kicker?:unknown;body?:unknown;category?:unknown;buttonLabel?:unknown;buttonUrl?:unknown;segment?:unknown;scheduledAt?:unknown;imagePrompt?:unknown;steps?:unknown};
export const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):'';
export const oneLine=(v:unknown,max:number)=>clean(v,max).replace(/[\r\n]+/g,' ');
export const CHOOSE_AUDIENCE='Choose audience';
export function normalizeAiPlan(v:unknown):unknown{
 if(!v||typeof v!=='object')return v;const p={...v} as Record<string,unknown>;const allowed=new Set(['name','subject','preview','title','kicker','body','category','description','layout','accent','buttonLabel','buttonUrl','segment','scheduledAt','imagePrompt','steps']);const changes:string[]=[];
 for(const child of [p.template,p.campaign,p.sequence,p.design])if(child&&typeof child==='object'&&!Array.isArray(child))for(const [key,value] of Object.entries(child))if(allowed.has(key)&&p[key]===undefined)p[key]=value;
 if(Array.isArray(p.changes))for(let entry of p.changes){if(typeof entry==='string'&&entry.startsWith('{'))try{entry=JSON.parse(entry)}catch{};if(typeof entry==='string'&&allowed.has(entry))changes.push(entry);else if(entry&&typeof entry==='object'){if(typeof entry.field==='string'&&allowed.has(entry.field)&&'value' in entry){p[entry.field]=entry.value;changes.push(entry.field)}else for(const [key,value] of Object.entries(entry))if(allowed.has(key)){if(p[key]===undefined||String(p.action).startsWith('edit_'))p[key]=value;changes.push(key)}}}
 for(const key of [...allowed,'targetId','page','reply'])if(typeof p[key]==='string'&&/^null$/i.test(String(p[key]).trim()))p[key]='';p.changes=[...new Set(changes)];return p;
}
export function validPlan(v:unknown):v is AiPlan{return !!v&&typeof v==='object'&&['campaign','sequence','answer','template','edit_campaign','edit_template','edit_sequence','navigate'].includes((v as AiPlan).action)}
export const commandLinks=(prompt:string)=>[...new Set((prompt.match(/https?:\/\/[^\s<>"']+/g)||[]).map(u=>webLink(u.replace(/[.,;!?]+$/,''))).filter(Boolean))].slice(0,8);
const visualWord='(?:images?|banners?|visuals?|posters?|flyers?|graphics?|photographs?|photos?|pictures?|illustrations?|artwork)';
export function preservesVisual(prompt:string){
 return new RegExp('\\b(?:keep|retain|preserve|leave|do not (?:change|replace|edit|generate|touch)|don\\u0027t (?:change|replace|edit|generate|touch)|without (?:changing|replacing|editing))\\b[^.!?\\n]{0,130}\\b'+visualWord+'\\b','i').test(prompt)
 ||new RegExp('\\b'+visualWord+'\\b[^.!?\\n]{0,40}\\b(?:unchanged|as (?:it|they) (?:is|are)|the same)\\b','i').test(prompt)
 ||new RegExp('\\b(?:no (?:new )?|without (?:an? )?)'+visualWord+'\\b','i').test(prompt);
}
export function requestsVisual(prompt:string,editing=false){
 if(preservesVisual(prompt))return false;
 if(editing)return new RegExp('\\b(?:replace|change|update|add|generate|create|include|design|make|produce|draw|render)\\b(?:(?!\\b(?:subject|headline|title|body|text|copy|button|link|layout|preview|name|audience)\\b)[^.!?\\n]){0,65}\\b'+visualWord+'\\b','i').test(prompt);
 return new RegExp('\\b'+visualWord+'\\b','i').test(prompt)&&/\b(create|generate|design|add|include|make|with|show|produce|replace|change|update|draw|render)\b/i.test(prompt);
}
// Precisely worded single-field edits must not rely on a model confusing an email
// subject with a visible design headline. Keep the user's explicit value intact.
export function exactTextEdit(prompt:string):{field:string;value:string}|null{
 const m=prompt.trim().match(/^(?:please\s+)?(?:change|set|update|replace)\s+(?:only\s+|just\s+)?(?:the\s+)?(subject(?: line)?|(?:email |hero |main |visible )?headline|(?:design )?title|preheader|preview text|button label|template name|campaign name)\s+(?:to|with)\s+(.+)$/is);
 if(!m)return null;
 const value=m[2].replace(/\s*[.!?]\s+(?:keep|leave|retain|preserve|do not|don't)\s+[\s\S]*$/i,'').trim().replace(/^["“']([\s\S]*)["”']$/,'$1').replace(/[.]$/,'');
 if(!value||/\b(?:and (?:change|update|set|replace|add|remove|include|make|rewrite|generate)|also (?:change|update|set|replace|add|remove))\b/i.test(value))return null;
 const label=m[1].toLowerCase(),field=label.startsWith('subject')?'subject':label.includes('headline')||label.includes('title')?'title':label==='preheader'||label==='preview text'?'preview':label==='button label'?'buttonLabel':'name';
 return {field,value};
}
export function normalizeSchedule(v:unknown,now=Date.now()){
 const s=clean(v,50);if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})$/.test(s))return undefined;
 const t=Date.parse(s);return Number.isFinite(t)&&t>now&&t<now+366*86400000?new Date(t).toISOString():undefined;
}
export function toCampaign(plan:AiPlan,brand:BrandIdentity,tags:string[],prompt:string,imageUrl?:string):AiCampaign{
 const subject=oneLine(plan.subject,250)||oneLine(plan.title,180)||oneLine(plan.name,140),body=clean(plan.body,30000);
 if(!subject||!body)throw Error('AI did not provide a complete email. Try giving it more detail.');
 const category=clean(plan.category,100).toLowerCase();
 const template=selectLayout(plan,category);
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
 for(const url of links.filter(u=>u!==buttonUrl&&u!==imageUrl).slice(0,MAX_BLOCKS-blocks.length)){
  const isVideo=/^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|vimeo\.com)\//i.test(url);
  const isPhoto=/\.(?:png|jpe?g|webp|gif)(?:\?|$)/i.test(url)&&webLink(url,true);
  if(isVideo)blocks.push({...newBlock('video'),href:url,title:'Watch video'});
  else if(isPhoto)blocks.push({...newBlock('image'),src:url,href:url,alt:'Campaign image'});
  else blocks.push({...newBlock('link'),href:url,title:'Learn more'});
 }
 // Treat suggestion as a reviewable schedule, never a queued send.
 const scheduledAt=/\b(schedule|send|deliver|tomorrow|at \d|on \w+day|next (?:week|month))\b/i.test(prompt)?normalizeSchedule(plan.scheduledAt):undefined;
 return {id:crypto.randomUUID(),name:oneLine(plan.name,140)||subject,subject,body,preview:oneLine(plan.preview,180),segment,status:'Draft',date:'',suggestedSchedule:scheduledAt,design:{...defaultDesign(template),accent:safeColor(plan.accent,safeColor(brand.color,template.accent)),title:oneLine(plan.title,180)||subject,kicker:oneLine(plan.kicker,120),buttonLabel:buttonUrl?buttonLabel:'',buttonUrl,blocks}};
}
export function toSequence(plan:AiPlan):AiSequence{
 const steps=Array.isArray(plan.steps)?plan.steps.slice(0,5).map(s=>({subject:oneLine(s?.subject,250),body:clean(s?.body,15000),days:Number.isInteger(s?.days)?Math.min(365,Math.max(0,s.days)):0})).filter(s=>s.subject&&s.body):[];
 if(!steps.length)throw Error('AI did not provide complete follow-up emails.');
 return {id:crypto.randomUUID(),name:oneLine(plan.name,140)||'AI follow-up sequence',trigger:'Manual enrolment',steps};
}

const layoutIds=['welcome','journal','launch','offer','event','property','insight','thanks','reconnect','seasonal','team','milestone'];
export function selectLayout(plan:AiPlan,category=clean(plan.category,100).toLowerCase()){
 const id=clean(plan.layout,100);
 return templates.find(t=>layoutIds.includes(id)&&t.id===id)||templates.find(t=>[t.id,t.tag,t.name].some(k=>k.toLowerCase()===category))||templates.find(t=>t.id==='journal')||templates[0];
}
export const aiLayouts=templates.filter(t=>layoutIds.includes(t.id)).map(t=>({id:t.id,kind:t.layout,palette:t.accent,description:t.description}));
export function toSavedTemplate(plan:AiPlan,brand:BrandIdentity,prompt:string,imageUrl?:string):SavedTemplate{
 const c=toCampaign(plan,brand,[],prompt,imageUrl);
 return {id:c.id,name:c.name,subject:c.subject,preview:c.preview,body:c.body,category:oneLine(plan.category,100)||'Custom',description:oneLine(plan.description,220)||'Designed with Hamthel AI',design:c.design,createdAt:new Date().toISOString()};
}
export function isSavedTemplate(v:unknown):v is SavedTemplate{
 if(!v||typeof v!=='object')return false;const x=v as SavedTemplate;
 return ['id','name','subject','preview','body','category','description','createdAt'].every(k=>typeof x[k as keyof SavedTemplate]==='string')&&!!x.design&&['templateId','title','kicker','buttonLabel','buttonUrl','accent'].every(k=>typeof x.design[k as keyof EmailDesign]==='string')&&validMediaDesign(x.design);
}
export function useSavedTemplate(t:SavedTemplate):AiCampaign{
 return {id:crypto.randomUUID(),name:t.name,subject:t.subject,preview:t.preview,body:t.body,segment:CHOOSE_AUDIENCE,status:'Draft',date:'',design:{...t.design,blocks:mediaBlocks(t.design).map(b=>({...b,id:crypto.randomUUID()}))}};
}
export const isEditRequest=(prompt:string)=>/\b(edit|revise|update|change|rewrite|improve|shorten|lengthen|polish|replace|add|remove|adjust|modify|correct|fix|make|turn|refine|redesign|keep|translate|switch|use|set|include|simplify|extend)\b/i.test(prompt);
function changed(plan:AiPlan,key:string){return Array.isArray(plan.changes)&&plan.changes.includes(key)}
export function editCampaign(target:DraftForAI,plan:AiPlan,brand:BrandIdentity,tags:string[],prompt:string,imageUrl?:string):AiCampaign{
 if(!isEditRequest(prompt))throw Error('Please explicitly ask to edit the selected draft.');
 const original=target.design||{...defaultDesign(templates[0]),title:'',kicker:'',buttonLabel:'',accent:brand.color};
 let design={...original,blocks:mediaBlocks(original)};
 const c={...target,status:'Draft' as const,design};
 if(changed(plan,'name')&&oneLine(plan.name,140))c.name=oneLine(plan.name,140);
 if(changed(plan,'subject')&&oneLine(plan.subject,250))c.subject=oneLine(plan.subject,250);
 if(changed(plan,'preview')&&typeof plan.preview==='string')c.preview=oneLine(plan.preview,180);
 if(changed(plan,'body')&&clean(plan.body,30000))c.body=clean(plan.body,30000);
 if(changed(plan,'layout'))design.templateId=selectLayout(plan).id;
 if(changed(plan,'accent'))design.accent=safeColor(plan.accent,original.accent);
 if(changed(plan,'title')&&typeof plan.title==='string')design.title=oneLine(plan.title,180);
 if(changed(plan,'kicker')&&typeof plan.kicker==='string')design.kicker=oneLine(plan.kicker,120);
 if(changed(plan,'buttonLabel')&&typeof plan.buttonLabel==='string')design.buttonLabel=oneLine(plan.buttonLabel,80);
 if(changed(plan,'buttonUrl')){
  const allowed=new Set([...commandLinks(prompt),webLink(original.buttonUrl),...BRAND_LINKS.map(([k])=>webLink(brand[k]))].filter(Boolean));
  const url=webLink(plan.buttonUrl);if(url&&allowed.has(url))design.buttonUrl=url;
 }
 if(changed(plan,'segment')&&/\b(audience|subscribers|contacts|recipients|send to|customers|segment|tag|everyone)\b/i.test(prompt)){
  const segment=clean(plan.segment,150);const found=tags.find(t=>t.toLowerCase()===segment.toLowerCase());
  if(found) c.segment=found;
  else if(segment==='All subscribers'&&/\b(all (?:subscribers|contacts|customers|recipients)|everyone|entire (?:list|audience))\b/i.test(prompt))c.segment=segment;
  else if(segment===CHOOSE_AUDIENCE)c.segment=segment;
 }
 if(changed(plan,'scheduledAt')&&/\b(schedule|send|deliver|tomorrow|at \d)\b/i.test(prompt)){const schedule=normalizeSchedule(plan.scheduledAt);if(schedule)c.suggestedSchedule=schedule;}
 if(imageUrl&&webLink(imageUrl,true)&&requestsVisual(prompt,true)){
  const block={...newBlock('image'),src:imageUrl,alt:'AI-generated campaign visual',placement:'above' as const};
  const old=design.blocks.findIndex(b=>b.type==='image');
  if(old>=0&&/\b(replace|change|update|new image|redesign)\b/i.test(prompt))design.blocks=design.blocks.map((b,i)=>i===old?block:b);
  else if(design.blocks.length<MAX_BLOCKS)design.blocks=[block,...design.blocks];
 }
 // Only explicitly provided URLs are added as media. Existing media otherwise remains intact.
 for(const url of commandLinks(prompt).filter(u=>u!==design.buttonUrl&&!design.blocks.some(b=>b.href===u||b.src===u))){
  if(design.blocks.length>=MAX_BLOCKS)break;
  if(/^https?:\/\/(?:www\.)?(?:youtube\.com|youtu\.be|vimeo\.com)\//i.test(url))design.blocks.push({...newBlock('video'),href:url,title:'Watch video'});
  else if(/\.(?:png|jpe?g|webp|gif)(?:\?|$)/i.test(url)&&webLink(url,true)){if(requestsVisual(prompt,true))design.blocks.push({...newBlock('image'),src:url,alt:'Campaign image'});}
  else design.blocks.push({...newBlock('link'),href:url,title:'Learn more'});
 }
 return c;
}
export function editSavedTemplate(target:SavedTemplate,plan:AiPlan,brand:BrandIdentity,prompt:string,imageUrl?:string):SavedTemplate{
 const c=editCampaign({...target,segment:CHOOSE_AUDIENCE,status:'Draft',date:''},plan,brand,[],prompt,imageUrl);
 return {...target,name:c.name,subject:c.subject,preview:c.preview,body:c.body,design:c.design,category:changed(plan,'category')?oneLine(plan.category,100)||target.category:target.category,description:changed(plan,'description')?oneLine(plan.description,220)||target.description:target.description};
}
export function editSequence(target:AiSequence,plan:AiPlan,prompt:string):AiSequence{
 if(!isEditRequest(prompt))throw Error('Please explicitly ask to edit the selected sequence.');
 const name=changed(plan,'name')?oneLine(plan.name,140)||target.name:target.name;
 const steps=changed(plan,'steps')?toSequence(plan).steps:target.steps;
 return {...target,name,steps};
}
