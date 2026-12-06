import * as T from "./vendor.js";
import {parseSTL,parse3MF} from "./loaders.js";

const $=id=>document.getElementById(id);
const canvas=$("gl"), stage=$("stage");
const PALETTE=["#7aa7d9","#e0a43a","#6fbf8b","#d9726a","#a98bd6","#5ec2c2","#d98fb5","#b5b04a"];
const DEF_COLOR=PALETTE[0];

/* ---------- scena ---------- */
const renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true});
renderer.setClearColor(0x000000,0);
const scene=new T.Scene();
const camera=new T.PerspectiveCamera(40,1,0.1,1000);
scene.add(camera);
camera.add(new T.HemisphereLight(0xffffff,0x6b7480,1.3));
const key=new T.DirectionalLight(0xffffff,2.4);key.position.set(0.6,0.9,1);camera.add(key);
const fill=new T.DirectionalLight(0xffffff,0.9);fill.position.set(-1,-0.4,0.5);camera.add(fill);
// pan -> orient (vista, trascinamento) -> zup (Z in alto come negli slicer) -> rotM (orientamento del modello)
const pan=new T.Group(), orient=new T.Group(), zup=new T.Group(), rotM=new T.Group();
zup.rotation.x=-Math.PI/2;
scene.add(pan);pan.add(orient);orient.add(zup);zup.add(rotM);
let grid=null, plateObj=null;

/* ---------- stato ---------- */
let parts=[];            // {name,positions,tris,geom,mesh,mat,color,fileColor,visible}
let origin=null;         // spostamento che centra il modello (mantenuto quando si aggiungono file)
let radius=1, dist=5, zoom=1;
const angles={x:0,y:0,z:0};
let panX=0,panY=0;
const opts={grid:true,wire:false,spin:false,back:true};
// piatto di stampa: misure in mm (X = larghezza, Y = profondità, Z = altezza massima, solo per il controllo)
const PRESETS={
  x2d:{label:"Bambu Lab X2D · 256 × 256 × 260",w:256,d:256,h:260},
  x2d2:{label:"Bambu Lab X2D, due ugelli · 235,5 × 256 × 256",w:235.5,d:256,h:256}
};
const plate={on:true,preset:"x2d",...PRESETS.x2d};
try{
  const sv=JSON.parse(localStorage.getItem("v3dplate")||"null");
  if(sv&&typeof sv==="object"){
    plate.on=sv.on!==false;
    if(sv.preset==="custom"&&[sv.w,sv.d,sv.h].every(v=>v>0&&v<=5000)){plate.preset="custom";plate.w=sv.w;plate.d=sv.d;plate.h=sv.h}
    else if(PRESETS[sv.preset]) Object.assign(plate,{preset:sv.preset},PRESETS[sv.preset]);
  }
}catch(e){}
function savePlate(){try{localStorage.setItem("v3dplate",JSON.stringify(plate))}catch(e){}}
let lastDims=[0,0,0];

/* ---------- rendering su richiesta ---------- */
let queued=false,lastT=0;
function request(){if(!queued){queued=true;requestAnimationFrame(frame)}}
function frame(t){
  queued=false;
  if(opts.spin&&parts.length){
    const dt=lastT?Math.min(0.1,(t-lastT)/1000):0;
    orient.quaternion.multiply(new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),dt*0.6));
    lastT=t;request();
  }else lastT=0;
  applyCamera();
  renderer.render(scene,camera);
}
function applyCamera(){
  camera.position.set(0,0,dist/zoom);
  camera.near=Math.max(dist/zoom*0.01,radius*0.001);camera.far=dist/zoom*20+fitRadius()*20;
  camera.updateProjectionMatrix();
  const h=2*(dist/zoom)*Math.tan(camera.fov*Math.PI/360);
  pan.position.set(panX*h,panY*h,0);
}
function resize(){
  const w=stage.clientWidth,h=stage.clientHeight;
  if(!w||!h) return;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
  renderer.setSize(w,h,false);
  camera.aspect=w/h;
  // se la scena è stretta, serve più distanza per contenere la sfera
  fitDistance();
  request();
}
new ResizeObserver(resize).observe(stage);
function fitRadius(){return plate.on&&parts.length?Math.max(radius,Math.hypot(plate.w,plate.d)/2*0.9):radius}
function fitDistance(){
  const vfov=camera.fov*Math.PI/180, hfov=2*Math.atan(Math.tan(vfov/2)*camera.aspect);
  dist=fitRadius()/Math.sin(Math.min(vfov,hfov)/2)*1.08;
}

