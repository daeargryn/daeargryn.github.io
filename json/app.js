"use strict";
const $=id=>document.getElementById(id);
const LS="jsonschede";
let saved={};try{saved=JSON.parse(localStorage.getItem(LS)||"{}")}catch(e){}
let sources=[];          // {name,text}  (testo dei file caricati, per rileggere quando cambia l'opzione sugli array)
let items=[];            // {src,line,idx,value}
let tPath=null,dPath=null; // percorsi scelti (array di chiavi) o null = automatico / anteprima
let shown=0,query="";
const PAGE=200;
const openSet=new Set(); // idx aperti
const view=new Map();    // idx -> "scheda"|"json"

/* ---------- lettura ---------- */
// ogni riga non vuota = un JSON (JSONL/NDJSON); altrimenti file unico; altrimenti scansione di più JSON di seguito
function scanValues(text){
  const out=[];let i=0,n=text.length;
  while(i<n){
    const c=text[i];
    if(c!=="{"&&c!=="["){i++;continue}
    let depth=0,inStr=false,esc=false,j=i,end=-1;
    for(;j<n;j++){
      const ch=text[j];
      if(inStr){if(esc)esc=false;else if(ch==="\\")esc=true;else if(ch==='"')inStr=false;continue}
      if(ch==='"')inStr=true;else if(ch==="{"||ch==="[")depth++;else if(ch==="}"||ch==="]"){depth--;if(depth===0){end=j;break}}
    }
    if(end<0){i++;continue}
    try{out.push(JSON.parse(text.slice(i,end+1)));i=end+1}catch(e){i++}
  }
  return out;
}
function parseText(text,split){
  text=text.replace(/^﻿/,"");
  const res={vals:[],lines:[],warn:"",mode:""};
  const lines=text.split(/\r?\n/).map((s,k)=>[s.trim(),k+1]).filter(x=>x[0]);
  if(!lines.length) return res;
  if(lines.length>=2){
    const ok=[],bad=[];
    for(const [s,k] of lines){try{ok.push([JSON.parse(s),k])}catch(e){bad.push(k)}}
    if(ok.length>=2&&ok.length>=lines.length*0.5){
      res.mode="righe";res.vals=ok.map(x=>x[0]);res.lines=ok.map(x=>x[1]);
      if(bad.length) res.warn=`${bad.length} righe non valide ignorate (es. riga ${bad.slice(0,5).join(", ")}${bad.length>5?"…":""}).`;
      return res;
    }
  }
  let vals=null;
  try{vals=[JSON.parse(text)];res.mode="file"}catch(e){}
  if(!vals){vals=scanValues(text);res.mode="scan"}
  if(split&&vals.length===1&&Array.isArray(vals[0])){vals=vals[0];res.mode="array"}
  res.vals=vals;return res;
}
function rebuild(){
  const split=$("splitArr").checked;let warns=[],all=[];
  for(const s of sources){
    const r=parseText(s.text,split);
    if(r.warn) warns.push(s.name+": "+r.warn);
    if(!r.vals.length) warns.push(s.name+": nessun JSON trovato.");
    r.vals.forEach((v,k)=>all.push({src:s.name,line:r.lines[k]||0,value:v}));
  }
  all.forEach((x,k)=>x.idx=k);
  items=all;openSet.clear();view.clear();shown=PAGE;
  say(warns.join("\n"),items.length?"ok":"");
  show();
}
function say(t,kind){const m=$("msg");m.hidden=!t;m.textContent=t||"";m.className="msg"+(kind==="ok"?" ok":"")}
async function addFiles(files){
  sources=[];
  for(const f of files){
    try{sources.push({name:f.name,text:await f.text()})}catch(e){say("Impossibile leggere "+f.name)}
  }
  loadDone();
}
function loadText(text,name){sources=[{name,text}];loadDone()}
function loadDone(){
  tPath=null;dPath=null;
  rebuild();
  if(!items.length&&!$("msg").textContent) say("Nessun JSON trovato nel file.");
}

