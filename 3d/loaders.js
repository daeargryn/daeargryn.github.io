// Lettura di file STL (binario e ASCII, anche con più "solid") e 3MF (zip + XML).
// Restituisce sempre un elenco di parti: {name, positions: Float32Array (3 vertici x triangolo, non indicizzato), color: "#rrggbb" | null}
import {unzipSync, strFromU8} from "./vendor.js";

/* ---------------- STL ---------------- */
export function parseSTL(buf, baseName){
  const len=buf.byteLength;
  if(len<15) throw new Error("File STL vuoto o troppo corto");
  const dv=new DataView(buf);
  const n=len>=84?dv.getUint32(80,true):0;
  const binary=len>=84&&84+n*50===len;
  if(!binary){
    // ASCII: inizia con "solid" e contiene "facet"; altrimenti si tenta il binario con il conteggio effettivo
    const head=strFromU8(new Uint8Array(buf,0,Math.min(len,2048)));
    if(/^\s*solid/i.test(head)&&/facet|vertex/i.test(head+" ")) return parseAsciiSTL(strFromU8(new Uint8Array(buf)),baseName);
    if(len<84) throw new Error("File STL non valido");
  }
  const count=binary?n:Math.floor((len-84)/50);
  const pos=new Float32Array(count*9);
  let o=84,k=0;
  for(let i=0;i<count;i++){
    o+=12; // normale, ignorata
    for(let j=0;j<9;j++,o+=4) pos[k++]=dv.getFloat32(o,true);
    o+=2;  // attributo
  }
  if(!count) throw new Error("Il file STL non contiene triangoli");
  return [{name:baseName,positions:pos,color:null}];
}
function parseAsciiSTL(text,baseName){
  const parts=[];
  const solidRe=/solid[ \t]*([^\r\n]*)([\s\S]*?)endsolid[^\r\n]*/gi;
  const vRe=/vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g;
  let m,any=false;
  const grab=(name,body)=>{
    const arr=[];let v;vRe.lastIndex=0;
    while((v=vRe.exec(body))) arr.push(+v[1],+v[2],+v[3]);
    const usable=arr.length-arr.length%9;
    if(usable>0) parts.push({name:name||baseName,positions:Float32Array.from(arr.length===usable?arr:arr.slice(0,usable)),color:null});
  };
  while((m=solidRe.exec(text))){any=true;grab(m[1].trim(),m[2])}
  if(!any) grab(baseName,text);
  if(!parts.length) throw new Error("Il file STL non contiene triangoli");
  if(parts.length===1) parts[0].name=parts[0].name||baseName;
  return parts;
}

/* ---------------- 3MF ---------------- */
const UNIT={micron:0.001,millimeter:1,centimeter:10,inch:25.4,foot:304.8,meter:1000};
const ID=[1,0,0,0, 0,1,0,0, 0,0,1,0, 0,0,0,1];
// matrici 4x4 "a vettore riga" come nel 3MF: v' = v * M ; compose(a,b) = applica prima a, poi b
function compose(a,b){
  const r=new Array(16);
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){let s=0;for(let k=0;k<4;k++) s+=a[i*4+k]*b[k*4+j];r[i*4+j]=s}
  return r;
}
function parseTransform(s){
  if(!s) return ID;
  const v=s.trim().split(/\s+/).map(Number);
  if(v.length!==12||v.some(x=>!isFinite(x))) return ID;
  return [v[0],v[1],v[2],0, v[3],v[4],v[5],0, v[6],v[7],v[8],0, v[9],v[10],v[11],1];
}
const attr=(el,name)=>{
  const a=el.getAttribute(name);if(a!=null) return a;
  for(const x of el.attributes) if(x.localName===name) return x.value;
  return null;
};
const hex6=c=>{
  if(!c) return null;c=c.trim();
  const m=/^#?([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(c);
  return m?"#"+m[1].toLowerCase():null;
};
function norm(path){return path.replace(/^\/+/,"")}

