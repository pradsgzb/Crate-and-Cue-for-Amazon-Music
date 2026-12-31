"""Shared, offline MV3 worker and content-script harness for YouTube Music."""
import json, os, re
from pathlib import Path

ROOT = Path(os.environ.get('CUE_BUILD',Path(__file__).resolve().parents[1]))
ORIGIN = 'https://music.youtube.com'
manifest = json.loads((ROOT/'manifest.json').read_text())
src = '\n;\n'.join((ROOT/f).read_text() for g in manifest['content_scripts'] if ORIGIN+'/*' in g['matches'] for f in g['js'])
worker = (ROOT/'background.js').read_text()
worker = re.sub(r"importScripts\('([^']+)'\);",lambda m:(ROOT/m[1]).read_text()+'\n;',worker)
# Load the worker in a separate closure. This test uses a single initiating
# tab ID across navigations, like Chrome. The helper only renders player pages.
BOOT = r"""([worker,src])=>{
 const area=store=>({
  async get(keys){const a=JSON.parse(store.db||'{}');return Object.fromEntries([].concat(keys??Object.keys(a)).filter(k=>Object.hasOwn(a,k)).map(k=>[k,a[k]]))},
  async set(values){store.db=JSON.stringify({...JSON.parse(store.db||'{}'),...values})},
  async remove(keys){const a=JSON.parse(store.db||'{}');for(const k of [].concat(keys))delete a[k];store.db=JSON.stringify(a)}
 });
 const listeners=[];
 let receive;
 const backend={storage:{local:area(localStorage),session:area(sessionStorage)},
    action:{onClicked:{addListener(){}}},tabs:{onRemoved:{addListener(){}},sendMessage:async()=>({alive:true})},
    runtime:{onMessage:{addListener(fn){receive=fn}}}};
 new Function('chrome',worker)(backend);
 const api={storage:{...backend.storage,onChanged:{addListener(){}}},
   runtime:{getManifest:()=>({version:__VERSION__}),onMessage:{addListener(fn){listeners.push(fn)}},
    sendMessage:msg=>new Promise(resolve=>receive(structuredClone(msg),{documentId:'main',frameId:0,tab:{id:1},url:location.href},resolve))}};
 const attach=Element.prototype.attachShadow;
 Element.prototype.attachShadow=function(opts){const root=attach.call(this,opts);if(this.tagName==='ASIDE')window.panel=root;return root;};
 window.$=id=>panel.getElementById(id);
 window.fill=(id,v)=>{const e=$(id);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));};
 window.confirm=msg=>{(window.prompts??=[]).push(msg);return !window.decline};
 return new Function('chrome',src+'\nreturn cueReady;')(api).then(()=>new Promise(resolve=>{
   for(const fn of listeners)fn({op:'showPanel'},{},resolve);
 }));
}"""
BOOT = BOOT.replace('__VERSION__', json.dumps(manifest['version']))
STYLE="""<meta charset="utf-8"><style>ytmusic-playlist-shelf-renderer,ytmusic-playlist-add-to-option-renderer,ytmusic-responsive-list-item-renderer,ytmusic-guide-entry-renderer,ytmusic-responsive-header-renderer,ytmusic-playlist-form,ytmusic-menu-popup-renderer,ytmusic-add-to-playlist-renderer,ytmusic-confirm-dialog-renderer,yt-formatted-string{display:block}</style>"""


def install_search(context):
    """Play the site's Enter handler for the older full-navigation fixtures."""
    context.add_init_script("""window.addEventListener('load',()=>{
      const mount=()=>{
      if(location.origin!=='https://music.youtube.com')return;
      let input=document.querySelector('ytmusic-search-box input#input');
      if(!input){
        const box=document.createElement('ytmusic-search-box');
        box.setAttribute('role','search');
        box.innerHTML='<input id="input" role="combobox">';
        document.body.prepend(box);
        input=box.firstElementChild;
      }
      input.addEventListener('keydown',e=>{
        if(e.key==='Enter' && input.value) {
          e.preventDefault();
          location.assign('/search?q='+encodeURIComponent(input.value));
        }
      });
      };
      mount();
      new MutationObserver(()=>{if(!document.querySelector('ytmusic-search-box'))mount()})
        .observe(document.body,{childList:true});
    })""")

def approve_review(page):
    """Explicitly review the read-only plan before exercising the native writer."""
    page.wait_for_function("!!$('approve-missing') || !$('import').disabled",timeout=42000)
    if not page.evaluate("!!$('approve-missing')"):
        return False
    page.evaluate("""()=>{
      for(const c of $('destination-review').querySelectorAll('input[type=checkbox]:not(:checked)'))c.click();
      if(window.decline||$('approve-missing').disabled)$('cancel-plan').click();
      else $('approve-missing').click();
    }""")
    return True
