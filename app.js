'use strict';

const cuePlayer = cueSources.detect(location.href);
let musicPanel;
function preparePanel() {
  if (musicPanel) return musicPanel;
  const guide = kind => root => mountGuide(root, cuePlayer, kind);
  const features = cuePlayer.id === 'amazon' && cueConfig.amazonTools ? [
    {id:'albums', label:'Album URLs', mount:root => mountAlbumCollector(root, {localStorage:cuePrefs, sessionStorage:cueSession})},
    {id:'playlists', label:'Playlist creator', mount:mountPlaylistCreator},
    {id:'guide', label:'Link queue', mount:guide('track')}
  ] : [
    {id:'albums', label:'Album URLs', mount:guide('album')},
    {id:'playlists', label:'Playlist builder', mount:guide('track')}
  ];
  musicPanel = createMusicPanel(features,cuePlayer);
  return musicPanel;
}
const cueReady = cueStorage.load().then(() => {
  if (cueSession.getItem('panel.open') === 'yes' || cueSession.getItem('amazonMusic.tools.albumRun')) preparePanel();
});
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.op !== 'showPanel') return;
  cueReady.then(() => {preparePanel().open(true); reply({open:true});}).catch(()=>reply({open:false}));
  return true;
});
