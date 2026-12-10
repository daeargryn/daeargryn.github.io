// service worker minimo: serve a mostrare le notifiche del percorso in corso (su Android il costruttore Notification non funziona)
self.addEventListener("install",()=>self.skipWaiting());
self.addEventListener("activate",e=>e.waitUntil(self.clients.claim()));
self.addEventListener("notificationclick",e=>{
  if(e.notification.tag!=="bus-ride") e.notification.close();   // la notifica fissa resta; gli avvisi si chiudono al tocco
  e.waitUntil(self.clients.matchAll({type:"window",includeUncontrolled:true}).then(cs=>{
    for(const c of cs) if(c.url.includes("/bus/")) return c.focus();
    return self.clients.openWindow("./");
  }));
});