/* ---------- viste ---------- */
const qx=a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),a*Math.PI/180);
const qy=a=>new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),a*Math.PI/180);
const VIEWS=[
  ["Fronte",()=>new T.Quaternion()],
  ["Retro",()=>qy(180)],
  ["Sinistra",()=>qy(90)],
  ["Destra",()=>qy(-90)],
  ["Alto",()=>qx(90)],
  ["Basso",()=>qx(-90)],
  ["Isometrica",()=>qx(28).multiply(qy(-38))]
];
const viewsBox=$("views");
for(const [name,fn] of VIEWS){
  const b=document.createElement("button");b.type="button";b.className="chip";b.textContent=name;b.disabled=true;
  b.addEventListener("click",()=>{orient.quaternion.copy(fn());request()});
  viewsBox.appendChild(b);
}
function resetView(){
  orient.quaternion.copy(VIEWS[6][1]());zoom=1;panX=panY=0;fitDistance();request();
}
$("resetView").addEventListener("click",resetView);

/* ---------- interazione ---------- */
const ptrs=new Map();
let prevPinch=null;
function pinchState(){
  const [a,b]=[...ptrs.values()];
  return {d:Math.hypot(a.x-b.x,a.y-b.y),mx:(a.x+b.x)/2,my:(a.y+b.y)/2};
}
canvas.addEventListener("pointerdown",e=>{
  canvas.setPointerCapture(e.pointerId);
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(ptrs.size===2) prevPinch=pinchState();
});
canvas.addEventListener("pointermove",e=>{
  const p=ptrs.get(e.pointerId);if(!p) return;
  const dx=e.clientX-p.x,dy=e.clientY-p.y;
  p.x=e.clientX;p.y=e.clientY;
  const r=canvas.getBoundingClientRect(),m=Math.min(r.width,r.height)||1;
  if(ptrs.size===1){
    if(e.shiftKey||e.buttons&6) doPan(dx,dy,r);
    else{
      const len=Math.hypot(dx,dy);if(!len) return;
      const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(dy,dx,0).normalize(),len*3.2/m);
      orient.quaternion.premultiply(q).normalize();request();
    }
  }else if(ptrs.size===2){
    const s=pinchState();
    if(prevPinch){
      if(prevPinch.d>0&&s.d>0) zoom=clampZoom(zoom*s.d/prevPinch.d);
      doPan(s.mx-prevPinch.mx,s.my-prevPinch.my,r);
    }
    prevPinch=s;
  }
});
const endPtr=e=>{ptrs.delete(e.pointerId);prevPinch=ptrs.size===2?pinchState():null};
canvas.addEventListener("pointerup",endPtr);canvas.addEventListener("pointercancel",endPtr);
canvas.addEventListener("contextmenu",e=>e.preventDefault());
canvas.addEventListener("wheel",e=>{e.preventDefault();zoom=clampZoom(zoom*Math.exp(-e.deltaY*0.0015*(e.deltaMode===1?16:1)));request()},{passive:false});
canvas.addEventListener("dblclick",resetView);
function clampZoom(z){return Math.min(40,Math.max(0.1,z))}
function doPan(dx,dy,r){panX+=dx/r.height;panY-=dy/r.height;request()}
canvas.addEventListener("keydown",e=>{
  const step=5*Math.PI/180;let q=null;
  if(e.key==="ArrowLeft") q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),-step);
  else if(e.key==="ArrowRight") q=new T.Quaternion().setFromAxisAngle(new T.Vector3(0,1,0),step);
  else if(e.key==="ArrowUp") q=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),-step);
  else if(e.key==="ArrowDown") q=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),step);
  else if(e.key==="+"||e.key==="="){zoom=clampZoom(zoom*1.15);request();e.preventDefault();return}
  else if(e.key==="-"){zoom=clampZoom(zoom/1.15);request();e.preventDefault();return}
  if(q){orient.quaternion.premultiply(q).normalize();request();e.preventDefault()}
});

