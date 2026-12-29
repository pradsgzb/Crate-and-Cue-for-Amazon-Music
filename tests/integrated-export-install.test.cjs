const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const cp=require('node:child_process');
const root=path.resolve(__dirname,'..');
test('upgrade standalone registration, keep permissions and unrelated files, add anchor once',()=>{
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'cue-export-'));const dir=path.join(parent,'extension');fs.mkdirSync(dir);
 try{fs.cpSync(path.join(root,'features'),path.join(dir,'features'),{recursive:true});fs.copyFileSync(path.join(root,'install-page-export.cjs'),path.join(dir,'install-page-export.cjs'));
 const m={manifest_version:3,name:'Crate & Cue',version:'1.0.0',permissions:['storage'],content_scripts:[{matches:['https://music.amazon.in/*','https://open.spotify.com/*'],js:['collector.js','ui.js']},{matches:['https://music.amazon.in/*'],js:['features/page-export/engine.js','features/page-export/panel.js']}]};
 const original='function mountAlbumCollector(root, {sessionStorage, localStorage} = globalThis) {\n  return root;\n}\n';fs.writeFileSync(path.join(dir,'manifest.json'),JSON.stringify(m));fs.writeFileSync(path.join(dir,'collector.js'),original);
 for(let i=0;i<2;i++){cp.execFileSync(process.execPath,[path.join(dir,'install-page-export.cjs')]);const next=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json')));assert.deepEqual(next.permissions,m.permissions);assert.deepEqual(next.content_scripts[0],m.content_scripts[0]);assert.equal(next.content_scripts.length,2);assert.equal(next.content_scripts[1].js.length,3);assert.deepEqual(next.content_scripts[1].matches,['https://music.amazon.in/*']);assert.equal(fs.readFileSync(path.join(dir,'collector.js'),'utf8').match(/__cuePageExportAnchor/g).length,1);}
 assert.equal(fs.readFileSync(path.join(parent,'extension.before-integrated-export','collector.js'),'utf8'),original);
 }finally{fs.rmSync(parent,{recursive:true,force:true});}
});
