'use strict';
/* =====================================================================
   SkyTrace — live flight tracker
   Data: airplanes.live (free, open, CORS-enabled — no API key needed)
   Map:  Leaflet + CARTO dark basemap
   ===================================================================== */

const CONFIG = {
  api: 'https://api.airplanes.live/v2/point', // /{lat}/{lon}/{radiusNm}
  refreshMs: 8000,
  maxRadiusNm: 250,            // airplanes.live per-query cap
  staleProjectionCapS: 30,     // stop dead-reckoning a plane after this long
  dropAfterMs: 20000,          // forget a plane unseen for this long
  defaultView: { lat: 51.1, lon: 4.2, zoom: 6 } // packed NW-Europe airspace
};

// Major hubs for the quick-jump buttons
const HUBS = [
  { name: 'London',     lat: 51.47, lon: -0.45, zoom: 8 },
  { name: 'Frankfurt',  lat: 50.04, lon:  8.56, zoom: 8 },
  { name: 'New York',   lat: 40.64, lon: -73.78,zoom: 8 },
  { name: 'Dubai',      lat: 25.25, lon: 55.36, zoom: 8 },
  { name: 'Delhi',      lat: 28.56, lon: 77.10, zoom: 8 },
  { name: 'Tokyo',      lat: 35.55, lon: 139.78,zoom: 8 },
  { name: 'Singapore',  lat:  1.36, lon: 103.99,zoom: 8 },
  { name: 'Los Angeles',lat: 33.94, lon: -118.41,zoom:8 }
];

/* ---------- ICAO 24-bit address → country (major allocations) ---------- */
const ICAO_RANGES = [
  [0x008000,0x00FFFF,'South Africa','🇿🇦'],[0x010000,0x017FFF,'Egypt','🇪🇬'],
  [0x018000,0x01FFFF,'Libya','🇱🇾'],[0x020000,0x027FFF,'Morocco','🇲🇦'],
  [0x028000,0x02FFFF,'Tunisia','🇹🇳'],[0x040000,0x040FFF,'Ethiopia','🇪🇹'],
  [0x058000,0x058FFF,'Nigeria','🇳🇬'],[0x0A0000,0x0A7FFF,'Algeria','🇩🇿'],
  [0x06A000,0x06AFFF,'Qatar','🇶🇦'],[0x0D0000,0x0D7FFF,'Mexico','🇲🇽'],
  [0x140000,0x1FFFFF,'Russia','🇷🇺'],[0x300000,0x33FFFF,'Italy','🇮🇹'],
  [0x340000,0x37FFFF,'Spain','🇪🇸'],[0x380000,0x3BFFFF,'France','🇫🇷'],
  [0x3C0000,0x3FFFFF,'Germany','🇩🇪'],[0x400000,0x43FFFF,'United Kingdom','🇬🇧'],
  [0x440000,0x447FFF,'Austria','🇦🇹'],[0x448000,0x44FFFF,'Belgium','🇧🇪'],
  [0x458000,0x45FFFF,'Denmark','🇩🇰'],[0x460000,0x467FFF,'Finland','🇫🇮'],
  [0x468000,0x46FFFF,'Greece','🇬🇷'],[0x478000,0x47FFFF,'Norway','🇳🇴'],
  [0x480000,0x487FFF,'Netherlands','🇳🇱'],[0x488000,0x48FFFF,'Poland','🇵🇱'],
  [0x490000,0x497FFF,'Portugal','🇵🇹'],[0x498000,0x49FFFF,'Czechia','🇨🇿'],
  [0x4B0000,0x4B7FFF,'Switzerland','🇨🇭'],[0x4B8000,0x4BFFFF,'Turkey','🇹🇷'],
  [0x4CA000,0x4CAFFF,'Ireland','🇮🇪'],[0x710000,0x717FFF,'Saudi Arabia','🇸🇦'],
  [0x718000,0x71FFFF,'South Korea','🇰🇷'],[0x738000,0x73FFFF,'Israel','🇮🇱'],
  [0x780000,0x7BFFFF,'China','🇨🇳'],[0x7C0000,0x7FFFFF,'Australia','🇦🇺'],
  [0x800000,0x83FFFF,'India','🇮🇳'],[0x840000,0x87FFFF,'Japan','🇯🇵'],
  [0x880000,0x887FFF,'Thailand','🇹🇭'],[0x896000,0x896FFF,'United Arab Emirates','🇦🇪'],
  [0x8A0000,0x8A7FFF,'Indonesia','🇮🇩'],[0xA00000,0xAFFFFF,'United States','🇺🇸'],
  [0xC00000,0xC3FFFF,'Canada','🇨🇦'],[0xC80000,0xC87FFF,'New Zealand','🇳🇿'],
  [0xE00000,0xE3FFFF,'Argentina','🇦🇷'],[0xE40000,0xE7FFFF,'Brazil','🇧🇷'],
  [0xE80000,0xE80FFF,'Chile','🇨🇱']
];
function hexCountry(hex){
  const n = parseInt(hex,16);
  if(isNaN(n)) return null;
  for(const r of ICAO_RANGES){ if(n>=r[0] && n<=r[1]) return {name:r[2],flag:r[3]}; }
  return {name:'Unknown',flag:'🏳️'};
}

