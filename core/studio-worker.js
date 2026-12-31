'use strict';
// No workbook bytes or cross-player drafts are sent to a network service.
const cueStudioWorker = (() => {
  const limit = 8 * 1024 * 1024;
  function verifyZip(u) {
    if (u[0] !== 80 || u[1] !== 75) return;
    const d = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let end = u.length - 22;
    while (end >= 0 && d.getUint32(end, true) !== 0x06054b50) end--;
    if (end < 0) throw Error('Incomplete workbook archive.');
    let p = d.getUint32(end + 16, true),
      total = 0,
      count = d.getUint16(end + 10, true);
    if (!count || count > 1500) throw Error('Workbook contains too many parts.');
    for (let i = 0; i < count; i++) {
      if (p + 46 > end || d.getUint32(p, true) !== 0x02014b50) throw Error('Invalid workbook directory.');
      total += d.getUint32(p + 24, true);
      if (total > 48 * 1024 * 1024) throw Error('Workbook expands beyond 48 MiB. Split the file.');
      p += 46 + d.getUint16(p + 28, true) + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
    }
  }
  function workbook(msg) {
    if (msg.action === 'write') {
      const book = XLSX.utils.book_new();
      for (const sheet of msg.sheets) {
        const rows = sheet.rows.map((row) => row.map((v) => String(v ?? '')));
        const ws = XLSX.utils.aoa_to_sheet(rows);
        ws['!cols'] = rows[0].map(() => ({ wch: 22 }));
        XLSX.utils.book_append_sheet(book, ws, sheet.name);
      }
      return XLSX.write(book, { type: 'base64', bookType: 'xlsx', compression: true });
    }
    if (typeof msg.bytes !== 'string' || msg.bytes.length > Math.ceil(limit / 3) * 4)
      throw Error('Choose a workbook up to 8 MiB.');
    const u = Uint8Array.from(atob(msg.bytes), (x) => x.charCodeAt(0));
    if (!((u[0] === 80 && u[1] === 75) || (u[0] === 208 && u[1] === 207)))
      throw Error('Choose a genuine .xls or .xlsx workbook.');
    verifyZip(u);
    const book = XLSX.read(u, {
      type: 'array',
      sheetRows: 10002,
      cellFormula: true,
      cellHTML: false,
      bookVBA: false,
    });
    let cells = 0;
    return book.SheetNames.filter((name, i) => !book.Workbook?.Sheets?.[i]?.Hidden).map((name) => {
      const ws = book.Sheets[name],
        r = XLSX.utils.decode_range(ws['!fullref'] || ws['!ref'] || 'A1');
      cells += (r.e.r + 1) * (r.e.c + 1);
      if (r.e.r > 10000 || r.e.c > 127 || cells > 350000)
        throw Error('Split sheets above 10,000 tracks, 128 columns or 350,000 cells.');
      for (const k of Object.keys(ws))
        if (ws[k].f || ws[k].F)
          throw Error(name + ' ' + k + ' contains a formula. Paste values into a copy first.');
      return {
        name,
        rows: XLSX.utils.sheet_to_json(ws, { header: 1, raw: false, defval: '', blankrows: true }),
      };
    });
  }
  async function transfer(msg, sender) {
    const service = cueSources.detect(msg.origin);
    if (!service || !service.origins.includes(msg.origin) || !Array.isArray(msg.groups) || !msg.groups.length)
      throw Error('Choose a supported destination.');
    const groups = msg.groups.map((g) => {
      if (!g.name || !Array.isArray(g.songs) || !g.songs.length) throw Error('Empty source playlist.');
      // Explicit allowlist. Do not relay native DOM, storage or account information.
      const songs = g.songs.map((s) =>
        Object.fromEntries(
          [
            'songName',
            'artistName',
            'album',
            'version',
            'durationMs',
            'year',
            'language',
            'explicit',
            'isrc',
            'trackId',
            'provider',
            'market',
            'position',
            'invalid',
          ]
            .filter((k) => typeof s[k] === 'number' || typeof s[k] === 'string')
            .map((k) => [k, String(s[k]).slice(0, 512)])
        )
      );
      const target = {
        provider: service.id,
        market: service.id === 'amazon' ? new URL(msg.origin).hostname.split('.').at(-1) : '',
        newVisibility: 'private',
      };
      if (g.target?.provider === service.id && (!g.target.market || g.target.market === target.market))
        for (const k of ['playlistId', 'playlistUrl', 'ifMissing', 'newVisibility'])
          if (g.target[k]) target[k] = String(g.target[k]).slice(0, 500);
      return { name: String(g.name).slice(0, 250), mode: g.mode || 'addMissing', target, songs };
    });
    const packet = JSON.stringify({
      id: crypto.randomUUID(),
      from: cueSources.detect(sender.url).id,
      expires: Date.now() + 1800000,
      groups,
    });
    if (new TextEncoder().encode(packet).length > 2500000)
      throw Error('Split large transfers into smaller batches.');
    const tab = await chrome.tabs.create({ url: 'about:blank', active: false });
    try {
      await cueWorker.handle(
        { op: 'store', session: true, values: { 'studio.inbox': packet } },
        tab.id,
        msg.origin
      );
      await chrome.tabs.update(tab.id, {
        url: msg.origin + (service.id === 'youtube' ? '/library/playlists' : '/'),
        active: true,
      });
      return { count: groups.length };
    } catch (e) {
      await cueWorker.cleanup(tab.id);
      throw e;
    }
  }
  return { workbook, transfer };
})();
