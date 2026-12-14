'use strict';

function cuePlayerFont(source) {
  // Reuse the player's active typeface without shipping fonts or fetching stylesheets.
  const surface = document.querySelector('main, [role="main"]') || document.body;
  const family = surface && getComputedStyle(surface).fontFamily.trim();
  if (!family || /^(?:"?Times New Roman"?|serif|monospace|system-ui|sans-serif)$/i.test(family) ||
      /[{};]|\b(?:icons?|symbols)\b/i.test(family) || family.length > 512) return source.font;
  return family + ', ' + source.font;
}

const cueTheme = `
  .shell {
    --text: #f4f7fb; --muted: #b1bed0; --field:#0d141f;
    --stroke: #364359; --surface:#192332;
    --soft:color-mix(in srgb,var(--accent) 14%,#152131);
    background:#101825; font-family:var(--player-font);
    border-color:color-mix(in srgb,var(--accent) 26%,#192532);
    box-shadow:0 18px 60px #050c1f66,0 2px 8px #0005;
    border-radius:19px; isolation:isolate;
  }
  :host([data-player=spotify]) .shell {--surface:#172727;--field:#0b171b;--stroke:#344b49;background:#0e1c20}
  :host([data-player=apple]) .shell {--surface:#272331;--field:#181521;--stroke:#4b4156;background:#201b29}
  :host([data-player=youtube]) .shell {--surface:#28242b;--field:#16161d;--stroke:#4b414b;background:#1d1a22}
  :host([data-player=jio]) .shell {--surface:#192c37;--field:#0b1b26;--stroke:#345461;background:#10222f}
  .brandbar {background:linear-gradient(104deg,var(--tint),transparent 97%); gap:5px; padding:12px 13px; min-height:64px;}
  .brand {flex:1 1 auto; min-width:0; outline-offset:3px;}
  .brand>div {min-width:0} .brand h1,#market {overflow:hidden;white-space:nowrap;text-overflow:ellipsis;}
  .brand h1 {font-size:17px; font-weight:750;letter-spacing:-.55px}
  #market {display:block; color:var(--accent);line-height:1.4;font-size:12px;margin-top:2px;font-weight:600;}
  .record,.mini-record {display:block;width:35px;height:35px;border:0;border-radius:50%;background:
    radial-gradient(circle,#0d1720 0 6%,var(--accent) 7% 17%,#152632 18% 31%,transparent 32%),
    repeating-radial-gradient(circle,#182b38 0 2px,#ffffff26 2px 3px),
    conic-gradient(from -22deg, #102a36,var(--accent),#142836 30%,#132532 54%,var(--accent),#152631 78%);
    box-shadow:0 0 0 1px var(--accent),0 3px 10px #0004;}
  #dock-side {font:600 11.5px var(--player-font);padding:6px;border-radius:8px;color:var(--muted);max-width:100px;}
  #minimize,#hide {min-height:28px;height:28px;width:27px;flex:none;background:transparent;
    padding:0;font-size:20px;font-weight:400;color:var(--muted);border:0;border-radius:6px;}
  #hide:hover,#minimize:hover{background:var(--soft);color:var(--accent)}
  nav {margin:10px 13px 2px;background:var(--field);border-color:var(--stroke);border-radius:12px;padding:4px}
  button {background:color-mix(in srgb,var(--stroke) 55%,var(--surface)); border-radius:9px;
    font-size:12px;padding:6px 10px;min-height:34px;transition:background-color .15s;}
  button.primary,button.primary:hover:enabled {background:var(--accent); color:#081b21;}
  button.primary:hover:enabled {filter:brightness(1.10);}
  button:hover:enabled {background:var(--soft);}
  button:disabled {border-color:var(--stroke);color:var(--muted);opacity:.55;filter:none;background:var(--field)}
  [role=tab]{font-size:12px;padding-inline:4px;}
  [role=tab][aria-selected=true]{background:var(--soft);border-color:transparent;color:var(--accent);}
  main {padding:12px 13px 13px;scrollbar-width:thin;}
  .field-card {border-radius:14px; border-color:color-mix(in srgb,var(--stroke) 80%,transparent);padding:13px;gap:10px;}
  .field-heading>label {font-size:14px;letter-spacing:-.18px}
  .utility {border-color:transparent;color:var(--accent);font-size:12px;}
  .hint,.status,.message,.check-option {font-size:12.5px;}
  .help {background:var(--field);border-color:var(--accent)}
  textarea,.active-input,.shell input[type=text],.shell input[type=url],#playlist-name{
    font:13.5px/1.52 var(--player-font);color:var(--text);background:var(--field);border:1px solid var(--stroke);
    border-radius:9px;padding:10px;min-width:0;max-width:100%;scrollbar-width:thin;
  }
  textarea::placeholder,input::placeholder {color:#98a9bc;opacity:1}
  textarea:focus-visible,select:focus-visible,input:focus-visible,button:focus-visible,a:focus-visible,
    .brand:focus-visible,#corner:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
  #albums,#playlist-json,.guide-input textarea {min-height:105px}
  #urls{color:var(--accent); min-height:64px}
  #logs,#import-log{font:12px/1.55 ui-monospace,Consolas,monospace;}
  #start,#import{flex:1 1 auto;}
  .actions {gap:6px}
  .status-line::before {background:var(--accent)}
  progress,progress::-webkit-progress-bar {height:6px;background:var(--stroke)}
  progress::-webkit-progress-value {border-radius:6px}
  .column-divider:hover,.column-divider:focus-visible,#rail:hover,#rail:focus-visible {background:var(--accent)}
  #dock-preview {border-color:var(--accent);background:color-mix(in srgb,var(--accent) 18%,transparent);}
  #corner{position:absolute;bottom:2px;right:2px;cursor:nwse-resize;min-height:15px;width:15px;padding:0;touch-action:none;
    background:repeating-linear-gradient(135deg,transparent 0 3px,var(--muted) 3px 4px);clip-path:polygon(100% 0,100% 100%,0 100%);border:0;}
  .cue-footer {flex:none;display:flex;align-items:center;justify-content:space-between;border-top:1px solid var(--stroke);padding:7px 15px;gap:8px}
  .cue-footer button,.cue-footer a{border:0;background:transparent;color:var(--muted);font:600 12px var(--player-font);min-height:27px;
    display:inline-flex;align-items:center;gap:6px;text-decoration:none;padding:3px 0;}
  .cue-footer a:hover,.cue-footer button:hover {color:var(--accent)}
  .cue-footer svg {width:15px;height:15px;stroke:var(--accent);fill:none;stroke-width:1.7}
  .data-box{flex:none;padding:10px 14px;display:grid;gap:10px;background:var(--surface);max-height:50%;overflow:auto}
  #storage-issue {color:#fecf89;font-size:12px;padding:6px 13px}
  .guide-input {--share:1}
  .guide-work {--share:3}
  .guide-input.collapsed{flex:none;padding-block:8px}
  .guide-input.collapsed > :not(.field-heading){display:none}
  .guide-input.collapsed .field-heading>label{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
  .dock-stack:has(> .guide-input.collapsed):not(:has(> :not(.guide-input):not([hidden]))) {flex:none}
  .guide-flow .message{color:var(--muted)}
  @container(min-width:680px){
    .guide-input.collapsed {align-self:stretch}
  }
  .guide-flow,.starter {display:flex;flex-direction:column;gap:10px;flex:1 0 auto}
  .starter {justify-content:center;align-items:center;min-height:170px;text-align:center;padding:16px;}
  .mini-record {width:50px;height:50px;margin:5px 0 9px}
  .starter .hint{max-width:240px}
  .now{padding:10px 12px;border-radius:10px;background:var(--soft);overflow-wrap:anywhere;}
  .now strong{font-size:15px;line-height:1.4;display:block}
  .eyebrow{font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:var(--accent);font-weight:700;margin-bottom:3px}
  .queue-list,.suggestions{overflow:auto;position:relative;max-height:198px;scrollbar-width:thin;display:grid;gap:4px;}
  .queue-row{display:grid;grid-template-columns:21px minmax(0,1fr) auto;align-items:center;gap:6px;border:1px solid transparent;
    text-align:left; background:var(--field);font-weight:500;min-height:38px;}
  .queue-row span:nth-child(2){overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
  .queue-row[aria-pressed=true] {background:var(--soft);border-color:var(--accent)}
  .queue-row small,.queue-row span:first-child{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
  .queue-row[data-saved=true] small {color:var(--accent)}
  .paste {display:flex;gap:6px}
  .paste input {flex:1}
  .paste button{flex:none}
  .suggestions button{text-align:left;font-weight:500}
  :host([data-mini=true]) .shell > :not(.brandbar), :host([data-mini=true]) #dock-side {display:none}
  :host([data-mini=true]) .brandbar {padding:8px 11px;min-height:55px;}
  :host([data-mini=true]) .brand h1 {font-size:15px}
  :host([data-mini=true]) .record {width:28px;height:28px}
  @container(max-width:370px){
    .brandbar {padding-inline:9px;gap:2px}.brand {gap:7px}.record{width:26px;height:26px}
    .brand h1{font-size:14px}#market{font-size:11px} #dock-side {max-width:83px}
    main{padding:8px}nav{margin-inline:8px} .field-card{padding:9px}
    [role=tab]{font-size:11.5px}
  }
  @container(max-width:295px){.record{display:none}.brand h1{font-size:13px}#dock-side{max-width:68px}}
  @media(max-height:660px){.field-card{gap:7px}.brandbar{min-height:53px;padding-block:8px}nav{margin-top:5px}}
  @media(prefers-reduced-motion:reduce){button{transition:none}}
`;