/* ---------- campi ---------- */
const isObj=v=>v&&typeof v==="object"&&!Array.isArray(v);
const getp=(v,p)=>{for(const k of p){if(v==null||typeof v!=="object") return undefined;v=v[k]}return v};
const pk=p=>JSON.stringify(p);
function collectPaths(){
  const cnt=new Map();
  const walk=(v,p,d)=>{
    if(!isObj(v)) return;
    for(const k of Object.keys(v)){
      const q=p.concat(k),key=pk(q);cnt.set(key,(cnt.get(key)||0)+1);
      if(d<2) walk(v[k],q,d+1);
    }
  };
  for(const it of items.slice(0,500)) walk(it.value,[],0);
  return [...cnt.entries()].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:1)).map(([k,c])=>[JSON.parse(k),c]);
}
const GUESS=["name","nome","title","titolo","label","id","_id","key","chiave","descrizione","description"];
function autoTitlePath(paths){
  const top=paths.filter(p=>p[0].length===1).map(p=>p[0][0]);
  for(const g of GUESS){const k=top.find(t=>t.toLowerCase()===g);if(k) return [k]}
  const sample=items.slice(0,50);
  for(const k of top) if(sample.some(it=>typeof getp(it.value,[k])==="string")) return [k];
  return null;
}
let PATHS=[];
function fillSelects(){
  PATHS=collectPaths();
  const auto=autoTitlePath(PATHS);
  const keep=(sel,cur,def)=>{
    const want=cur||saved[def];
    if(want&&PATHS.some(p=>pk(p[0])===pk(want))) return want;
    return null;
  };
  tPath=keep("t",tPath,"t")||auto;
  dPath=keep("d",dPath,"d");
  const mk=(sel,first,cur)=>{
    sel.innerHTML="";
    for(const [v,l] of first){const o=new Option(l,v);sel.appendChild(o)}
    for(const [p,c] of PATHS){sel.appendChild(new Option(p.join(" › ")+(c<Math.min(items.length,500)?` (${c})`:""),pk(p)))}
    sel.value=cur?pk(cur):first[0][0];
  };
  mk($("fTitle"),[["","Automatico / numero"]],tPath);
  mk($("fDesc"),[["","Anteprima (primi campi)"],["__none","Nessuna"]],dPath);
  if(saved.dnone&&!dPath) $("fDesc").value="__none";
}
function titleOf(it){
  const v=tPath?getp(it.value,tPath):undefined;
  if(v!==undefined&&v!==null&&typeof v!=="object") return String(v);
  if(typeof it.value!=="object"||it.value===null) return String(it.value);
  return Array.isArray(it.value)?"Array":"Scheda "+(it.idx+1);
}
const clip=(s,n)=>s.length>n?s.slice(0,n-1)+"…":s;
function scalarStr(v){return v===null?"null":typeof v==="object"?(Array.isArray(v)?`[${v.length}]`:"{…}"):String(v)}
function descOf(it){
  if($("fDesc").value==="__none") return "";
  if(dPath){const v=getp(it.value,dPath);return v===undefined?"":clip(typeof v==="object"&&v!==null?JSON.stringify(v):String(v),160)}
  const v=it.value;
  if(isObj(v)){
    const parts=[];
    for(const k of Object.keys(v)){
      if(tPath&&tPath.length===1&&k===tPath[0]) continue;
      parts.push(k+": "+scalarStr(v[k]));if(parts.length>=4) break;
    }
    return clip(parts.join(" · "),160);
  }
  if(Array.isArray(v)) return `${v.length} elementi`;
  return "";
}

