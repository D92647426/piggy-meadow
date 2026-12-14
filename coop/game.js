(()=>{"use strict";
// Compact poses, 20 updates per second. Do not transmit generated vertex buffers.
const round=x=>Math.round(x*1000)/1000;
const angleDelta=(a,b)=>Math.atan2(sin(b-a),cos(b-a));
function localPose(){
 const clip=previewLayer,tilt=previewEyes[0].visible?(preview?.index===1?-1:1):0;
 return [
  ...player.position.toArray(),player.rotation.y,                       // 0
  ...body.position.toArray(),body.rotation.x,body.rotation.y,body.rotation.z, // 4
  ...body.scale.toArray(),bend,stride,phase%tau,airPose,crouch.amount,   // 10
  rollTime,rollTime<0?0:clamp((rollTime-riseAt)/riseDuration),shownMood,wardrobe.preview, // 18
  mouth.position.y,eyes[0].scale.y,tail.rotation.x,tail.rotation.y,
  ears[0].hinge.rotation.x,ears[1].hinge.rotation.x,                     // 26
  clip.position.z,clip.position.y,clip.rotation.x,clip.scale.z,tilt,
  face.rotation.z,bracePull,dipPull,hiding?.tuck||0,                    // 33
  coat.back.mud,coat.back.earth,coat.belly.mud,coat.belly.earth,Number(!!(held||pulling))+(elapsed<movingUntil?2:0)
 ].map(round)
}
// Take an unadorned template before the local pig can pick up food or dress.
// The children of each rig use their own shader parameters and animated vertices.
const template=player.clone(),nodes=new Map(),freeRigs=[];
player.traverse(o=>nodes.set(o,nodes.size));
function makePeer(){
 const root=template.clone(),all=[];
 root.traverse(o=>all.push(o));
 const part=o=>all[nodes.get(o)];
 const geo=skinGeo.clone(),look={value:0},tint={value:peach.color.clone()};
 const a={
  root,body:part(body),face:part(face),hide:part(hide),mouth:part(mouth),muzzle:part(muzzle),
  hipPivot:part(hipPivot),tail:part(tail),eyes:eyes.map(part),lids:lids.map(part),previewEyes:previewEyes.map(part),
  preview:part(previewLayer),blob:part(blob),ears:ears.map(e=>({side:e.side,hinge:part(e.hinge)})),
  features:features.map(f=>Object.fromEntries(Object.entries(f).map(([k,v])=>[k,k==='side'?v:part(v)]))),
  skinGeo:geo,coat:makeCoat(geo,look),outfitTint:tint,look
 };
 a.blob.material=soft.clone();
 a.hide.geometry=geo;a.hide.material=hide.material.clone();a.hide.material.onBeforeCompile=pigShader(look,tint);
 a.wardrobe=makeWardrobe(a,true);
 root.userData.peer=true;
 return a
}
function addPeer(id,seat){
 const a=freeRigs.pop()||makePeer();
 a.slot=seat;a.id=id;a.lastHit=-1;a.root.visible=false;a.p=null;a.to=null;a.busy=false;a.packet=null;
 a.pads??=pads();a.overlapAt=null;
 a.label=document.createElement('div');a.label.className='peer-label';a.label.hidden=true;
 a.label.textContent=seat+' 号猪';a.label.style.setProperty('--color',colors[seat-1]);
 $('hud').append(a.label);scene.add(a.root);peers.set(id,a)
}
function removePeer(a){
 if(!guest)releaseFood(a);
 a.root.removeFromParent();a.label.remove();peers.delete(a.id);
 freeRigs.push(a)
}
function receivePose(a,p){
 if(!a||p.length!==42)return;
 p[0]=clamp(p[0],-149,149);p[1]=clamp(p[1],-50,50);p[2]=clamp(p[2],-149,149);
 p[21]=clamp(Math.round(p[21]),0,41);
 fillPads(a.pads,p[3],p[4],p[5],p[6],p[7],p[8],p[9],p[10],p[11],p[12],p[13],p[21]===37?.46:1);
 a.to=p;a.busy=!!(p[41]&1);a.packet=performance.now();
 if(!a.p){
  a.root.position.fromArray(p);a.root.rotation.y=p[3];a.p=p.slice()
 }
}
// Build the hull from the latest network pose, not the lagging display rig.
// The attack preview never transfers momentum. Real body tilt, crouching,
// rollover and height do affect the shoulders, muzzle and feet.
const pads=()=>Array.from({length:10},()=>new V());
const ownPads=pads(),rotation=new T.Euler(),hullRotation=new T.Quaternion(),yawRotation=new T.Quaternion();
let movingUntil=-1;
function fillPads(dst,yaw,x,y,z,rx,ry,rz,sx,sy,sz,bend,size){
 yawRotation.setFromAxisAngle(upAxis,yaw);
 hullRotation.setFromEuler(rotation.set(rx,ry,rz)).premultiply(yawRotation);
 const px=x*cos(yaw)+z*sin(yaw),pz=z*cos(yaw)-x*sin(yaw);
 function pad(i,u,v,w,r){
  const a=dst[i].set(u*sx,v*sy,w*sz).applyQuaternion(hullRotation);
  a.x+=px;a.y+=y;a.z+=pz;a.multiplyScalar(size);a.radius=r*size
 }
 // Short overlapping rounded sections keep the side smooth and leave
 // enough room to brush past another pig's flank.
 for(let i=0;i<4;i++)pad(i,0,0,-.391+i*.263,.579);
 pad(4,.45*sin(bend),-.05,.45*cos(bend),.57);
 pad(5,.927*sin(bend),-.15,.927*cos(bend),.149);
 for(let i=0;i<4;i++)pad(6+i,i%2?.27:-.27,-.55,i<2?-.54:.51,.166)
}
function contact(p,prev,turn,y,dt){
 if(!peers.size||bed.load)return;
 const dx=p.x-prev.x,dz=p.z-prev.z;
 if(dx*dx+dz*dz>1e-8||abs(turn)>.0001||airborne||rollTime>=0)movingUntil=elapsed+.14;
 let built=false;
 for(const other of peers.values()){
  const a=other.to;if(!a||a[36]>.15)continue;
  const x=p.x-a[0],z=p.z-a[2];
  if(x*x+z*z>16||abs(y-a[1])>2.7){other.overlapAt=null;continue}
  if(!built){
   const b=body.position,r=body.rotation,s=body.scale;
   fillPads(ownPads,heading,b.x,b.y,b.z,r.x,r.y,r.z,s.x,s.y,s.z,bend,player.scale.x);
   built=true
  }
  let depth=0,nx=0,nz=0;
  for(const u of ownPads)for(const v of other.pads){
   const dy=y-a[1]+u.y-v.y,r=u.radius+v.radius,rr=r*r-dy*dy;
   if(rr<=0)continue;
   const ax=x+u.x-v.x,az=z+u.z-v.z,d2=ax*ax+az*az;
   if(d2>=rr)continue;
   const d=sqrt(d2),amount=sqrt(rr)-d;
   if(amount<=depth)continue;
   depth=amount;nx=ax/(d||1);nz=az/(d||1)
  }
  if(depth<.0005){other.overlapAt=null;continue}
  // The moving client clips its own step. A stationary pig stays put.
  // After a reconnect, only one seat resolves coincident idle poses.
  other.overlapAt??=elapsed;
  const active=elapsed<movingUntil,remote=(a[41]&2)&&performance.now()-other.packet<250;
  if(!active&&(remote||self<other.id||elapsed-other.overlapAt<.24||depth<.025))continue;
  // On a deep landing / overdue packet, the nearest pad may already be
  // behind the snout. Separate along the centres instead of crossing over.
  if(depth>.12||nx*x+nz*z<=0||abs(nx*z-nz*x)<.12){
   const len=hypot(x,z);
   nx=len>.001?x/len:self<other.id?-1:1;nz=len>.001?z/len:0;
   depth=0;
   for(const u of ownPads)for(const v of other.pads){
    const ax=x+u.x-v.x,az=z+u.z-v.z,dy=y-a[1]+u.y-v.y;
    const cross=nx*az-nz*ax,r=u.radius+v.radius,rr=r*r-dy*dy-cross*cross;
    if(rr>0)depth=max(depth,sqrt(rr)-nx*ax-nz*az)
   }
  }
  const inward=clamp(-nx*dx-nz*dz,0,depth);
  // Only split the residual packet overlap, never the inward movement.
  const repair=min(6*dt,(depth-inward)*(remote?.48:1));
  p.x+=nx*(inward+repair);p.z+=nz*(inward+repair)
 }
}
const projected=new V(),previous=new V();
function showPeer(a,dt){
 if(!a.p)return;
 const {p,to,root,body,face,coat,tail,blob,preview:layer}=a;
 const blend=1-Math.exp(-22*dt);
 previous.copy(root.position);
 for(let i=0;i<p.length;i++){
  if(i===20||i===21||i===32||i>=37||i===18&&(to[i]<0||p[i]<0))p[i]=to[i];
  else if(i===3||i===9||i===15)p[i]+=angleDelta(p[i],to[i])*blend;
  else p[i]=mix(p[i],to[i],blend)
 }
 root.position.fromArray(p);root.rotation.y=p[3];a.head=face;a.pace=1.3*p[14];
 if(!guest&&p[18]<0&&p[36]<.02){
  const dx=p[0]-previous.x,dz=p[2]-previous.z;
  if(dx*dx+dz*dz>.0000002){
   nudge(root.position,dx,dz,1,dt);
   // Resolve against a temporary position so a delayed packet cannot move the actual player.
   resolveMelons(projected.copy(root.position),root,previous,0,dt,a)
  }
 }
 const dist=player.position.distanceToSquared(root.position);
 root.visible=dist<52**2;
 a.label.hidden=true;
 if(!root.visible)return;
 body.position.fromArray(p,4);body.rotation.set(p[7],p[8],p[9]);body.scale.fromArray(p,10);
 const state={bend:p[13],stride:p[14],phase:p[15],airPose:p[16],crouch:{amount:p[17],drop:.067*p[17],pitch:.074*p[17]},
  rollTime:p[18],rise:p[19],mood:p[20],hiding:{tuck:p[36]},bracePull:p[34],dipPull:p[35],turnRate:0};
 const id=p[21];
 if(coat.back.mud!==p[37]||coat.back.earth!==p[38]||coat.belly.mud!==p[39]||coat.belly.earth!==p[40]){
  coat.back.mud=p[37];coat.back.earth=p[38];coat.belly.mud=p[39];coat.belly.earth=p[40];
  if(id===a.look.value)coat.sculptCoat()
 }
 if(id!==a.look.value)a.wardrobe.paint(id);
 const roll=p[18]>=0;
 if(roll){
  const r=p[19],t=p[18],ease=T.MathUtils.smoothstep;
  rollSkin(t,ease(t,.46,.74)-ease(r,.3,.64),0,sin(PI*clamp((t-.23)/.53)),0,0,r,a);
  body.position.y=p[5]
 }else{
  a.hipPivot.rotation.z=0;poseRig(sin(p[15]),a,state);face.rotation.z=p[33]
 }
 a.mouth.position.y=p[22];tail.rotation.x=p[24];tail.rotation.y=p[25];
 layer.position.set(0,p[29],p[28]);layer.rotation.x=p[30];layer.scale.z=p[31];
 blob.position.set(roll?p[4]:0,height(p[0],p[2])-p[1]+.019,roll?p[6]:0);
 blob.material.opacity=1/(1+max(0,-blob.position.y)*2.5);
 for(let i=0;i<2;i++){
  a.eyes[i].scale.set(1,p[23],1);a.ears[i].hinge.rotation.x=p[26+i];
  a.previewEyes[i].visible=false;if(p[32])setLid(i,p[32],a)
 }
 a.muzzle.position.y=-.157;
 poseExpression(p[20],a,{rollTime:p[18],moodStart:0});
 a.wardrobe.update(dt,state,a.busy);
 if(dist<30**2){
  projected.set(0,id===39&&!roll?1.54:.99,0);body.localToWorld(projected);projected.project(camera);
  if(projected.z<1&&projected.z>0&&abs(projected.x)<.91&&abs(projected.y)<.91){
   a.label.hidden=false;
   a.label.style.left=((1+projected.x)*50)+'%';a.label.style.top=((1-projected.y)*50)+'%'
  }
 }
}
function nearest(p){
 let q=null,d=p.distanceToSquared(player.position);
 for(const a of peers.values())if(a.p&&p.distanceToSquared(a.root.position)<d){q=a;d=p.distanceToSquared(a.root.position)}
 return q
}
function avoidPeers(fn,s){
 for(const a of peers.values())if(a.p)fn(a.root.position,.85*(1+s))
}

// The first active browser owns the world. All other clients submit actions
// and draw snapshots. Generated plants retain their original, deterministic IDs.
const initial=roots.length,stock=new Map(),pending=new Map(),acks=new Map();
const fruit=new Map(wholeMelons.map((o,i)=>[i,o]));
const kinds=['carrot','potato','sweet','slice','apple'];
let nextItem=1,seq=0,offset=0,lastBell=-1;
for(const o of roots){o.netId=nextItem++;stock.set(o.netId,o)}
function detachLeaves(o){
 if(o.food&&o.kind!=='apple'&&o.leaves){
  o.g.remove(o.leaves);o.leaves=null;o.lines=o.rootOutline?[o.rootOutline]:[]
 }
}
function forget(o){
 if(focus===o){outline(o,false);focus=null}
 if(pulling===o)cancel();
 if(held===o){held=null;down=false;chew=0;chargeStart=null}
 o.g.removeFromParent();stock.delete(o.netId);
 const at=roots.indexOf(o);if(at!==-1)roots.splice(at,1)
}
function act(name,...args){
 if(!ready||!guest)return;
 if((name==='take'||name==='pull')&&pending.has(args[0]))return;
 send({type:'pose',p:localPose()});
 if(name==='take'||name==='pull'||name==='toss'||name==='bite')pending.set(args[0],seq+1);
 send({type:'action',name,seq:++seq,args})
}
function releaseFood(a){
 for(const o of stock.values())if(o.carrier===a.id){
  o.carrier=0;fly(o,o.g.getWorldPosition(new V()),new V(0,0,0));o.offered=false
 }
 for(const pig of herd)if(pig.leader===a.id){pig.followUntil=0;pig.leader=null;pig.reserving=false}
}
function action({name,args,seq,from}){
 const a=peers.get(from);if(guest||!a?.to||!ready)return;
 acks.set(from,seq);
 const [id]=args,p=new V().fromArray(a.to),dir=new V(sin(a.to[3]),0,cos(a.to[3]));
 const o=stock.get(id);
 if(name==='attack'){
  if((a.lastHit??-1)+.58<elapsed){strikeTree(p,dir);a.lastHit=elapsed}
  return
 }
 if(name==='bell'){
  if(p.distanceToSquared(bell.position)<2.2**2)ringDinner(true);
  return
 }
 if(!o||o===held||o===pulling||!roots.includes(o))return;
 if(name==='pull'||name==='take'){
  if(o.g.position.distanceToSquared(p)>3.15**2||roots.some(f=>f.carrier===from))return;
  if(name==='pull'&&o.state==='rooted'&&args.length===4){
   const point=new V().fromArray(args,1);
   if(point.distanceTo(p)<2.4){
    o.g.quaternion.setFromAxisAngle(new V(-dir.z,0,dir.x),o.kind==='carrot'?.90:.70);
    if(o===focus){outline(o,false);focus=null}
    unearth(o,point,dir)
   }
  }else if(name==='take'&&(o.state==='loose'||o.state==='flying'&&o.g.position.distanceTo(p)<2.4&&o.g.position.y<p.y+1.68)){
   for(const pig of herd)if(pig.target===o)pig.target=null;
   if(o===focus){outline(o,false);focus=null}
   o.offered=o.gift=o.toTable=false;o.near=o.slide=null;
   o.state='carried';o.carrier=from;o.owner=from;
   a.mouth.add(o.g);o.g.visible=true;o.g.position.set(0,0,0);o.g.rotation.set(0,0,-PI/2)
  }
  return
 }
 if(o.carrier!==from)return;
 if(name==='bite'){
  if(++o.bites>=3){o.carrier=0;o.g.removeFromParent();consumed(o);stock.delete(id)}
  else showPortion(o)
 }else if(name==='toss'&&args.length===8){
  const point=new V().fromArray(args,1),speed=new V().fromArray(args,4);
  if(point.distanceTo(p)>2.5||speed.length()>15)return;
  o.carrier=0;fly(o,point,speed);o.offered=true;o.toTable=!!args[7];o.owner=from
 }
}
function world(){
 const items=[],gone=[],melons=[],trees=[];
 const alive=new Set(roots);
 for(const [id,o] of stock)if(!alive.has(o))stock.delete(id);
 for(let i=1;i<=initial;i++)if(!stock.has(i))gone.push(i);
 for(const o of roots){
  if(!o.netId){o.netId=nextItem++;stock.set(o.netId,o)}
  if(o.state==='rooted'&&o.netId<=initial)continue;
  const g=o.g,owner=o===held?self:o.carrier||0;
  items.push([o.netId,o.kind,o.state,o.bites,owner,herd.findIndex(n=>n.snack===o),
   ...g.position.toArray().map(round),...g.quaternion.toArray().map(round),
   o.state==='served'?o.slot:-1,o.owner||0,Number(!!o.offered),round(g.scale.x),
   round(max(0,(o.justPulled||0)-elapsed)),Number(!!o.gift),
   o.state==='flying'?[...o.v.toArray(),...o.spin.toArray(),o.age,Number(!!o.toTable)].map(round):
    o.state==='loose'&&o.slide?o.slide.toArray().map(round):null])
 }
 for(const [id,o] of fruit){
  if(!wholeMelons.includes(o))continue;
  const p=o.g.position;
  melons.push([id,...p.toArray().map(round),...o.g.quaternion.toArray().map(round),o.hits,o.vine?round(o.vine.tension):-1])
 }
 for(let i=0;i<woodland.length;i++){
  let tree=woodland[i];if(tree.hits)trees.push([i,tree.hits,tree.fruit.length])
 }
 const pigs=herd.map(n=>[...n.root.position.toArray(),n.root.rotation.y,n.root.scale.x,Number(n.plump),
  n.phase%tau,n.pace,n.head.rotation.y,n.head.rotation.z,n.torso.rotation.x,n.torso.position.y,n.blink,
  n.feeds||0,n.leader||0,max(0,(n.followUntil||0)-elapsed),n.mouth.position.y,
  n.snack?max(0,n.biteAt-elapsed):0,Number(!!n.dining),Number(!!n.reserving),Number(!!n.snack?.gift)].map(round));
 const seeds=respawns.map(r=>[r.kind,round(max(0,r.at-elapsed))]);
 return {items,gone,melons,trees,pigs,seeds,acks:[...acks],t:round(elapsed+offset),bell:trough.ringAt>0?round(trough.ringAt+offset):-1}
}
const point=new V(),orientation=new T.Quaternion();
function setItem(row){
 const [id,kind,state,bites,owner,npc,x,y,z]=row;
 if(!kinds.includes(kind)||!Number.isInteger(bites)||bites<0||bites>2||pending.has(id))return;
 let o=stock.get(id);
 if(!o){
  o=kind==='carrot'?plant(x,z):kind==='apple'?appleFood():scatterFood(kind,x,z,0);
  stock.set(id,o);o.netId=id;nextItem=max(id+1,nextItem)
 }
 const g=o.g;
 if(pulling===o&&state!=='rooted')cancel();
 if(state!=='rooted')detachLeaves(o);
 if(o.bites!==bites){o.bites=bites;showPortion(o)}
 o.owner=row[14];o.offered=!!row[15];o.justPulled=elapsed+row[17];o.gift=!!row[18];
 if(owner===self){
  if(held!==o){if(held)held=null;pickup(o,true)}
  o.carrier=0;return
 }
 if(o===held){held=null;down=false;chew=0;chargeStart=null}
 if(o===focus&&(owner||npc>=0)){outline(o,false);focus=null}
 const parent=owner?peers.get(owner)?.mouth:npc>=0?herd[npc]?.mouth:scene;
 if(!parent){g.visible=false;return}
 if(g.parent!==parent)parent.add(g);
 if(npc>=0)herd[npc].snack=o;
 o.carrier=owner;o.state=owner?'carried':state;
 if(state==='served'){o.slot=row[13];trough.slots[o.slot]=o}
 // Retain velocities for a host handoff. Only the simulation owner integrates them.
 const motion=row[19];
 if(state==='flying'&&motion){
  (o.v??=new V()).fromArray(motion);(o.spin??=new V()).fromArray(motion,3);
  o.age=motion[6];o.toTable=!!motion[7];o.quiet=o.hits=0
 }
 o.slide=state==='loose'&&motion?(o.slide||new V()).fromArray(motion):null;
 g.scale.setScalar(row[16]);g.visible=true;
 if(state==='rooted'&&pulling===o)return;
 g.position.set(x,y,z);g.quaternion.fromArray(row,9).normalize()
}
function syncHerd(rows){
 for(let i=herd.length-1;i>=0;i--){
  const n=herd[i];
  if(!rows[i]||!!rows[i][5]!==n.plump){
   n.root.removeFromParent();n.geo.dispose();n.shadow.dispose();herd.splice(i,1)
  }
 }
 rows.forEach((v,i)=>{
  const n=herd[i]||addResident(v[0],v[2],v[4],v[3],!!v[5]);
  if(!n.net)n.root.position.fromArray(v);
  n.net=v;n.root.scale.setScalar(v[4]);n.snack=null;n.feeds=v[13];n.leader=v[14];
  n.followUntil=v[15]?v[15]+elapsed:0;n.mouth.position.y=v[16];n.dining=!!v[18];n.reserving=!!v[19]
 })
}
function syncWorld(w){
 if(!guest||!w)return;
 offset=w.t-elapsed;
 respawns=w.seeds.map(([kind,delay])=>({kind,at:elapsed+delay}));
 if(lastBell!==w.bell&&w.bell>0){
  trough.ringAt=elapsed-(w.t-w.bell);
  if(w.t-w.bell<.4)sound(735,735,.68,false,.12)
 }
 lastBell=w.bell;
 const ack=w.acks.find(row=>row[0]===self)?.[1]||0;
 for(const [id,n] of pending)if(n<=ack)pending.delete(id);
 syncHerd(w.pigs);
 const live=new Set(w.items.map(row=>row[0]));
 for(const id of w.gone)if(stock.has(id)&&!pending.has(id))forget(stock.get(id));
 for(const [id,o] of stock)if(id>initial&&!live.has(id)&&!pending.has(id))forget(o);
 trough.slots.fill(null);
 for(const item of w.items)setItem(item);
 for(const row of w.melons){
  const o=fruit.get(row[0]);if(!o)continue;
  const g=o.g;
  if(o.vine&&row[9]<0)sever(o);
  if(o.hits<row[8]&&row[8]<=2)while(o.hits<row[8])crackMelon(o);
  point.fromArray(row,1);orientation.fromArray(row,4).normalize();
  if(g.position.distanceToSquared(point)>1e-8||g.quaternion.angleTo(orientation)>.0002||o.vine&&o.vine.tension!==row[9]){
   g.position.copy(point);g.quaternion.copy(orientation);
   if(o.vine){o.vine.tension=max(0,row[9]);shapeVine(o)}
  }
 }
 const intact=new Set(w.melons.map(v=>v[0]));
 for(const [id,o] of fruit)if(!intact.has(id)){
  if(o.vine)sever(o);
  scene.remove(o.g);wholeMelons.splice(wholeMelons.indexOf(o),1);fruit.delete(id)
 }
 for(const [id,hits,count] of w.trees){
  const tree=woodland[id];if(!tree||tree.hits===hits)continue;
  if(ready){tree.shake=.85;tree.dir=new V(1,0,0)}
  tree.hits=hits;
  while(tree.fruit.length>max(0,count))for(const part of tree.fruit.pop())shiftPart(part,0,0,true)
 }
 ready=true
}
// Interpolate the herd between snapshots without letting a second AI choose
// different destinations, consume the same food or split the giant twice.
function drawHerd(dt){
 const f=1-Math.exp(-15*dt);
 for(const n of herd){
  const v=n.net;if(!v)continue;
  const {root,head,torso,geo}=n;
  root.position.lerp(point.fromArray(v),f);
  root.rotation.y+=angleDelta(root.rotation.y,v[3])*f;
  root.visible=root.position.distanceToSquared(player.position)<34**2;
  if(!root.visible)continue;
  n.phase+=angleDelta(n.phase,v[6])*f;n.pace=v[7];
  head.rotation.set(0,v[8],v[9]);torso.position.y=mix(torso.position.y,v[11],f);
  let bob=sin(n.phase),lift=cos(n.phase),walk=clamp(v[7]/1.3);
  torso.rotation.set(v[10],0,.04*walk*bob);
  n.curl.rotation.x=.066+(.04+.2*walk)*sin(n.phase-.52);
  for(const e of n.ears)e.rotation.x=-.052+walk*.14*sin(2*n.phase-.4);
  for(const e of n.eyes)e.scale.y=clamp(abs(v[12]+.06)*18,.09,1);
  const {position,normal}=geo.attributes,base=n.source.attributes.normal.array;
  for(let j=0;j<n.weights.length;j++){
   const k=j*3,w=n.weights[j],x=n.bind[k],z=n.bind[k+2],side=x*z>0?1:-1;
   const turn=v[8]*T.MathUtils.smoothstep(z,-.27,.53)*(1-w),c=cos(turn),s=sin(turn);
   position.setXYZ(j,x*c+z*s,n.bind[k+1]+w*walk*(.13*max(0,lift*side)-.033+.039*cos(2*n.phase)),z*c-x*s+w*walk*footArc(bob)*side*(n.plump?.52:1));
   normal.setXYZ(j,base[k]*c+base[k+2]*s,base[k+1],base[k+2]*c-base[k]*s)
  }
  position.needsUpdate=normal.needsUpdate=true
 }
}
function takeOver(){
 pending.clear();
 for(const n of herd){
  n.goal.copy(n.root.position);n.visit=n.target=null;n.wait=.6;n.pop=null;
  if(n.snack){
   n.snackAge=1;n.firstBite=n.snack.bites;n.biteAt=elapsed+(n.net?.[17]||.25);
   n.startSize=1;n.startPos=n.snack.g.position.clone();n.startRot=n.snack.g.quaternion.clone();
   n.snack.gift=!!n.net?.[20]
  }
  n.net=null
 }
 for(const o of roots){
  if(o.state==='flying'){
   const p=o.g.position;
   o.near=obstacles.filter(a=>hypot(a.x-p.x,a.z-p.z)<20)
  }
  if(o.carrier&&!peers.has(o.carrier)){
   o.carrier=0;fly(o,o.g.getWorldPosition(new V()),new V())
  }
 }
 ready=true
}

const peers=new Map(),colors=['#ff909a','#85d9ff','#ffda68','#92efa2'];
let socket,self=0,ownerId=0,ready=false,guest=true,lastPose=0,lastWorld=0,session=[],retries=0;
const party=document.createElement('button'),room=document.createElement('dialog');
party.id='party';party.type='button';party.title='联机 · 邀请朋友';party.setAttribute('aria-label','联机房间和邀请链接');
party.innerHTML='<i></i><svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.7"/><path d="M2 20v-2a6 5 0 0 1 6-5h2a6 5 0 0 1 6 5v2M16 5a3 3 0 0 1 0 6m2 3q4 1 4 6"/></svg><span id="online">连接中</span>';
$('hud').append(party);
room.id='room';room.setAttribute('aria-labelledby','roomTitle');
room.innerHTML='<button type="button" id="roomClose" aria-label="关闭">×</button><h2 id="roomTitle">草坡小队</h2><p id="roomHint">同一 Wi-Fi 下，扫码加入这片草坡</p><img alt="本局邀请二维码"><input id="roomUrl" readonly aria-label="本局地址"><button id="roomCopy" type="button">复制邀请链接</button><div id="guests"></div><button id="roomStop" type="button" hidden>关闭房间</button>';
document.body.append(room);
party.onclick=()=>{
 if(document.pointerLockElement)document.exitPointerLock();
 closeWheel(false);reset();room.showModal()
};
$('roomClose').onclick=()=>room.close();
$('roomStop').onclick=()=>{
 if(confirm('要关闭联机房间吗？所有玩家都会断开，本局进度会清空。'))send({type:'stop'})
};
room.onclick=e=>{
 const r=room.getBoundingClientRect();
 if(e.target===room&&(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom))room.close()
};
room.onclose=()=>{reset();party.blur()};
$('roomCopy').onclick=async()=>{
 const input=$('roomUrl');input.focus();input.select();
 let copied=false;
 try{
  if(navigator.clipboard){await navigator.clipboard.writeText(input.value);copied=true}
  else copied=document.execCommand('copy')
 }catch{}
 $('roomCopy').textContent=copied?'已复制':'请手动复制上方地址';
 setTimeout(()=>$('roomCopy').textContent='复制邀请链接',2100)
};
window.addEventListener('keydown',e=>{
 if(room.open||$('entrance').open){e.stopImmediatePropagation();return}
 if(e.code==='KeyL'&&!e.repeat&&!hiding&&!e.ctrlKey&&!e.altKey){e.preventDefault();party.click()}
},true);
function status(msg,color){
 $('online').textContent=msg;party.style.setProperty('--color',color)
}
function roster(m){
 if(ownerId!==m.host){
  ownerId=m.host;guest=self!==ownerId;
  pending.clear();acks.clear();
  if(!guest)takeOver()
 }
 session=m.players;
 for(const a of peers.values())if(!session.some(p=>p.id===a.id)){removePeer(a);acks.delete(a.id)}
 $('guests').replaceChildren();
 for(const p of session){
  if(p.id!==self&&!peers.has(p.id))addPeer(p.id,p.seat);
  const label=document.createElement('span'),dot=document.createElement('i');
  dot.style.setProperty('--color',colors[p.seat-1]);
  label.append(dot,p.seat+'号'+(p.id===self?' · 我':'')+(p.id===ownerId?' · 房主':'')+(p.away?' · 暂离':''));
  $('guests').append(label)
 }
 status(session.length+' / '+mLimit,colors[session.find(p=>p.id===self).seat-1])
}
let mLimit=4;
function send(data){
 if(socket?.readyState===WebSocket.OPEN)socket.send(JSON.stringify(data))
}
function step(dt){
 for(const a of peers.values())showPeer(a,dt);
 if(guest)drawHerd(dt)
}
function flush(){
 const now=performance.now();
 if(now-lastPose>=48){
  send({type:'pose',p:localPose()});lastPose=now
 }
 if(!guest&&now-lastWorld>=88){
  send({type:'world',w:world()});lastWorld=now
 }
}
function receive(e){
 const m=JSON.parse(e.data);
 switch(m.type){
 case 'hello':{
  self=m.self;mLimit=m.limit;$('roomUrl').value=m.invite;$('roomStop').hidden=!m.local;
  $('roomHint').textContent=m.invite.startsWith('http://127.0.0.1:')?'当前只可在这台电脑上加入':'同一 Wi-Fi 下，扫码加入这片草坡';
  const me=m.players.find(a=>a.id===self);
  const [x,z]=[[0,0],[1.42,-.81],[-1.48,-.31],[0,-2.4]][me.seat-1];
  player.position.set(x,height(x,z),z);previousPosition.copy(player.position);
  if(touch&&innerHeight>innerWidth){distance=8.5;cameraArm=distance*1.3}
  roster(m);if(m.world)syncWorld(m.world);
  send({type:'pose',p:localPose()});
  if(document.hidden)send({type:'away',away:true});
  break
 }
 case 'lobby':roster(m);break;
 case 'pose':receivePose(peers.get(m.from),m.p);break;
 case 'world':syncWorld(m.w);break;
 case 'action':action(m);lastWorld=0;break
 }
}
lan={get ready(){return ready},get guest(){return guest},get self(){return self},peers,
 leader:id=>peers.get(id)?.root.position,nearest,avoidPeers,contact,step,flush,act,skyTime:()=>elapsed+offset};

const door=$('entrance'),join=location.hash.slice(1).match(/^join=([a-f0-9]{32}\.[a-f0-9]{32})$/)?.[1];
const make=$('makeRoom'),note=$('netNote');
function closeGame(message){
 ready=false;closeWheel(false);reset();if(document.pointerLockElement)document.exitPointerLock();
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
})();
