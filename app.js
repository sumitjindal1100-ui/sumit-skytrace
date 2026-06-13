'use strict';
/* =====================================================================
   SkyTrace — live flight tracker
   Aircraft : airplanes.live  (free, CORS-enabled, no key)
   Routes   : adsbdb.com      (free, CORS-enabled, no key)
   Map      : Leaflet + CARTO dark basemap
   ===================================================================== */

const CONFIG = {
  api: 'https://api.airplanes.live/v2/point',   // /{lat}/{lon}/{radiusNm}
  routeApi: 'https://api.adsbdb.com/v0/callsign',// /{callsign}
  refreshMs: 8000,
  maxRadiusNm: 250,
  staleProjectionCapS: 16,
  dropAfterMs: 20000,
  defaultView: { lat: 51.1, lon: 4.2, zoom: 6 }
};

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

/* ---------- ISO-3166 alpha-2 → flag emoji ---------- */
function isoToFlag(iso){
  if(!iso || iso.length!==2) return '🏳️';
  return iso.toUpperCase().replace(/./g,c=>String.fromCodePoint(127397+c.charCodeAt(0)));
}

/* ---------- ICAO 24-bit address → country (full standard allocation) ---------- */
const ICAO_RANGES = [
  [0x004000,0x0043FF,"Zimbabwe","ZW"],[0x006000,0x006FFF,"Mozambique","MZ"],
  [0x008000,0x00FFFF,"South Africa","ZA"],[0x010000,0x017FFF,"Egypt","EG"],
  [0x018000,0x01FFFF,"Libya","LY"],[0x020000,0x027FFF,"Morocco","MA"],
  [0x028000,0x02FFFF,"Tunisia","TN"],[0x030000,0x0303FF,"Botswana","BW"],
  [0x032000,0x032FFF,"Burundi","BI"],[0x034000,0x034FFF,"Cameroon","CM"],
  [0x035000,0x0353FF,"Comoros","KM"],[0x036000,0x036FFF,"Congo","CG"],
  [0x038000,0x038FFF,"Cote d'Ivoire","CI"],[0x03E000,0x03EFFF,"Gabon","GA"],
  [0x040000,0x040FFF,"Ethiopia","ET"],[0x042000,0x042FFF,"Equatorial Guinea","GQ"],
  [0x044000,0x044FFF,"Ghana","GH"],[0x046000,0x046FFF,"Guinea","GN"],
  [0x048000,0x0483FF,"Liberia","LR"],[0x04A000,0x04A3FF,"Madagascar","MG"],
  [0x04C000,0x04CFFF,"Malawi","MW"],[0x050000,0x050FFF,"Mali","ML"],
  [0x054000,0x0543FF,"Mauritania","MR"],[0x055000,0x0553FF,"Mauritius","MU"],
  [0x056000,0x056FFF,"Niger","NE"],[0x058000,0x058FFF,"Nigeria","NG"],
  [0x05A000,0x05A3FF,"Rwanda","RW"],[0x05C000,0x05CFFF,"Senegal","SN"],
  [0x05E000,0x05E3FF,"Seychelles","SC"],[0x060000,0x0603FF,"Sierra Leone","SL"],
  [0x062000,0x062FFF,"Somalia","SO"],[0x064000,0x0643FF,"Eswatini","SZ"],
  [0x068000,0x068FFF,"Sudan","SD"],[0x06A000,0x06A3FF,"Tanzania","TZ"],
  [0x06C000,0x06CFFF,"Togo","TG"],[0x06E000,0x06EFFF,"Uganda","UG"],
  [0x070000,0x070FFF,"Burkina Faso","BF"],[0x074000,0x0743FF,"Zambia","ZM"],
  [0x078000,0x078FFF,"DR Congo","CD"],[0x07A000,0x07AFFF,"Angola","AO"],
  [0x07C000,0x07CFFF,"Benin","BJ"],[0x07E000,0x07E3FF,"Cape Verde","CV"],
  [0x080000,0x080FFF,"Central African Rep.","CF"],[0x084000,0x0843FF,"Chad","TD"],
  [0x088000,0x088FFF,"Eritrea","ER"],
  [0x0A0000,0x0A7FFF,"Algeria","DZ"],[0x0A8000,0x0A8FFF,"Kenya","KE"],
  [0x0AA000,0x0AAFFF,"Gambia","GM"],[0x0AC000,0x0ACFFF,"Lesotho","LS"],
  [0x0B0000,0x0B0FFF,"Namibia","NA"],[0x0C0000,0x0C0FFF,"Djibouti","DJ"],
  [0x0D0000,0x0D7FFF,"Mexico","MX"],[0x0D8000,0x0DFFFF,"Venezuela","VE"],
  [0x100000,0x1FFFFF,"Russia","RU"],
  [0x201000,0x2013FF,"Namibia","NA"],[0x202000,0x2023FF,"Eritrea","ER"],
  [0x300000,0x33FFFF,"Italy","IT"],[0x340000,0x37FFFF,"Spain","ES"],
  [0x380000,0x3BFFFF,"France","FR"],[0x3C0000,0x3FFFFF,"Germany","DE"],
  [0x400000,0x43FFFF,"United Kingdom","GB"],[0x440000,0x447FFF,"Austria","AT"],
  [0x448000,0x44FFFF,"Belgium","BE"],[0x450000,0x457FFF,"Bulgaria","BG"],
  [0x458000,0x45FFFF,"Denmark","DK"],[0x460000,0x467FFF,"Finland","FI"],
  [0x468000,0x46FFFF,"Greece","GR"],[0x470000,0x477FFF,"Hungary","HU"],
  [0x478000,0x47FFFF,"Norway","NO"],[0x480000,0x487FFF,"Netherlands","NL"],
  [0x488000,0x48FFFF,"Poland","PL"],[0x490000,0x497FFF,"Portugal","PT"],
  [0x498000,0x49FFFF,"Czechia","CZ"],[0x4A0000,0x4A7FFF,"Romania","RO"],
  [0x4A8000,0x4AFFFF,"Sweden","SE"],[0x4B0000,0x4B7FFF,"Switzerland","CH"],
  [0x4B8000,0x4BFFFF,"Turkey","TR"],[0x4C0000,0x4C7FFF,"Serbia","RS"],
  [0x4C8000,0x4C83FF,"Cyprus","CY"],[0x4CA000,0x4CAFFF,"Ireland","IE"],
  [0x4CC000,0x4CCFFF,"Iceland","IS"],[0x4D0000,0x4D03FF,"Luxembourg","LU"],
  [0x4D2000,0x4D2FFF,"Malta","MT"],[0x500000,0x5003FF,"Andorra","AD"],
  [0x501000,0x5013FF,"Albania","AL"],[0x501C00,0x501FFF,"Croatia","HR"],
  [0x502C00,0x502FFF,"Latvia","LV"],[0x503C00,0x503FFF,"Lithuania","LT"],
  [0x504C00,0x504FFF,"Moldova","MD"],[0x505C00,0x505FFF,"Slovakia","SK"],
  [0x506C00,0x506FFF,"Slovenia","SI"],[0x507C00,0x507FFF,"Uzbekistan","UZ"],
  [0x508000,0x50FFFF,"Ukraine","UA"],[0x510000,0x5103FF,"Belarus","BY"],
  [0x511000,0x5113FF,"Estonia","EE"],[0x512000,0x5123FF,"Macedonia","MK"],
  [0x513000,0x5133FF,"Bosnia & Herzegovina","BA"],[0x514000,0x5143FF,"Georgia","GE"],
  [0x515000,0x5153FF,"Tajikistan","TJ"],[0x516000,0x5163FF,"Montenegro","ME"],
  [0x600000,0x6003FF,"Armenia","AM"],[0x600800,0x600BFF,"Azerbaijan","AZ"],
  [0x601000,0x6013FF,"Kyrgyzstan","KG"],[0x601800,0x601BFF,"Turkmenistan","TM"],
  [0x680000,0x6803FF,"Bhutan","BT"],[0x681000,0x6813FF,"Micronesia","FM"],
  [0x682000,0x6823FF,"Mongolia","MN"],[0x683000,0x6833FF,"Kazakhstan","KZ"],
  [0x684000,0x6843FF,"Palau","PW"],[0x700000,0x700FFF,"Afghanistan","AF"],
  [0x702000,0x702FFF,"Bangladesh","BD"],[0x704000,0x704FFF,"Myanmar","MM"],
  [0x706000,0x706FFF,"Kuwait","KW"],[0x708000,0x708FFF,"Laos","LA"],
  [0x70A000,0x70AFFF,"Nepal","NP"],[0x70C000,0x70C3FF,"Oman","OM"],
  [0x70E000,0x70EFFF,"Cambodia","KH"],[0x710000,0x717FFF,"Saudi Arabia","SA"],
  [0x718000,0x71FFFF,"South Korea","KR"],[0x720000,0x727FFF,"North Korea","KP"],
  [0x728000,0x72FFFF,"Iraq","IQ"],[0x730000,0x737FFF,"Iran","IR"],
  [0x738000,0x73FFFF,"Israel","IL"],[0x740000,0x747FFF,"Jordan","JO"],
  [0x748000,0x74FFFF,"Lebanon","LB"],[0x750000,0x757FFF,"Malaysia","MY"],
  [0x758000,0x75FFFF,"Philippines","PH"],[0x760000,0x767FFF,"Pakistan","PK"],
  [0x768000,0x76FFFF,"Singapore","SG"],[0x770000,0x777FFF,"Sri Lanka","LK"],
  [0x778000,0x77FFFF,"Syria","SY"],[0x780000,0x7BFFFF,"China","CN"],
  [0x7C0000,0x7FFFFF,"Australia","AU"],[0x800000,0x83FFFF,"India","IN"],
  [0x840000,0x87FFFF,"Japan","JP"],[0x880000,0x887FFF,"Thailand","TH"],
  [0x888000,0x88FFFF,"Vietnam","VN"],[0x890000,0x890FFF,"Yemen","YE"],
  [0x894000,0x894FFF,"Bahrain","BH"],[0x895000,0x8953FF,"Brunei","BN"],
  [0x896000,0x896FFF,"United Arab Emirates","AE"],[0x897000,0x8973FF,"Solomon Islands","SB"],
  [0x898000,0x898FFF,"Papua New Guinea","PG"],[0x899000,0x8993FF,"Taiwan","TW"],
  [0x8A0000,0x8A7FFF,"Indonesia","ID"],[0x900000,0x9003FF,"Marshall Islands","MH"],
  [0x901000,0x9013FF,"Cook Islands","CK"],[0x902000,0x9023FF,"Samoa","WS"],
  [0xA00000,0xAFFFFF,"United States","US"],[0xC00000,0xC3FFFF,"Canada","CA"],
  [0xC80000,0xC87FFF,"New Zealand","NZ"],[0xC88000,0xC88FFF,"Fiji","FJ"],
  [0xC8A000,0xC8A3FF,"Nauru","NR"],[0xC8C000,0xC8C3FF,"Sri Lanka","LK"],
  [0xC90000,0xC903FF,"Tonga","TO"],[0xC91000,0xC913FF,"Kiribati","KI"],
  [0xC92000,0xC923FF,"Vanuatu","VU"],[0xE00000,0xE3FFFF,"Argentina","AR"],
  [0xE40000,0xE7FFFF,"Brazil","BR"],[0xE80000,0xE80FFF,"Chile","CL"],
  [0xE84000,0xE84FFF,"Ecuador","EC"],[0xE88000,0xE88FFF,"Paraguay","PY"],
  [0xE8C000,0xE8CFFF,"Peru","PE"],[0xE90000,0xE90FFF,"Uruguay","UY"],
  [0xE94000,0xE94FFF,"Bolivia","BO"],[0xE98000,0xE98FFF,"Colombia","CO"],
  [0xE9C000,0xE9CFFF,"Suriname","SR"],[0xEA0000,0xEA0FFF,"Costa Rica","CR"],
  [0xEA4000,0xEA4FFF,"Cuba","CU"],[0xEA8000,0xEA8FFF,"El Salvador","SV"],
  [0xEAC000,0xEACFFF,"Guatemala","GT"],[0xEB0000,0xEB0FFF,"Guyana","GY"],
  [0xEB4000,0xEB4FFF,"Honduras","HN"],[0xEB8000,0xEB8FFF,"Panama","PA"],
  [0xEBC000,0xEBCFFF,"Nicaragua","NI"],[0xEC0000,0xEC0FFF,"Dominican Rep.","DO"],
  [0xEC4000,0xEC4FFF,"Trinidad & Tobago","TT"],[0xEC8000,0xEC8FFF,"Jamaica","JM"]
];
function hexCountry(hex){
  const n = parseInt(hex,16);
  if(isNaN(n)) return {name:'Unknown',iso:'',flag:'🏳️'};
  for(const r of ICAO_RANGES){ if(n>=r[0] && n<=r[1]) return {name:r[2],iso:r[3],flag:isoToFlag(r[3])}; }
  return {name:'Unknown',iso:'',flag:'🏳️'};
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

/* ---------- geo helpers ---------- */
function distNm(lat1,lon1,lat2,lon2){          // haversine, nautical miles
  const toR=Math.PI/180,R=3440.065;
  const dφ=(lat2-lat1)*toR,dλ=(lon2-lon1)*toR,φ1=lat1*toR,φ2=lat2*toR;
  const a=Math.sin(dφ/2)**2+Math.cos(φ1)*Math.cos(φ2)*Math.sin(dλ/2)**2;
  return 2*R*Math.asin(Math.min(1,Math.sqrt(a)));
}
function gcPoints(lat1,lon1,lat2,lon2,n){       // great-circle polyline
  const toR=Math.PI/180,toD=180/Math.PI;
  const φ1=lat1*toR,λ1=lon1*toR,φ2=lat2*toR,λ2=lon2*toR;
  const Δ=2*Math.asin(Math.sqrt(Math.sin((φ2-φ1)/2)**2+Math.cos(φ1)*Math.cos(φ2)*Math.sin((λ2-λ1)/2)**2));
  if(!Δ) return [[lat1,lon1],[lat2,lon2]];
  const pts=[];
  for(let i=0;i<=n;i++){
    const f=i/n, A=Math.sin((1-f)*Δ)/Math.sin(Δ), B=Math.sin(f*Δ)/Math.sin(Δ);
    const x=A*Math.cos(φ1)*Math.cos(λ1)+B*Math.cos(φ2)*Math.cos(λ2);
    const y=A*Math.cos(φ1)*Math.sin(λ1)+B*Math.cos(φ2)*Math.sin(λ2);
    const z=A*Math.sin(φ1)+B*Math.sin(φ2);
    pts.push([Math.atan2(z,Math.sqrt(x*x+y*y))*toD, Math.atan2(y,x)*toD]);
  }
  return pts;
}

/* ---------- state ---------- */
const planes = new Map();        // hex -> plane
const routeCache = new Map();    // callsign -> {airline,origin,destination} | {none:true}
let selectedHex = null, hoveredHex = null;
let showTrails = true, showLabels = false, minAlt = 0;
let lastFetchOk = 0, fetching = false, statusState = 'connecting', statusErr = '';
let routeReqId = 0, routeFlown = null, routeAhead = null, routeBounds = null, lastRouteUpd = 0;

/* ---------- map ---------- */
const map = L.map('map',{
  zoomControl:false, zoomAnimation:false, attributionControl:false,
  worldCopyJump:true, minZoom:3, maxZoom:12, preferCanvas:true
}).setView([CONFIG.defaultView.lat,CONFIG.defaultView.lon],CONFIG.defaultView.zoom);

L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png',
  {subdomains:'abcd',maxZoom:19}).addTo(map);