/* ---------- altitude → colour ramp ---------- */
const ALT_STOPS = [
  [0,[255,90,90]],[10000,[255,174,52]],[20000,[255,230,109]],
  [28000,[95,227,154]],[38000,[54,211,255]],[45000,[139,156,255]]
];
const lerp = (a,b,t)=>Math.round(a+(b-a)*t);
const rgb  = c=>`rgb(${c[0]},${c[1]},${c[2]})`;
function altColor(a){
  if(a<=ALT_STOPS[0][0]) return rgb(ALT_STOPS[0][1]);
  for(let i=0;i<ALT_STOPS.length-1;i++){
    const [a0,c0]=ALT_STOPS[i],[a1,c1]=ALT_STOPS[i+1];
    if(a<=a1){const t=(a-a0)/(a1-a0);return rgb([lerp(c0[0],c1[0],t),lerp(c0[1],c1[1],t),lerp(c0[2],c1[2],t)]);}
  }
  return rgb(ALT_STOPS[ALT_STOPS.length-1][1]);
}

/* ---------- state ---------- */
const planes = new Map();   // hex -> plane
let selectedHex = null, hoveredHex = null;
let showTrails = true, showLabels = false, minAlt = 0;
let lastFetchOk = 0, fetching = false, statusState = 'connecting', statusErr = '';

/* ---------- map ---------- */
const map = L.map('map',{
  zoomControl:false, zoomAnimation:false, attributionControl:false,
  worldCopyJump:true, minZoom:3, maxZoom:12, preferCanvas:true
}).setView([CONFIG.defaultView.lat,CONFIG.defaultView.lon],CONFIG.defaultView.zoom);

L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  {subdomains:'abcd',maxZoom:19}).addTo(map);
L.control.zoom({position:'bottomright'}).addTo(map);

// translucent ring showing the live coverage radius
const coverageCircle = L.circle([CONFIG.defaultView.lat,CONFIG.defaultView.lon],{
  radius:1,color:'#2de2e6',weight:1,opacity:0.22,fill:false,dashArray:'3 7',interactive:false
}).addTo(map);

