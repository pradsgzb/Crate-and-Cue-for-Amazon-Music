"""Build an allowlisted MV3 ZIP. Run python scripts/package.py --help."""
import argparse
import json
from pathlib import Path
import re
from zipfile import ZipFile, ZIP_DEFLATED

root = Path(__file__).resolve().parents[1]
args = argparse.ArgumentParser(description=__doc__)
args.add_argument('--output', type=Path, default=root / 'dist' / 'Crate-and-Cue.zip')
args.add_argument('--guided-amazon', action='store_true', help='Use guided workflows on all players')
args.add_argument('--spotify-client', default='', help='Approved Spotify OAuth client ID, never a secret')
args.add_argument('--youtube-client', default='', help='Verified Google Chrome extension OAuth client ID')
options = args.parse_args()
if options.spotify_client and not re.fullmatch(r'[a-fA-F0-9]{32}', options.spotify_client):
    args.error('Check the Spotify client ID.')
if options.youtube_client and not re.fullmatch(r'[A-Za-z0-9-]+\.apps\.googleusercontent\.com', options.youtube_client):
    args.error('Check the YouTube client ID.')
manifest = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))
config = (root / 'core/config.js').read_text(encoding='utf-8')
background = (root / 'background.js').read_text(encoding='utf-8')
files = {'vendor/LICENSE','features/studio/generic.js','guide.html','guide.css','guide.js','background.js'}
if options.guided_amazon:
    manifest['content_scripts'] = [g for g in manifest['content_scripts'] if 'collector.js' not in g['js']]
    config = config.replace('amazonTools: true', 'amazonTools: false').replace('youtubeTools: true', 'youtubeTools: false')
if options.spotify_client or options.youtube_client:
    manifest['permissions'].append('identity')
    background = "importScripts('connected/stage.js');\n" + background
    files.update('connected/' + part for part in ('stage.js','api.js','review.js','review.html'))
    if options.spotify_client:
        config = config.replace("spotify: ''", "spotify: '" + options.spotify_client + "'")
        manifest['host_permissions'] += ['https://accounts.spotify.com/*','https://api.spotify.com/*']
    if options.youtube_client:
        config = config.replace("youtube: ''", "youtube: '" + options.youtube_client + "'")
        manifest['host_permissions'].append('https://www.googleapis.com/*')
        manifest['oauth2'] = {'client_id':options.youtube_client, 'scopes':['https://www.googleapis.com/auth/youtube.force-ssl']}
files.update(manifest['icons'].values())
files.update(js for group in manifest['content_scripts'] for js in group['js'])
files.update(re.findall(r"importScripts\('([^']+)'\)",background))
overrides={'core/config.js':config,'background.js':background,
           'manifest.json':json.dumps(manifest, indent=2,ensure_ascii=False)+'\n'}
options.output.parent.mkdir(exist_ok=True,parents=True)
with ZipFile(options.output,'w',ZIP_DEFLATED,compresslevel=9) as out:
    for file in sorted(files.union(overrides)):
        data=overrides[file].encode() if file in overrides else (root/file).read_bytes()
        out.writestr(file,data)
with ZipFile(options.output) as archive:
    assert archive.testzip() is None
    print('Built',options.output,len(archive.namelist()),'files')
