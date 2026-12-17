export const BLOCK_TYPES=['image','video','text','link','button','divider'] as const;
export type BlockType=typeof BLOCK_TYPES[number];
export type EmailBlock={id:string;type:BlockType;placement:'above'|'below';title:string;text:string;src:string;href:string;alt:string;caption:string};
export type BrandIdentity={company:string;address:string;color:string;logoUrl?:string;tagline?:string;website?:string;instagram?:string;linkedin?:string;facebook?:string;tiktok?:string;youtube?:string;x?:string;whatsapp?:string;socialHub?:string;secondaryColor?:string};
export const BRAND_LINKS=[['website','Website'],['instagram','Instagram'],['linkedin','LinkedIn'],['facebook','Facebook'],['youtube','YouTube'],['tiktok','TikTok'],['x','X'],['whatsapp','WhatsApp'],['socialHub','All social links']] as const;
export const MAX_BLOCKS=20;
export const newBlock=(type:BlockType):EmailBlock=>({id:crypto.randomUUID(),type,placement:'below',title:type==='video'?'Watch video':type==='button'?'Learn more':'',text:'',src:'',href:'',alt:'',caption:''});
const escape=(s:string)=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]!));
export function webLink(value:unknown,secure=false):string {
  if(typeof value!=='string'||value.length>4096)return '';
  try {const u=new URL(value.trim());return (secure?u.protocol==='https:':['https:','http:'].includes(u.protocol))&&!u.username&&!u.password?u.href:''}catch{return ''}
}
const short=(v:unknown,n:number)=>typeof v==='string'&&v.length<=n;
function validBlock(b:any):b is EmailBlock{
 return !!b&&short(b.id,100)&&BLOCK_TYPES.includes(b.type)&&['above','below'].includes(b.placement)&&short(b.title,180)&&short(b.text,10000)&&short(b.src,4096)&&short(b.href,4096)&&short(b.alt,200)&&short(b.caption,500);
}
export function validMediaDesign(design:any){if(!design||design.blocks===undefined)return true;return Array.isArray(design.blocks)&&design.blocks.length<=MAX_BLOCKS&&design.blocks.every(validBlock)&&new Set(design.blocks.map((b:EmailBlock)=>b.id)).size===design.blocks.length}
export function validBrandSettings(settings:any){return !!settings&&(settings.secondaryColor===undefined||/^#[0-9a-f]{6}$/i.test(settings.secondaryColor))&&['logoUrl','tagline',...BRAND_LINKS.map(([k])=>k)].every(k=>settings[k]===undefined||short(settings[k],k==='tagline'?240:4096))}
export function mediaBlocks(design:any):EmailBlock[]{return Array.isArray(design?.blocks)?design.blocks.slice(0,MAX_BLOCKS).filter(validBlock):[]}
export function richText(s:string,accent:string){
 let out='',offset=0;
 for(const m of s.matchAll(/\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g)){const i=m.index!;out+=escape(s.slice(offset,i));const href=webLink(m[2]);out+=href?`<a href="${escape(href)}" style="color:${accent};text-decoration:underline">${escape(m[1])}</a>`:escape(m[0]);offset=i+m[0].length}
 return (out+escape(s.slice(offset))).replaceAll('\n','<br>');
}
const button=(href:string,label:string,accent:string,ink:string)=>`<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="${accent}" style="border-radius:5px"><a href="${escape(href)}" style="display:inline-block;padding:14px 22px;border:1px solid ${accent};border-radius:5px;color:${ink};font:700 14px/1.5 Arial,sans-serif;text-decoration:none">${escape(label)}</a></td></tr></table>`;
export function renderMediaRows(design:any,placement:EmailBlock['placement'],accent:string,ink:string,resolve:(s:string)=>string){
 return mediaBlocks(design).filter(b=>b.placement===placement).map(b=>{
  const src=webLink(b.src,true),href=webLink(b.href),title=resolve(b.title),caption=resolve(b.caption);
  const heading=title?`<h2 style="margin:0 0 12px;font:700 22px/1.3 Arial,sans-serif;color:#24332c">${escape(title)}</h2>`:'';
  const note=caption?`<p style="margin:10px 0 0;font:13px/1.5 Arial,sans-serif;color:#68746d">${richText(caption,accent)}</p>`:'';
  const pic=src?`<img src="${escape(src)}" width="520" alt="${escape(resolve(b.alt)||title||'Image')}" style="display:block;border:0;width:100%;max-width:520px;height:auto;border-radius:5px">`:'';
  const linkedPic=pic?(href?`<a href="${escape(href)}" style="display:block;text-decoration:none">${pic}</a>`:pic):'';
  let inner='';
  if(b.type==='image'&&src)inner=heading+linkedPic+note;
  if(b.type==='video'&&href)inner=heading+linkedPic+`<div style="padding-top:${src?12:0}px">${button(href,'▶ '+(title||'Watch video'),accent,ink)}</div>`+note;
  if(b.type==='text'&&(title||b.text))inner=heading+`<p style="margin:0;font:16px/1.8 Arial,sans-serif;color:#34443d;overflow-wrap:anywhere">${richText(resolve(b.text),accent)}</p>`;
  if(b.type==='link'&&href)inner=`<a href="${escape(href)}" style="font:600 16px/1.6 Arial,sans-serif;color:${accent};text-decoration:underline">${escape(title||href)}</a>`+note;
  if(b.type==='button'&&href)inner=button(href,title||'Learn more',accent,ink)+note;
  if(b.type==='divider')inner='<div style="border-top:1px solid #dce3df;height:1px;font-size:0">&nbsp;</div>';
  return inner?`<tr><td class="email-pad" style="padding:16px 40px">${inner}</td></tr>`:'';
 }).join('');
}
export function brandLogo(identity:BrandIdentity){
 const src=webLink(identity.logoUrl,true),href=webLink(identity.website);
 const name=`<span style="font:700 15px/1.6 Arial,sans-serif;letter-spacing:1px;overflow-wrap:anywhere">${escape(identity.company)}</span>`;
 const img=src?`<img src="${escape(src)}" width="184" alt="${escape(identity.company)}" style="display:block;max-width:184px;width:100%;height:auto;border:0">`:'';
 const tile=img?`<table role="presentation" cellspacing="0" cellpadding="0" style="display:inline-table;background:#ffffff;border-radius:8px;margin:0 0 12px"><tr><td bgcolor="#ffffff" style="padding:0 8px;text-align:center;border-radius:8px">${href?`<a href="${escape(href)}" style="display:inline-block;text-decoration:none">${img}</a>`:img}</td></tr></table><br>`:'';
 return tile+name;
}
export function brandFooter(identity:BrandIdentity){
 const links=BRAND_LINKS.map(([key,label])=>{const u=webLink(identity[key]);return u?`<a href="${escape(u)}" style="color:#33465d;font:700 12px/1.6 Arial,sans-serif;text-decoration:underline;display:inline-block;margin:6px 14px 6px 0">${label}</a>`:''}).filter(Boolean).join('');
 const line=typeof identity.secondaryColor==='string'&&/^#[0-9a-f]{6}$/i.test(identity.secondaryColor)?`<div style="width:40px;height:3px;background:${identity.secondaryColor};margin:12px 0 8px;font-size:0">&nbsp;</div>`:'';
 return (typeof identity.tagline==='string'&&identity.tagline?`<br><span>${escape(identity.tagline)}</span>`:'')+(links?`${line}<br><strong style="font:700 11px/1.5 Arial,sans-serif;color:#526459">Connect with us</strong><br>${links}`:'');
}
export function plainMedia(design:any,placement:EmailBlock['placement'],resolve:(s:string)=>string){
 return mediaBlocks(design).filter(b=>b.placement===placement&&b.type!=='divider').map(b=>{const href=webLink(b.href),src=webLink(b.src,true);return [resolve(b.title),resolve(b.text),resolve(b.alt),resolve(b.caption),href||src].filter(Boolean).join('\n')}).filter(Boolean).join('\n\n');
}
export function plainBrand(identity:BrandIdentity){return [identity.tagline,...BRAND_LINKS.map(([key,label])=>{const href=webLink(identity[key]);return href?label+': '+href:''})].filter(Boolean).join('\n')}