/* ---------- vista ---------- */
function valueNode(v,depth){
  const s=document.createElement("span");
  if(v===null||typeof v==="boolean"){s.className="lit";s.textContent=String(v);return s}
  if(typeof v==="number"){s.className="num";s.textContent=String(v);return s}
  if(typeof v==="string"){s.className="str";s.textContent=v===""?"(vuoto)":v;if(v==="") s.className="lit";return s}
  const d=document.createElement("details");
  const sm=document.createElement("summary");
  const arr=Array.isArray(v),n=arr?v.length:Object.keys(v).length;
  sm.textContent=arr?`Elenco · ${n} ${n===1?"elemento":"elementi"}`:`Oggetto · ${n} ${n===1?"campo":"campi"}`;
  d.appendChild(sm);if(depth<1&&n<=12) d.open=true;
  d.appendChild(kvNode(v,depth+1));
  return d;
}
function kvNode(obj,depth){
  const g=document.createElement("div");g.className="kv";
  const entries=Array.isArray(obj)?obj.map((x,i)=>[String(i+1),x]):Object.entries(obj);
  if(!entries.length){const e=document.createElement("div");e.className="v";e.style.gridColumn="1 / -1";e.textContent=Array.isArray(obj)?"(elenco vuoto)":"(oggetto vuoto)";g.appendChild(e)}
  for(const [k,v] of entries){
    const kk=document.createElement("div");kk.className="k";kk.textContent=k;
    const vv=document.createElement("div");vv.className="v";vv.appendChild(valueNode(v,depth));
    g.append(kk,vv);
  }
  return g;
}
function cardNode(it){
  const c=document.createElement("div");c.className="card";
  const tools=document.createElement("div");tools.className="card-tools";
  const b1=document.createElement("button");b1.type="button";b1.textContent="Scheda";
  const b2=document.createElement("button");b2.type="button";b2.textContent="JSON";
  const cp=document.createElement("button");cp.type="button";cp.textContent="Copia JSON";
  tools.append(b1,b2,cp);
  const body=document.createElement("div");
  const draw=()=>{
    const m=view.get(it.idx)||"scheda";
    b1.setAttribute("aria-pressed",String(m==="scheda"));b2.setAttribute("aria-pressed",String(m==="json"));
    body.innerHTML="";
    if(m==="json"){const p=document.createElement("pre");p.className="raw";p.textContent=JSON.stringify(it.value,null,2);body.appendChild(p)}
    else if(typeof it.value==="object"&&it.value!==null) body.appendChild(kvNode(it.value,0));
    else{const d=document.createElement("div");d.className="kv";const v=document.createElement("div");v.className="v";v.style.gridColumn="1 / -1";v.appendChild(valueNode(it.value,0));d.appendChild(v);body.appendChild(d)}
  };
  b1.onclick=()=>{view.set(it.idx,"scheda");draw()};b2.onclick=()=>{view.set(it.idx,"json");draw()};
  cp.onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(it.value,null,2));cp.textContent="Copiato ✓"}catch(e){cp.textContent="Copia non consentita"}setTimeout(()=>cp.textContent="Copia JSON",1500)};
  draw();c.append(tools,body);return c;
}
const filtered=()=>{
  if(!query) return items;
  const q=query.toLowerCase();
  return items.filter(it=>{try{return JSON.stringify(it.value).toLowerCase().includes(q)||titleOf(it).toLowerCase().includes(q)}catch(e){return false}});
};
function renderList(){
  const list=$("list");list.innerHTML="";
  const f=filtered();
  const multi=new Set(items.map(x=>x.src)).size>1;
  $("count").textContent=f.length===items.length?`${items.length} ${items.length===1?"scheda":"schede"}`:`${f.length} di ${items.length} schede`;
  if(!f.length){list.innerHTML='<p class="empty">Nessuna scheda corrisponde alla ricerca.</p>';$("more").hidden=true;return}
  const part=f.slice(0,shown);
  for(const it of part){
    const div=document.createElement("div");div.className="item"+(openSet.has(it.idx)?" open":"");
    const row=document.createElement("button");row.type="button";row.className="row";row.setAttribute("aria-expanded",String(openSet.has(it.idx)));
    const n=document.createElement("span");n.className="n";n.textContent="#"+(it.idx+1);
    const t=document.createElement("span");t.className="t";t.textContent=clip(titleOf(it),120);
    const d=document.createElement("span");d.className="d";
    const ds=descOf(it);d.textContent=ds+(multi?(ds?" · ":"")+it.src:"");
    if(!d.textContent) d.hidden=true;
    const ch=document.createElement("span");ch.className="chev";ch.setAttribute("aria-hidden","true");ch.textContent="›";
    row.append(n,t,d,ch);div.appendChild(row);
    const toggle=()=>{
      const open=!openSet.has(it.idx);
      if(open){openSet.add(it.idx);div.appendChild(cardNode(it))}else{openSet.delete(it.idx);div.querySelector(".card")?.remove()}
      div.classList.toggle("open",open);row.setAttribute("aria-expanded",String(open));
    };
    row.addEventListener("click",toggle);
    if(openSet.has(it.idx)) div.appendChild(cardNode(it));
    list.appendChild(div);
  }
  const rest=f.length-part.length;
  $("more").hidden=rest<=0;$("more").textContent=`Mostra altre ${Math.min(PAGE,rest)} (ne restano ${rest})`;
}
function hintArray(){
  const hb=$("hintBox");hb.hidden=true;hb.innerHTML="";
  if(items.length!==1||!isObj(items[0].value)) return;
  for(const [k,v] of Object.entries(items[0].value)){
    if(Array.isArray(v)&&v.length>=2&&v.every(isObj)){
      hb.hidden=false;hb.append(`Il JSON contiene l'elenco «${k}» di ${v.length} elementi.`);
      const b=document.createElement("button");b.type="button";b.textContent="Mostra un elemento per scheda";
      b.onclick=()=>{items=v.map((x,i)=>({src:items[0].src,line:0,idx:i,value:x}));openSet.clear();view.clear();shown=PAGE;tPath=null;dPath=null;show()};
      hb.appendChild(b);return;
    }
  }
}
function show(){
  $("viewer").hidden=!items.length;
  if(!items.length) return;
  fillSelects();hintArray();renderList();
}
function saveSel(){try{localStorage.setItem(LS,JSON.stringify({t:tPath&&tPath.length===1?tPath:null,d:dPath&&dPath.length===1?dPath:null,dnone:$("fDesc").value==="__none"}))}catch(e){}}