function parseModelXml(text){
  const doc=new DOMParser().parseFromString(text,"application/xml");
  if(doc.getElementsByTagName("parsererror").length) throw new Error("XML del modello 3MF non valido");
  const root=doc.documentElement;
  const unit=UNIT[(root.getAttribute("unit")||"millimeter").toLowerCase()]??1;
  const groups=new Map(); // id -> array di colori (da basematerials e colorgroup)
  const objects=new Map();
  const items=[];
  const byName=(el,ln)=>[...el.children].filter(c=>c.localName===ln);
  for(const pass of [0,1]) for(const res of byName(root,"resources")){
    for(const g of res.children){
      if(pass===0&&g.localName!=="basematerials"&&g.localName!=="colorgroup") continue;
      if(pass===1&&(g.localName==="basematerials"||g.localName==="colorgroup")) continue;
      if(g.localName==="basematerials"){
        groups.set(g.getAttribute("id"),byName(g,"base").map(b=>hex6(b.getAttribute("displaycolor"))));
      }else if(g.localName==="colorgroup"){
        groups.set(g.getAttribute("id"),byName(g,"color").map(c=>hex6(c.getAttribute("color"))));
      }else if(g.localName==="object"){
        const o={id:g.getAttribute("id"),type:g.getAttribute("type")||"model",name:g.getAttribute("name"),
          pid:g.getAttribute("pid"),pindex:g.getAttribute("pindex"),mesh:null,components:null};
        const mesh=byName(g,"mesh")[0];
        if(mesh){
          const vs=byName(byName(mesh,"vertices")[0]||mesh,"vertex");
          const verts=new Float32Array(vs.length*3);
          for(let i=0;i<vs.length;i++){verts[i*3]=+vs[i].getAttribute("x");verts[i*3+1]=+vs[i].getAttribute("y");verts[i*3+2]=+vs[i].getAttribute("z")}
          const ts=byName(byName(mesh,"triangles")[0]||mesh,"triangle");
          const idx=new Uint32Array(ts.length*3);
          const tcol=new Array(ts.length); // colore per triangolo (hex) oppure null
          for(let i=0;i<ts.length;i++){
            const t=ts[i];
            idx[i*3]=+t.getAttribute("v1");idx[i*3+1]=+t.getAttribute("v2");idx[i*3+2]=+t.getAttribute("v3");
            const tp=t.getAttribute("pid"), pid=tp??o.pid, p1=t.getAttribute("p1")??(tp==null?o.pindex:null);
            tcol[i]=pid!=null&&p1!=null?(groups.get(pid)?.[+p1]??null):null;
          }
          o.mesh={verts,idx,tcol};
        }
        const comps=byName(g,"components")[0];
        if(comps) o.components=byName(comps,"component").map(c=>({objectid:c.getAttribute("objectid"),path:attr(c,"path"),transform:parseTransform(c.getAttribute("transform"))}));
        objects.set(o.id,o);
      }
    }
  }
  for(const b of byName(root,"build")) for(const it of byName(b,"item"))
    items.push({objectid:it.getAttribute("objectid"),transform:parseTransform(it.getAttribute("transform")),path:attr(it,"path")});
  return {unit,objects,items,groups};
}

