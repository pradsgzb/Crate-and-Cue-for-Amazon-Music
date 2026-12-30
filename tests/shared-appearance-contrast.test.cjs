'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../features/page-export/appearance.js'),'utf8');
const l=c=>[.2126,.7152,.0722].reduce((sum,w,i)=>{const v=parseInt(c.slice(1+i*2,3+i*2),16)/255;return sum+w*(v<=.04045?v/12.92:((v+.055)/1.055)**2.4);},0);
const contrast=(a,b)=>(Math.max(l(a),l(b))+.05)/(Math.min(l(a),l(b))+.05);
const palettes=[...src.matchAll(/(\w+): \['[^']+', \[([^\]]+)\]\]/g)].map(m=>[m[1],[...m[2].matchAll(/#[0-9a-f]{6}/g)].map(x=>x[0])]);
assert.equal(palettes.length,11);
for(const [name,c] of palettes)test(name+' normal text, secondary text, accent links and primary button text reach 4.5:1',()=>{for(const bg of c.slice(0,3))for(const fg of [c[4],c[5],c[6]])assert.ok(contrast(fg,bg)>=4.5,`${fg} on ${bg}: ${contrast(fg,bg)}`);assert.ok(contrast(c[6],c[7])>=4.5);});