/* ---------- aircraft canvas ---------- */
const mapEl = document.getElementById('map');
const canvas = document.createElement('canvas');
canvas.id = 'planes-canvas';
mapEl.appendChild(canvas);
const ctx = canvas.getContext('2d');
let cssW = 0, cssH = 0;
function sizeCanvas(){
  const r = mapEl.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  cssW = r.width; cssH = r.height;
  canvas.width = Math.round(cssW*dpr);
  canvas.height = Math.round(cssH*dpr);
  canvas.style.width = cssW+'px';
  canvas.style.height = cssH+'px';
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
window.addEventListener('resize', sizeCanvas);

/* ---------- great-circle dead-reckoning ---------- */
function advance(p, now){
  p._moving = (typeof p.gs==='number' && p.gs>2 && typeof p.track==='number' && !p.onGround);
  if(!p._moving || p.lat0==null){ p.lat=p.lat0; p.lon=p.lon0; return; }
  let dt=(now-p.ts)/1000;
  if(dt<0)dt=0; if(dt>CONFIG.staleProjectionCapS)dt=CONFIG.staleProjectionCapS;
  const d=(p.gs*0.514444*dt)/6371000;          // angular distance
  const trk=p.track*Math.PI/180;
  const la1=p.lat0*Math.PI/180, lo1=p.lon0*Math.PI/180;
  const la2=Math.asin(Math.sin(la1)*Math.cos(d)+Math.cos(la1)*Math.sin(d)*Math.cos(trk));
  const lo2=lo1+Math.atan2(Math.sin(trk)*Math.sin(d)*Math.cos(la1),Math.cos(d)-Math.sin(la1)*Math.sin(la2));
  p.lat=la2*180/Math.PI;
  p.lon=((lo2*180/Math.PI+540)%360)-180;
}

/* ---------- aircraft glyph (points "up" = heading 0) ---------- */
function planePath(c,s){
  c.beginPath();
  c.moveTo(0,-9*s);
  c.lineTo(1.6*s,-3*s); c.lineTo(1.6*s,-0.5*s);
  c.lineTo(9*s,3.5*s);  c.lineTo(9*s,5*s);
  c.lineTo(1.4*s,2.5*s); c.lineTo(1.4*s,6.5*s);
  c.lineTo(3.2*s,8.6*s); c.lineTo(3.2*s,9.9*s);
  c.lineTo(0,8.7*s);
  c.lineTo(-3.2*s,9.9*s); c.lineTo(-3.2*s,8.6*s);
  c.lineTo(-1.4*s,6.5*s); c.lineTo(-1.4*s,2.5*s);
  c.lineTo(-9*s,5*s);   c.lineTo(-9*s,3.5*s);
  c.lineTo(-1.6*s,-0.5*s); c.lineTo(-1.6*s,-3*s);
  c.closePath();
}

function drawPlane(p,x,y,now,sel,hov){
  const color = p.onGround ? '#7e8ca6' : altColor(p.alt||0);
  const s = sel?1.55:hov?1.25:1;
  ctx.save();
  ctx.translate(x,y);
  if(sel){
    const pr=6+Math.sin(now/300)*2;
    ctx.beginPath();ctx.arc(0,0,13+pr,0,Math.PI*2);
    ctx.strokeStyle='rgba(45,226,230,0.9)';ctx.lineWidth=1.5;ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,18+pr,0,Math.PI*2);
    ctx.strokeStyle='rgba(45,226,230,0.22)';ctx.lineWidth=1;ctx.stroke();
  }
  ctx.rotate((p.track||0)*Math.PI/180);
  ctx.shadowColor=color;ctx.shadowBlur=sel?16:hov?9:4;
  ctx.fillStyle=color;
  planePath(ctx,s);
  ctx.fill();
  if(sel){ctx.lineWidth=0.8;ctx.strokeStyle='rgba(255,255,255,0.92)';ctx.stroke();}
  ctx.restore();

  if((showLabels||sel||hov)&&p.flight){
    ctx.save();
    ctx.font='600 11px ui-monospace,Consolas,monospace';
    const w=ctx.measureText(p.flight).width;
    ctx.fillStyle='rgba(6,10,20,0.72)';
    ctx.fillRect(x+11,y-8,w+8,16);
    ctx.fillStyle=sel?'#bff7ff':'#cfe0f5';
    ctx.fillText(p.flight,x+15,y+4);
    ctx.restore();
  }
}