L.control.zoom({position:'bottomright'}).addTo(map);

const routeLayer = L.layerGroup().addTo(map);   // route line + airport markers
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
  canvas.width = Math.round(cssW*dpr); canvas.height = Math.round(cssH*dpr);
  canvas.style.width = cssW+'px'; canvas.style.height = cssH+'px';
  ctx.setTransform(dpr,0,0,dpr,0,0);
}
window.addEventListener('resize', sizeCanvas);

/* ---------- dead-reckoning ---------- */
function advance(p, now){
  p._moving = (typeof p.gs==='number' && p.gs>2 && typeof p.track==='number' && !p.onGround);
  if(!p._moving || p.lat0==null){ p.lat=p.lat0; p.lon=p.lon0; return; }
  let dt=(now-p.ts)/1000;
  if(dt<0)dt=0; if(dt>CONFIG.staleProjectionCapS)dt=CONFIG.staleProjectionCapS;
  const d=(p.gs*0.514444*dt)/6371000;
  const trk=p.track*Math.PI/180, la1=p.lat0*Math.PI/180, lo1=p.lon0*Math.PI/180;
  const la2=Math.asin(Math.sin(la1)*Math.cos(d)+Math.cos(la1)*Math.sin(d)*Math.cos(trk));
  const lo2=lo1+Math.atan2(Math.sin(trk)*Math.sin(d)*Math.cos(la1),Math.cos(d)-Math.sin(la1)*Math.sin(la2));
  p.lat=la2*180/Math.PI; p.lon=((lo2*180/Math.PI+540)%360)-180;
}

