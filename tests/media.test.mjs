import test from 'node:test';
import assert from 'node:assert/strict';
import {templates,defaultDesign,renderEmail} from '../src/templates.ts';
import {newBlock,validMediaDesign,validBrandSettings} from '../src/email-media.ts';
import {validateImageUpload} from '../backend/media.ts';
import {textForRecipient,validateMessage} from '../backend/delivery-core.ts';
const identity={company:'Hamthel & Co',address:'Lagos, Nigeria',color:'#123456',logoUrl:'https://example.com/logo.png',tagline:'Creating value',website:'https://example.com',instagram:'https://example.com/social'};
const design={...defaultDesign(templates[0]),blocks:[{...newBlock('image'),placement:'above',src:'https://example.com/photo.jpg',href:'https://example.com/news',alt:'A photo',caption:'New property'},{...newBlock('video'),src:'https://example.com/poster.jpg',href:'https://example.com/watch',title:'Watch our film'},{...newBlock('link'),title:'Our website',href:'https://example.com/details'},{...newBlock('button'),href:'https://example.com/action'},{...newBlock('text'),text:'Text & [Learn](https://example.com/learn)'},newBlock('divider')]};
test('all 212 layouts use the brand kit and content blocks in recipient rendering',()=>{
 for(const t of templates){const html=renderEmail({...t,body:'Body [Link](https://example.com/body)',design:{...defaultDesign(t),blocks:design.blocks}},identity,{name:'Reader',unsubscribeUrl:'https://example.com/unsubscribe'});
 for(const s of ['logo.png','photo.jpg','poster.jpg','https://example.com/watch','https://example.com/action','https://example.com/details','Creating value','https://example.com/social','https://example.com/body','https://example.com/learn','https://example.com/unsubscribe'])assert.ok(html.includes(s),s);
 assert.ok(html.indexOf('photo.jpg')<html.indexOf('Body '));assert.ok(html.indexOf('poster.jpg')>html.indexOf('Body '));assert.doesNotMatch(html,/<(?:script|video|iframe)\b/i);
 }
});
test('plain-text delivery includes all destinations and company links',()=>{const txt=textForRecipient({body:'Hello {{name}}',design},identity,'Reader','https://example.com/unsubscribe');assert.match(txt,/https:\/\/example.com\/watch/);assert.match(txt,/https:\/\/example.com\/news/);assert.match(txt,/Creating value/);assert.match(txt,/Unsubscribe:/)});
test('validates new options and rejects injected markup and URLs',()=>{assert.ok(validMediaDesign(design));assert.ok(validBrandSettings(identity));assert.equal(validMediaDesign({blocks:Array(21).fill(design.blocks[0])}),false);assert.equal(validMediaDesign({blocks:[{...design.blocks[0],src:{}}]}),false);assert.throws(()=>validateMessage({subject:'Hi',body:'Hi',design:{...design,blocks:[{}]}}));const html=renderEmail({body:'<script>alert(1)</script>',design:{...design,blocks:[{...newBlock('image'),src:'javascript:alert(1)'},{...newBlock('video'),href:'data:text/html,test'},{...newBlock('text'),text:'<img src=x onerror=alert(1)>'}]}},{...identity,logoUrl:'data:text/html,test'});assert.doesNotMatch(html,/src="javascript:|href="data:|<script>|<img src=x/);assert.match(html,/&lt;script&gt;/)});
test('upload validator checks size and image signature',()=>{const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/ZJ0AAAAASUVORK5CYII=';assert.equal(validateImageUpload({mime:'image/png',data:png}).ext,'png');assert.throws(()=>validateImageUpload({mime:'image/svg+xml',data:png}));assert.throws(()=>validateImageUpload({mime:'image/jpeg',data:png}));assert.throws(()=>validateImageUpload({mime:'image/png',data:'A'.repeat(1600004)}))});

test('all official social links appear in HTML and plain text; blank or invalid links stay hidden',()=>{
 const brand={...identity,secondaryColor:'#e6b12f',youtube:'https://www.youtube.com/@hamthelholdingslimited',tiktok:'https://www.tiktok.com/@hamthelholdings',x:'https://x.com/HamthelHoldings',whatsapp:'https://wa.me/2349160000066',socialHub:'https://linktr.ee/hamthelholdings'};
 const html=renderEmail({body:'Hi',design},brand);
 for(const [key,label] of [['youtube','YouTube'],['tiktok','TikTok'],['x','X'],['whatsapp','WhatsApp'],['socialHub','All social links']]){assert.ok(html.includes(brand[key]));assert.ok(textForRecipient({body:'Hi',design},brand,'Reader','https://example.com/unsubscribe').includes(label+': '+brand[key]));}
 assert.ok(html.includes('#e6b12f'));
 assert.equal(validBrandSettings({...brand,secondaryColor:'red'}),false);
 const safe=renderEmail({body:'Hi'},{...brand,youtube:'javascript:alert(1)',tiktok:''});assert.doesNotMatch(safe,/javascript:alert|>YouTube<|>TikTok</);
});
