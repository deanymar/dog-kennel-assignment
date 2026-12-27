/*
 * FILE: tour.js = the "How to use" walkthrough: it points at the real buttons, one step at a time.
 * WHY: Dean asked for a tutorial for someone who does not know how to build a layout or check a dog in.
 * HOW: it moves between the Facilities page, a facility and the editor by itself. A clear sheet over the page stops clicks, so nothing
 *      can be changed or saved while it runs. It opens the editor without edits, so no draft is made, and closes it again.
 * LOADED BY: index.html and facility.html, before facilities.js (which shows the button). SOURCE: Dean's request, Dec 27 2026 (K17).
 */
/* where: home, view or edit. at: what to point at (first one found). text may depend on the person's role. Add or change steps here. */
const TOUR=[
  {where:"home",at:".fgrid .fbox",title:"Your facilities",text:()=>"Each red box is a facility. It shows how many kennels it has and how many are full. Click a box to open it."},
  {where:"home",at:".fadd",title:"Add a facility",text:()=>"Admins use this box to add a new facility: a name and an address."},
  {where:"view",at:"#edit",title:"Open the layout editor",text:()=>"The layout is the facility seen from above. Press Edit layout (or Start the layout) to draw or change it."},
  {where:"edit",at:"#addb",title:"Add kennels, yards and hallways",text:()=>"Press + Add, set How many, then click a type. You can also drag a type onto the exact spot."},
  {where:"edit",at:"#stage",title:"Move, stretch and copy",text:()=>"Drag things to move them. Drag a round + to pull out a whole row. Drag the sides of a yard or hallway to stretch it. Hover to flip the door, turn, copy or delete."},
  {where:"edit",at:"#panel",title:"Numbers and sizes",text:()=>"Click a kennel to change its number, type or size here. With nothing selected, set the size of the floor."},
  {where:"edit",at:"#edraft",title:"Stop any time",text:()=>"Save draft keeps your work for later. Only you can see a draft. It also saves by itself while you work."},
  {where:"edit",at:"#esave",title:"Make it live",text:()=>role==="admin"?"Save layout puts it live for everyone.":"Send for approval sends it to an admin. It goes live when they approve it."},
  {where:"view",at:["#floor .k-regular:not(.full)","#floor .k-luxury:not(.full),#floor .k-barber:not(.full),#floor .k-utility:not(.full)"],title:"Check a dog in",text:()=>canHandle()?"Click an empty kennel and type the pet's name. A returning dog fills in its own details. Set the dates and what it brought, then press Check in. Click outside to close; what you typed is kept.":"Staff check dogs in by clicking an empty kennel."},
  {where:"view",at:["#floor .k-regular:not(.full)","#floor .l-it"],title:"Add a photo",text:()=>canHandle()?"On the check-in card, click the photo box to choose a picture, drag one onto the card, or paste it. Phones have a Paste photo button.":"A photo is added when a dog is checked in."},
  {where:"view",at:"#floor .l-it.full",title:"See who is in",text:()=>"Hover a kennel with a name to see its card, or click it to keep the card open. Each dog in the kennel has its own tab."},
  {where:"view",at:"#floor .l-it.full",title:"Brothers and sisters",text:()=>canHandle()?"Press + Add sibling, on the check-in card or on a full kennel's card, to put up to 4 dogs together. They are remembered: next time, picking one adds the others. Dogs in one kennel share dates, and you are asked before they differ. Not this time leaves one out. Remove permanently ends the link and keeps the dog.":"Dogs from one family can share a kennel."},
  {where:"view",at:["#floor .l-it.leaving","#floor .l-it.full"],title:"Leaving today",text:()=>"A green border means a dog leaves today or is overdue. Its card has an Exit checklist tab."+(canHandle()?" One checklist covers every dog leaving from that kennel; the last tick checks them out, so tick the pickup step last. Owner early? Press Leaving today on the card; dogs sharing the kennel move with it.":"")},
  {where:"view",at:"#hb",title:"Today and Admin",text:()=>"The menu has the Today page: who is here, leaving, arrived and gone home. Hover or tap a kennel name there for the same dog card, and work from it."+(role==="admin"?" Admins also get the Admin page, to add, rename, reorder and delete exit checklist steps.":"")},
  {where:"view",at:"#tourb",title:"That is all",text:()=>"Press How to use whenever you want to see this again."}
];
let T=null;
/* Is the thing on screen (not hidden and has a size)? */
const seen=e=>e&&e.getClientRects().length&&e.getBoundingClientRect().width>0;
function startTour(){
  if(T||(mode==="edit"&&dirty()))return msg(T?"":"Save or discard your changes first, then open How to use.",1);
  cardHide();
  const el=document.createElement("div");el.className="tour";
  el.innerHTML='<div class="tour-hi" hidden></div><div class="tour-box" role="dialog" aria-modal="true" aria-labelledby="tour-t"><p class="m" id="tour-n"></p><h3 id="tour-t"></h3><p id="tour-x"></p><div class="mb"><button type="button" id="tour-end">Close</button><button type="button" id="tour-back">Back</button><button type="button" class="pri" id="tour-next">Next</button></div></div>';
  document.body.appendChild(el);
  T={el,n:0,back:location.pathname+location.search,go:0};
  el.querySelector("#tour-end").onclick=endTour;
  el.querySelector("#tour-back").onclick=()=>tourShow(T.n-1);
  el.querySelector("#tour-next").onclick=()=>T.n>=TOUR.length-1?endTour():tourShow(T.n+1);
  document.addEventListener("keydown",tourKeys,true);addEventListener("resize",tourPlace);
  /* Start where the person is. */
  tourShow(codeNow()===null?0:2);
}
function tourKeys(e){
  if(e.key==="Escape"){e.preventDefault();e.stopPropagation();return endTour()}
  if(e.key==="Tab"){const b=[...T.el.querySelectorAll("button:not(:disabled)")],i=b.indexOf(document.activeElement);e.preventDefault();b[(i+(e.shiftKey?-1:1)+b.length)%b.length].focus();return}
  if(e.key!=="Enter"&&e.key!==" ")e.stopPropagation();   /* editor shortcuts do nothing during the walkthrough */
}
/* Get to the screen a step needs. Returns false if it cannot be reached (for example, no facility yet). */
async function tourScreen(where){
  if(where!=="edit"&&mode==="edit"){mode="view";draw()}
  if(where==="home"){if(codeNow()!==null)go("index.html");return true}
  if(codeNow()===null){const s=(S.sites||[]).find(x=>x.is_active!==false&&x.site_code);if(!s)return false;go("facility.html?s="+encodeURIComponent(s.site_code))}
  for(let i=0;i<60&&!LIVE;i++)await new Promise(z=>setTimeout(z,100));
  if(!LIVE)return false;
  if(where==="edit"&&mode!=="edit")startEdit();
  if(where==="view"&&mode!=="view"){mode="view";draw()}
  return true;
}
async function tourShow(n){
  if(!T||n<0||n>=TOUR.length)return;const s=TOUR[n],t=++T.go;T.n=n;
  const ok=await tourScreen(s.where);if(!T||t!==T.go)return;
  /* at may be a list: the first selector that finds something visible wins. */
  const x=ok&&[s.at].flat().map(a=>[...document.querySelectorAll(a)].find(seen)).find(Boolean);
  if(x)x.scrollIntoView({block:"nearest",inline:"nearest"});
  const q=i=>T.el.querySelector(i);
  q("#tour-n").textContent=`Step ${n+1} of ${TOUR.length}`;q("#tour-t").textContent=s.title;q("#tour-x").textContent=s.text();
  q("#tour-back").disabled=!n;q("#tour-next").textContent=n===TOUR.length-1?"Done":"Next";
  T.at=x||null;requestAnimationFrame(tourPlace);q("#tour-next").focus({preventScroll:true});
}
/* Ring the thing being explained and put the words where they do not cover it. */
function tourPlace(){
  if(!T)return;const hi=T.el.querySelector(".tour-hi"),box=T.el.querySelector(".tour-box"),x=T.at&&T.at.isConnected?T.at:null,W=document.documentElement.clientWidth,g=10;
  hi.hidden=!x;T.el.classList.toggle("dim",!x);
  const w=box.offsetWidth,h=box.offsetHeight,fit=(v,max)=>Math.max(g,Math.min(v,max-g));
  if(!x){box.style.left=(W-w)/2+"px";box.style.top=fit((innerHeight-h)/2,innerHeight-h)+"px";return}
  const r=x.getBoundingClientRect(),top=Math.max(r.top,0),bot=Math.min(r.bottom,innerHeight);
  Object.assign(hi.style,{left:r.left-4+"px",top:top-4+"px",width:r.width+8+"px",height:bot-top+8+"px"});
  let px=fit(r.left,W-w),py;
  if(bot+g+h<=innerHeight)py=bot+g;else if(top-h-g>=0)py=top-h-g;
  else{py=fit(top,innerHeight-h);if(r.right+g+w<=W)px=r.right+g;else if(r.left-w-g>=0)px=r.left-w-g;else py=innerHeight-h-g}
  box.style.left=px+"px";box.style.top=py+"px";
}
/* Close and go back to the page the person was on. */
function endTour(){
  if(!T)return;const back=T.back;document.removeEventListener("keydown",tourKeys,true);removeEventListener("resize",tourPlace);T.el.remove();T=null;
  if(mode==="edit"){mode="view";draw()}
  if(location.pathname+location.search!==back)go(back);
}
document.addEventListener("click",e=>{if(e.target.closest("#tourb"))startTour()});
