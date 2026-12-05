'use strict';

const musicPanel = createMusicPanel([
  {id: 'albums', label: 'Album URLs', mount: mountAlbumCollector},
  {id: 'playlists', label: 'Playlist creator', mount: mountPlaylistCreator}
]);

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (msg?.op === 'showPanel') {
    musicPanel.open();
    reply({open: true});
  }
});
