self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let kind='test';
 try{kind=event.data.json().kind}catch{}
 const body=kind==='invite'?'收到新的組隊邀請，請在三分鐘內回應。':kind==='mail'?'收到好友私訊，開啟遊戲查看。':'這台裝置已收到測試通知。';
 event.waitUntil(self.registration.showNotification('三人上場',{body,icon:'/assets/baseball/ball192.png',tag:'ball-'+kind,data:{kind}}))
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();
 event.waitUntil((async()=>{
  const pages=await self.clients.matchAll({type:'window'});
  const page=pages.find(p=>new URL(p.url).pathname==='/games/baseball');
  if(page){await page.focus();page.postMessage({event:'baseball-notice',kind:event.notification.data?.kind});return}
  await self.clients.openWindow('/games/baseball?squad=1')
 })())
});