/* ---------- glyph ---------- */
function planePath(c,s){
  c.beginPath();
  c.moveTo(0,-9*s); c.lineTo(1.6*s,-3*s); c.lineTo(1.6*s,-0.5*s);
  c.lineTo(9*s,3.5*s); c.lineTo(9*s,5*s); c.lineTo(1.4*s,2.5*s); c.lineTo(1.4*s,6.5*s);
  c.lineTo(3.2*s,8.6*s); c.lineTo(3.2*s,9.9*s); c.lineTo(0,8.7*s);
  c.lineTo(-3.2*s,9.9*s); c.lineTo(-3.2*s,8.6*s); c.lineTo(-1.4*s,6.5*s); c.lineTo(-1.4*s,2.5*s);
  c.lineTo(-9*s,5*s); c.lineTo(-9*s,3.5*s); c.lineTo(-1.6*s,-0.5*s); c.lineTo(-1.6*s,-3*s);
  c.closePath();
}
function drawPlane(p,x,y,now,sel,hov){
  const color = p.onGround ? '#7e8ca6' : altColor(p.alt||0);
  const s = sel?1.55:hov?1.25:1;
  ctx.save(); ctx.translate(x,y);
  if(sel){
    const pr=6+Math.sin(now/300)*2;
    ctx.beginPath();ctx.arc(0,0,13+pr,0,Math.PI*2);ctx.strokeStyle='rgba(45,226,230,0.9)';ctx.lineWidth=1.5;ctx.stroke();
    ctx.beginPath();ctx.arc(0,0,18+pr,0,Math.PI*2);ctx.strokeStyle='rgba(45,226,230,0.22)';ctx.lineWidth=1;ctx.stroke();
  }
  ctx.rotate((p.track||0)*Math.PI/180);
  ctx.shadowColor=color;ctx.shadowBlur=sel?16:hov?9:4;ctx.fillStyle=color;
  planePath(ctx,s);ctx.fill();
  if(sel){ctx.lineWidth=0.8;ctx.strokeStyle='rgba(255,255,255,0.92)';ctx.stroke();}
  ctx.restore();
  if((showLabels||sel||hov)&&p.flight){
    ctx.save();ctx.font='600 11px ui-monospace,Consolas,monospace';
    const w=ctx.measureText(p.flight).width;
    ctx.fillStyle='rgba(6,10,20,0.72)';ctx.fillRect(x+11,y-8,w+8,16);
    ctx.fillStyle=sel?'#bff7ff':'#cfe0f5';ctx.fillText(p.flight,x+15,y+4);ctx.restore();
  }
}