/* ---------- modello ---------- */
function say(text,kind){const m=$("msg");m.hidden=!text;m.textContent=text||"";m.dataset.kind=kind||""}
function addParts(list,prefix){
  // offset di centratura: calcolato al primo caricamento e mantenuto per i file aggiunti (restano allineati)
  if(!origin){
    const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
    for(const p of list){const a=p.positions;for(let i=0;i<a.length;i+=3)for(let k=0;k<3;k++){const v=a[i+k];if(v<mn[k])mn[k]=v;if(v>mx[k])mx[k]=v}}
    origin=[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2];
  }
  for(const p of list){
    const a=p.positions;
    for(let i=0;i<a.length;i+=3){a[i]-=origin[0];a[i+1]-=origin[1];a[i+2]-=origin[2]}
    const geom=new T.BufferGeometry();
    geom.setAttribute("position",new T.BufferAttribute(a,3));
    geom.computeVertexNormals();      // non indicizzata: ombreggiatura piatta, come in CAD
    geom.computeBoundingSphere();
    const idx=parts.length;
    const color=p.color||PALETTE[idx%PALETTE.length];
    const mat=new T.MeshStandardMaterial({color,roughness:0.55,metalness:0.08,side:opts.back?T.DoubleSide:T.FrontSide,wireframe:opts.wire});
    const mesh=new T.Mesh(geom,mat);
    rotM.add(mesh);
    parts.push({name:prefix&&p.name&&p.name!==prefix?prefix+" › "+p.name:(p.name||prefix||"Parte "+(idx+1)),positions:a,tris:a.length/9,geom,mesh,mat,
      color,fileColor:p.color,visible:true});
  }
}
function clearParts(){
  for(const p of parts){rotM.remove(p.mesh);p.geom.dispose();p.mat.dispose()}
  parts=[];origin=null;
}
function recompute(){
  // raggio (invariante per rotazione, attorno all'origine) e ingombro nell'orientamento attuale
  let r2=0;
  const m=new T.Matrix4().makeRotationFromEuler(rotM.rotation).elements;
  const mn=[Infinity,Infinity,Infinity],mx=[-Infinity,-Infinity,-Infinity];
  let tris=0,shown=0;
  for(const p of parts){
    tris+=p.tris;
    const a=p.positions;
    for(let i=0;i<a.length;i+=3){const d=a[i]*a[i]+a[i+1]*a[i+1]+a[i+2]*a[i+2];if(d>r2)r2=d}
    if(!p.visible) continue;
    shown++;
    for(let i=0;i<a.length;i+=3){
      const x=a[i],y=a[i+1],z=a[i+2];
      const X=m[0]*x+m[4]*y+m[8]*z, Y=m[1]*x+m[5]*y+m[9]*z, Z=m[2]*x+m[6]*y+m[10]*z;
      if(X<mn[0])mn[0]=X;if(X>mx[0])mx[0]=X;if(Y<mn[1])mn[1]=Y;if(Y>mx[1])mx[1]=Y;if(Z<mn[2])mn[2]=Z;if(Z>mx[2])mx[2]=Z;
    }
  }
  radius=Math.max(Math.sqrt(r2),1e-6);
  const dims=shown?[mx[0]-mn[0],mx[1]-mn[1],mx[2]-mn[2]]:[0,0,0];
  // il modello resta centrato sul piatto (come "disponi" negli slicer) e appoggiato sul fondo
  const c=shown?[(mn[0]+mx[0])/2,(mn[1]+mx[1])/2,(mn[2]+mx[2])/2]:[0,0,0];
  rotM.position.set(-c[0],-c[1],-c[2]);
  lastDims=dims;
  fitDistance();
  buildGrid(-dims[2]/2);
  const fit=buildPlate(-dims[2]/2,dims);
  const f=v=>v>=100?v.toFixed(0):v>=10?v.toFixed(1):v.toFixed(2);
  $("info").innerHTML=parts.length?`Ingombro <b>${f(dims[0])} × ${f(dims[1])} × ${f(dims[2])}</b> mm (X × Y × Z) · <b>${tris.toLocaleString("it-IT")}</b> triangoli · <b>${parts.length}</b> ${parts.length===1?"parte":"parti"}${fit&&shown?` · <span class="${fit.ok?"ok":"bad"}">${fit.text}</span>`:""}`:"";
}
function niceStep(v){const p=Math.pow(10,Math.floor(Math.log10(v)));for(const k of [1,2,5,10]) if(k*p>=v) return k*p;return 10*p}
function buildGrid(minZ){
  if(grid){orient.remove(grid);grid.geometry.dispose();grid.material.dispose();grid=null}
  if(!parts.length) return;
  const step=niceStep(radius*3/20), n=Math.max(4,Math.ceil(radius*3/step/2)*2);
  const css=getComputedStyle(document.documentElement);
  const line=css.getPropertyValue("--line").trim()||"#888";
  grid=new T.GridHelper(n*step,n,new T.Color(line),new T.Color(line));
  grid.material.transparent=true;grid.material.opacity=0.9;
  grid.position.y=minZ-radius*0.002;grid.visible=opts.grid&&!plate.on;
  orient.add(grid);
}
const fmt=v=>String(Math.round(v*10)/10).replace(".",",");
function buildPlate(zBase,dims){
  if(plateObj){
    zup.remove(plateObj);
    plateObj.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)o.material.dispose()});
    plateObj=null;
  }
  const st=$("plateStatus");
  if(!parts.length||!plate.on){st.textContent=plate.on?"":"Piatto nascosto.";return null}
  // controllo ingombro (tolleranza 0,05 mm per gli arrotondamenti)
  const over=[["X",dims[0]-plate.w],["Y",dims[1]-plate.d],["Z",dims[2]-plate.h]].filter(o=>o[1]>0.05);
  const ok=!over.length;
  const text=ok?"Entra nel piatto":"Supera il piatto: "+over.map(o=>`${o[0]} +${fmt(o[1])} mm`).join(", ");
  st.textContent=text;st.dataset.ok=ok?"1":"0";
  const css=getComputedStyle(document.documentElement);
  const cLine=new T.Color(css.getPropertyValue("--line").trim()||"#888");
  const cFg=new T.Color(css.getPropertyValue("--muted").trim()||"#666");
  const g=new T.Group();
  const w=plate.w,d=plate.d;
  const fill=new T.Mesh(new T.PlaneGeometry(w,d),new T.MeshBasicMaterial({color:cLine,transparent:true,opacity:0.28,side:T.DoubleSide,depthWrite:false}));
  g.add(fill);
  // reticolo da 10 mm (più marcato ogni 50) a partire dal centro del piatto
  const minor=[],major=[];
  for(const [len,span,isX] of [[d,w,true],[w,d,false]]){
    const n=Math.floor(span/2/10);
    for(let k=-n;k<=n;k++){
      const o=k*10,arr=k%5===0?major:minor;
      if(isX) arr.push(o,-len/2,0,o,len/2,0); else arr.push(-len/2,o,0,len/2,o,0);
    }
  }
  const mk=(arr,color,opacity)=>{
    const geo=new T.BufferGeometry();geo.setAttribute("position",new T.BufferAttribute(new Float32Array(arr),3));
    return new T.LineSegments(geo,new T.LineBasicMaterial({color,transparent:true,opacity,depthWrite:false}));
  };
  g.add(mk(minor,cLine,0.55));g.add(mk(major,cFg,0.45));
  const hw=w/2,hd=d/2;
  g.add(mk([-hw,-hd,0,hw,-hd,0, hw,-hd,0,hw,hd,0, hw,hd,0,-hw,hd,0, -hw,hd,0,-hw,-hd,0],ok?cFg:new T.Color("#d9534f"),1));
  // il bordo anteriore (verso Y−) è più marcato, per riconoscere il fronte della stampante
  g.add(mk([-hw,-hd,0,hw,-hd,0, -hw,-hd-0.01*d,0,hw,-hd-0.01*d,0],ok?cFg:new T.Color("#d9534f"),1));
  g.position.z=zBase-Math.max(0.05,radius*0.0005);
  g.renderOrder=-1;
  plateObj=g;zup.add(g);
  return {ok,text};
}
function afterChange(refit){
  recompute();
  const has=parts.length>0;
  $("empty").hidden=has;$("hint").hidden=!has;
  $("resetView").hidden=!has;
  for(const b of viewsBox.children) b.disabled=!has;
  for(const id of ["partsCard","rotCard","plateCard","viewCard"]) $(id).hidden=!has;
  $("shot").disabled=!has;
  renderParts();
  if(refit) resetView();
  request();
}

