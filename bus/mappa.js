// Scelta di un punto (mappa o indirizzo) → fermate più vicine. Usa le variabili globali di app.js/core.js.
(()=>{
const $=id=>document.getElementById(id);
const box=$("pickBox");
let role="from", map=null, marker=null, base=null, hi=null, you=null, cands=[], mapReady=null;
const CENTER=[39.3000,16.2600];

/* ---------- ruolo del punto ---------- */
function renderRole(){
  const rb=$("roleChips");rb.innerHTML="";
  for(const [v,label] of [["from","Partenza"],["to","Arrivo"]]){
    const b=document.createElement("button");b.type="button";b.className="chip";b.setAttribute("role","radio");
    b.setAttribute("aria-checked",String(role===v));b.textContent=label;
    b.addEventListener("click",()=>{if(role===v) return;role=v;renderRole();if(custom){custom.role=role;apply()}else renderNear()});
    rb.appendChild(b);
  }
}

/* ---------- fermate vicine al punto ---------- */
// partenza: solo fermate con corse verso l'arrivo scelto (DEP, calcolato da app.js); arrivo: fermate servite raggiungibili dalla partenza
function poleFor(k,lat,lon){
  const ps=role==="from"?(DEP[k]||[]):(C(k)?[C(k)]:[]);
  let best=null,bd=Infinity;for(const c of ps){const d=dist([lat,lon],c);if(d<bd){bd=d;best=c}}
  return best?{c:best,d:bd}:null;
}
function candidates(lat,lon){
  const lines=activeLines(),keys=role==="from"?Object.keys(DEP):[...servedBy(lines)].filter(k=>k!==fromVal&&(!fromVal||legs(fromVal,k,lines).length));
  const out=[];
  for(const k of keys){const p=poleFor(k,lat,lon);if(p) out.push({k,d:p.d,c:p.c})}
  return out.sort((a,b)=>a.d-b.d).slice(0,3);
}
const selected=()=>role==="from"?fromVal:toVal;
function choose(k){
  if(role==="from"){fromVal=k;userPickedFrom=true}else toVal=k;
  refresh();renderLoc();afterLoc();
}
function apply(){
  if(!custom) return;
  custom.role=role;
  refreshSelects();                       // le distanze nell'elenco partenze ora riferite al punto (o di nuovo a te)
  cands=candidates(custom.lat,custom.lon);
  if(cands[0]) choose(cands[0].k); else {refresh();renderLoc();afterLoc()}
}
window.pickUpdate=()=>{
  cands=custom?candidates(custom.lat,custom.lon):[];
  renderNear();drawMap();
};
function renderNear(){
  const n=$("near");n.innerHTML="";
  $("clearPt").hidden=!custom;
  if(!custom){
    const p=document.createElement("p");p.className="near-empty";
    p.textContent="Nessun punto scelto.";n.appendChild(p);return;
  }
  const h=document.createElement("p");h.className="near-head";
  h.append("Punto scelto: ");const b=document.createElement("b");b.textContent=custom.label;h.appendChild(b);n.appendChild(h);
  if(!cands.length){
    const p=document.createElement("p");p.className="near-empty";
    p.textContent=role==="from"?"Nessuna fermata con coordinate note ha corse per l'arrivo scelto.":"Nessuna fermata con coordinate note raggiungibile dalla partenza scelta.";
    n.appendChild(p);return;
  }
  const ul=document.createElement("ul");ul.className="near-list";
  cands.forEach((c,i)=>{
    const li=document.createElement("li");
    const btn=document.createElement("button");btn.type="button";
    const on=selected()===c.k;btn.setAttribute("aria-pressed",String(on));
    const nm=document.createElement("span");nm.className="nm";nm.textContent=S[c.k][0];
    const ds=document.createElement("span");ds.className="d";ds.textContent=fmtD(c.d)+(i===0?" · più vicina":"");
    const go=document.createElement("span");go.className="go";go.textContent=on?(role==="from"?"Partenza ✓":"Arrivo ✓"):(role==="from"?"Parti da qui":"Arriva qui");
    btn.append(nm,ds,go);
    btn.addEventListener("click",()=>choose(c.k));
    li.appendChild(btn);ul.appendChild(li);
  });
  n.appendChild(ul);
}

/* ---------- punto ---------- */
function setPoint(lat,lon,label,pan){
  custom={lat,lon,label:label||"Punto sulla mappa",role};
  placeMarker();
  if(map&&pan) map.setView([lat,lon],Math.max(map.getZoom(),16));
  apply();
}
function clearPoint(){
  custom=null;cands=[];
  if(marker){marker.remove();marker=null}
  refresh();renderLoc();afterLoc();
}
$("clearPt").addEventListener("click",clearPoint);
$("myPos").addEventListener("click",()=>{
  const go=(lat,lon)=>setPoint(lat,lon,"La tua posizione",true);
  if(pos){go(pos.lat,pos.lon);return}
  if(!("geolocation" in navigator)){showErr("Questo browser non fornisce la posizione.");return}
  const bt=$("myPos");bt.disabled=true;
  navigator.geolocation.getCurrentPosition(p=>{bt.disabled=false;showErr("");go(p.coords.latitude,p.coords.longitude)},
    e=>{bt.disabled=false;showErr(e.code===1?"Permesso negato: la posizione non è consentita per questa pagina.":"Posizione non disponibile al momento.")},
    {enableHighAccuracy:true,timeout:15000,maximumAge:30000});
});
function showErr(t){const e=$("mapErr");e.hidden=!t;e.textContent=t||""}

/* ---------- indirizzi (Nominatim / OpenStreetMap) ---------- */
$("addrForm").addEventListener("submit",async ev=>{
  ev.preventDefault();
  const q=$("addr").value.trim(),res=$("addrRes"),go=$("addrGo");
  if(!q) return;
  go.disabled=true;res.hidden=false;res.textContent="Ricerca…";
  const ctl=new AbortController(),to=setTimeout(()=>ctl.abort(),9000);
  try{
    const url="https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=it&accept-language=it&viewbox=16.0,39.45,16.5,39.15&q="+encodeURIComponent(q);
    const r=await fetch(url,{signal:ctl.signal,headers:{Accept:"application/json"}});
    if(!r.ok) throw new Error(r.status);
    const list=await r.json();
    res.innerHTML="";
    if(!list.length){res.textContent="Nessun risultato: prova con via e città (es. “Via Roma 10, Cosenza”).";return}
    const ul=document.createElement("ul");
    for(const it of list){
      const label=String(it.display_name||q).split(", ").slice(0,3).join(", ");
      const li=document.createElement("li"),b=document.createElement("button");b.type="button";b.textContent=label;
      b.addEventListener("click",()=>{res.hidden=true;setPoint(parseFloat(it.lat),parseFloat(it.lon),label,true)});
      li.appendChild(b);ul.appendChild(li);
    }
    res.appendChild(ul);
    if(list.length===1) ul.querySelector("button").click();
  }catch(e){
    res.textContent=e.name==="AbortError"?"La ricerca non risponde: riprova.":"Ricerca non disponibile al momento: scegli il punto sulla mappa.";
  }finally{clearTimeout(to);go.disabled=false}
});

/* ---------- mappa (Leaflet incluso in vendor/, caricato solo all'apertura) ---------- */
function loadLeaflet(){
  if(window.L) return Promise.resolve();
  return new Promise((ok,ko)=>{
    const css=document.createElement("link");css.rel="stylesheet";css.href="vendor/leaflet.css";document.head.appendChild(css);
    const js=document.createElement("script");js.src="vendor/leaflet.js";js.onload=ok;js.onerror=()=>ko(new Error("leaflet"));document.head.appendChild(js);
  });
}
const pinIcon=()=>L.divIcon({className:"pin",html:"<span></span>",iconSize:[28,36],iconAnchor:[14,34]});
function placeMarker(){
  if(!map||!custom) return;
  if(marker) marker.setLatLng([custom.lat,custom.lon]);
  else{
    marker=L.marker([custom.lat,custom.lon],{icon:pinIcon(),draggable:true,keyboard:true,title:"Punto scelto: trascinalo per spostarlo"}).addTo(map);
    marker.on("dragend",()=>{const p=marker.getLatLng();setPoint(p.lat,p.lng,"Punto sulla mappa")});
  }
}
function drawMap(){
  if(!map) return;
  if(hi) hi.clearLayers();
  if(!custom) return;
  const sel=cands.find(c=>c.k===selected());
  cands.forEach((c,i)=>{
    const on=sel&&c.k===sel.k;
    L.circleMarker(c.c,{radius:on?9:7,weight:on?3:2,color:on?"#0d6b63":"#667",fillColor:on?"#4fbfb2":"#fff",fillOpacity:1})
      .bindTooltip(S[c.k][0]+" · "+fmtD(c.d),{permanent:i===0,direction:"top",offset:[0,-8],className:"stoptip"}).addTo(hi);
  });
  if(sel) L.polyline([[custom.lat,custom.lon],sel.c],{color:"#0d6b63",weight:3,dashArray:"4 6"}).addTo(hi);
}
function initMap(){
  if(mapReady) return mapReady;
  mapReady=loadLeaflet().then(()=>{
    map=L.map("map",{zoomControl:true,attributionControl:true,tap:true}).setView(pos?[pos.lat,pos.lon]:CENTER,pos?15:13);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:19,attribution:"© <a href=\"https://www.openstreetmap.org/copyright\" target=\"_blank\" rel=\"noopener\">OpenStreetMap</a>"}).addTo(map);
    base=L.layerGroup().addTo(map);hi=L.layerGroup().addTo(map);
    const pts=[];
    for(const k of Object.keys(S)){
      const c=C(k);if(!c) continue;pts.push(c);
      L.circleMarker(c,{radius:4,weight:1,color:"#556",fillColor:"#9aa",fillOpacity:.9}).bindTooltip(S[k][0],{direction:"top",offset:[0,-4]}).addTo(base);
    }
    if(!pos&&pts.length) map.fitBounds(pts,{padding:[20,20]});
    if(pos) you=L.circleMarker([pos.lat,pos.lon],{radius:7,weight:3,color:"#fff",fillColor:"#2a6df4",fillOpacity:1}).bindTooltip("Sei qui").addTo(map);
    map.on("click",e=>setPoint(e.latlng.lat,e.latlng.lng,"Punto sulla mappa"));
    placeMarker();drawMap();
  }).catch(()=>{
    mapReady=null;$("map").hidden=true;
    showErr("Mappa non disponibile: puoi comunque cercare un indirizzo o usare la tua posizione.");
  });
  return mapReady;
}
box.addEventListener("toggle",()=>{
  if(!box.open) return;
  initMap().then(()=>{if(map) setTimeout(()=>{map.invalidateSize();if(custom) map.panTo([custom.lat,custom.lon])},50)});
});

renderRole();renderNear();
})();