/* ---------- render loop (~30 fps) ---------- */
let lastDraw=0;
function frame(){
  requestAnimationFrame(frame);
  const now=Date.now();
  if(now-lastDraw<30) return;
  lastDraw=now;
  ctx.clearRect(0,0,cssW,cssH);
  const many = planes.size>250;
  for(const p of planes.values()){
    advance(p,now);
    if(!p.onGround && (p.alt||0)<minAlt) continue;
    const pt=map.latLngToContainerPoint([p.lat,p.lon]);
    if(pt.x<-30||pt.y<-30||pt.x>cssW+30||pt.y>cssH+30) continue;
    const sel=p.hex===selectedHex, hov=p.hex===hoveredHex;

    if(p._moving && now-(p.lastTrailT||0)>800){
      p.trail.push([p.lat,p.lon]);
      if(p.trail.length>8) p.trail.shift();
      p.lastTrailT=now;
    }
    if(showTrails && p.trail.length>1 && (!many||sel||hov)){
      ctx.beginPath();
      const t0=map.latLngToContainerPoint(p.trail[0]);
      ctx.moveTo(t0.x,t0.y);
      for(let i=1;i<p.trail.length;i++){const tp=map.latLngToContainerPoint(p.trail[i]);ctx.lineTo(tp.x,tp.y);}
      ctx.lineTo(pt.x,pt.y);
      ctx.strokeStyle=sel?'rgba(45,226,230,0.55)':hov?'rgba(150,185,225,0.4)':'rgba(120,160,200,0.13)';
      ctx.lineWidth=sel?2:1;ctx.stroke();
    }
    drawPlane(p,pt.x,pt.y,now,sel,hov);
  }
}

/* ---------- data fetch ---------- */
function currentRadiusNm(){
  const c=map.getCenter();
  const nm=c.distanceTo(map.getBounds().getNorthEast())/1852;
  return Math.max(1,Math.min(Math.ceil(nm),CONFIG.maxRadiusNm));
}
async function fetchData(){
  if(fetching) return;
  fetching=true;
  if(statusState!=='error') setStatus('refreshing');
  const c=map.getCenter();
  const nm=currentRadiusNm();
  coverageCircle.setLatLng(c).setRadius(nm*1852);
  try{
    const url=`${CONFIG.api}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}/${nm}`;
    const res=await fetch(url);
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json();
    ingest(data.ac||[]);
    lastFetchOk=Date.now();
    setStatus('live');
  }catch(err){
    setStatus('error', err.message||'network error');
  }finally{
    fetching=false;
  }
}

function ingest(list){
  const now=Date.now();
  const seen=new Set();
  for(const a of list){
    if(typeof a.lat!=='number'||typeof a.lon!=='number'||!a.hex) continue;
    seen.add(a.hex);
    const onGround = a.alt_baro==='ground';
    const alt = onGround?0
      :(typeof a.alt_baro==='number'?a.alt_baro
      :(typeof a.alt_geom==='number'?a.alt_geom:null));
    let p=planes.get(a.hex);
    if(!p){ p={hex:a.hex,trail:[],lastTrailT:0,lat:a.lat,lon:a.lon}; planes.set(a.hex,p); }
    p.gone=null;
    p.lat0=a.lat; p.lon0=a.lon; p.ts=now;
    p.gs=typeof a.gs==='number'?a.gs:null;
    p.track=typeof a.track==='number'?a.track:(typeof a.true_heading==='number'?a.true_heading:p.track);
    p.alt=alt; p.onGround=onGround;
    p.baroRate=typeof a.baro_rate==='number'?a.baro_rate:(typeof a.geom_rate==='number'?a.geom_rate:null);
    p.flight=(a.flight||'').trim()||null;
    p.reg=a.r||null; p.type=a.t||null; p.desc=a.desc||null;
    p.squawk=a.squawk||null; p.source=a.type||null; p.seenPos=a.seen_pos;
    p.dst=a.dst; p.dir=a.dir; p.cat=a.category;
  }
  for(const [hex,p] of planes){
    if(seen.has(hex)) continue;
    if(!p.gone) p.gone=now;
    else if(now-p.gone>CONFIG.dropAfterMs){ planes.delete(hex); if(hex===selectedHex){selectedHex=null;renderDetail();} }
  }
  renderStats();
  if(selectedHex) renderDetail();
}