/* ---------- elenco parti ---------- */
const fileColorsBtn=$("fileColors");
function renderParts(){
  const ul=$("parts");ul.innerHTML="";
  parts.forEach((p,i)=>{
    const li=document.createElement("li");li.className="part"+(p.visible?"":" off");
    const vis=document.createElement("input");vis.type="checkbox";vis.checked=p.visible;vis.setAttribute("aria-label","Mostra "+p.name);
    const col=document.createElement("input");col.type="color";col.value=p.color;col.setAttribute("aria-label","Colore di "+p.name);
    const nm=document.createElement("span");nm.className="nm";nm.textContent=p.name;nm.title=p.name;
    const tri=document.createElement("span");tri.className="tri";tri.textContent=p.tris.toLocaleString("it-IT")+" tri";
    vis.addEventListener("change",()=>{p.visible=vis.checked;p.mesh.visible=p.visible;li.classList.toggle("off",!p.visible);recompute();request()});
    col.addEventListener("input",()=>{p.color=col.value;p.mat.color.set(col.value);request()});
    li.append(vis,col,nm,tri);ul.appendChild(li);
  });
  fileColorsBtn.hidden=!parts.some(p=>p.fileColor);
}
function setColors(fn){parts.forEach((p,i)=>{p.color=fn(p,i);p.mat.color.set(p.color)});renderParts();request()}
$("applyAll").addEventListener("click",()=>{const c=$("allColor").value;setColors(()=>c)});
$("allColor").addEventListener("input",()=>{if(parts.length===1) setColors(()=>$("allColor").value)});
$("rainbow").addEventListener("click",()=>setColors((p,i)=>PALETTE[i%PALETTE.length]));
fileColorsBtn.addEventListener("click",()=>setColors((p,i)=>p.fileColor||PALETTE[i%PALETTE.length]));
$("showAll").addEventListener("click",()=>{for(const p of parts){p.visible=true;p.mesh.visible=true}recompute();renderParts();request()});

