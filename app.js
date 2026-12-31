'use strict';

const cuePlayer = cueSources.detect(location.href);
let musicPanel;

// Composition root: UI is provider-independent; each provider supplies its own
// capabilities. The legacy Amazon workflow is retained until its migration.
function workspaceFeatures(source) {
  const adapter = globalThis.CueProviders?.get();
  const actions = globalThis.CueProviderActions?.get(source.id);
  const guide = kind => root => mountGuide(root, source, kind);
  const nativeBatch = kind => (root,context) => CueBatchView.mount(root,adapter,actions,{kind,...context});
  let features;
  if (source.id === 'amazon' && cueConfig.amazonTools) {
    features = [
      {id:'albums',label:'Album URLs',mount:root=>mountAlbumCollector(root,{localStorage:cuePrefs,sessionStorage:cueSession})},
      {id:'playlists',label:'Playlist creator',mount:mountPlaylistCreator},
      {id:'guide',label:'Link queue',mount:guide('track')}
    ];
  } else if (source.id === 'youtube' && cueConfig.youtubeTools) {
    features = [
      {id:'albums',label:'Album URLs',mount:(root,ctx)=>mountYouTubeTool(root,'album',ctx)},
      {id:'playlists',label:'Playlist creator',mount:(root,ctx)=>mountYouTubeTool(root,'song',ctx)},
      {id:'guide',label:'Link queue',mount:guide('track')}
    ];
  } else if (adapter && actions && globalThis.CueBatchView && source.id !== 'youtube') {
    features = [
      {id:'albums',label:'Album URLs',mount:nativeBatch('album'),embedded:true},
      {id:'playlists',label:'Playlist builder',mount:nativeBatch('song'),embedded:true},
      {id:'guide',label:'Link queue',mount:guide('track')}
    ];
  } else {
    features = [{id:'albums',label:'Album URLs',mount:guide('album')},
      {id:'playlists',label:'Playlist builder',mount:guide('track')}];
  }
  if (adapter && globalThis.CuePageExportView) features.push({id:'export',label:'Page Export',embedded:true,
    mount:root=>CuePageExportView.mount(root)});
  features.push({id:'studio',label:'Studio',embedded:true,mount:root=>cueStudio.mount(root,source,adapter)});
  return {features,adapter};
}
function preparePanel() {
  if (musicPanel) return musicPanel;
  const {features,adapter}=workspaceFeatures(cuePlayer);
  musicPanel=createMusicPanel(features,cuePlayer,{isPlaylist:()=>adapter?.isPlaylist(document)===true});
  return musicPanel;
}
const cueReady=cueStorage.load().then(()=>{
  if(cueSession.getItem('studio.inbox')){preparePanel().open(true);musicPanel.select('studio');return;}
  if(cueSession.getItem('panel.open')==='yes'||cueSession.getItem('amazonMusic.tools.albumRun'))preparePanel();
});
chrome.runtime.onMessage.addListener((msg,sender,reply)=>{
  if(msg?.op!=='showPanel')return;
  cueReady.then(()=>{preparePanel().open(true);reply({open:true});}).catch(error=>{console.error('Crate & Cue workspace failed to open',error);reply({open:false,error:error.message});});
  return true;
});
