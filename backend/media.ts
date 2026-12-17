import {DeliveryError} from './delivery-core.ts';
const BUCKET='mailroom-campaign-media';
const MAX_IMAGE=1200000, MAX_BYTES=100000000, MAX_ITEMS=250;
const mimeExt:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp'};
const validName=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|gif|webp)$/;
const fail=(status:number,message:string):never=>{throw new DeliveryError(status,message)};
export function validateImageUpload(body:any){
 const mime=body?.mime,data=body?.data;
 if(typeof mime!=='string'||!Object.hasOwn(mimeExt,mime)||typeof data!=='string'||data.length>Math.ceil(MAX_IMAGE/3)*4||(data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data)))return fail(400,'Choose a valid JPG, PNG, GIF or WebP image under 1.2 MB.');
 const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
 const str=(start:number,end:number)=>String.fromCharCode(...bytes.slice(start,end));
 const valid=mime==='image/png'?[137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v):mime==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:mime==='image/gif'?['GIF87a','GIF89a'].includes(str(0,6)):str(0,4)==='RIFF'&&str(8,12)==='WEBP';
 if(!valid||bytes.length>MAX_IMAGE||bytes.length<20)return fail(400,'The image file is invalid or exceeds 1.2 MB.');
 return {mime,bytes,ext:mimeExt[mime]};
}
type Ctx={dbUrl:string;secret:string;current:{id:string};limit:(key:string,max:number)=>Promise<void>};
export async function mediaAction(path:string,method:string,body:any,ctx:Ctx){
 if(!['media/upload','media/list'].includes(path))return undefined;
 if((path==='media/upload'&&method!=='POST')||(path==='media/list'&&method!=='GET'))return fail(405,'Method not allowed.');
 const upload=path==='media/upload'?validateImageUpload(body):null;
 await ctx.limit('media:'+ctx.current.id,40);
 const base=ctx.dbUrl+'/storage/v1';
 const request=(path:string,method='GET',body?:BodyInit,mime?:string)=>fetch(base+path,{method,headers:{Authorization:'Bearer '+ctx.secret,apikey:ctx.secret,...(mime?{'Content-Type':mime}:{})},body,redirect:'error'});
 const publicUrl=(name:string)=>base+'/object/public/'+BUCKET+'/'+name;
 const list=async()=>{
  const response=await request('/object/list/'+BUCKET,'POST',JSON.stringify({prefix:'',limit:MAX_ITEMS+1,offset:0,sortBy:{column:'created_at',order:'desc'}}),'application/json');
  if(!response.ok)return fail(502,'Media library is unavailable. Please try again.');
  const items=await response.json();if(!Array.isArray(items))return fail(502,'Media library is unavailable.');
  return items.filter((a:any)=>typeof a.name==='string'&&validName.test(a.name)).map((a:any)=>({name:a.name,url:publicUrl(a.name),size:Number(a.metadata?.size)||MAX_IMAGE,createdAt:String(a.created_at||'')}));
 };
 const info=await request('/bucket/'+BUCKET);
 if(!info.ok){
  let missing=info.status===404;try{const err=await info.json();missing=missing||String(err.statusCode)==='404'||/bucket not found/i.test(String(err.message||err.error))}catch{}
  if(!missing)return fail(502,'Media storage is unavailable. Please try again.');
  if(path==='media/list')return {assets:[]};
  const create=await request('/bucket','POST',JSON.stringify({id:BUCKET,name:BUCKET,public:true,file_size_limit:MAX_IMAGE,allowed_mime_types:Object.keys(mimeExt)}),'application/json');
  if(!create.ok){const retry=await request('/bucket/'+BUCKET);if(!retry.ok)return fail(502,'Could not initialize image storage. Please try again.');}
 }else{const bucket=await info.json();if(bucket.public!==true)return fail(503,'The marketing-image library is not configured for public images.');}
 const assets=await list();
 if(path==='media/list')return {assets};
 const {mime,bytes,ext}=upload!;
 if(assets.length>=MAX_ITEMS||assets.reduce((sum:number,a:{size:number})=>sum+a.size,0)+bytes.length>MAX_BYTES)return fail(413,'The shared media library has reached its storage limit.');
 const name=crypto.randomUUID()+'.'+ext;
 const r=await request('/object/'+BUCKET+'/'+name,'POST',bytes,mime);
 if(!r.ok)return fail(502,'Image upload failed. Please try again.');
 return {url:publicUrl(name)};
}
