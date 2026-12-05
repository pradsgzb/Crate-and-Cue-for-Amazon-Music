// Page-console access to the album results explicitly selected in this tab.
(() => {
  const rows = () => {
    try { return JSON.parse(document.getElementById('am-album-collector-report')?.textContent || '[]'); }
    catch { return []; }
  };
  const urls = () => [...new Set(rows().filter(row => row.status === 'matched' && row.url).map(row => row.url))];
  if (!window.amazonMusicImportLog) {
    window.amazonMusicImportLog = () => sessionStorage.getItem('amazonMusic.import.latest') || '';
  }
  for (const [key, get] of Object.entries({amazonAlbumReport: rows, amazonAlbumUrls: urls, amazonAlbumUrlText: () => urls().join('\n')}))
    Object.defineProperty(window, key, {get, configurable: true});
})();