/* ---------- orientamento ---------- */
const rotBox=$("rot");
const axisInputs={};
for(const ax of ["x","y","z"]){
  const row=document.createElement("div");row.className="axis";
  row.innerHTML=`<b>${ax.toUpperCase()}</b>
    <input type="range" min="-180" max="180" step="1" value="0" aria-label="Rotazione attorno a ${ax.toUpperCase()}">
    <input type="number" min="-180" max="180" step="1" value="0" aria-label="Gradi attorno a ${ax.toUpperCase()}">
    <span class="btns"><button type="button" class="btn" data-d="-90">−90°</button><button type="button" class="btn" data-d="90">+90°</button></span>`;
  const [range,num]=row.querySelectorAll("input");
  const set=v=>{
    v=Math.round(Number(v)||0);v=((v+180)%360+360)%360-180;      // normalizza in [-180, 180)
    angles[ax]=v;range.value=v;num.value=v;
    rotM.rotation.set(angles.x*Math.PI/180,angles.y*Math.PI/180,angles.z*Math.PI/180,"XYZ");
    recompute();request();
  };
  range.addEventListener("input",()=>set(range.value));
  num.addEventListener("change",()=>set(num.value));
  row.querySelectorAll("button").forEach(b=>b.addEventListener("click",()=>set(angles[ax]+Number(b.dataset.d))));
  axisInputs[ax]=set;
  rotBox.appendChild(row);
}
$("rotReset").addEventListener("click",()=>{for(const ax of ["x","y","z"]) axisInputs[ax](0)});