/* ---------- hit testing ---------- */
function nearest(cp,maxPx){
  let best=null,bd=maxPx*maxPx;
  for(const p of planes.values()){
    if(p.gone) continue;
    if(!p.onGround && (p.alt||0)<minAlt) continue;
    const pt=map.latLngToContainerPoint([p.lat,p.lon]);
    const dx=pt.x-cp.x,dy=pt.y-cp.y,d=dx*dx+dy*dy;
    if(d<bd){bd=d;best=p;}
  }
  return best;
}
map.on('click',e=>{
  const p=nearest(e.containerPoint,18);
  selectedHex=p?p.hex:null;
  renderDetail();
});
map.on('mousemove',e=>{
  const p=nearest(e.containerPoint,14);
  const h=p?p.hex:null;
  if(h!==hoveredHex){ hoveredHex=h; mapEl.style.cursor=h?'pointer':''; }
});
map.on('moveend',()=>scheduleFetch());

/* ---------- UI: stats / detail / status ---------- */
const $=s=>document.querySelector(s);
const fmt=n=>(n==null||isNaN(n))?'—':Number(n).toLocaleString('en-US');

function renderStats(){
  let count=0,air=0,grd=0,maxAlt=-1,maxC='',fast=-1,fastC='';
  for(const p of planes.values()){
    if(p.gone) continue;
    count++;
    if(p.onGround) grd++; else air++;
    if(!p.onGround && (p.alt||0)>maxAlt){maxAlt=p.alt||0;maxC=p.flight||p.hex;}
    if(typeof p.gs==='number' && p.gs>fast){fast=p.gs;fastC=p.flight||p.hex;}
  }
  $('#stat-count').textContent=count;
  $('#stat-air').textContent=air;
  $('#stat-ground').textContent=grd;
  $('#stat-maxalt').textContent=maxAlt>=0?fmt(maxAlt):'—';
  $('#stat-maxalt').parentElement.title=maxC?('Highest: '+maxC):'';
  $('#stat-fast').textContent=fast>=0?Math.round(fast):'—';
  $('#stat-fast').parentElement.title=fastC?('Fastest: '+fastC):'';
}

