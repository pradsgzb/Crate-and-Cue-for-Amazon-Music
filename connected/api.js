'use strict';

const cueAPI = (() => {
  const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  async function spotifyToken() {
    const client_id=cueConfig.spotify, redirect_uri=chrome.identity.getRedirectURL('spotify');
    const state=crypto.randomUUID(), verifier=b64(crypto.getRandomValues(new Uint8Array(64)));
    const challenge=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));
    const params=new URLSearchParams({client_id,redirect_uri,state,scope:'playlist-modify-private',
      response_type:'code',code_challenge_method:'S256',code_challenge:challenge,show_dialog:'true'});
    const redirect=await chrome.identity.launchWebAuthFlow({url:'https://accounts.spotify.com/authorize?'+params,interactive:true});
    if (!redirect) throw Error('Spotify authorization canceled.');
    const result=new URL(redirect), code=result.searchParams.get('code');
    if (result.origin+result.pathname!==redirect_uri || result.searchParams.get('state')!==state || !code)
      throw Error('Spotify authorization canceled or invalid.');
    const exchange=await fetch('https://accounts.spotify.com/api/token',{method:'POST',credentials:'omit',redirect:'error',
      signal:AbortSignal.timeout(15000),body:new URLSearchParams({client_id,redirect_uri,code,code_verifier:verifier,grant_type:'authorization_code'})});
    if (!exchange.ok) throw Error('Spotify authorization failed. Check app access and redirect settings.');
    const token=await exchange.json();
    if (!token.access_token || !token.scope?.split(' ').includes('playlist-modify-private'))
      throw Error('Spotify did not grant private playlist access.');
    return token.access_token;
  }
  async function connect(provider) {
    if (!cueConfig[provider]) throw Error('The publisher has not configured this integration.');
    if (provider==='spotify') return spotifyToken();
    if (provider==='youtube') {
      const result=await chrome.identity.getAuthToken({interactive:true});
      if (!result.token) throw Error('Google authorization canceled.');
      return result.token;
    }
    throw Error('Unsupported service.');
  }
  async function create({provider,name,links},token,progress,signal) {
    const spotify=provider==='spotify';
    if (!['spotify','youtube'].includes(provider) || !links.length || !token) throw Error('Missing account or songs.');
    const origin=spotify?'https://open.spotify.com':'https://music.youtube.com';
    const ids=links.map(link=>{
      if (!link || cueSources.result(link,origin,'track')!==link) throw Error('Invalid track link.');
      const url=new URL(link);
      return spotify ? 'spotify:track:'+url.pathname.split('/').pop():url.searchParams.get('v');
    });
    const base=spotify?'https://api.spotify.com/v1/':'https://www.googleapis.com/youtube/v3/';
    async function post(path,body) {
      signal.throwIfAborted();
      const response=await fetch(base+path,{method:'POST',credentials:'omit',redirect:'error',
        headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),
        signal:AbortSignal.any([signal,AbortSignal.timeout(25000)])});
      if (!response.ok) {
        const after=response.headers.get('Retry-After');
        throw Error('Service returned '+response.status+(response.status===429 && after ? '. Retry after '+after+' seconds.' :
          '. Check account access and API quota.'));
      }
      return response.json();
    }
    const created=spotify ? await post('me/playlists',{name,public:false}) :
      await post('playlists?part=snippet,status',{snippet:{title:name},status:{privacyStatus:'private'}});
    if (!/^[\w-]+$/.test(created.id || '') || (spotify ? created.public!==false : created.status?.privacyStatus!=='private'))
      throw Error('Could not verify private visibility. No tracks were submitted.');
    const url=origin+(spotify?'/playlist/':'/playlist?list=')+created.id;
    progress(url,0);
    const step=spotify?100:1;
    for (let i=0;i<ids.length;i+=step) {
      if (spotify) await post('playlists/'+created.id+'/items',{uris:ids.slice(i,i+step)});
      else await post('playlistItems?part=snippet',{snippet:{playlistId:created.id,resourceId:{kind:'youtube#video',videoId:ids[i]}}});
      progress(url,Math.min(i+step,ids.length));
    }
    return url;
  }
  return {connect,create};
})();
