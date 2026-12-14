// A WebRTC star. Only the creator accepts connections and simulates the world.
// The service introduces peers. No map, inventory or avatar data is posted to it.
function openMeadow(client,token,update,fail,connected){
 const key=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
 const creator=!token,roomKey=token||key()+'.'+key(),[id,secret]=roomKey.split('.');
 const invite=location.href.split('#')[0]+'#join='+roomKey;
 const node=new Peer('grass-'+(creator?id:key()),{debug:0});
 let ended=false,started=false,route,nextId=0,lastState=null;
 const guests=new Map(),links=new Set(),boot=setTimeout(()=>end('没能连上，请换个网络或浏览器重试。'),32000);
 const deliver=msg=>{if(!ended)client.onmessage?.({data:JSON.stringify(msg)})};
 const lobby=()=>({host:1,players:Array.from(guests.values(),p=>({id:p.id,seat:p.seat,away:p.away}))});
 function write(link,msg){
  if(!link.open)return;
  if((msg.type==='pose'||msg.type==='world')&&link.dataChannel.bufferedAmount>192000)return;
  link.send(JSON.stringify(msg))
 }
 function broadcast(m,except){
  for(const p of guests.values())if(p!==except)p.send(m)
 }
 function end(reason){
  if(ended)return;
  ended=true;clearTimeout(boot);
  client.readyState=3;
  if(creator)for(const c of links)write(c,{type:'closed'});
  setTimeout(()=>node.destroy(),170);
  if(reason)fail(reason,started)
 }
 function enter(m){
  if(!started){
   if(m.type!=='hello')return;
   started=true;clearTimeout(boot);client.readyState=1;
   deliver(m);connected(m);return
  }
  deliver(m)
 }
 client.close=()=>end();
 function attach(link){
  if(guests.size>=4){
   write(link,{type:'full'});setTimeout(()=>link.close(),380);return
  }
  let seat=1;
  while([...guests.values()].some(p=>p.seat===seat))seat++;
  const p={id:++nextId,seat,away:false,seq:0,send:link?m=>write(link,m):enter};
  guests.set(p.id,p);
  if(link)link.on('close',()=>{
   if(guests.delete(p.id)&&!ended)broadcast({type:'lobby',...lobby()})
  });
  const receive=m=>{
   if(!guests.has(p.id)||ended||!m)return;
   if(m.type==='pose'&&Array.isArray(m.p)&&m.p.length===42&&m.p.every(n=>Number.isFinite(n)&&Math.abs(n)<1e6)){
    p.pose={type:'pose',from:p.id,p:m.p};broadcast(p.pose,p)
   }else if(m.type==='away'&&p.away!==!!m.away){
    p.away=!!m.away;broadcast({type:'lobby',...lobby()})
   }else if(!link){
    if(m.type==='world'){lastState=m.w;broadcast(m,p)}
    if(m.type==='stop')end('房间已关闭')
   }else if(m.type==='action'&&['pull','take','toss','bite','attack','bell'].includes(m.name)&&
    Number.isSafeInteger(m.seq)&&m.seq>p.seq&&Array.isArray(m.args)&&m.args.length<=9&&m.args.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7)){
    p.seq=m.seq;deliver({type:'action',from:p.id,name:m.name,seq:m.seq,args:m.args})
   }
  };
  if(!link)client.send=text=>receive(JSON.parse(text));
  p.send({type:'hello',...lobby(),self:p.id,invite,world:lastState,limit:4,local:!link});
  broadcast({type:'lobby',...lobby()});
  for(const q of guests.values())if(q!==p&&q.pose)p.send(q.pose);
  return receive
 }
 node.on('error',e=>{
  if(ended)return;
  if(started&&creator&&!['server-error','socket-closed','network'].includes(e.type))return;
  end(e.type==='peer-unavailable'?'房间已关闭或链接已失效。':'连接失败，请换个网络重试。')
 });
 node.on('disconnected',()=>{
  if(!ended)setTimeout(()=>{if(!ended&&node.disconnected&&!node.destroyed)node.reconnect()},1300)
 });
 node.on('connection',c=>{
  if(!creator||ended||c.metadata?.key!==secret||links.size>=6){c.close();return}
  links.add(c);c.on('close',()=>links.delete(c));c.on('error',()=>c.close());
  const limit=setTimeout(()=>{if(!c.open)c.close()},20000);
  c.on('open',()=>{
   clearTimeout(limit);
   const receive=attach(c);if(!receive)return;
   let at=performance.now(),count=0;
   c.on('data',s=>{
    if(performance.now()-at>1000){at=performance.now();count=0}
    if(typeof s!=='string'||s.length>2048||++count>100)return c.close();
    let m;try{m=JSON.parse(s)}catch{return}
    receive(m)
   })
  })
 });
 node.once('open',()=>{
  if(ended||started)return;
  if(creator){attach();return}
  update('正在连接房主…');
  route=node.connect('grass-'+id,{serialization:'raw',reliable:true,metadata:{key:secret}});
  client.send=s=>{if(route.open&&route.dataChannel.bufferedAmount<512000)route.send(s)};
  route.on('data',s=>{
   if(typeof s!=='string'||s.length>1048576)return;
   let m;try{m=JSON.parse(s)}catch{return}
   if(m.type==='full')return end('房间已经有 4 只猪了，等空位后再来吧。');
   if(m.type==='closed')return end('房主结束了这局游戏。');
   if(['hello','lobby','world','pose'].includes(m.type))enter(m)
  });
  route.on('error',()=>end('连接已断开，请重新加入。'));
  route.on('close',()=>end('与房主的连接已断开。'))
 })
}
