// logica pura: dati, calcolo delle corse, formattazione (nessun accesso al DOM)
let S={}, COORD={}, POLES={}, LINES=[], NAMES={}, AREAS=[], TRIPS=[];
function loadData(d){
  S=d.stops; COORD=d.coords||{}; POLES=d.poles||{}; LINES=d.lines; NAMES=d.names; AREAS=d.areas;
  // [linea, id, direzione, flag (T=trasferimento, V=arrivo da verificare), partenza (min), "fermata:min-dalla-partenza …", giorni (0=dom … 6=sab), orario volo]
  TRIPS=d.trips.map(([line,id,dir,flags,start,seq,days,volo])=>{
    const stops=[],t=[];
    for(const p of seq.split(" ")){const [k,o]=p.split(":");stops.push(k);t.push(o===undefined?null:start+ +o)}
    return {line,id,dir,stops,t,days:days.split("").map(Number),volo,trasf:flags.includes("T"),check:flags.includes("V")};
  });
}

// calendario scelto: giorno della settimana (0=dom … 6=sab). Ogni corsa vale solo in certi giorni.
let CAL={dow:new Date().getDay()};
const inCal=tr=>tr.days.includes(CAL.dow);
const DAYN=["domenica","lunedì","martedì","mercoledì","giovedì","venerdì","sabato"];
// distanza in metri (haversine)
function dist(a,b){const R=6371000,r=Math.PI/180,dLa=(b[0]-a[0])*r,dLo=(b[1]-a[1])*r;
  const h=Math.sin(dLa/2)**2+Math.cos(a[0]*r)*Math.cos(b[0]*r)*Math.sin(dLo/2)**2;return 2*R*Math.asin(Math.sqrt(h))}
// palina usata dalla corsa (come nel Bus: eventuali pali per linea/direzione, altrimenti la fermata)
const CP=(k,tr)=>POLES[k+"|"+tr.line+"|"+tr.dir]||COORD[k]||null;
const fmtD=m=>m<1000?Math.round(m/10)*10+" m":(m/1000).toFixed(1).replace(".",",")+" km";

const fmt=m=>String(Math.floor(m/60)).padStart(2,"0")+":"+String(m%60).padStart(2,"0");
const lastStop=tr=>{for(let k=tr.stops.length-1;k>=0;k--) if(tr.t[k]!=null) return k;return tr.stops.length-1};
const firstStop=tr=>tr.t.findIndex(x=>x!=null);

// solo corse dirette: la navetta è andata o ritorno, senza cambi
function legs(o,d,lines){
  const res=[];
  for(const tr of TRIPS){
    if(!lines.includes(tr.line)||!inCal(tr)) continue;
    const i=tr.stops.indexOf(o), j=tr.stops.indexOf(d,i+1);
    if(i>=0&&j>i&&tr.t[i]!=null&&tr.t[j]!=null) res.push({dep:tr.t[i],arr:tr.t[j],line:tr.line,tr,i,j});
  }
  return res;
}
// riga descrittiva: volo in partenza (andata) o atterraggio (ritorno)
function voloTxt(tr){
  if(tr.volo==null) return `${NAMES[tr.line]} · trasferimento`;
  return tr.dir==="and"?`volo <b>${fmt(tr.volo)}</b> per ${NAMES[tr.line]}`:`atterra <b>${fmt(tr.volo)}</b> da ${NAMES[tr.line]}`;
}

function servedBy(lines){const s=new Set();for(const tr of TRIPS) if(lines.includes(tr.line)&&inCal(tr)) tr.stops.forEach((k,i)=>{if(tr.t[i]!=null)s.add(k)});return s}
