'use strict';

for (const source of cueSources.definitions) {
  for (const origin of source.origins.slice(0,source.id==='amazon'?2:1)) {
    const a=document.createElement('a');
    a.href=origin; a.target='_blank'; a.rel='noreferrer noopener';
    a.style.setProperty('--accent',source.accent);
    a.textContent=source.name+(source.id==='amazon' ? (origin.endsWith('.in')?' · India':' · US'):'');
    document.getElementById('players').append(a);
  }
}
document.getElementById('support').href=cueConfig.support;
for (const suffix of ['amazon','amazon-data']) document.getElementById(suffix).hidden=!cueConfig.amazonTools;
for (const suffix of ['connected','account-data']) document.getElementById(suffix).hidden=!(cueConfig.spotify || cueConfig.youtube);
document.getElementById('youtube-tools').hidden=!cueConfig.youtubeTools;