function renderDetail(){
  const panel=$('#detail');
  const p=selectedHex?planes.get(selectedHex):null;
  document.body.classList.toggle('has-selection', !!p);
  if(!p){ panel.classList.add('hidden'); return; }
  panel.classList.remove('hidden');
  const c=hexCountry(p.hex);
  const title=p.flight||p.reg||p.hex.toUpperCase();
  const sub=[p.reg,(p.desc||p.type)].filter(Boolean).join(' · ')||'Unknown aircraft type';
  const altTxt=p.onGround?'On ground':(p.alt!=null?fmt(p.alt)+' <small>ft</small>':'—');
  let vsTxt='—';
  if(typeof p.baroRate==='number' && !p.onGround){
    const arrow=p.baroRate>64?'<span class="up">▲</span> ':p.baroRate<-64?'<span class="down">▼</span> ':'';
    vsTxt=arrow+fmt(Math.abs(p.baroRate))+' <small>fpm</small>';
  }
  const gsTxt=typeof p.gs==='number'?Math.round(p.gs)+' <small>kt</small>':'—';
  const trkTxt=typeof p.track==='number'?Math.round(p.track)+'°':'—';
  const dstTxt=typeof p.dst==='number'?p.dst.toFixed(0)+' nm away':'';
  const src=(p.source||'—').replace('adsb_icao','ADS-B').replace('adsb_icao_nt','ADS-B').replace(/_/g,' ');
  const tiles=[
    ['Altitude',altTxt],['Ground speed',gsTxt],['Vert. rate',vsTxt],
    ['Heading',trkTxt],['Squawk',p.squawk||'—'],['Hex',p.hex.toUpperCase()]
  ].map(([k,v])=>`<div class="d-tile"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');

  $('#detail-body').innerHTML=`
    <div class="d-call">${title}</div>
    <div class="d-sub">${sub}</div>
    <div class="d-flag">${c.flag} ${c.name}${dstTxt?` · <span style="color:var(--muted)">${dstTxt}</span>`:''}</div>
    <div class="d-grid">${tiles}</div>
    <div class="d-foot">
      <span>source: ${src}</span>
      <a href="https://globe.airplanes.live/?icao=${p.hex}" target="_blank" rel="noopener">open on airplanes.live ↗</a>
    </div>`;
}

function setStatus(state,err){
  statusState=state; statusErr=err||'';
  const dot=$('#status-dot'), txt=$('#status-text');
  dot.className='status-dot '+state;
  txt.textContent = state==='error' ? ('offline — '+statusErr)
    : state==='connecting' ? 'connecting…'
    : state==='refreshing' ? 'updating…' : 'LIVE';
}

function tick(){
  const d=new Date();
  $('#clock').textContent=d.toISOString().slice(11,19);
  const age=$('#status-age');
  if(lastFetchOk){
    const s=Math.round((Date.now()-lastFetchOk)/1000);
    const n=[...planes.values()].filter(p=>!p.gone).length;
    age.textContent=`${n} aircraft · ${s}s ago`;
  }else age.textContent='—';
}

/* ---------- controls wiring ---------- */
let fetchTimer=null;
function scheduleFetch(){ clearTimeout(fetchTimer); fetchTimer=setTimeout(fetchData,400); }

function buildHubs(){
  const wrap=$('#hub-list');
  HUBS.forEach(h=>{
    const b=document.createElement('button');
    b.className='hub-btn'; b.textContent=h.name;
    b.onclick=()=>map.setView([h.lat,h.lon],h.zoom);
    wrap.appendChild(b);
  });
}
function wireControls(){
  $('#detail-close').onclick=()=>{selectedHex=null;renderDetail();};
  $('#chk-trails').onchange=e=>showTrails=e.target.checked;
  $('#chk-labels').onchange=e=>showLabels=e.target.checked;
  const slider=$('#alt-slider'), label=$('#alt-slider-val');
  slider.oninput=e=>{minAlt=+e.target.value*1000;label.textContent=fmt(minAlt)+' ft';};
  $('#btn-locate').onclick=()=>{
    if(!navigator.geolocation){flashHint('Geolocation not available');return;}
    flashHint('locating…');
    navigator.geolocation.getCurrentPosition(
      pos=>{map.setView([pos.coords.latitude,pos.coords.longitude],8);flashHint('');},
      ()=>flashHint('location permission denied'),{timeout:8000});
  };
  const si=$('#search-input');
  si.addEventListener('keydown',e=>{ if(e.key==='Enter') doSearch(si.value); });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'){selectedHex=null;renderDetail();} });
}
function flashHint(msg){ $('#search-hint').textContent=msg; }
function doSearch(q){
  q=q.trim().toUpperCase();
  if(!q){flashHint('');return;}
  let found=null;
  for(const p of planes.values()){
    if(p.gone) continue;
    if((p.flight&&p.flight.toUpperCase().includes(q))||
       (p.reg&&p.reg.toUpperCase().includes(q))||
       p.hex.toUpperCase()===q){found=p;break;}
  }
  if(found){
    selectedHex=found.hex;
    map.panTo([found.lat,found.lon]);
    renderDetail(); flashHint('');
  }else{
    flashHint(`"${q}" not in current view`);
  }
}

/* ---------- boot ---------- */
buildHubs();
wireControls();
sizeCanvas();
requestAnimationFrame(frame);
fetchData();
setInterval(fetchData,CONFIG.refreshMs);
setInterval(tick,1000);
