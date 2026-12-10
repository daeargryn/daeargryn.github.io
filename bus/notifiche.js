// Notifica fissa del percorso in corso + avviso a ogni fermata superata (si aggiornano finché la pagina resta attiva)
(()=>{
const supported=()=>"Notification" in window&&"serviceWorker" in navigator&&location.protocol.startsWith("http");
let pref=null;try{pref=localStorage.getItem("l157notif")}catch(e){}
let notifOn=false,wake=null,wakeOn=false,lastCur=null,lastText="",finished=false;
const perm=()=>supported()?Notification.permission:"unsupported";
notifOn=supported()&&perm()==="granted"&&pref!=="0";
if(supported()) navigator.serviceWorker.register("sw.js").catch(()=>{});
const save=v=>{pref=v?"1":"0";try{localStorage.setItem("l157notif",pref)}catch(e){}};
const reg=()=>navigator.serviceWorker.ready;
async function show(title,opt){try{(await reg()).showNotification(title,opt)}catch(e){}}
async function closeTag(tag){try{for(const n of await (await reg()).getNotifications({tag})) n.close()}catch(e){}}

/* ---------- permesso ---------- */
window.rideNotifAsk=()=>{
  if(!supported()) return;
  if(perm()==="granted"){if(pref!=="0") notifOn=true;return}
  if(perm()==="default"&&(!navigator.userActivation||navigator.userActivation.isActive)){
    Notification.requestPermission().then(p=>{notifOn=p==="granted";if(notifOn) save(true);if(window.renderRide&&ride) renderRide()}).catch(()=>{});
  }
};

/* ---------- opzioni nella scheda del percorso ---------- */
window.rideOptsHTML=()=>{
  let h='<div class="ride-opts">';
  if(!supported()) h+='<span>Notifiche non disponibili in questo browser (su iPhone servono iOS 16.4+ e “Aggiungi a Home”).</span>';
  else if(perm()==="denied") h+='<span>Notifiche bloccate: abilitale dalle impostazioni del sito per vedere la prossima fermata anche fuori dall\'app.</span>';
  else h+=`<label><input type="checkbox" id="rnOn"${notifOn&&perm()==="granted"?" checked":""}> Notifica fissa con la prossima fermata e avviso a ogni fermata</label>`;
  if("wakeLock" in navigator) h+=`<label><input type="checkbox" id="rnWake"${wakeOn?" checked":""}> Tieni lo schermo acceso (la posizione si aggiorna meglio)</label>`;
  if(supported()&&perm()!=="denied") h+='<span class="ride-note">Le notifiche si aggiornano finché il telefono lascia attiva la pagina; con lo schermo bloccato la posizione può fermarsi.</span>';
  return h+"</div>";
};
window.rideOptsBind=box=>{
  const on=box.querySelector("#rnOn"),wk=box.querySelector("#rnWake");
  if(on) on.addEventListener("change",async()=>{
    if(on.checked){
      if(perm()==="default") await Notification.requestPermission();
      notifOn=perm()==="granted";on.checked=notifOn;save(notifOn);lastText="";lastCur=null;rideNotify();
    }else{notifOn=false;save(false);closeTag("bus-ride");closeTag("bus-ride-alert")}
  });
  if(wk) wk.addEventListener("change",()=>setWake(wk.checked));
};
async function setWake(v){
  wakeOn=v;
  try{
    if(v&&!wake){wake=await navigator.wakeLock.request("screen");wake.addEventListener("release",()=>{wake=null})}
    else if(!v&&wake){await wake.release();wake=null}
  }catch(e){wakeOn=false;const c=document.getElementById("rnWake");if(c) c.checked=false}
}
// il blocco si perde quando la pagina va in secondo piano: lo si riprende al ritorno
document.addEventListener("visibilitychange",()=>{if(document.visibilityState==="visible"&&wakeOn&&!wake) setWake(true)});

/* ---------- aggiornamento ---------- */
function end(){
  lastCur=null;lastText="";finished=false;
  closeTag("bus-ride");closeTag("bus-ride-alert");
  if(wake){wake.release().catch(()=>{});wake=null}wakeOn=false;
}
window.rideNotify=()=>{
  if(!ride){end();return}
  if(!notifOn||!supported()||perm()!=="granted") return;
  const {seq,cur,r}=ride,n=seq.length,dest=S[seq[n-1].k][0],{sec}=nowInfo(),nowM=sec/60;
  if(cur>=n){
    if(finished) return;finished=true;
    show("Arrivato a "+dest,{body:"Corsa conclusa.",tag:"bus-ride",silent:false,vibrate:[300,100,300],data:{}});
    setTimeout(()=>closeTag("bus-ride"),60000);return;
  }
  const next=seq[cur],nm=S[next.k][0],left=n-1-cur,eta=Math.round(next.t-nowM);
  const at=ride.at>=0&&ride.at<n?"Fermo a "+S[seq[ride.at].k][0]+" · ":"";
  const title=`Linea ${r.line} · prossima: ${nm}`;
  const body=at+`alle ${fmt(next.t)}${eta>0?` (tra ${eta} min)`:""} · `+(cur===n-1?"scendi alla prossima":`scendi a ${dest} tra ${left} ${left===1?"fermata":"fermate"}`);
  // avviso quando si supera una fermata (non al primo calcolo, per non avvisare per fermate già passate)
  if(lastCur!==null&&cur>lastCur){
    const passed=S[seq[cur-1].k][0];
    show("Passata "+passed,{body:cur===n-1?`Scendi alla prossima: ${nm}`:`Prossima fermata: ${nm} alle ${fmt(next.t)}`,tag:"bus-ride-alert",renotify:true,silent:false,vibrate:[200,100,200],data:{}});
    setTimeout(()=>closeTag("bus-ride-alert"),12000);
  }
  lastCur=cur;
  if(title+body!==lastText){
    lastText=title+body;
    // fissa: resta finché non la chiudi o termini il percorso; aggiornata senza suono
    show(title,{body,tag:"bus-ride",requireInteraction:true,silent:true,renotify:false,data:{}});
  }
};
})();