export function parse3MF(buf,baseName){
  let files;
  try{files=unzipSync(new Uint8Array(buf))}catch(e){throw new Error("File 3MF non valido (archivio zip illeggibile)")}
  // percorso del modello radice
  let rootPath="3D/3dmodel.model";
  if(files["_rels/.rels"]){
    const rels=new DOMParser().parseFromString(strFromU8(files["_rels/.rels"]),"application/xml");
    for(const r of rels.getElementsByTagName("Relationship")) if(/3dmodel$/i.test(r.getAttribute("Type")||"")){rootPath=norm(r.getAttribute("Target"));break}
  }
  if(!files[rootPath]){
    const alt=Object.keys(files).find(k=>/\.model$/i.test(k));
    if(!alt) throw new Error("Nel 3MF non c'è nessun modello 3D");
    rootPath=alt;
  }
  const cache=new Map();
  const getModel=p=>{
    p=norm(p);
    if(!cache.has(p)){
      if(!files[p]) throw new Error("File mancante nel 3MF: "+p);
      cache.set(p,parseModelXml(strFromU8(files[p])));
    }
    return cache.get(p);
  };
  const root=getModel(rootPath);
  const out=new Map(); // chiave oggetto+colore -> parte (le istanze dello stesso oggetto si fondono)
  const addChunk=(key,name,color,arr)=>{
    let p=out.get(key);
    if(!p){p={name,color,chunks:[],instances:0};out.set(key,p)}
    p.chunks.push(arr);
  };
  const visit=(model,modelPath,objectId,tf,rootName,instKeyPrefix,depth)=>{
    if(depth>16) throw new Error("Struttura 3MF troppo annidata");
    const o=model.objects.get(objectId);
    if(!o) return;
    if(/^(support|solidsupport|surface)$/i.test(o.type)) return;
    const name=o.name||rootName||("Oggetto "+objectId);
    if(o.mesh){
      const {verts,idx,tcol}=o.mesh, s=model.unit;
      // triangoli raggruppati per colore
      const groups=new Map();
      for(let i=0;i<tcol.length;i++){const c=tcol[i]||"";(groups.get(c)||groups.set(c,[]).get(c)).push(i)}
      for(const [c,list] of groups){
        const arr=new Float32Array(list.length*9);
        let k=0;
        for(const ti of list)for(let j=0;j<3;j++){
          const vi=idx[ti*3+j]*3, x=verts[vi]*s,y=verts[vi+1]*s,z=verts[vi+2]*s;
          arr[k++]=x*tf[0]+y*tf[4]+z*tf[8]+tf[12]*1;
          arr[k++]=x*tf[1]+y*tf[5]+z*tf[9]+tf[13]*1;
          arr[k++]=x*tf[2]+y*tf[6]+z*tf[10]+tf[14]*1;
        }
        addChunk(instKeyPrefix+"|"+modelPath+"|"+objectId+"|"+c,groups.size>1&&c?name+" · "+c:name,c||null,arr);
      }
    }
    if(o.components) for(const c of o.components){
      const cp=c.path?norm(c.path):modelPath, cm=c.path?getModel(cp):model;
      const t=c.transform.slice(); t[12]*=model.unit; t[13]*=model.unit; t[14]*=model.unit; // traslazione nelle unità del file che dichiara il componente
      visit(cm,cp,c.objectid,compose(t,tf),name,instKeyPrefix,depth+1);
    }
  };
  const items=root.items.length?root.items:[...root.objects.keys()].filter(id=>root.objects.get(id).mesh).map(id=>({objectid:id,transform:ID,path:null}));
  for(const it of items){
    const t=it.transform.slice(); t[12]*=root.unit;t[13]*=root.unit;t[14]*=root.unit;
    const mp=it.path?norm(it.path):rootPath, m=it.path?getModel(mp):root;
    visit(m,mp,it.objectid,t,null,"",0);
  }
  // unione dei pezzi con la stessa chiave e conteggio istanze per il nome
  const parts=[];
  for(const p of out.values()){
    const total=p.chunks.reduce((s,c)=>s+c.length,0);
    const pos=new Float32Array(total);let o=0;
    for(const c of p.chunks){pos.set(c,o);o+=c.length}
    if(total) parts.push({name:p.name,positions:pos,color:p.color,copies:p.chunks.length});
  }
  if(!parts.length) throw new Error("Il 3MF non contiene mesh stampabili");
  // più copie dello stesso oggetto: indicate nel nome
  for(const p of parts) if(p.copies>1) p.name+=" ×"+p.copies;
  if(parts.length===1&&(!parts[0].name||/^Oggetto/.test(parts[0].name))) parts[0].name=baseName;
  return parts;
}