/* ---------- render loop (~30 fps) ---------- */
let lastDraw=0;
function frame(){
  requestAnimationFrame(frame);
  const now=Date.now();
  if(now-lastDraw<30) return;
  lastDraw=now;
  if(selectedHex && now-lastRouteUpd>600){ updateRouteGeometry(); lastRouteUpd=now; }
  ctx.clearRect(0,0,cssW,cssH);
  const many = planes.size>250;
  for(const p of planes.values()){
    advance(p,now);
    if(!p.onGround && (p.alt||0)<minAlt) continue;
    const pt=map.latLngToContainerPoint([p.lat,p.lon]);
    if(pt.x<-30||pt.y<-30||pt.x>cssW+30||pt.y>cssH+30) continue;
    const sel=p.hex===selectedHex, hov=p.hex===hoveredHex;
    if(p._moving && now-(p.lastTrailT||0)>800){
      p.trail.push([p.lat,p.lon]); if(p.trail.length>8) p.trail.shift(); p.lastTrailT=now;
    }
    if(showTrails && p.trail.length>1 && (!many||sel||hov)){
      ctx.beginPath();
      const t0=map.latLngToContainerPoint(p.trail[0]); ctx.moveTo(t0.x,t0.y);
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
  const c=map.getCenter(), nm=currentRadiusNm();
  coverageCircle.setLatLng(c).setRadius(nm*1852);
  try{
    const res=await fetch(`${CONFIG.api}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}/${nm}`);
    if(!res.ok) throw new Error('HTTP '+res.status);
    const data=await res.json();
    ingest(data.ac||[]);
    lastFetchOk=Date.now(); setStatus('live');
  }catch(err){ setStatus('error', err.message||'network error'); }
  finally{ fetching=false; }
}
function ingest(list){
  const now=Date.now(), seen=new Set();
  for(const a of list){
    if(typeof a.lat!=='number'||typeof a.lon!=='number'||!a.hex) continue;
    seen.add(a.hex);
    const onGround = a.alt_baro==='ground';
    const alt = onGround?0:(typeof a.alt_baro==='number'?a.alt_baro:(typeof a.alt_geom==='number'?a.alt_geom:null));
    let p=planes.get(a.hex);
    if(!p){ p={hex:a.hex,trail:[],lastTrailT:0,lat:a.lat,lon:a.lon}; planes.set(a.hex,p); }
    p.gone=null; p.lat0=a.lat; p.lon0=a.lon; p.ts=now;
    p.gs=typeof a.gs==='number'?a.gs:null;
    p.track=typeof a.track==='number'?a.track:(typeof a.true_heading==='number'?a.true_heading:p.track);
    p.alt=alt; p.onGround=onGround;
    p.baroRate=typeof a.baro_rate==='number'?a.baro_rate:(typeof a.geom_rate==='number'?a.geom_rate:null);
    p.flight=(a.flight||'').trim()||null;
    p.reg=a.r||null; p.type=a.t||null; p.desc=a.desc||null;
    p.squawk=a.squawk||null; p.source=a.type||null; p.seenPos=a.seen_pos; p.dst=a.dst;
  }
  for(const [hex,p] of planes){
    if(seen.has(hex)) continue;
    if(!p.gone) p.gone=now;
    else if(now-p.gone>CONFIG.dropAfterMs){ planes.delete(hex); if(hex===selectedHex) setSelected(null); }
  }
  renderStats();
  if(selectedHex) renderDetail();
}

/* ---------- route lookup (adsbdb) ---------- */
async function loadRoute(p){
  const cs=p.flight; if(!cs) return;
  if(routeCache.has(cs)){
    const r=routeCache.get(cs);
    if(p.hex===selectedHex){ renderDetail(); if(r&&!r.none) drawRoute(r,p); }
    return;
  }
  const myReq=++routeReqId; p._routeLoading=true; renderDetail();
  try{
    const res=await fetch(`${CONFIG.routeApi}/${encodeURIComponent(cs)}`);
    let r={none:true};
    if(res.ok){
      const j=await res.json();
      const fr=j&&j.response&&j.response.flightroute;
      if(fr&&fr.origin&&fr.destination) r={airline:fr.airline,origin:fr.origin,destination:fr.destination};
    }
    routeCache.set(cs,r); p._routeLoading=false;
    if(myReq===routeReqId && p.hex===selectedHex){ renderDetail(); if(!r.none) drawRoute(r,p); }
  }catch(e){
    p._routeLoading=false; routeCache.set(cs,{none:true});
    if(p.hex===selectedHex) renderDetail();
  }
}
function drawRoute(r, p){
  clearRoute();
  const o=r.origin, d=r.destination;
  if(typeof o.latitude!=='number'||typeof d.latitude!=='number') return;
  routeBounds=L.latLngBounds([o.latitude,o.longitude],[d.latitude,d.longitude]);
  // flown leg (origin → plane) + ahead leg (plane → destination): path passes THROUGH the aircraft
  routeFlown=L.polyline(gcPoints(o.latitude,o.longitude,p.lat,p.lon,48),
    {color:'#5b7da6',weight:1.6,opacity:0.55,interactive:false}).addTo(routeLayer);
  routeAhead=L.polyline(gcPoints(p.lat,p.lon,d.latitude,d.longitude,48),
    {color:'#2de2e6',weight:2.1,opacity:0.78,dashArray:'7 8',interactive:false}).addTo(routeLayer);
  airportMarker(o.latitude,o.longitude,o.iata_code,'dep');
  airportMarker(d.latitude,d.longitude,d.iata_code,'arr');
}
function updateRouteGeometry(){   // keep the junction glued to the moving aircraft
  if(!selectedHex || !routeFlown || !routeAhead) return;
  const p=planes.get(selectedHex); if(!p) return;
  const r=p.flight?routeCache.get(p.flight):null;
  if(!r || r.none) return;
  const o=r.origin, d=r.destination;
  routeFlown.setLatLngs(gcPoints(o.latitude,o.longitude,p.lat,p.lon,48));
  routeAhead.setLatLngs(gcPoints(p.lat,p.lon,d.latitude,d.longitude,48));
}
function airportMarker(lat,lon,code,kind){
  const icon=L.divIcon({className:'',iconSize:[0,0],
    html:`<div class="apt ${kind}"><span class="apt-dot"></span><span class="apt-code">${code||''}</span></div>`});
  L.marker([lat,lon],{icon,interactive:false,keyboard:false}).addTo(routeLayer);
}
function clearRoute(){ routeLayer.clearLayers(); routeFlown=routeAhead=null; routeBounds=null; }
function fitRoute(){ if(routeBounds) map.fitBounds(routeBounds,{padding:[60,60]}); }

/* ---------- selection ---------- */
function setSelected(hex){
  if(hex===selectedHex) return;
  selectedHex=hex; clearRoute(); renderDetail();
  if(hex){ const p=planes.get(hex); if(p&&p.flight) loadRoute(p); }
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
map.on('click',e=>{ const p=nearest(e.containerPoint,18); setSelected(p?p.hex:null); });
map.on('mousemove',e=>{
  const p=nearest(e.containerPoint,14); const h=p?p.hex:null;
  if(h!==hoveredHex){ hoveredHex=h; mapEl.style.cursor=h?'pointer':''; }
});
map.on('moveend',()=>scheduleFetch());

/* ---------- UI ---------- */
const $=s=>document.querySelector(s);
const fmt=n=>(n==null||isNaN(n))?'—':Number(n).toLocaleString('en-US');

function renderStats(){
  let count=0,air=0,grd=0,maxAlt=-1,maxC='',fast=-1,fastC='';
  for(const p of planes.values()){
    if(p.gone) continue;
    count++; if(p.onGround) grd++; else air++;
    if(!p.onGround && (p.alt||0)>maxAlt){maxAlt=p.alt||0;maxC=p.flight||p.hex;}
    if(typeof p.gs==='number' && p.gs>fast){fast=p.gs;fastC=p.flight||p.hex;}
  }
  $('#stat-count').textContent=count; $('#stat-air').textContent=air; $('#stat-ground').textContent=grd;
  $('#stat-maxalt').textContent=maxAlt>=0?fmt(maxAlt):'—';
  $('#stat-maxalt').parentElement.title=maxC?('Highest: '+maxC):'';
  $('#stat-fast').textContent=fast>=0?Math.round(fast):'—';
  $('#stat-fast').parentElement.title=fastC?('Fastest: '+fastC):'';
}

function routeSection(p){
  const cs=p.flight; const r=cs?routeCache.get(cs):null;
  if(p._routeLoading && !r) return `<div class="route-box loading">Looking up route…</div>`;
  if(r && !r.none){
    const o=r.origin, d=r.destination;
    const total=distNm(o.latitude,o.longitude,d.latitude,d.longitude);
    const rem=Math.min(total,distNm(p.lat,p.lon,d.latitude,d.longitude));
    const done=Math.max(0,total-rem);
    const prog=total>0?Math.max(0,Math.min(100,done/total*100)):0;
    let eta='ETA —';
    if(typeof p.gs==='number'&&p.gs>40&&!p.onGround){
      const mins=Math.round(rem/p.gs*60);
      const arr=new Date(Date.now()+mins*60000).toISOString().slice(11,16);
      eta=`~${Math.floor(mins/60)}h ${String(mins%60).padStart(2,'0')}m · arr ~${arr}Z`;
    }
    const al=r.airline||{};
    const airline=al.name?`${isoToFlag(al.country_iso)} ${al.name}${al.callsign?` · <span class="tele">${al.callsign}</span>`:''}`:'';
    return `
     <div class="route-box">
       ${airline?`<div class="airline">${airline}</div>`:''}
       <div class="od">
         <div class="ep" title="${(o.name||'').replace(/"/g,'')}">
           <div class="iata">${o.iata_code||o.icao_code||'???'}</div>
           <div class="city">${isoToFlag(o.country_iso_name)} ${o.municipality||o.name||''}</div>
         </div>
         <div class="arrow">✈<button id="fit-route" title="Fit whole route">⤢</button></div>
         <div class="ep arr" title="${(d.name||'').replace(/"/g,'')}">
           <div class="iata">${d.iata_code||d.icao_code||'???'}</div>
           <div class="city">${isoToFlag(d.country_iso_name)} ${d.municipality||d.name||''}</div>
         </div>
       </div>
       <div class="prog"><div class="prog-fill" style="width:${prog.toFixed(0)}%"></div></div>
       <div class="prog-meta"><span>${Math.round(done)} nm</span><span class="eta">${eta}</span><span>${Math.round(rem)} nm left</span></div>
     </div>`;
  }
  if(cs) return `<div class="route-box none">No route on file — likely private, charter, or general-aviation. <span class="sub">(Scheduled times need a paid API.)</span></div>`;
  return '';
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
    const ar=p.baroRate>64?'<span class="up">▲</span> ':p.baroRate<-64?'<span class="down">▼</span> ':'';
    vsTxt=ar+fmt(Math.abs(p.baroRate))+' <small>fpm</small>';
  }
  const gsTxt=typeof p.gs==='number'?Math.round(p.gs)+' <small>kt</small>':'—';
  const trkTxt=typeof p.track==='number'?Math.round(p.track)+'°':'—';
  const src=(p.source||'—').replace('adsb_icao_nt','ADS-B').replace('adsb_icao','ADS-B').replace(/_/g,' ');
  const tiles=[
    ['Altitude',altTxt],['Ground speed',gsTxt],['Vert. rate',vsTxt],
    ['Heading',trkTxt],['Squawk',p.squawk||'—'],['Hex',p.hex.toUpperCase()]
  ].map(([k,v])=>`<div class="d-tile"><div class="k">${k}</div><div class="v">${v}</div></div>`).join('');

  $('#detail-body').innerHTML=`
    <div class="d-call">${title}</div>
    <div class="d-sub">${sub}</div>
    <div class="d-flag">${c.flag} ${c.name}${typeof p.dst==='number'?` · <span style="color:var(--muted)">${p.dst.toFixed(0)} nm away</span>`:''}</div>
    ${routeSection(p)}
    <div class="d-grid">${tiles}</div>
    <div class="d-foot">
      <span>source: ${src}</span>
      <a href="https://globe.airplanes.live/?icao=${p.hex}" target="_blank" rel="noopener">track on airplanes.live ↗</a>
    </div>`;
  const fb=$('#fit-route'); if(fb) fb.onclick=fitRoute;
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
  $('#clock').textContent=new Date().toISOString().slice(11,19);
  const age=$('#status-age');
  if(lastFetchOk){
    const s=Math.round((Date.now()-lastFetchOk)/1000);
    const n=[...planes.values()].filter(p=>!p.gone).length;
    age.textContent=`${n} aircraft · ${s}s ago`;
  }else age.textContent='—';
}

/* ---------- controls ---------- */
let fetchTimer=null;
function scheduleFetch(){ clearTimeout(fetchTimer); fetchTimer=setTimeout(fetchData,400); }
function buildHubs(){
  const wrap=$('#hub-list');
  HUBS.forEach(h=>{ const b=document.createElement('button'); b.className='hub-btn'; b.textContent=h.name;
    b.onclick=()=>map.setView([h.lat,h.lon],h.zoom); wrap.appendChild(b); });
}
function wireControls(){
  $('#detail-close').onclick=()=>setSelected(null);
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
  document.addEventListener('keydown',e=>{ if(e.key==='Escape') setSelected(null); });
}
function flashHint(msg){ $('#search-hint').textContent=msg; }
function doSearch(q){
  q=q.trim().toUpperCase(); if(!q){flashHint('');return;}
  let found=null;
  for(const p of planes.values()){
    if(p.gone) continue;
    if((p.flight&&p.flight.toUpperCase().includes(q))||(p.reg&&p.reg.toUpperCase().includes(q))||p.hex.toUpperCase()===q){found=p;break;}
  }
  if(found){ setSelected(found.hex); map.panTo([found.lat,found.lon]); flashHint(''); }
  else flashHint(`"${q}" not in current view`);
}

/* ---------- draggable panels ---------- */
function makeDraggable(el, handle, key){
  if(!el||!handle) return;
  try{ const s=JSON.parse(localStorage.getItem(key)||'null');
    if(s){ el.style.left=s.x+'px'; el.style.top=s.y+'px'; el.style.right='auto'; el.style.bottom='auto'; } }catch(e){}
  let ox=0,oy=0,drag=false;
  handle.addEventListener('pointerdown',e=>{
    if(e.target.closest('button,input,a,select,label')) return;
    const r=el.getBoundingClientRect();
    el.style.left=r.left+'px'; el.style.top=r.top+'px'; el.style.right='auto'; el.style.bottom='auto';
    ox=e.clientX-r.left; oy=e.clientY-r.top; drag=true; el.classList.add('dragging');
    try{handle.setPointerCapture(e.pointerId);}catch(_){}
    e.preventDefault();
  });
  handle.addEventListener('pointermove',e=>{
    if(!drag) return;
    const w=el.offsetWidth;
    const x=Math.max(40-w, Math.min(e.clientX-ox, window.innerWidth-44));
    const y=Math.max(6, Math.min(e.clientY-oy, window.innerHeight-44));
    el.style.left=x+'px'; el.style.top=y+'px';
  });
  const end=()=>{ if(!drag)return; drag=false; el.classList.remove('dragging');
    try{ localStorage.setItem(key,JSON.stringify({x:parseInt(el.style.left)||0,y:parseInt(el.style.top)||0})); }catch(_){} };
  handle.addEventListener('pointerup',end);
  handle.addEventListener('pointercancel',end);
}
function initDraggable(){
  makeDraggable($('#topbar'),  $('#topbar-head'),   'st.pos.topbar');
  makeDraggable($('#detail'),  $('#detail-head'),   'st.pos.detail');
  makeDraggable($('#controls'),$('#controls-head'), 'st.pos.controls');
}

/* ---------- boot ---------- */
buildHubs(); wireControls(); initDraggable(); sizeCanvas();
requestAnimationFrame(frame);
fetchData();
setInterval(fetchData,CONFIG.refreshMs);
setInterval(tick,1000);