/* ---------- eventi ---------- */
$("fTitle").addEventListener("change",e=>{tPath=e.target.value?JSON.parse(e.target.value):null;saved.t=tPath;saveSel();renderList()});
$("fDesc").addEventListener("change",e=>{const v=e.target.value;dPath=v&&v!=="__none"?JSON.parse(v):null;saved.d=dPath;saved.dnone=v==="__none";saveSel();renderList()});
let qt=null;$("q").addEventListener("input",e=>{clearTimeout(qt);qt=setTimeout(()=>{query=e.target.value.trim();shown=PAGE;renderList()},150)});
$("expAll").addEventListener("click",()=>{for(const it of filtered().slice(0,shown)) openSet.add(it.idx);renderList()});
$("colAll").addEventListener("click",()=>{openSet.clear();renderList()});
$("more").addEventListener("click",()=>{shown+=PAGE;renderList()});
$("splitArr").addEventListener("change",()=>{if(sources.length) rebuild()});
const fi=$("file");
$("open").addEventListener("click",()=>{fi.value="";fi.click()});
fi.addEventListener("change",()=>{if(fi.files.length) addFiles([...fi.files])});
const dz=$("drop");
for(const t of ["dragenter","dragover"]) dz.addEventListener(t,e=>{e.preventDefault();dz.classList.add("over")});
for(const t of ["dragleave","drop"]) dz.addEventListener(t,e=>{e.preventDefault();dz.classList.remove("over")});
dz.addEventListener("drop",e=>{if(e.dataTransfer?.files?.length) addFiles([...e.dataTransfer.files])});
window.addEventListener("dragover",e=>e.preventDefault());window.addEventListener("drop",e=>e.preventDefault());
$("pasteGo").addEventListener("click",()=>{const t=$("paste").value;if(t.trim()) loadText(t,"testo incollato")});
$("sample").addEventListener("click",()=>{
  const rows=[
    {id:1,nome:"Autostazione",comune:"Cosenza",coord:{lat:39.3042,lon:16.2529},linee:["136","138","157"],attiva:true,note:null},
    {id:2,nome:"Piazza Mancini",comune:"Cosenza",coord:{lat:39.2948,lon:16.2573},linee:["157"],attiva:true,note:"Fermata a richiesta"},
    {id:3,nome:"Unical – Terminal",comune:"Rende",coord:{lat:39.3615,lon:16.2255},linee:["136","157"],attiva:false,note:"Chiusa per lavori"},
    {id:4,nome:"Roges",comune:"Rende",coord:{lat:39.3354,lon:16.2318},linee:[],attiva:true,note:""}
  ];
  loadText(rows.map(r=>JSON.stringify(r)).join("\n"),"esempio.jsonl");
});
