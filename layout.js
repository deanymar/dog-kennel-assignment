/*
 * FILE: layout.js = the maths behind the facility layout editor (facility.html). No page code and no database code in here.
 * WHAT: kinds of things you can place, numbering, snapping, filling a row, flipping, and comparing two layouts.
 * WHY: kept apart from the page so tests/qa.js can check it without a browser.
 * SOURCE: Dean's request, Dec 27 2026. Decision K9 and K10. [Dec 27 2026]
 * UNITS: feet. x and y are the top-left corner of a thing on the floor.
 */
const LK={
  /* kennel:true = has a number and a door, and counts as a kennel. w and h are only starting sizes; everything can be resized. */
  KINDS:{
    regular:{name:"Regular kennel",short:"Regular",w:4,h:6,kennel:true},
    luxury:{name:"Luxury kennel",short:"Luxury",w:6,h:8,kennel:true},
    barber:{name:"Barber kennel",short:"Barber",w:4,h:4,kennel:true},
    utility:{name:"Utility kennel",short:"Utility",w:4,h:4,kennel:true,noDogs:true},
    yard:{name:"Yard",short:"Yard",w:20,h:14,kennel:false},
    hallway:{name:"Hallway",short:"Hallway",w:24,h:4,kennel:false}
  },
  isKennel:i=>LK.KINDS[i.kind].kennel,
  takesDogs:i=>LK.isKennel(i)&&!LK.KINDS[i.kind].noDogs,   /* utility kennels are never for dogs; migration 012 enforces it */
  r2:n=>Math.round(n*100)/100,
  key:l=>String(l||"").trim().toLowerCase(),
  /* The next free number after "from": 4 -> 5, A9 -> A10, 007 -> 008, "Suite" -> "Suite 2". Skips numbers already in use. */
  nextLabel(from,used){
    from=String(from||"").trim();
    if(!from){let n=1;while(used.has(String(n)))n++;return String(n)}
    const m=/^(.*?)(\d+)(\D*)$/.exec(from),pre=m?m[1]:from+" ",post=m?m[3]:"",pad=m?m[2].length:0;
    let n=m?+m[2]:1,l;
    do{n++;l=pre+String(n).padStart(pad,"0")+post}while(used.has(LK.key(l)));
    return l;
  },
  used:items=>new Set(items.filter(LK.isKennel).map(i=>LK.key(i.label))),
  /* Kennels with no number, or a number another kennel already has. */
  badLabels(items){
    const c={};items.filter(LK.isKennel).forEach(i=>{const k=LK.key(i.label);c[k]=(c[k]||0)+1});
    return items.filter(i=>LK.isKennel(i)&&(!LK.key(i.label)||c[LK.key(i.label)]>1));
  },
  hit:(a,b)=>a.x<b.x+b.w-.01&&b.x<a.x+a.w-.01&&a.y<b.y+b.h-.01&&b.y<a.y+a.h-.01,
  overlapping:items=>{const k=items.filter(LK.isKennel);return k.filter(a=>k.some(b=>a!==b&&LK.hit(a,b)))},
  box(items){
    const x=Math.min(...items.map(i=>i.x)),y=Math.min(...items.map(i=>i.y));
    return{x,y,w:Math.max(...items.map(i=>i.x+i.w))-x,h:Math.max(...items.map(i=>i.y+i.h))-y};
  },
  /* Where a dragged box should land. Lines up with the edges and centres of its neighbours first, then with the 1 ft grid.
   * tol = how close counts as "near", in feet. Returns the position and the guide lines to draw. */
  snapMove(b,others,floor,tol,on){
    const clamp=(v,max)=>Math.min(Math.max(v,0),Math.max(0,max));
    const axis=(p,s,o,max)=>{
      if(!on)return[clamp(p,max),null];
      let best=null;
      for(const[a,len]of o)for(const line of[a,a+len/2,a+len])for(const off of[0,s/2,s]){
        const mid=line===a+len/2;if(mid!==(off===s/2))continue;   /* centre lines up with centre, edge with edge */
        const d=Math.abs(p+off-line);if(d<=tol&&(!best||d<best.d-1e-9))best={d,p:line-off,line};
      }
      const v=best?best.p:Math.round(p),c=clamp(v,max);
      return[c,best&&c===v?best.line:null];
    };
    const[x,gx]=axis(b.x,b.w,others.map(o=>[o.x,o.w]),floor.w-b.w),[y,gy]=axis(b.y,b.h,others.map(o=>[o.y,o.h]),floor.h-b.h);
    return{x:LK.r2(x),y:LK.r2(y),gx,gy};
  },
  /* Where a dragged edge should land: on a neighbour's edge if one is near, otherwise on the next whole foot. line = the guide to draw. */
  snapEdge(v,lines,tol,on){
    if(!on)return{v,line:null};
    const near=lines.filter(l=>Math.abs(l-v)<=tol).sort((a,b)=>Math.abs(a-v)-Math.abs(b-v))[0];
    return near===undefined?{v:Math.round(v),line:null}:{v:near,line:near};
  },
  /* Copies of a group, n times in one direction (right, left, down, up), edge to edge, numbered on from the last one.
   * Stops at the edge of the floor and skips a spot that is already taken by a kennel. */
  fill(src,dir,n,all,floor,newId){
    const b=LK.box(src),used=LK.used(all),out=[],ks=all.filter(LK.isKennel);
    const sx=dir==="right"?1:dir==="left"?-1:0,sy=dir==="down"?1:dir==="up"?-1:0;
    const order=src.slice().sort((p,q)=>p.y-q.y||p.x-q.x);
    let last=order.filter(LK.isKennel).map(i=>i.label).sort((p,q)=>String(p).localeCompare(String(q),"en",{numeric:true})).pop();
    for(let k=1;k<=n;k++)for(const i of order){
      const c={...i,id:newId(),x:LK.r2(i.x+sx*b.w*k),y:LK.r2(i.y+sy*b.h*k)};
      if(c.x<-.01||c.y<-.01||c.x+c.w>floor.w+.01||c.y+c.h>floor.h+.01)continue;
      if(LK.isKennel(c)){
        if(ks.some(o=>LK.hit(c,o)))continue;
        c.label=last=LK.nextLabel(last,used);used.add(LK.key(last));
      }
      out.push(c);
    }
    return out;
  },
  /* The first open spot: beside the last one of the same kind, then the visible part of the floor, then anywhere. */
  spot(s,items,floor,view){
    const free=p=>p.x>=0&&p.y>=0&&p.x+s.w<=floor.w&&p.y+s.h<=floor.h&&!items.some(i=>LK.hit({...s,...p},i));
    const same=items.filter(i=>i.kind===s.kind).pop();
    if(same)for(const p of[{x:same.x+same.w,y:same.y},{x:same.x,y:same.y+same.h}])if(free(p))return p;
    for(const v of[view,{x:0,y:0,w:floor.w,h:floor.h}])
      for(let y=Math.ceil(v.y);y+s.h<=v.y+v.h;y++)for(let x=Math.ceil(v.x);x+s.w<=v.x+v.w;x++)if(free({x,y}))return{x,y};
    return{x:LK.r2(Math.min(Math.max(0,view.x),Math.max(0,floor.w-s.w))),y:LK.r2(Math.min(Math.max(0,view.y),Math.max(0,floor.h-s.h)))};
  },
  /* Doors. side = which wall. end = where along it: start is left or top, end is right or bottom. */
  flip(i,axis){
    if(!i.side)return i;
    const other=i.end==="start"?"end":"start",opp={left:"right",right:"left",top:"bottom",bottom:"top"};
    const along=axis==="x"?i.side==="top"||i.side==="bottom":i.side==="left"||i.side==="right";
    return along?{...i,end:other}:{...i,side:opp[i.side]};
  },
  mid:i=>({x:i.x+i.w/2,y:i.y+i.h/2}),
  /* A quarter turn to the right, around the middle. Stays on the floor. mid = the point to turn around. The page passes the same point
   * for every turn in a row, because a wall can push a turned kennel aside, and turning around the pushed spot made it creep away. */
  turn(i,floor,mid=LK.mid(i)){
    const w=i.h,h=i.w,at=(c,s,max)=>LK.r2(Math.min(Math.max(0,c-s/2),Math.max(0,max-s)));
    const o={...i,w,h,x:at(mid.x,w,floor.w),y:at(mid.y,h,floor.h)};
    if(i.side){
      o.side={top:"right",right:"bottom",bottom:"left",left:"top"}[i.side];
      if(i.side==="right"||i.side==="left")o.end=i.end==="start"?"end":"start";
    }
    return o;
  },
  same:(a,b)=>["kind","label","x","y","w","h","side","end"].every(k=>(a[k]??"")===(b[k]??"")),
  /* What a proposed layout changes, compared with the live one. */
  diff(live,next){
    const was=new Map(live.map(i=>[i.id,i])),now=new Set(next.map(i=>i.id));
    return{added:next.filter(i=>!was.has(i.id)),changed:next.filter(i=>was.has(i.id)&&!LK.same(was.get(i.id),i)),removed:live.filter(i=>!now.has(i.id))};
  },
  toDb:i=>({item_id:i.id,kind:i.kind,label:String(i.label||"").trim(),x:i.x,y:i.y,w:i.w,h:i.h,door_side:i.side||null,door_end:i.end||null}),
  fromDb:r=>({id:r.item_id,kind:LK.KINDS[r.kind]?r.kind:"regular",label:String(r.label||""),x:+r.x,y:+r.y,w:+r.w,h:+r.h,side:r.door_side||null,end:r.door_end||null})
};
if(typeof module!=="undefined")module.exports=LK;