/* ---------- piatto ---------- */
const plateOn=$("plateOn"),platePreset=$("platePreset"),dimIn={w:$("plateW"),d:$("plateD"),h:$("plateH")};
for(const [k,pr] of Object.entries(PRESETS)){const o=document.createElement("option");o.value=k;o.textContent=pr.label;platePreset.appendChild(o)}
{const o=document.createElement("option");o.value="custom";o.textContent="Misure personalizzate";platePreset.appendChild(o)}
function syncPlateUi(){
  plateOn.checked=plate.on;platePreset.value=plate.preset;
  for(const k of ["w","d","h"]) dimIn[k].value=String(plate[k]).replace(",",".");
  for(const el of [platePreset,...Object.values(dimIn)]) el.disabled=!plate.on;
  $("optGrid").disabled=plate.on;
  $("optGrid").parentElement.title=plate.on?"Con il piatto attivo la griglia è quella del piatto":"";
  if(grid) grid.visible=opts.grid&&!plate.on;
}
function plateChanged(refit){syncPlateUi();savePlate();recompute();if(refit) fitDistance();request()}
plateOn.addEventListener("change",()=>{plate.on=plateOn.checked;plateChanged(true)});
platePreset.addEventListener("change",()=>{
  const v=platePreset.value;plate.preset=v;
  if(PRESETS[v]) Object.assign(plate,PRESETS[v]);
  plateChanged(true);
});
for(const k of ["w","d","h"]) dimIn[k].addEventListener("change",()=>{
  const v=Number(String(dimIn[k].value).replace(",","."));
  if(v>0&&v<=5000){plate[k]=Math.round(v*10)/10;plate.preset="custom"}
  plateChanged(true);
});
syncPlateUi();

/* ---------- aspetto ---------- */
$("optGrid").addEventListener("change",e=>{opts.grid=e.target.checked;if(grid)grid.visible=opts.grid&&!plate.on;request()});
$("optWire").addEventListener("change",e=>{opts.wire=e.target.checked;for(const p of parts)p.mat.wireframe=opts.wire;request()});
$("optSpin").addEventListener("change",e=>{opts.spin=e.target.checked;request()});
$("optBack").addEventListener("change",e=>{opts.back=e.target.checked;for(const p of parts){p.mat.side=opts.back?T.DoubleSide:T.FrontSide;p.mat.needsUpdate=true}request()});
matchMedia("(prefers-color-scheme: dark)").addEventListener("change",()=>{recompute();request()});

