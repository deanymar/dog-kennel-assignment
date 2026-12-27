/*
 * FILE: tour.js = the "How to use" walkthrough. Every page has its own: it points at the real buttons, one step at a time.
 * WHY: Dean asked for a tutorial, and then for one on every page, kept up to date with each change.
 * HOW: a clear sheet over the page stops clicks, so nothing can be changed or saved while it runs. On a facility it opens a real dog card
 *      and the real check-in form to point at, and closes them again without saving.
 * LOADED BY: every page, before the page's own script. A page shows a button with id "tourb"; <body data-page> says which list to use.
 * SOURCE: Dean's requests, Dec 27 2026 (K17, K25).
 */
const staff=()=>role==="admin"||role==="site_staff",isAdmin=()=>role==="admin";   /* who may check dogs in and out; who runs the app */
const hasList=()=>(LIVE.list||[]).length>0;
/* One list per screen. at: what to point at (or several, first one on screen wins). only: skip the step unless this is true.
 * show: "dog", "check", "early" or "form" opens that card first (facility only); "menu" opens the side menu. start: 1 = also part of the
 * short Get started walk (Facilities, then a facility, then Today). Full tutorial runs every list in turn. Add or change steps here. */
const TOURS={
  /* ---------- index.html ---------- */
  home:{name:"Facilities",steps:[
    {at:[".fgrid .fbox",".fgrid"],start:1,title:"Your facilities",text:()=>"Each red box is a facility, with its address, how many kennels it has and how many are full. Click a box to open it."+(role==="site_staff"?" You see the facilities you are assigned to.":"")},
    {at:".fadd",only:isAdmin,title:"Add a facility",text:()=>"Click here, type a name and an address, then press Save facility. A new facility is empty, so open it next and draw its layout."},
    {at:"#nav",show:"menu",start:1,title:"The menu",text:()=>`Press the button with three lines, top left on every page, to open it: Facilities, Today${isAdmin()?", Admin, People":""} and Account.`},
    {at:'#nav a[href="index.html"]',show:"menu",title:"Facilities",text:()=>"This page. The name at the top of the screen brings you here too."},
    {at:'#nav a[href="stats.html"]',show:"menu",title:"Today",text:()=>"Who is here, leaving, overdue, arrived and gone home today."},
    {at:'#nav a[href="admin.html"]',show:"menu",only:isAdmin,title:"Admin",text:()=>"Set the exit checklist: the steps to finish before a dog goes home. Only admins see it."},
    {at:'#nav a[href="people.html"]',show:"menu",only:isAdmin,title:"People",text:()=>"Who can sign in, and what each person can do. Only admins see it."},
    {at:'#nav a[href="account.html"]',show:"menu",title:"Account",text:()=>"Your details and your password."},
    {at:"#pfb",title:"Sign out",text:()=>`Open your account or sign out here. The app also signs you out after ${CONFIG.IDLE_MINUTES===undefined?60:CONFIG.IDLE_MINUTES} minutes without activity.`},
    {at:"#tourb",title:"Every page has one",text:()=>"How to use is on every page and explains the page you are on. Full tutorial, on this page, goes through all of them."}
  ]},
  /* ---------- facility.html, before a layout exists ---------- */
  empty:{name:"Facility",steps:[
    {at:["#edit","#dcont"],title:"Draw the layout first",text:()=>"This facility has no layout yet, so there are no kennels to put dogs in. Press this button to draw it from above. The editor has its own How to use."}
  ]},
  /* ---------- facility.html ---------- */
  view:{name:"Facility",steps:[
    {at:"#floor",title:"The facility from above",text:()=>"Red boxes with a yellow door are kennels. A name, or a white dot on a small box, means a dog is in it. Yards and hallways are the plain areas."},
    {at:["#dogcard .dl","#floor .l-it.full","#floor"],show:"dog",start:1,title:"See who is in",text:()=>"Hover a full kennel to see this card. Click or tap the kennel to keep it open, and click anywhere else to close it. Hover or tap the feeding code to see what it means. A VIP dog is marked VIP on the card and on its kennel."+(staff()?" The VIP switch on the card turns it on or off.":"")},
    {at:["#dogcard .dl-tabs","#floor .l-it.full","#floor"],show:"dog",title:"One tab per dog",text:()=>"Each dog in the kennel has its own tab. A green dot means that dog leaves today or is overdue."},
    {at:["#dogcard .dl-add","#floor .l-it.full","#floor"],show:"dog",only:staff,title:"Add a sibling to a full kennel",text:()=>"+ Add sibling puts another dog in the same kennel, up to 4. It starts with the same dates, and you are asked before they differ."},
    {at:[".mod.ci .dl-top","#floor"],show:"form",start:1,only:staff,title:"Check a dog in",text:()=>"Click an empty kennel to open this card. Utility kennels are not for dogs, so they are blocked. Clicking outside closes it but keeps what you typed until the page is refreshed. Cancel clears it."},
    {at:[".mod.ci .ci-name","#floor"],show:"form",start:1,only:staff,title:"New or returning dog",text:()=>"Type the pet's name. If the dog has been here before, pick it from the list and its details, photo and siblings fill in. Otherwise fill in the rest yourself. Turn on the VIP switch for a VIP dog."},
    {at:[".mod.ci #ci-pic","#floor"],show:"form",only:staff,title:"Add a photo",text:()=>"Click the box to choose a picture, drag one onto the card, or copy a picture and paste it."},
    {at:[".mod.ci #ci-add","#floor"],show:"form",only:staff,title:"Check siblings in together",text:()=>"+ Add sibling opens a tab for another dog. They are remembered: next time, picking one brings the others. Not this time leaves a sibling out today. Remove permanently ends the link and keeps the dog on file."},
    {at:[".mod.ci .ci-stay","#floor"],show:"form",only:staff,title:"Dates and belongings",text:()=>"Set check-in, check-out and what was brought, with commas between things. Every dog on the card shares these. Then press Check in."},
    {at:["#floor .l-it.leaving","#floor"],start:1,title:"Green border",text:()=>"A green border means a dog leaves today or is overdue. On a large screen the kennel also says OUT, or LATE when it is overdue."},
    {at:["#dogcard .dl-check","#floor .l-it.leaving","#floor"],show:"check",start:1,only:hasList,title:"Exit checklist",text:()=>staff()?"Only kennels with a dog leaving have this tab. One checklist covers every dog leaving from the kennel. The last tick checks them out by itself and cannot be undone, so tick the pickup step last.":"Kennels with a dog leaving have this tab. Staff tick the steps, and the last one checks the dog out."},
    {at:["#dogcard .dl-leave","#floor .l-it.full","#floor"],show:"early",only:()=>staff()&&hasList(),title:"Going home early",text:()=>"Press Leaving today on the dog's card. Its check-out date moves to today and the checklist opens. Dogs sharing the kennel move with it."},
    {at:["#dogcard .dl-pick","#floor .l-it.full","#floor"],show:"dog",only:()=>staff()&&!hasList(),title:"Check a dog out",text:()=>"Press Mark picked up on the dog's card. Dogs sharing the kennel with the same check-out date go with it."},
    {at:".l-key",title:"Totals",text:()=>"How many kennels there are, and how many of each type."},
    {at:"[data-rev]",only:()=>!!$("[data-rev]"),title:"A layout is waiting",text:()=>isAdmin()?"Someone sent a new layout. Press Review to see what changed, then approve it or send it back.":"Your layout is waiting for an admin. You can look at it or withdraw it."},
    {at:["#edit","#dcont"],title:"Change the layout",text:()=>"Opens the layout editor, which has its own How to use."+(isAdmin()?"":" Your changes go to an admin for approval.")},
    {at:"#ldel",only:isAdmin,title:"Delete the layout",text:()=>"Removes every kennel, yard and hallway, but not the facility. It asks for your password, and it is refused while a dog is in a kennel. It cannot be undone."}
  ]},
  /* ---------- facility.html, Edit layout ---------- */
  edit:{name:"Layout editor",steps:[
    {at:"#stage",title:"The floor",text:()=>"You are drawing the facility from above. Nobody else sees your changes until you save, and your draft saves by itself as you work."},
    {at:"#addb",title:"Add kennels, yards and hallways",text:()=>"Press + Add, set How many, then click a type. You can also drag a type onto the exact spot. Kennels are numbered for you."},
    {at:"#stage",title:"Move and select",text:()=>"Drag something to move it. Drag across empty floor, or Shift-click, to select several. On a phone, tap it first, then drag."},
    {at:"#stage",title:"Pull out a whole row",text:()=>"Select a kennel and drag one of the round + buttons to fill a row. Click a + to add just one. Drag the sides of a yard or hallway to stretch it."},
    {at:"#stage",title:"Flip, turn, copy, delete",text:()=>"Those buttons appear next to whatever you select. Flip moves the yellow door. On a keyboard: R turns, Ctrl+D copies, Delete removes, arrows nudge."},
    {at:"#panel",title:"Numbers and sizes",text:()=>"Select a kennel to change its number, type or size here, or to add more like it. With nothing selected, this sets the size of the floor. Every kennel needs its own number."},
    {at:"#undo",title:"Undo and redo",text:()=>"Step back, or forward again. Ctrl+Z and Ctrl+Y do the same."},
    {at:"#snap",title:"Snap",text:()=>"Snap lines things up with their neighbours as you drag. Turn it off to place things freely, or hold Alt while dragging."},
    {at:".l-zoom",title:"Zoom",text:()=>"Zoom in and out. Fit shows the whole floor."},
    {at:"#leg",title:"Totals and problems",text:()=>"Kennels by type. Missing or repeated numbers and overlapping kennels are reported here and get a dashed outline."},
    {at:"#edraft",title:"Finish later",text:()=>"Save draft closes the editor and keeps your work. Only you can see a draft. Keep editing brings it back."},
    {at:"#ecan",title:"Discard",text:()=>"Throws your changes away. The saved layout stays as it was."},
    {at:"#esave",title:"Make it live",text:()=>isAdmin()?"Save layout makes it live for everyone.":"Send for approval sends it to an admin. It goes live when they approve it."}
  ]},
  /* ---------- facility.html, looking at a layout sent for approval ---------- */
  review:{name:"Proposed layout",steps:[
    {at:"#floor",title:"What would change",text:()=>"This is the proposed layout, not the live one. New and changed things have a blue outline. Removed things are listed above the floor."},
    {at:"#ryes",only:isAdmin,title:"Approve",text:()=>"Makes this layout live for everyone, in place of the current one."},
    {at:"#rno",only:isAdmin,title:"Send back",text:()=>"Returns it to the person who drew it. You can add a note saying what to change."},
    {at:"#rback",title:"Back",text:()=>"Returns to the live layout. Nothing is decided until "+(isAdmin()?"you approve it or send it back.":"an admin approves it or sends it back.")}
  ]},
  /* ---------- stats.html ---------- */
  stats:{name:"Today",steps:[
    {at:".tiles",start:1,title:"Today in numbers",text:()=>"Click a number to list those dogs below. Leaving today includes overdue dogs."},
    {at:"#s-list",title:"The dogs behind the number",text:()=>"Each dog, when it leaves or left, and how much of its exit checklist is done. Overdue dogs come first."},
    {at:["#s-list a.kc","#s-list"],start:1,title:"Go to the kennel",text:()=>"Click a kennel link to jump to that kennel with the dog's card open. With a mouse, just hover the link to see the card"+(staff()?" and work from it here: tick the checklist or add a sibling.":" here.")},
    {at:"#s-by",title:"By facility",text:()=>"The same dogs counted per facility, and how many kennels are full."},
    {at:"#tourb",start:1,only:()=>T0==="start",title:"You are ready",text:()=>"Press How to use on any page for all of its steps."},
    {at:"#tourb",title:"Keep it current",text:()=>"The page does not update by itself. Refresh it to see what others have changed."}
  ]},
  /* ---------- admin.html ---------- */
  admin:{name:"Admin",steps:[
    {at:"#app .card",title:"The exit checklist",text:()=>"This one list is used for every dog leaving, at every facility. When every step is ticked, the dog is checked out."},
    {at:"#new",title:"Add a step",text:()=>"Type the step and press Add step. It goes to the bottom of the list."},
    {at:["li[data-id] input","#new"],title:"Rename a step",text:()=>"Click a step, change the words, then press Enter or click away. It saves by itself."},
    {at:["li[data-id]:nth-child(2) [data-up]","li[data-id] [data-up]","#new"],title:"Change the order",text:()=>"The arrow moves a step up one place. Keep the pickup step last, because the last tick checks the dog out."},
    {at:["li[data-id] [data-del]","#new"],title:"Delete a step",text:()=>"Removes the step from every dog's checklist. With no steps left, dogs are checked out with a Mark picked up button instead."}
  ]},
  /* ---------- people.html. Steps marked "not switched on" need the manage-users function; change them when it is deployed. ---------- */
  people:{name:"People",steps:[
    {at:"#pt",title:"Who has an account",text:()=>"Totals for everyone who can sign in. Sign-in times are not recorded yet, so Never signed in counts everyone."},
    {at:"#acc",title:"Access levels",text:()=>"What each person can see and do depends on their access level."},
    {at:"#pq",title:"Find someone",text:()=>"Search by name, username or position, or filter by access level and status."},
    {at:[".edp","#plist"],title:"Edit a person",text:()=>"The pencil opens their details in the form at the bottom. Change the name, position, employment date or access level, then press Save changes. Usernames cannot be changed."},
    {at:["#psw","#pa"],title:"Give site staff their facilities",text:()=>"Site staff see only the facilities ticked here. Tick them while editing the person."},
    {at:"#psv",title:"Adding people is not switched on yet",text:()=>"This form cannot create new sign-ins yet. For now they are created in Supabase."},
    {at:[".rpw","#plist"],title:"Password resets and Turn off are not switched on yet",text:()=>"The key and Turn off buttons show an error for now. Both are done in Supabase until they are switched on."},
    {at:"#tz",title:"The timezone is not switched on yet",text:()=>"Saving a different timezone shows an error for now. The app uses Central time."}
  ]},
  /* ---------- account.html ---------- */
  account:{name:"Account",steps:[
    {at:"#a-me",title:"Your details",text:()=>"Only an admin can change these. Last sign-in stays empty because sign-in times are not recorded yet."},
    {at:"#a-sites",title:"Your facilities",text:()=>role==="site_staff"?"The facilities you are assigned to. Ask an admin if one is missing.":"You can open every facility."},
    {at:"#a-pw",title:"Change your password",text:()=>"Type your current password, then the new one twice. It needs at least 8 characters, and the button stays grey until both match."},
    {at:"#a-out",title:"Lost phone, or someone knows your password?",text:()=>"Sign out other devices keeps you signed in here only. Sign out everywhere includes this device. Change your password first."},
    {at:"#pfb",title:"Sign out",text:()=>"To sign out of just this device, use this button."},
    {at:"#tourb",only:()=>T0==="full",title:"That is everything",text:()=>"Press How to use on any page to see its steps again. Done takes you back to Facilities."}
  ]}
};
let T=null,T0="";   /* T = the walkthrough that is running; T0 = "start" for Get started, "full" for Full tutorial, "" for one page */
/* Is the thing on screen (not hidden and has a size)? */
const seen=e=>e&&e.getClientRects().length&&e.getBoundingClientRect().width>0;
const wait=ms=>new Promise(z=>setTimeout(z,ms));
/* Which list fits the screen the person is looking at. */
async function tourKey(){
  if(document.body.dataset.page)return document.body.dataset.page;
  if(codeNow()===null)return"home";
  for(let i=0;i<60&&!LIVE;i++)await wait(100);
  return!LIVE?null:mode!=="view"?mode:LIVE.v?"view":"empty";
}
async function startTour(kind){
  if(T)return;const key=await tourKey();if(T)return;T0=kind||"";
  if(!key||!TOURS[key])return msg("Still loading. Try again in a moment.",1);
  const steps=TOURS[key].steps.filter(s=>(T0!=="start"||s.start)&&(!s.only||s.only()));
  const el=document.createElement("div");el.className="tour";
  el.innerHTML='<div class="tour-hi" hidden></div><div class="tour-box" role="dialog" aria-modal="true" aria-labelledby="tour-t"><div class="tour-top"><p class="m" id="tour-n"></p><button type="button" id="tour-skip" hidden>Skip page</button></div><h3 id="tour-t"></h3><p id="tour-x"></p><div class="mb"><button type="button" id="tour-end">Close</button><button type="button" id="tour-back">Back</button><button type="button" class="pri" id="tour-next">Next</button></div></div>';
  document.body.appendChild(el);
  if(typeof cardHide==="function")cardHide();
  T={el,n:0,go:0,steps,key,floor:key==="view"};
  el.querySelector("#tour-end").onclick=endTour;
  el.querySelector("#tour-skip").onclick=tourOn;
  el.querySelector("#tour-back").onclick=()=>tourShow(T.n-1);
  el.querySelector("#tour-next").onclick=()=>T.n>=T.steps.length-1?tourOn():tourShow(T.n+1);
  document.addEventListener("keydown",tourKeys,true);addEventListener("resize",tourResize);
  tourShow(0);
}
/* Stops every key but its own, so shortcuts and the open check-in form do nothing during the walkthrough. */
function tourKeys(e){
  if(e.key==="Escape"){e.preventDefault();e.stopImmediatePropagation();return endTour()}
  if(e.key==="Tab"){const b=[...T.el.querySelectorAll("button:not(:disabled)")],i=b.indexOf(document.activeElement);e.preventDefault();e.stopImmediatePropagation();b[(i+(e.shiftKey?-1:1)+b.length)%b.length].focus();return}
  if(e.key!=="Enter"&&e.key!==" ")return e.stopImmediatePropagation();
  if(!T.el.contains(document.activeElement)){e.preventDefault();e.stopImmediatePropagation()}
}
/* The floor redraws itself after a resize, which closes an open card: show the step again. */
let trT=0;
function tourResize(){tourPlace();clearTimeout(trT);trT=setTimeout(()=>{if(T)tourShow(T.n)},350)}
/* Close whatever card the walkthrough opened. The form was opened on a kennel with nothing typed in it, so Cancel loses nothing. */
function tourClear(){const c=T.form&&document.querySelector(".ov #ci-cancel");T.form=false;if(c)c.click();cardHide()}
/* Open the card a step talks about, on a real kennel. If there is none (all empty, all full), the step points at the floor instead. */
async function tourCard(show){
  if(show==="form"&&T.form)return;
  tourClear();if(!show)return;
  const ken=LIVE.items.filter(LK.isKennel).sort((a,b)=>(b.kind==="regular")-(a.kind==="regular")),dogs=id=>inKennel(id),go=T.go;
  const want=show==="form"?ken.find(k=>LK.takesDogs(k)&&!dogs(k.id).length&&!KEPT[k.id])
    :show==="check"?ken.find(k=>dogs(k.id).some(leaving))
    :show==="early"?ken.find(k=>dogs(k.id).length&&!dogs(k.id).some(leaving))
    :ken.filter(k=>dogs(k.id).length).sort((a,b)=>(dogs(b.id).length>1)-(dogs(a.id).length>1))[0];
  if(!want||!LIVE.dogs)return;
  if(show==="form"){T.form=true;await openCheckIn(want.id);if(!T)$(".ov #ci-cancel")&&$(".ov #ci-cancel").click();return}
  /* Scrolling closes a card, so scroll first and let that settle. */
  itemEl(want.id).scrollIntoView({block:"nearest",inline:"nearest"});await wait(60);if(!T||T.go!==go)return;
  cardShow(want.id);pinned=true;if(show==="check")cardTab("check","all");
}
async function tourShow(n){
  if(!T||n<0||n>=T.steps.length)return;const s=T.steps[n],t=++T.go;T.n=n;
  if(T.floor)await tourCard(s.show);
  await wait(0);if(!T||t!==T.go)return;   /* after the click that got here has finished, because a click closes the menu */
  if(s.show==="menu")$("#nav").classList.add("open");else closeNav();
  const x=[s.at].flat().map(a=>[...document.querySelectorAll(a)].find(seen)).find(Boolean);
  if(x&&!x.closest("#dogcard"))x.scrollIntoView({block:x.offsetHeight>innerHeight*.6?"nearest":"center",inline:"nearest"});
  const q=i=>T.el.querySelector(i),pages=PAGES(),at=pages.indexOf(T.key),last=n===T.steps.length-1&&(!T0||at===pages.length-1);
  q("#tour-skip").hidden=T0!=="full"||at===pages.length-1;
  q("#tour-n").textContent=`${T0==="full"?`Page ${at+1} of ${pages.length}, `:T0?"Get started, ":""}${TOURS[T.key].name}: step ${n+1} of ${T.steps.length}`;q("#tour-t").textContent=s.title;q("#tour-x").textContent=s.text();
  q("#tour-back").disabled=!n;q("#tour-next").textContent=last?"Done":"Next";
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
function endTour(){
  if(!T)return;document.removeEventListener("keydown",tourKeys,true);removeEventListener("resize",tourResize);clearTimeout(trT);
  const edit=T0==="full"&&T.key==="edit";if(T.floor)tourClear();closeNav();T.el.remove();T=null;
  if(edit){mode="view";draw()}   /* the full tutorial opened the editor itself, with nothing changed */
  const b=$("#tourb");if(b)b.focus({preventScroll:true});
}
/* The pages a longer walk goes through, in order: Get started is short, Full tutorial is everything this person can open. */
const PAGES=()=>T0==="full"?["home","view","edit","stats",...(isAdmin()?["admin","people"]:[]),"account"]:["home","view","stats"];
/* After the last step on a page: How to use is done, the longer walks go on to the next page. */
function tourOn(){
  const kind=T0,key=T.key,next=kind&&PAGES()[PAGES().indexOf(key==="empty"?"edit":key)+1];endTour();
  if(!kind)return;
  if(!next){if(kind==="full")location.href="index.html";return}
  if(next==="view"){
    /* The busiest facility has the most to show. */
    const s=(S.sites||[]).filter(x=>x.is_active!==false&&x.site_code&&KC&&KC[x.site_id]).sort((a,b)=>KC[b.site_id].full_kennels-KC[a.site_id].full_kennels)[0];
    if(s){go("facility.html?s="+encodeURIComponent(s.site_code));return startTour(kind)}
    location.href="stats.html?start="+kind;return}
  if(next==="edit"){startEdit();return startTour(kind)}
  location.href=next+".html?start="+kind;
}
/* Whether this person has already used or closed Get started. Kept in this browser only, so a new device offers it once more. */
const STARTED=()=>"started:"+S.me.id;
const started=()=>{try{return!!localStorage.getItem(STARTED())}catch(e){return true}};
const setStarted=()=>{try{localStorage.setItem(STARTED(),"1")}catch(e){}};
/* The Get started box on the Facilities page (drawn by facilities.js). With no facility yet it is the way to set the first one up. */
function startBox(none){
  if(none)return role==="admin"&&!ADDING?`<div class="card" id="gs"><h2>Get started</h2><ol><li>Add your facility.</li><li>Open it and draw its kennels.</li><li>Click an empty kennel to check in the first dog.</li></ol><button type="button" class="pri" id="gsadd">Add your first facility</button></div>`:"";
  return started()?"":`<div class="card" id="gs"><h2>New here?</h2><p>A short walk through the real screens: who is in each kennel, checking a dog in, and sending it home. Nothing gets changed.</p><div class="l-acts"><button type="button" class="pri" id="gsgo">Get started</button><button type="button" id="gsno">No thanks</button></div></div>`;
}
document.addEventListener("click",e=>{
  if(e.target.closest("#tourb"))return startTour();
  if(e.target.closest("#tourfull")){setStarted();if($("#gs #gsgo"))$("#gs").remove();return startTour("full")}
  if(e.target.closest("#gsadd"))return $("#fopen").click();
  const yes=e.target.closest("#gsgo");if(!yes&&!e.target.closest("#gsno"))return;
  setStarted();$("#gs").remove();if(yes)startTour("start");
});
/* A longer walk arriving from another page. */
const FROM=new URLSearchParams(location.search).get("start");
if(FROM==="start"||FROM==="full")(async()=>{
  for(let i=0;i<100&&!$("#tourb");i++)await wait(100);if(!$("#tourb"))return;
  history.replaceState(null,"",location.pathname);startTour(FROM)})();
