const door=$('entrance'),join=location.hash.slice(1).match(/^join=([a-f0-9]{32}\.[a-f0-9]{32})$/)?.[1];
const make=$('makeRoom'),note=$('netNote');
function closeGame(message){
 ready=false;reset();if(document.pointerLockElement)document.exitPointerLock();
 if(room.open)room.close();
 if(!door.open)door.showModal();
 document.body.classList.add('outside');
 note.textContent=message;make.disabled=false;
 make.textContent=join?'重新加入':'重新开房';
 make.onclick=()=>location.reload();
 $('newGame').hidden=!join
}
function startRoom(){
 if(make.disabled)return;
 make.disabled=true;make.textContent=join?'正在加入…':'正在开房…';
 note.textContent='正在建立连接，请稍等。';
 socket={readyState:0,onmessage:receive,close(){}};
 try{
  openMeadow(socket,join,s=>note.textContent=s,closeGame,m=>{
   const qr=qrcode(0,'M');qr.addData(m.invite);qr.make();
   room.querySelector('img').src=qr.createDataURL(7,28);
   $('roomHint').textContent=m.local?'把链接或二维码发给朋友，保持此页在前台。':'房主离开后本局会结束。';
   $('roomStop').textContent='结束本局';
   camera.clearViewOffset();yaw=.035;pitch=.324;distance=cameraArm=touch&&innerHeight>innerWidth?8.5:6.45;door.close();document.body.classList.remove('outside');
   if(m.local)party.click()
  })
 }catch{closeGame('浏览器暂时无法连接，请用系统浏览器重试。')}
}
window.addEventListener('pagehide',()=>socket?.close());
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
document.addEventListener('visibilitychange',()=>{if(ready)send({type:'away',away:document.hidden})});
door.oncancel=e=>e.preventDefault();
door.showModal();document.body.classList.add('outside');
make.blur();
// Keep the foreground clear for the room invitation.
for(const n of herd)if(n.plump||n.root.position.distanceTo(camera.position)<3.45)n.root.visible=false;
camera.setViewOffset(innerWidth,innerHeight,innerWidth>innerHeight*1.25?.16*innerWidth:0,innerWidth>innerHeight*1.25?0:.16*innerHeight,innerWidth,innerHeight);
make.onclick=startRoom;
$('newGame').href=location.pathname+location.search;
if(join)startRoom();
else if(location.hash.startsWith('#join='))note.textContent='邀请不完整，请复制完整链接。';