/* ---------- caricamento file ---------- */
async function readFile(file){
  const buf=await file.arrayBuffer();
  const base=file.name.replace(/\.[^.]+$/,"");
  const head=new Uint8Array(buf,0,Math.min(4,buf.byteLength));
  const isZip=head[0]===0x50&&head[1]===0x4b;
  if(/\.3mf$/i.test(file.name)||(isZip&&!/\.stl$/i.test(file.name))) return {base,parts:parse3MF(buf,base)};
  return {base,parts:parseSTL(buf,base)};
}
async function loadFiles(files,append){
  files=[...files].filter(f=>/\.(stl|3mf)$/i.test(f.name));
  if(!files.length){say("Formato non supportato: scegli file .stl o .3mf.");return}
  say("");document.body.style.cursor="progress";
  const loaded=[],errors=[];
  for(const f of files){
    try{loaded.push(await readFile(f))}catch(e){errors.push(f.name+": "+(e.message||e))}
  }
  document.body.style.cursor="";
  if(loaded.length){
    if(!append) clearParts();
    const many=loaded.length>1||parts.length>0;
    for(const l of loaded) addParts(l.parts,many?l.base:null);
    // dopo il primo caricamento l'orientamento torna a zero
    if(!append) for(const ax of ["x","y","z"]) axisInputs[ax](0);
    afterChange(!append);
  }
  say(errors.join("\n"));
}
const fileInput=$("file");let appendNext=false;
for(const [id,app] of [["open",false],["pick",false],["add",true]]) $(id).addEventListener("click",()=>{appendNext=app&&parts.length>0;fileInput.value="";fileInput.click()});
fileInput.addEventListener("change",()=>{if(fileInput.files.length) loadFiles(fileInput.files,appendNext)});
for(const t of ["dragenter","dragover"]) stage.addEventListener(t,e=>{e.preventDefault();stage.classList.add("drag")});
for(const t of ["dragleave","drop"]) stage.addEventListener(t,e=>{e.preventDefault();stage.classList.remove("drag")});
stage.addEventListener("drop",e=>{if(e.dataTransfer?.files?.length) loadFiles(e.dataTransfer.files,e.altKey&&parts.length>0)});
window.addEventListener("dragover",e=>e.preventDefault());
window.addEventListener("drop",e=>e.preventDefault());

/* ---------- esempio ---------- */
$("sample").addEventListener("click",()=>{
  const mk=(geom,name,color,fn)=>{
    geom.rotateX(Math.PI/2);if(fn) fn(geom);
    const g=geom.index?geom.toNonIndexed():geom;
    return {name,positions:Float32Array.from(g.getAttribute("position").array),color};
  };
  const list=[
    mk(new T.CylinderGeometry(22,26,6,64),"Base","#5b7fa8",g=>g.translate(0,0,3)),
    mk(new T.TorusKnotGeometry(12,3.6,160,20,2,3),"Nodo","#e0a43a",g=>g.translate(0,0,26)),
    mk(new T.SphereGeometry(6,32,20),"Sfera","#d9726a",g=>g.translate(0,0,26))
  ];
  clearParts();addParts(list,null);
  for(const ax of ["x","y","z"]) axisInputs[ax](0);
  say("");afterChange(true);
});

/* ---------- immagine ---------- */
$("shot").addEventListener("click",()=>{
  frame(performance.now());
  const out=document.createElement("canvas");out.width=canvas.width;out.height=canvas.height;
  const g=out.getContext("2d");
  g.fillStyle=getComputedStyle(document.body).backgroundColor||"#fff";g.fillRect(0,0,out.width,out.height);
  g.drawImage(canvas,0,0);
  out.toBlob(b=>{
    const a=document.createElement("a");a.href=URL.createObjectURL(b);a.download="modello-3d.png";
    document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),2000);
  },"image/png");
});

afterChange(false);
resize();
// per i test e il debug da console
window.__viewer={get parts(){return parts},angles,get radius(){return radius},orient,rotM};
