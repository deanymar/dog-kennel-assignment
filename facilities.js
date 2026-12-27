/*
 * FILE: facilities.js = the home page (facility boxes) and the facility layout: view it, edit it, approve proposed changes.
 * WHAT: a drag-and-drop floor editor seen from above. Kennels are red with a yellow door; yards and hallways are plain areas.
 * WHY: Dean wants to lay out each facility freely. Anyone who can open a facility may draw. An admin's save goes live; anyone else's is
 *      sent to an admin. The database enforces that (migration 006), not this page.
 * READS: sites, facility_layouts, layout_items, layout_requests, layout_drafts, facility_kennel_counts, kennel_dogs (who is in each kennel), profiles (admins, for names).
 * WRITES: the functions save_layout, review_layout and delete_layout; your own row in layout_drafts; withdrawing your own request; sites (Add box).
 * LOADED BY: index.html, facility.html and stats.html (for the dog card), after app.js, layout.js (the maths), checkin.js (check-in, pickup) and tour.js (How to use).
 * SOURCE: Dean's requests, Dec 27 2026. Decisions K9 to K11. Patterns: restaurant floor-plan editors, and the fill handle from Excel.
 */
/* ---------- State ----------
 * LIVE = the open facility: its saved layout, .req = waiting requests this person may see, .draft = their own draft. ED = the editor. mode = view, edit or review. */
let SITE=null,LIVE=null,NAMES={},mode="view",SHOW=null;
const ED={items:[],w:80,h:50,sel:new Set(),undo:[],redo:[],snap:true,base:0,start:"",scale:10,menu:false,qty:1,more:3,dir:"right",hover:null,busy:false};
const newId=()=>crypto.randomUUID();
const ico=p=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
const IC={
  regular:ico('<path d="M4 20V6h16v14M8 6v14M12 6v14M16 6v14"/>'),luxury:ico('<path d="M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z"/>'),
  barber:ico('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 8L20 19M8.5 16L20 5"/>'),
  utility:ico('<path d="M14.5 6.5a4 4 0 0 1 5-1l-2.5 2.5 1 1 2.5-2.5a4 4 0 0 1-5.500 5L8 18.500a2 2 0 0 1-3-3z"/>'),
  yard:ico('<path d="M12 21v-6M7 15h10l-3-4h2l-4-7-4 7h2z"/>'),hallway:ico('<path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/>'),
  fx:ico('<path d="M12 3v18M9 7L3 17h6zM15 7l6 10h-6z"/>'),fy:ico('<path d="M3 12h18M7 9L17 3v6zM7 15l10 6v-6z"/>'),
  turn:ico('<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>'),dup:ico('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4V4h11v1"/>'),
  del:ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>'),undo:ico('<path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/>'),redo:ico('<path d="M15 14l5-5-5-5M20 9H10a6 6 0 0 0 0 12h3"/>')
};
const byId=id=>ED.items.find(i=>i.id===id),sel=()=>ED.items.filter(i=>ED.sel.has(i.id)),floor=()=>({w:ED.w,h:ED.h});
const copy=a=>a.map(i=>({...i})),snapS=()=>JSON.stringify({items:ED.items,w:ED.w,h:ED.h}),dirty=()=>mode==="edit"&&snapS()!==ED.start;
const count=a=>a.filter(LK.isKennel).length,plural=(n,w)=>n+" "+w+(n===1?"":"s");
const title=i=>LK.isKennel(i)?`${LK.KINDS[i.kind].name} ${i.label||"(no number)"}`:(i.label||LK.KINDS[i.kind].name);

/* ---------- Loading ----------
 * Each facility's layout is fetched once in the background and kept in CACHE, so opening it is instant. */
const CACHE={};
/* Read one facility's live layout, waiting requests and your own draft, and cache it. Throws if any read fails. */
async function fetchLayout(id){
  const[f,it,rq,dr,dg,cl]=await Promise.all([
    sb.from("facility_layouts").select("floor_w,floor_h,version").eq("site_id",id).maybeSingle(),
    sb.from("layout_items").select("*").eq("site_id",id),
    sb.from("layout_requests").select("*").eq("site_id",id).order("submitted_at",{ascending:false}).limit(30),
    sb.from("layout_drafts").select("*").eq("site_id",id).eq("user_id",S.me.id).maybeSingle(),
    sb.from("kennel_dogs").select("*").eq("site_id",id),
    sb.from("exit_checklist").select("*").order("position").order("item_id")]);
  const e=f.error||it.error||rq.error||dr.error;if(e)throw e;
  const all=(rq.data||[]).map(r=>({...r,items:r.items.map(LK.fromDb),floor_w:+r.floor_w,floor_h:+r.floor_h})),req=all.filter(r=>r.status==="pending");
  const mine=all.find(r=>r.submitted_by===S.me.id&&r.status!=="withdrawn"),d=dr.data;
  const who=[...new Set(req.map(r=>r.submitted_by))].filter(u=>u&&!NAMES[u]);
  if(role==="admin"&&who.length){
    const p=await sb.from("profiles").select("user_id,first_name,last_name,display_name").in("user_id",who);
    (p.data||[]).forEach(x=>NAMES[x.user_id]=((x.first_name||"")+" "+(x.last_name||"")).trim()||x.display_name);
  }
  const dogs=dg.error?null:await signPhotos(dg.data||[]);
  return CACHE[id]={list:cl.error?[]:cl.data||[],   /* the exit checklist, the same for every dog */
    dogs,   /* null = could not be read, so a kennel never says Empty by mistake */
    v:f.data?f.data.version:0,w:f.data?+f.data.floor_w:80,h:f.data?+f.data.floor_h:50,items:(it.data||[]).map(LK.fromDb),req,
    back:mine&&mine.status==="rejected"?mine:null,draft:d?{items:d.items.map(LK.fromDb),w:+d.floor_w,h:+d.floor_h,base:d.base_version,at:d.updated_at}:null};
}
/* Reload the open facility. Returns false if it failed or the person has moved on to another one. */
async function loadLayout(){
  const id=SITE.site_id;
  try{const c=await fetchLayout(id);if(!SITE||SITE.site_id!==id)return false;LIVE=c;return true}catch(e){msg(nice(e),1);return false}
}
const KN=n=>plural(n,"kennel");

/* ---------- Drafts ----------
 * Every edit is saved as a draft on the person's own account about a second later (table layout_drafts, one per person per facility),
 * so they can stop and carry on later, on any device. Nobody else sees a draft. Saves run one after another, never two at once. */
let dT=0,dP=Promise.resolve(),dBad=false;
const draftState=(t,bad)=>{const e=$("#dst");if(e){e.textContent=t;e.className="l-st"+(bad?" bad":"")}};
/* Call after every edit: saves the draft once the person pauses. */
function draftSoon(){draftState("Saving draft...");clearTimeout(dT);dT=setTimeout(draftPush,900)}
/* Write the draft now. Resolves to true if it saved. */
function draftPush(){
  clearTimeout(dT);dT=0;if(!dirty())return draftClear();
  const c=SITE.site_id,d={items:copy(ED.items),w:ED.w,h:ED.h,base:ED.base,at:new Date().toISOString()};LIVE.draft=d;
  return dP=dP.then(()=>sb.from("layout_drafts").upsert({site_id:c,user_id:S.me.id,floor_w:d.w,floor_h:d.h,items:d.items.map(LK.toDb),base_version:d.base,updated_at:d.at})).then(r=>{
    dBad=!!r.error;if(!dT)draftState(dBad?"Draft not saved. Check your connection.":"Draft saved",dBad);return!dBad},()=>{dBad=true;draftState("Draft not saved. Check your connection.",true);return false});
}
/* Delete your draft (after a save, or a discard). */
function draftClear(){
  clearTimeout(dT);dT=0;dBad=false;const c=SITE.site_id;LIVE.draft=null;draftState("");
  return dP=dP.then(()=>sb.from("layout_drafts").delete().eq("site_id",c).eq("user_id",S.me.id)).then(()=>true,()=>false);
}
addEventListener("beforeunload",e=>{if(mode==="edit"&&(dT||dBad)){draftPush();e.preventDefault()}});

/* ---------- Page ---------- */
/* index.html (the boxes) and facility.html?s=code are the same screen. Clicking between them swaps the content in place and updates the
 * address, so there is no page load, and Back, Refresh and shared links still work. */
let KC=null,ADDING=false;   /* KC = kennels per facility, from the view facility_kennel_counts; null if it could not be read */
const codeNow=()=>/facility(\.html)?$/.test(location.pathname)?new URLSearchParams(location.search).get("s")||"":null;
/* Show the screen that matches the address bar. */
function route(){
  cardHide();
  if(mode==="edit"&&(dT||dBad))draftPush();   /* leaving mid-edit keeps the draft */
  mode="view";SITE=null;LIVE=null;document.body.classList.remove("editing");const code=codeNow();
  document.body.classList.toggle("wide",code!==null);scrollTo(0,0);
  code===null?drawList():openFacility(code);
}
/* Change screens without loading a page. */
function go(url){history.pushState(null,"",url);route()}
addEventListener("popstate",()=>{if(!window.redraw)route()});
document.addEventListener("click",e=>{
  const a=e.target.closest("a");if(!a||e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||!S.me||window.redraw)return;
  if(!a.matches('.fbox,.l-back,.brand,#nav a[href="index.html"]'))return;e.preventDefault();go(a.getAttribute("href"))});
/* Show a facility from the cache at once, then check for anything newer. */
async function openFacility(code){
  const s=(S.sites||[]).find(x=>x.site_code&&x.site_code===code);
  if(!s){$("#app").innerHTML=`<a class="l-back" href="index.html">&larr; Facilities</a><div class="card"><p>That facility was not found. It may have been turned off, or you may not have access to it.</p></div>`;return}
  SITE=s;document.title=(s.name||"Facility")+" · Dog Kennel Assignment";
  const had=CACHE[s.site_id];if(had){LIVE=had;draw()}else $("#app").innerHTML=head("");
  /* Check for anything newer, quietly. Only redraw if something changed and the person has not started editing. */
  const same=c=>JSON.stringify(c||null,(k,v)=>k==="photo_url"?undefined:v),was=same(had);if(await loadLayout()){if(mode==="view"&&same(LIVE)!==was)draw();else if(mode!=="view"&&had){LIVE.draft=had.draft}}
  jumpTo();
}
/* A link from the Today page names a kennel (k) and a dog's visit (d): go to that kennel and keep its card open, once. */
async function jumpTo(){
  const u=new URLSearchParams(location.search),k=u.get("k"),d=u.get("d");if(!k||mode!=="view"||!LIVE)return;
  u.delete("k");u.delete("d");history.replaceState(null,"","?"+u);
  const e=itemEl(k);if(!e)return msg("That kennel is no longer in the layout.",1);
  e.scrollIntoView({block:"center",inline:"center"});await new Promise(z=>setTimeout(z,60));   /* scrolling closes a card, so let it settle */
  if(!itemEl(k)||mode!=="view")return;
  cardShow(k);pinned=true;
  if(inKennel(k).some(x=>x.stay_id==d))cardTab("info",d);else msg("That dog is no longer in this kennel.",1);
}
/* Kennel count per facility, for the home page boxes. */
async function loadCounts(){const r=await sb.from("facility_kennel_counts").select("site_id,kennels,full_kennels");KC=r.error?null:Object.fromEntries((r.data||[]).map(x=>[x.site_id,x]))}
/* Unique web code for a new facility, used in its address. */
function slugFor(name){
  const base=String(name||"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"").slice(0,30)||"facility";
  return base+"-"+Date.now().toString(36);
}
/* Home page: one box per facility, plus the Add box for admins. */
function drawList(){
  document.title="Facilities · Dog Kennel Assignment";
  const rows=(S.sites||[]).filter(s=>s.is_active!==false).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
  $("#app").innerHTML=`<div class="l-head"><div><h1>Facilities</h1><p class="m">Pick a facility to open its layout.</p></div><div class="l-acts"><button type="button" id="tourfull">Full tutorial</button><button type="button" id="tourb">How to use</button></div></div>
    ${startBox(!rows.length)}${ADDING?`<div class="fform" data-enter="#fsave"><h2>New facility</h2><label>Name<input id="fname" type="text" maxlength="80" autocomplete="off"></label><label>Address<input id="faddr" type="text" maxlength="200" autocomplete="off"></label><div class="l-acts"><button class="pri" id="fsave">Save facility</button><button id="fcancel">Cancel</button></div></div>`:""}
    <div class="fgrid">${rows.map(s=>`<a class="fbox" href="facility.html?s=${encodeURIComponent(s.site_code||"")}" data-site="${s.site_id}"><div><p class="fn">${H(s.name||"(no name)")}</p><p class="fa">${H(s.address||"Address not entered yet")}</p></div>
      <div class="fc">${KC?KN((KC[s.site_id]||{}).kennels||0)+` &middot; ${(KC[s.site_id]||{}).full_kennels||0} full`:"Kennel count not available"}</div></a>`).join("")}
      ${role==="admin"?'<button class="fadd" id="fopen" type="button"><span class="plus">+</span>Add facility</button>':""}</div>`;
  if(!rows.length&&role!=="admin")$(".fgrid").innerHTML='<p>No facilities yet. An admin needs to give you access to one.</p>';
  if($("#fopen"))$("#fopen").onclick=()=>{ADDING=true;drawList();$("#fname").focus()};
  if($("#fcancel"))$("#fcancel").onclick=()=>{ADDING=false;drawList()};
  if($("#fsave"))$("#fsave").onclick=async()=>{
    const name=$("#fname").value.trim(),address=$("#faddr").value.trim();if(!name)return msg("Enter a name for the facility.",1);
    $("#fsave").disabled=true;
    const r=await sb.from("sites").insert({name,address:address||null,site_code:slugFor(name),is_active:true}).select().single();
    if(r.error){if($("#fsave"))$("#fsave").disabled=false;return msg(nice(r.error),1)}
    S.sites.push(r.data);ADDING=false;msg("Facility added.");if(codeNow()===null)drawList()};
  /* Fetch the layouts ahead of time, so the click has nothing to wait for. */
  rows.slice(0,12).forEach(s=>{if(!CACHE[s.site_id])fetchLayout(s.site_id).catch(()=>{})});
}
/* Open the editor, starting from the live layout or from a draft or request. */
function startEdit(from){
  const d=from||{items:LIVE.items,w:LIVE.w,h:LIVE.h,base:LIVE.v};
  Object.assign(ED,{items:copy(d.items),w:d.w,h:d.h,base:d.base,undo:[],redo:[],menu:false,hover:null,busy:false});ED.sel.clear();
  ED.start=JSON.stringify({items:LIVE.items,w:LIVE.w,h:LIVE.h});mode="edit";draw();
}
/* Back link, facility name and address, and the screen's buttons. */
function head(acts){return `<a class="l-back" href="index.html">&larr; Facilities</a>
  <div class="l-head"><div><h1>${H(SITE.name||"Facility")}</h1><p class="m">${H(SITE.address||"Address not entered yet")}</p></div><div class="l-acts"><button type="button" id="tourb">How to use</button>${acts}</div></div>`}
/* Kennel totals by type under the floor. */
function legend(items){
  const c={};items.forEach(i=>c[i.kind]=(c[i.kind]||0)+1);
  return `<div class="l-key">${mode==="view"&&(LIVE.dogs||[]).some(leaving)?'<span><i class="l-sw l-swout"></i>Green border: leaving today</span>':""}<b>${plural(count(items),"kennel")}</b>${Object.keys(LK.KINDS).filter(k=>c[k]).map(k=>`<span><i class="l-sw k-${k}">${IC[k]}</i>${H(LK.KINDS[k].short)} ${c[k]}</span>`).join("")}</div>`;
}
const stage=x=>`<div class="l-wrap"><div class="l-stage" id="stage"><div class="l-pad"><div class="l-floor" id="floor"></div></div></div>${x||""}</div>`;
/* Redraw the current facility screen for the current mode. */
function draw(){cardHide();if(window.redraw)return window.redraw();   /* the Today page borrows the card and redraws itself */
  document.body.classList.toggle("editing",mode==="edit");mode==="edit"?drawEdit():mode==="review"?drawReview():drawView()}

/* Read-only layout, with notices for drafts and waiting requests. */
function drawView(){
  const d=LIVE.draft,mine=LIVE.req.find(r=>r.submitted_by===S.me.id),admin=role==="admin";
  const notes=[];
  if(d)notes.push(`<div class="l-note"><p>You have a draft from ${H(new Date(d.at).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}))}. Only you can see it.${d.base!==LIVE.v?" The live layout has changed since you started it.":""}</p><div class="l-acts"><button id="dcont" class="pri">Keep editing</button><button id="ddrop">Discard</button></div></div>`);
  if(admin)LIVE.req.forEach(r=>{const x=LK.diff(LIVE.items,r.items);notes.push(`<div class="l-note info"><p><b>${H(NAMES[r.submitted_by]||"Someone")}</b> sent a layout for approval: ${x.added.length} added, ${x.changed.length} changed, ${x.removed.length} removed.</p><button data-rev="${r.request_id}">Review</button></div>`)});
  else if(mine)notes.push(`<div class="l-note info"><p>Your layout is waiting for an admin to approve it.</p><div class="l-acts"><button data-rev="${mine.request_id}">Look at it</button><button id="wdr">Withdraw</button></div></div>`);
  else if(LIVE.back&&!d)notes.push(`<div class="l-note"><p>Your layout was sent back.${LIVE.back.review_note?` Note: ${H(LIVE.back.review_note)}`:""}</p><button id="again">Fix it and send again</button></div>`);
  $("#app").innerHTML=head(LIVE.v?`${admin?'<button id="ldel">Delete layout</button>':""}<button class="${d?"":"pri"}" id="edit">Edit layout</button>`:"")+notes.join("")+
    (LIVE.v?`<div class="l-work solo">${stage()}</div>`+legend(LIVE.items):d?"":`<div class="card"><h2>No layout yet</h2><p>Draw the facility from above: place kennels, yards and hallways where they really are.</p><button class="pri" id="edit">+ Start the layout</button></div>`);
  if(LIVE.v){paintStatic(LIVE.items,LIVE.w,LIVE.h);wireCards()}
  if($("#ldel"))$("#ldel").onclick=deleteLayout;
  if($("#edit"))$("#edit").onclick=async()=>{
    if(d&&!await ask("Start again from the saved layout?","Your draft will be discarded.",{ok:"Start again"}))return;
    if(d)draftClear();const m=!admin&&mine;startEdit(m?{items:m.items,w:m.floor_w,h:m.floor_h,base:m.base_version}:null)};
  if(d){$("#dcont").onclick=()=>startEdit(d);$("#ddrop").onclick=async()=>{if(await ask("Discard your draft?","This cannot be undone.",{ok:"Discard"})){draftClear();draw()}}}
  document.querySelectorAll("[data-rev]").forEach(b=>b.onclick=()=>{SHOW=LIVE.req.find(r=>r.request_id==b.dataset.rev);mode="review";draw()});
  if($("#again"))$("#again").onclick=()=>startEdit({items:LIVE.back.items,w:LIVE.back.floor_w,h:LIVE.back.floor_h,base:LIVE.v});
  if($("#wdr"))$("#wdr").onclick=async()=>{
    if(!await ask("Withdraw your layout?","It will no longer wait for approval.",{ok:"Withdraw"}))return;
    if(await D(sb.from("layout_requests").update({status:"withdrawn"}).eq("request_id",mine.request_id),{},"Nothing changed. An admin may have just reviewed it.")){msg("Withdrawn.")}
    if(await loadLayout())draw()};
}

/* Delete the whole layout. Asks for the password; signing in again proves it, and the database refuses if that did not just happen. */
async function deleteLayout(){
  const id=SITE.site_id,name=SITE.name||"this facility";
  if((LIVE.dogs||[]).length)return msg(`${plural(LIVE.dogs.length,"dog")} ${LIVE.dogs.length===1?"is":"are"} still in these kennels. Check them out before deleting the layout.`,1);
  const pw=await askText(`Delete the whole layout of ${name}?`,`This removes all ${plural(count(LIVE.items),"kennel")}, yards and hallways for everyone. It cannot be undone. Type your password to confirm.`,{ok:"Delete layout",password:true,auto:"current-password",ph:"Your password"});
  if(pw===null)return;if(!pw)return msg("Nothing was deleted. Type your password to confirm.",1);
  const s=await sb.auth.getSession(),u=s.data.session&&s.data.session.user;if(!u)return msg("Sign in again first.",1);
  const a=await sb.auth.signInWithPassword({email:u.email,password:pw});
  if(a.error)return msg(/invalid login/i.test(a.error.message)?"Wrong password. Nothing was deleted.":a.error.message,1);
  const r=await sb.rpc("delete_layout",{p_site_id:id});if(r.error)return msg(nice(r.error),1);
  msg("Layout deleted.");loadCounts();if(SITE&&SITE.site_id===id&&await loadLayout())draw();
}

/* ---------- Dog card ----------
 * Hover, tap or tab to a kennel (saved layout only, not while editing) to see who is in it, laid out like a driver's license. */
const inKennel=id=>(LIVE.dogs||[]).filter(d=>d.kennel_id===id);
const day=d=>d?new Date(d+"T12:00").toLocaleDateString([],{month:"short",day:"numeric",year:"numeric"}):"Not set";
const when=t=>t?new Date(t).toLocaleString([],{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):"Not yet";
/* "5 yrs" or, under two years, "14 mos". */
function age(d){const b=new Date(d+"T12:00"),n=new Date(),m=(n.getFullYear()-b.getFullYear())*12+n.getMonth()-b.getMonth()-(n.getDate()<b.getDate()?1:0);return m<24?plural(Math.max(0,m),"mo"):Math.floor(m/12)+" yrs"}
/* Whole days past the planned check-out, 0 if not late. */
const late=d=>d?Math.max(0,Math.round((new Date().setHours(12,0,0,0)-new Date(d+"T12:00"))/864e5)):0;
/* One kennel as a license, with a tab for each dog in it, the chosen dog's exit checklist when it is leaving, and Add sibling.
 * photo_url is set by signPhotos in checkin.js. */
function dogCard(dogs,i){
  const list=LIVE.list||[];
  const f=(l,v,c)=>`<div${c?` class="${c}"`:""}><dt>${l}</dt><dd>${v}</dd></div>`;
  const tabs=dogs.map(d=>`<button type="button" role="tab" data-tab="info" data-stay="${d.stay_id}"${leaving(d)?' class="out"':""}>${H(d.first_name)}</button>`).join("");
  /* One checklist for the kennel: dogs that share it go home together, so one tick counts for each dog that is leaving. */
  const out=dogs.filter(leaving),n=out.length&&list.length?done(out):0;
  const checks=out.length&&list.length?`<button type="button" role="tab" data-tab="check" data-stay="all">Exit checklist <b class="dl-n">${n}/${list.length}</b></button>`:"";
  const panels=dogs.map(d=>{const name=[d.first_name,d.last_name].filter(Boolean).join(" "),pic=d.photo_url||"",o=late(d.check_out_date);
    return `<div class="dl-in" data-stay="${d.stay_id}">
    <div class="dl-ph">${pic?`<img src="${H(pic)}" alt="${H(name)}">`:`<span>No photo</span>`}<small>No. ${String(d.dog_id).padStart(5,"0")}</small></div>
    <div class="dl-tx"><h3>${H(name)}${d.vip?' <b class="vip">VIP</b>':""}</h3><dl>
      ${f("Born",d.date_of_birth?`${H(day(d.date_of_birth))} (${age(d.date_of_birth)})`:"Not entered","all")}
      ${f("Feeding",d.feeding_code?`<button type="button" class="dl-code" aria-label="${H(d.feeding_code+": "+d.feeding_description)}">${H(d.feeding_code)}<span class="dl-tip" aria-hidden="true">${H(d.feeding_description)}</span></button>`:"Not entered")}
      ${f("Medicine",d.needs_medicine?'<b class="dl-med">Yes</b>':"No")}
      ${canHandle()?f("VIP",`<label class="sw"><input type="checkbox" role="switch" class="dl-vip" data-stay="${d.stay_id}"${d.vip?" checked":""} aria-label="VIP: ${H(name)}"><i aria-hidden="true"></i></label>`):""}
      ${f("Check-in",H(day(d.check_in_date)))}${f("Check-out",H(day(d.check_out_date))+(d.check_out_time?", "+H(clock(d.check_out_time)):"")+(o?`<b class="dl-late">${plural(o,"day")} late</b>`:""))}
      ${f("Arrived",H(when(d.actual_check_in)))}${f("Picked up",pickCell(d))}
      ${f("Brought",H((d.brought_items||[]).join(", ")||"Nothing"),"all")}</dl></div></div>`}).join("")+
    (checks?`<div class="dl-check" data-stay="all" hidden><h3>${H(andList(out.map(d=>d.first_name)))}</h3>${list.map(c=>`<label><input type="checkbox" value="${c.item_id}" ${ticked(out,c.item_id)?"checked":""} ${canHandle()?"":"disabled"}><span>${H(c.label)}</span></label>`).join("")}
      <p class="m">${canHandle()?out.length>1?"One checklist for the kennel. Ticking the last one checks them all out.":"Ticking the last one checks the dog out.":"Staff tick these off."}</p></div>`:"");
  return `<article class="dl"><div class="dl-top"><span>The Dog Stop</span><b>${dogs.some(d=>d.vip)?'<b class="vip">VIP</b> ':""}${H(title(i))}</b></div>
    <div class="dl-tabs" role="tablist">${tabs}${checks}${canHandle()&&dogs.length<MAX_DOGS&&LK.takesDogs(i)?'<button type="button" class="dl-add">+ Add sibling</button>':""}</div>${panels}</article>`;
}
/* A step counts once every dog leaving from the kennel has it. */
const ticked=(dogs,item)=>dogs.every(d=>(d.checked||[]).includes(item));
const done=dogs=>(LIVE.list||[]).filter(c=>ticked(dogs,c.item_id)).length;
/* The "Picked up" box. With a checklist, pickup happens by ticking it; the button is left for when there is nothing to tick. */
function pickCell(d){
  if(!canHandle())return H(when(d.actual_check_out));
  const n=(LIVE.list||[]).length,go=`<button type="button" class="dl-pick" data-stay="${d.stay_id}">Mark picked up</button>`;
  if(!n)return go;
  if(!leaving(d))return `<button type="button" class="dl-leave" data-stay="${d.stay_id}">Leaving today</button>`;
  return done(inKennel(d.kennel_id).filter(leaving))===n?go:"Finish the checklist";
}
/* Show one dog's details (tab "info") or its exit checklist (tab "check"). */
function cardTab(tab,stay){
  const a=$("#dogcard .dl");if(!a)return;
  a.querySelectorAll("[data-tab]").forEach(b=>b.setAttribute("aria-selected",b.dataset.tab===tab&&b.dataset.stay==stay));
  a.querySelectorAll(".dl-in").forEach(p=>p.hidden=!(tab==="info"&&p.dataset.stay==stay));
  a.querySelectorAll(".dl-check").forEach(p=>p.hidden=!(tab==="check"&&p.dataset.stay==stay));
  const c=$("#dogcard"),r=c.getBoundingClientRect();if(r.bottom>innerHeight-8)c.style.top=Math.max(8,innerHeight-8-r.height)+"px";
}
/* Show the new count after a tick. */
function cardCount(dogs){const n=document.querySelector('#dogcard [data-tab="check"] .dl-n');if(n)n.textContent=done(dogs)+"/"+LIVE.list.length}
let cardT=0,cardFor=null,pinned=false;   /* pinned = opened by a click, so it stays until you click away */
const clock=t=>new Date("2000-01-01T"+t).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
/* What the card sits beside: the kennel on the floor, or on the Today page the link that was hovered. */
let ANCHOR=null;
const cardAnchor=id=>itemEl(id)||(ANCHOR&&ANCHOR.isConnected&&ANCHOR.dataset.kennel===id?ANCHOR:document.querySelector(`a.kc[data-kennel="${CSS.escape(id)}"]`));
/* Hide the card. */
function cardHide(){clearTimeout(cardT);cardFor=null;pinned=false;const c=$("#dogcard");if(c)c.remove()}
/* Show the card for one kennel, next to it, never off the screen. */
function cardShow(id){
  clearTimeout(cardT);const i=LIVE&&LIVE.items.find(x=>x.id===id),el=cardAnchor(id);if(!i||!el||mode!=="view"||cardFor===id)return;cardHide();cardFor=id;
  const dogs=inKennel(id),c=document.createElement("div");c.id="dogcard";c.setAttribute("role","status");
  c.innerHTML=!LIVE.dogs?`<div class="dl-none"><b>${H(title(i))}</b>Dogs could not be loaded. Refresh the page.</div>`:dogs.length?dogCard(dogs,i):`<div class="dl-none"><b>${H(title(i))}</b>${LK.takesDogs(i)?"Empty":"Not for dogs"}${canHandle()&&LK.takesDogs(i)?"<span>Click to check a dog in</span>":""}</div>`;
  document.body.appendChild(c);
  if(LIVE.dogs&&dogs.length)cardTab("info",dogs[0].stay_id);
  /* Below, above, right or left: whichever covers the fewest other kennels, so you can keep moving along a row. Kept on the screen. */
  const k=el.getBoundingClientRect(),w=c.offsetWidth,h=c.offsetHeight,g=8,W=document.documentElement.clientWidth,fit=(v,max)=>Math.max(g,Math.min(v,max-g));
  const boxes=LIVE.items.filter(o=>LK.isKennel(o)&&itemEl(o.id)).map(o=>({own:o.id===id,r:itemEl(o.id).getBoundingClientRect()}));
  const cost=q=>boxes.reduce((n,{own,r})=>n+(q.x<r.right-1&&r.left+1<q.x+w&&q.y<r.bottom-1&&r.top+1<q.y+h?own?1e3:1:0),0);
  const best=[[k.left,k.bottom+g],[k.left,k.top-h-g],[k.right+g,k.top],[k.left-w-g,k.top]].map(([x,y])=>({x:fit(x,W-w),y:fit(y,innerHeight-h)}))
    .reduce((m,q)=>{const n=cost(q);return n<m.n?{...q,n}:m},{n:Infinity,x:g,y:g});
  c.style.left=best.x+"px";c.style.top=best.y+"px";
  if(c.scrollHeight>innerHeight-2*g)c.style.overflow="auto";   /* only when several dogs are too tall for the screen */
  const dog=s=>dogs.find(d=>d.stay_id==s);
  c.onclick=e=>{pinned=true;if(e.target.closest(".dl-add"))return openCheckIn(id,true);const t=e.target.closest("[data-tab]");if(t)return cardTab(t.dataset.tab,t.dataset.stay);
    const l=e.target.closest(".dl-leave");if(l)return leaveToday(dog(l.dataset.stay));
    const b=e.target.closest(".dl-pick");if(b)pickUp(dog(b.dataset.stay),b.parentNode)};
  c.onchange=e=>{if(e.target.classList.contains("dl-vip"))return setVip(dog(e.target.dataset.stay),e.target);if(e.target.type==="checkbox")tick(dogs.filter(leaving),e.target)};
  c.onpointerenter=()=>clearTimeout(cardT);c.onpointerleave=e=>{if(e.pointerType==="mouse")cardSoon(null)};
}
/* Show (or, with null, hide) after a short pause, so crossing a row does not flicker and the mouse can reach the card. */
function cardSoon(id){clearTimeout(cardT);if(pinned)return;cardT=setTimeout(()=>id?cardShow(id):cardHide(),id?(cardFor?150:80):250)}
/* Mark who is in, and attach hover, tap and keyboard to the kennels on the floor. */
function wireCards(){
  const f=$("#floor"),ken=e=>{const t=e.target.closest(".l-it");return t&&LK.isKennel(LIVE.items.find(i=>i.id===t.dataset.id))?t.dataset.id:null};
  LIVE.items.filter(LK.isKennel).forEach(i=>{
    const e=itemEl(i.id),d=inKennel(i.id),names=d.map(x=>x.first_name).join(", ");e.tabIndex=0;e.setAttribute("role","button");e.removeAttribute("title");
    const out=d.filter(leaving),late1=out.some(x=>late(x.check_out_date)),vip=d.some(x=>x.vip);
    e.setAttribute("aria-label",`${title(i)}, ${vip?"VIP, ":""}${!LIVE.dogs?"dogs not loaded":names||"empty"}${out.length?late1?", overdue to leave":", leaving today":""}`);
    const tag=e.querySelector(".l-vip");if(tag)tag.remove();if(vip)e.insertAdjacentHTML("beforeend",'<b class="l-vip">VIP</b>');
    if(out.length){e.classList.add("leaving");e.insertAdjacentHTML("beforeend",`<b class="l-out">${late1?"LATE":"OUT"}</b>`)}
    if(!d.length)return;e.classList.add("full");const s=e.querySelector("small"),two=d.slice(0,2).map(x=>H(x.first_name)).join("<br>")+(d.length>2?` +${d.length-2}`:"");
    s?s.innerHTML=two:e.insertAdjacentHTML("beforeend",'<i class="l-in"></i>')});
  f.onpointerover=e=>{if(e.pointerType==="mouse")cardSoon(ken(e))};
  f.onpointerleave=e=>{if(e.pointerType==="mouse")cardSoon(null)};
  f.onclick=e=>{const id=ken(e);id?kennelOpen(id):cardHide()};
  f.addEventListener("focusin",e=>{if(!pinned&&e.target.matches(":focus-visible"))cardShow(ken(e))});
  $("#stage").addEventListener("scroll",cardHide);
}
/* Click, tap or Enter on a kennel: an empty one opens check-in; a full one keeps its card open. */
function kennelOpen(id){
  if(LIVE.dogs&&!inKennel(id).length&&canHandle()){
    if(LK.takesDogs(LIVE.items.find(x=>x.id===id)))return openCheckIn(id);
    msg(NO_DOGS,1)}
  cardShow(id);pinned=true;
}
addEventListener("scroll",()=>{if(!pinned)cardHide()},{passive:true});
document.addEventListener("pointerdown",e=>{if(cardFor&&!e.target.closest("#dogcard,.l-it,.kc,.ov"))cardHide()});
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"&&cardFor)return cardHide();
  const t=e.target.closest&&e.target.closest(".l-it");if(mode==="view"&&t&&!document.querySelector(".ov")&&(e.key==="Enter"||e.key===" ")){e.preventDefault();kennelOpen(t.dataset.id)}});

/* ---------- Review a proposed layout ---------- */
function drawReview(){
  const r=SHOW,x=LK.diff(LIVE.items,r.items),admin=role==="admin";
  $("#app").innerHTML=head(`<button id="rback">Back</button>${admin?`<button id="rno">Send back</button><button class="pri" id="ryes">Approve</button>`:""}`)+
    `<div class="l-note info"><p>Proposed layout${admin?` from <b>${H(NAMES[r.submitted_by]||"someone")}</b>`:""}. New and changed things are outlined in blue.${x.removed.length?` Removed: ${H(x.removed.map(title).join(", "))}.`:""}</p></div>`+
    (admin&&r.base_version!==LIVE.v?`<div class="l-note"><p>The live layout has changed since this was sent. Approving replaces those newer changes too.</p></div>`:"")+
    `<div class="l-work solo">${stage()}</div>`+legend(r.items);
  const mk=new Map([...x.added.map(i=>[i.id,"New"]),...x.changed.map(i=>[i.id,"Changed"])]);
  paintStatic(r.items,r.floor_w,r.floor_h,mk);
  $("#rback").onclick=()=>{mode="view";draw()};
  if(!admin)return;
  const go=async(yes,note)=>{
    $("#ryes").disabled=$("#rno").disabled=true;
    const q=await sb.rpc("review_layout",{p_request_id:r.request_id,p_approve:yes,p_current_version:LIVE.v,p_note:note||null});
    if(q.error){msg(saveError(q.error),1);$("#ryes").disabled=$("#rno").disabled=false;return}
    msg(yes?"Approved. The new layout is live.":"Sent back.");if(await loadLayout()){mode="view";loadCounts();draw()}};
  $("#ryes").onclick=async()=>{if(await ask("Make this layout live?","It replaces the current layout for everyone.",{ok:"Approve",safe:true}))go(true)};
  $("#rno").onclick=async()=>{const n=await askText("Send this layout back?","Say what to change (optional). They will see your note.",{ok:"Send back",auto:"off"});if(n!==null)go(false,n.slice(0,500))};
}

/* ---------- Drawing the floor ---------- */
function itemParts(i,s,cls,tag){
  const k=LK.KINDS[i.kind],w=i.w*s,h=i.h*s,min=Math.min(w,h),ken=k.kennel,fs=Math.max(10,Math.min(22,min*.34));
  let door="";
  if(ken){
    const horiz=i.side==="top"||i.side==="bottom",len=horiz?w:h,L=len*.42,off=i.end==="end"?len-L-len*.08:len*.08,t=Math.max(5,Math.min(12,min*.16));
    const side=["top","right","bottom","left"].includes(i.side)?i.side:"bottom";
    door=`<i class="l-door" style="${side}:0;${horiz||side==="bottom"?`left:${off}px;width:${L}px;height:${t}px`:`top:${off}px;height:${L}px;width:${t}px`}"></i>`;
  }
  const word=ken?(w>=58&&h>=52?`<small>${H(k.short)}</small>`:""):"",icon=ken&&i.kind!=="regular"&&min>=30&&h>=(word?74:44)?IC[i.kind]:"";
  return{cls:"l-it k-"+i.kind+(cls?" "+cls:""),css:`left:${i.x*s}px;top:${i.y*s}px;width:${w}px;height:${h}px`,title:title(i),aria:title(i)+", "+i.w+" by "+i.h+" feet"+(tag?", "+tag:""),
    html:`${door}${icon}<span style="font-size:${fs}px">${H(ken?i.label||"?":i.label||k.name)}</span>${word}${tag&&w>=30?`<b class="l-tag">${tag}</b>`:""}`};
}
/* Put one thing on the floor, or update the one already there. Only what is different is touched, so a click never redraws the floor. */
const DOM=new Map();
/* Create or update one thing on the floor, touching only what changed. */
function put(layer,i,s,cls,tag){
  let d=DOM.get(i.id);const p=itemParts(i,s,cls,tag),on=mode==="edit"&&ED.sel.has(i.id);
  if(!d){const el=document.createElement("div");el.dataset.id=i.id;el.setAttribute("role",mode==="edit"?"button":"img");if(mode==="edit")el.tabIndex=0;layer.appendChild(el);DOM.set(i.id,d={el,p:{}})}
  const e=d.el;
  if(d.p.cls!==p.cls)e.className=p.cls;if(d.p.css!==p.css)e.style.cssText=p.css;if(d.p.html!==p.html)e.innerHTML=p.html;
  if(d.p.title!==p.title)e.title=p.title;if(d.p.aria!==p.aria)e.setAttribute("aria-label",p.aria);
  if(mode==="edit"&&d.on!==on){e.setAttribute("aria-pressed",on);d.on=on}
  d.p=p;return e;
}
/* Bring a whole layer in line with a list of items, keeping the stacking order. */
function putAll(layer,items,s,cls,tag){
  const live=new Set(items.map(i=>i.id));for(const[id,d]of DOM)if(!live.has(id)){d.el.remove();DOM.delete(id)}
  layered(items).forEach((i,n)=>{const e=put(layer,i,s,cls(i),tag&&tag(i));if(layer.children[n]!==e)layer.insertBefore(e,layer.children[n]||null)});
}
/* Yards and hallways first, so kennels always sit on top of them. */
const layered=a=>a.slice().sort((p,q)=>LK.isKennel(p)-LK.isKennel(q)||(LK.isKennel(p)?0:q.w*q.h-p.w*p.h));
const gridSvg=s=>`<svg class="grid" aria-hidden="true"><defs><pattern id="g1" width="${s}" height="${s}" patternUnits="userSpaceOnUse"><path d="M${s} 0H0V${s}" fill="none" stroke="var(--line)" stroke-width="${s>=7?1:0}"/></pattern><pattern id="g5" width="${s*5}" height="${s*5}" patternUnits="userSpaceOnUse"><path d="M${s*5} 0H0V${s*5}" fill="none" stroke="var(--line)" stroke-width="2"/></pattern></defs><rect width="100%" height="100%" fill="url(#g1)"/><rect width="100%" height="100%" fill="url(#g5)"/></svg>`;
/* Draw a layout that cannot be edited (view and review), fitted to the width. */
function paintStatic(items,W,Ht,mk){
  const st=$("#stage"),s=Math.max(3.5,Math.min((st.clientWidth-46)/W,40)),f=$("#floor");
  st.style.height="auto";st.style.maxHeight="80dvh";
  f.style.width=W*s+"px";f.style.height=Ht*s+"px";
  f.innerHTML='<div class="l-lay"></div>';DOM.clear();
  putAll(f.firstChild,items,s,i=>mk&&mk.has(i.id)?"mk":"",i=>mk&&mk.get(i.id));
}

/* ---------- Editor ---------- */
const stepper=(id,v,label)=>`<span class="n"><button type="button" data-st="${id}" data-d="-1" aria-label="${label}: one less">&minus;</button><input id="${id}" type="number" inputmode="numeric" min="1" max="50" value="${v}" aria-label="${label}"><button type="button" data-st="${id}" data-d="1" aria-label="${label}: one more">+</button></span>`;
/* Build the editor screen: tool bar, floor and side panel. */
function drawEdit(){
  $("#app").innerHTML=head(`<span class="l-st" id="dst" role="status"></span><button id="ecan">Discard</button><button id="edraft">Save draft</button><button class="pri" id="esave">${role==="admin"?"Save layout":"Send for approval"}</button>`)+
  `<div class="l-bar"><button class="pri" id="addb" aria-expanded="false" aria-haspopup="true">+ Add</button>
    <span class="l-grp"><button class="l-ic" id="undo" aria-label="Undo" title="Undo (Ctrl+Z)">${IC.undo}</button><button class="l-ic" id="redo" aria-label="Redo" title="Redo (Ctrl+Y)">${IC.redo}</button></span>
    <button class="l-tg" id="snap" aria-pressed="true" title="Line things up as you drag. Hold Alt to place freely.">Snap: on</button>
    <div class="l-menu" id="menu" hidden><div class="l-step"><b>How many</b>${stepper("qty",ED.qty,"How many")}</div>
      <div class="opts">${Object.keys(LK.KINDS).map(k=>`<button type="button" data-add="${k}"><i class="l-sw k-${k}">${IC[k]}</i>${H(LK.KINDS[k].short)}</button>`).join("")}</div>
      <p class="m" style="margin:10px 0 0">Click to add, or drag one onto the floor.</p></div></div>
  <div class="l-work edit" id="work">${stage('<span class="l-grp l-zoom"><button class="l-ic" id="zo" aria-label="Zoom out">&minus;</button><button id="zf" title="Fit the whole floor">Fit</button><button class="l-ic" id="zi" aria-label="Zoom in">+</button></span>')}<aside class="l-panel" id="panel" aria-label="Details"></aside></div><div id="leg"></div>`;
  wireEdit();fit();paint();
}
/* Pick the zoom that shows the whole floor. */
function fit(){
  const st=$("#stage"),s=Math.min((st.clientWidth-124)/ED.w,(st.clientHeight-140)/ED.h);
  ED.scale=Math.max(matchMedia("(pointer:coarse)").matches?9:3,Math.min(s,40));
}
/* Bring the screen up to date after an edit or a click. Dragging does not call this; it only moves the boxes. */
let GS=0;
/* Update floor, buttons, warnings, handles and panel after any change. */
function paint(){
  const f=$("#floor"),s=ED.scale;
  const bad=new Set([...LK.badLabels(ED.items),...LK.overlapping(ED.items)].map(i=>i.id));
  f.style.width=ED.w*s+"px";f.style.height=ED.h*s+"px";
  if(!$("#lay")){f.innerHTML='<div id="grid"></div><div class="l-lay" id="lay"></div><div id="fx"></div><div id="ov"></div>';DOM.clear();GS=0}
  if(GS!==s){$("#grid").innerHTML=gridSvg(s);GS=s}
  putAll($("#lay"),ED.items,s,i=>ED.sel.has(i.id)?"sel":bad.has(i.id)?"bad":"");$("#fx").innerHTML="";
  $("#undo").disabled=!ED.undo.length;$("#redo").disabled=!ED.redo.length;$("#esave").disabled=ED.busy||!dirty();
  const o=LK.overlapping(ED.items).length,b=LK.badLabels(ED.items).length;
  $("#leg").innerHTML=legend(ED.items)+(b||o?`<p class="l-err">${[b?`${plural(b,"kennel")} with a missing or repeated number`:"",o?`${o} kennels overlap`:""].filter(Boolean).join(" · ")} (dashed outline)</p>`:"");
  overlay();panel();
}
const itemEl=id=>DOM.has(id)?DOM.get(id).el:null;
/* The set the handles act on: the hovered thing, or everything selected. */
const target=()=>{const h=ED.hover&&byId(ED.hover);return h&&!ED.sel.has(h.id)?[h]:sel()};
/* The round + buttons, resize corners and quick-action bar around the hovered or selected things. */
function overlay(){
  const ov=$("#ov");if(!ov)return;const t=target();if(!t.length){ov.innerHTML="";return}
  const s=ED.scale,b=LK.box(t),x=b.x*s,y=b.y*s,w=b.w*s,h=b.h*s,st=$("#stage"),fr=$("#floor").getBoundingClientRect(),sr=st.getBoundingClientRect();
  /* No + on a side where another kennel already sits, so it never covers a neighbour. */
  const ids=new Set(t.map(i=>i.id)),ks=ED.items.filter(i=>LK.isKennel(i)&&!ids.has(i.id)),g=32/s;
  const open=d=>{const p={right:{x:b.x+b.w,y:b.y+b.h/2-g/3,w:g,h:g*.66},left:{x:b.x-g,y:b.y+b.h/2-g/3,w:g,h:g*.66},down:{x:b.x+b.w/2-g/3,y:b.y+b.h,w:g*.66,h:g},up:{x:b.x+b.w/2-g/3,y:b.y-g,w:g*.66,h:g}}[d];return!ks.some(k=>LK.hit(k,p))};
  const doors=t.some(LK.isKennel),tw=(doors?5:3)*44+6,above=fr.top+y-(open("up")?84:54)>=sr.top;
  ov.style.visibility="";
  const left=Math.max(sr.left-fr.left+4,Math.min(x+w/2-tw/2,sr.right-fr.left-tw-18));
  ov.innerHTML=`<div class="l-ov" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">
    ${["right","left","down","up"].filter(open).map(d=>`<button type="button" class="l-plus ${d}" data-fill="${d}" tabindex="-1" aria-label="Add more ${d}" title="Click for one more, drag for a whole row">+</button>`).join("")}
    ${t.length===1&&!doors?["n","s","e","w"].map(c=>`<i class="l-ed ${c}" data-rs="${c}" title="Drag to stretch"></i>`).join(""):""}
    ${t.length===1&&ED.sel.has(t[0].id)?["nw","ne","sw","se"].map(c=>`<i class="l-rs ${c}" data-rs="${c}"></i>`).join(""):""}</div>
    <div class="l-tb" role="toolbar" aria-label="Quick actions" style="left:${left}px;top:${above?y-(open("up")?84:54):y+h+(open("down")?36:8)}px;width:${tw}px">
    ${doors?`<button data-act="fx" title="Flip left to right" aria-label="Flip left to right">${IC.fx}</button><button data-act="fy" title="Flip top to bottom" aria-label="Flip top to bottom">${IC.fy}</button>`:""}
    <button data-act="turn" title="Turn (R)" aria-label="Turn">${IC.turn}</button><button data-act="dup" title="Duplicate (Ctrl+D)" aria-label="Duplicate">${IC.dup}</button><button data-act="del" title="Delete" aria-label="Delete">${IC.del}</button></div>`;
}
/* Side panel: floor size when nothing is selected, otherwise details of the selection. */
function panel(){
  const p=$("#panel"),t=sel(),one=t.length===1?t[0]:null,ks=t.filter(LK.isKennel);
  /* Same things selected as before: only refresh the values, so tabbing from box to box keeps its place. */
  const badOne=one&&LK.badLabels(ED.items).includes(one),err=badOne?(LK.key(one.label)?"Another kennel already has this number.":"Give this kennel a number."):"";
  const key=t.map(i=>i.id+i.kind).join()||"floor";
  if(p.dataset.key===key){
    const v=(id,x)=>{const e=$(id);if(e&&e!==document.activeElement&&e.value!==String(x))e.value=x};
    if(!t.length){v("#fw",ED.w);v("#fh",ED.h)}if(one){v("#pl",one.label);v("#pw",one.w);v("#ph",one.h);$("#perr").textContent=err}return}
  p.dataset.key=key;p.classList.toggle("has",!!t.length);$("#work").classList.toggle("sheet",!!t.length);
  if(!t.length){
    p.innerHTML=`<h2>Floor</h2><div class="l-two"><label>Width (ft)<input id="fw" type="number" min="10" max="500" value="${ED.w}"></label><label>Depth (ft)<input id="fh" type="number" min="10" max="500" value="${ED.h}"></label></div>
      <ul class="l-tips"><li>Press <b>+ Add</b>, then pick or drag a type.</li><li>Drag a round <b>+</b> to pull out a whole row.</li><li>Drag across empty floor, or Shift-click, to select several.</li><li>Arrow keys nudge. Ctrl+D copies. Delete removes.</li></ul>`;
    const set=(id,k)=>$(id).onchange=()=>{
      const b=ED.items.length?LK.box(ED.items):{x:0,y:0,w:0,h:0},min=Math.max(10,Math.ceil(k==="w"?b.x+b.w:b.y+b.h)),v=Math.min(500,Math.round(+$(id).value)||0);
      if(v<min){msg(`The floor can't be smaller than ${min} ft with what is on it.`,1);$(id).value=ED[k];return}
      change(()=>{ED[k]=v});fit();paint()};
    set("#fw","w");set("#fh","h");return;
  }
  const kinds=new Set(t.map(i=>i.kind)),allK=ks.length===t.length,kindOpts=Object.keys(LK.KINDS).filter(k=>LK.KINDS[k].kennel===LK.isKennel(t[0]));
  p.innerHTML=`<h2>${one?H(LK.KINDS[one.kind].name):t.length+" selected"}</h2>
    ${allK||!ks.length?`<label>Type<select id="pk">${kinds.size>1?'<option value="">Mixed</option>':""}${kindOpts.map(k=>`<option value="${k}" ${kinds.size===1&&kinds.has(k)?"selected":""}>${H(LK.KINDS[k].name)}</option>`).join("")}</select></label>`:""}
    ${one?`<label>${ks.length?"Kennel number":"Name"}<input id="pl" type="text" maxlength="40" autocomplete="off" value="${H(one.label)}" ${ks.length?"":'placeholder="Optional"'}></label><p class="l-err" id="perr">${H(err)}</p>
      <div class="l-two"><label>Width (ft)<input id="pw" type="number" min="1" step="0.5" value="${one.w}"></label><label>Depth (ft)<input id="ph" type="number" min="1" step="0.5" value="${one.h}"></label></div>`
    :ks.length>1?`<label>Number them from<span class="l-two"><input id="pn" type="text" maxlength="20" autocomplete="off" placeholder="1 or A1"><button type="button" id="pnb">Renumber</button></span></label>`:""}
    <div class="l-more"><b>Add more like ${one?"this":"these"}</b><div class="l-step">${stepper("more",ED.more,"How many more")}</div>
      <div class="l-two"><select id="pdir" aria-label="Direction">${[["right","Right"],["left","Left"],["down","Below"],["up","Above"]].map(d=>`<option value="${d[0]}" ${ED.dir===d[0]?"selected":""}>${d[1]}</option>`).join("")}</select><button type="button" class="pri" id="pmore">Add</button></div></div>
    <div class="l-btns">${ks.length?`<button data-act="fx">${IC.fx}Flip sideways</button><button data-act="fy">${IC.fy}Flip up/down</button>`:""}<button data-act="turn">${IC.turn}Turn</button><button data-act="dup">${IC.dup}Duplicate</button><button data-act="del" class="dl">${IC.del}Delete</button><button id="pdone">Done</button></div>`;
  if($("#pk"))$("#pk").onchange=()=>{const k=$("#pk").value;if(k)change(()=>sel().forEach(i=>{i.kind=k}))};
  if(one){
    $("#pl").onchange=()=>change(()=>{byId(one.id).label=$("#pl").value.trim()});
    $("#pl").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();$("#pl").blur()}};
    const size=(id,k,pos,max)=>$(id).onchange=()=>{const v=LK.r2(Math.min(ED[max],Math.max(1,+$(id).value||1)));change(()=>{const i=byId(one.id);i[k]=v;i[pos]=LK.r2(Math.min(i[pos],ED[max]-v))})};
    size("#pw","w","x","w");size("#ph","h","y","h");
  }
  if($("#pnb"))$("#pnb").onclick=()=>{
    const first=$("#pn").value.trim();if(!first)return msg("Type the first number.",1);
    change(()=>{const g=sel().filter(LK.isKennel).sort((a,b)=>Math.abs(a.y-b.y)<1?a.x-b.x:a.y-b.y),ids=new Set(g.map(i=>i.id)),used=LK.used(ED.items.filter(i=>!ids.has(i.id)));
      let l=first;g.forEach((i,n)=>{l=n===0&&!used.has(LK.key(first))?first:LK.nextLabel(l,used);i.label=l;used.add(LK.key(l))})})};
  $("#pmore").onclick=()=>addMore(sel(),ED.dir,ED.more);$("#pdir").onchange=()=>{ED.dir=$("#pdir").value;preview()};$("#pdone").onclick=()=>pick([]);
}
/* Dashed previews of what is about to be added. */
function ghosts(list){$("#fx").innerHTML=list.map(i=>`<div class="l-ghost" style="left:${i.x*ED.scale}px;top:${i.y*ED.scale}px;width:${i.w*ED.scale}px;height:${i.h*ED.scale}px">${H(i.label)}</div>`).join("")}
/* Shows where "Add more" will put them, before you press Add. */
function preview(){const t=sel();if(t.length)ghosts(LK.fill(t,ED.dir,ED.more,ED.items,floor(),newId))}

/* Every edit goes through change(), so undo, the saved draft and the redraw can never be forgotten. */
function change(fn){const b=snapS();fn();finish(b)}
/* Close an edit: if anything changed, record undo and save the draft. */
function finish(before){if(snapS()!==before){ED.undo.push(before);if(ED.undo.length>100)ED.undo.shift();ED.redo=[];draftSoon()}paint()}
/* Undo or redo: move one snapshot from one stack to the other. */
function step(from,to){if(!from.length)return;to.push(snapS());const o=JSON.parse(from.pop());ED.items=o.items;const re=o.w!==ED.w||o.h!==ED.h;ED.w=o.w;ED.h=o.h;ED.sel=new Set([...ED.sel].filter(byId));ED.hover=null;if(re)fit();draftSoon();paint()}
/* Select exactly these items. */
function pick(ids){ED.sel=new Set(ids);ED.hover=null;paint()}
/* Copy the given items n times in a direction. */
function addMore(src,dir,n){
  if(!src.length)return;const c=LK.fill(src,dir,n,ED.items,floor(),newId),want=n*src.length;
  if(ED.items.length+c.length>500)return msg("A layout can hold up to 500 things.",1);
  if(!c.length)return msg("No room that way. Make the floor bigger, or pick another direction.",1);
  change(()=>{ED.items.push(...c);ED.sel=new Set([...src.map(i=>i.id),...c.map(i=>i.id)]);ED.hover=null});
  if(c.length<want)msg(`Added ${c.length} of ${want}. The rest did not fit.`);
}
/* A new item of a kind, taking size and door from the last one like it. */
function make(kind){
  const k=LK.KINDS[kind],same=ED.items.filter(i=>i.kind===kind).pop(),ken=ED.items.filter(LK.isKennel).pop(),used=LK.used(ED.items);
  const w=Math.min(same?same.w:k.w,ED.w),h=Math.min(same?same.h:k.h,ED.h);
  return{id:newId(),kind,label:k.kennel?(ken?LK.nextLabel(ken.label,used):LK.nextLabel("",used)):"",x:0,y:0,w,h,side:k.kennel?(same?same.side:"bottom"):null,end:k.kennel?(same?same.end:"start"):null};
}
const viewBox=()=>{const f=$("#floor").getBoundingClientRect(),s=$("#stage").getBoundingClientRect(),z=ED.scale,x=Math.max(0,(s.left-f.left)/z),y=Math.max(0,(s.top-f.top)/z);return{x,y,w:Math.min(ED.w,(s.right-f.left)/z)-x,h:Math.min(ED.h,(s.bottom-f.top)/z)-y}};
/* Add one or many from the + Add menu, wrapping to new rows at the wall. */
function addKind(kind){
  if(ED.items.length>=500)return msg("A layout can hold up to 500 things.",1);
  const i=make(kind);Object.assign(i,LK.spot(i,ED.items,floor(),viewBox()));
  const extra=ED.qty>1?LK.fill([i],"right",ED.qty-1,[...ED.items,i],floor(),newId):[];
  /* When the row reaches the wall, carry on underneath, like typing onto the next line. */
  let left=ED.qty-1-extra.length,row=i,y=i.y+i.h,all=[i,...extra];
  while(left>0&&y+i.h<=ED.h&&ED.items.length+all.length<500){
    row={...i,id:newId(),x:0,y};const last=all.filter(LK.isKennel).pop();if(last)row.label=LK.nextLabel(last.label,LK.used([...ED.items,...all]));
    if(![...ED.items,...all].some(o=>LK.hit(row,o))){all.push(row);left--}
    if(left>0){const m=LK.fill([row],"right",left,[...ED.items,...all],floor(),newId).filter(c=>!ED.items.some(o=>LK.hit(c,o)));all.push(...m);left-=m.length}
    y+=i.h;
  }
  all=all.slice(0,500-ED.items.length);
  change(()=>{ED.items.push(...all);ED.sel=new Set(all.map(a=>a.id));ED.hover=null});
  if(all.length<ED.qty)msg(`Added ${all.length} of ${ED.qty}. The rest did not fit.`);
  const e=itemEl(i.id);if(e)e.scrollIntoView({block:"nearest",inline:"nearest"});
}
/* Turn one item. Remembers the point it turns around until the item is moved or resized, so four turns always end where they started. */
const PIVOT=new Map(),placeOf=i=>[i.x,i.y,i.w,i.h].join();
function turnItem(i){const p=PIVOT.get(i.id),mid=p&&p.at===placeOf(i)?p.mid:LK.mid(i),o=LK.turn(i,floor(),mid);PIVOT.set(i.id,{mid,at:placeOf(o)});return o}
/* Flip, turn, duplicate or delete the hovered or selected things. */
function act(a){
  const t=target();if(!t.length)return;const ids=new Set(t.map(i=>i.id)),each=fn=>change(()=>{ED.items=ED.items.map(i=>ids.has(i.id)?fn(i):i)});
  if(a==="fx"||a==="fy")each(i=>LK.flip(i,a==="fx"?"x":"y"));
  else if(a==="turn")each(turnItem);
  else if(a==="del"){change(()=>{ED.items=ED.items.filter(i=>!ids.has(i.id));ids.forEach(i=>ED.sel.delete(i));ED.hover=null});msg(`Deleted ${ids.size}. Undo brings ${ids.size===1?"it":"them"} back.`)}
  else if(a==="dup"){
    for(const d of["right","down","left","up"]){const c=LK.fill(t,d,1,ED.items,floor(),newId);if(c.length===t.length&&ED.items.length+c.length<=500){change(()=>{ED.items.push(...c);ED.sel=new Set(c.map(i=>i.id));ED.hover=null});return}}
    msg("No room next to it for a copy.",1);
  }
}

/* ---------- Mouse, touch and keyboard ---------- */
const at=e=>{const f=$("#floor").getBoundingClientRect();return{x:(e.clientX-f.left)/ED.scale,y:(e.clientY-f.top)/ED.scale}};
let dragging=false,hovT;
/* Follow one pointer until it lifts. Scrolls the floor when you drag near its edge. Escape or a lost touch cancels. */
function track(e,move,up){
  const id=e.pointerId;dragging=true;clearTimeout(hovT);
  const mv=v=>{if(v.pointerId!==id)return;const st=$("#stage"),r=st.getBoundingClientRect(),m=30;
    if(v.clientX>r.left&&v.clientX<r.right&&v.clientY>r.top&&v.clientY<r.bottom){st.scrollLeft+=v.clientX>r.right-m?12:v.clientX<r.left+m?-12:0;st.scrollTop+=v.clientY>r.bottom-m?12:v.clientY<r.top+m?-12:0}
    move(v)};
  const end=(v,ok)=>{removeEventListener("pointermove",mv);removeEventListener("pointerup",u);removeEventListener("pointercancel",c);removeEventListener("keydown",k,true);dragging=false;up(v,ok)};
  const u=v=>{if(v.pointerId===id)end(v,true)},c=v=>{if(v.pointerId===id)end(v,false)},k=v=>{if(v.key==="Escape"){v.preventDefault();v.stopPropagation();end(v,false)}};
  addEventListener("pointermove",mv);addEventListener("pointerup",u);addEventListener("pointercancel",c);addEventListener("keydown",k,true);
}
/* Put items back as they were before a cancelled drag. */
function restore(before){const o=JSON.parse(before);ED.items=o.items;paint()}
/* Drag the selection, with snapping and guide lines. */
function moveSel(e,before,only){
  const p0=at(e),t=sel(),org=t.map(i=>({id:i.id,x:i.x,y:i.y})),b=LK.box(t),others=ED.items.filter(i=>!ED.sel.has(i.id));let on=false;
  const px=e.clientX,py=e.clientY,fresh=!!before;before=before||snapS();
  track(e,v=>{
    if(!on&&!fresh&&Math.hypot(v.clientX-px,v.clientY-py)<4)return;
    if(!on){on=true;$("#ov").innerHTML=""}
    const p=at(v),n=LK.snapMove({...b,x:b.x+p.x-p0.x,y:b.y+p.y-p0.y},others,floor(),6/ED.scale,ED.snap&&!v.altKey),dx=n.x-b.x,dy=n.y-b.y,s=ED.scale;
    org.forEach(o=>{const i=byId(o.id);i.x=LK.r2(o.x+dx);i.y=LK.r2(o.y+dy);const el=itemEl(o.id);if(el){el.style.left=i.x*s+"px";el.style.top=i.y*s+"px";DOM.get(o.id).p.css=""}});
    $("#fx").innerHTML=(n.gx!==null?`<i class="l-guide" style="left:${n.gx*s}px;top:0;width:1px;height:100%"></i>`:"")+(n.gy!==null?`<i class="l-guide" style="top:${n.gy*s}px;left:0;height:1px;width:100%"></i>`:"");
  },(v,ok)=>{
    if(fresh&&(!ok||!inStage(v)))return restore(before);
    if(!on&&!fresh)return only&&ED.sel.size>1?pick([only]):paint();   /* a plain click inside a group picks just that one */
    ok?finish(before):restore(before)});
}
const inStage=v=>{const r=$("#stage").getBoundingClientRect();return v.clientX>r.left&&v.clientX<r.right&&v.clientY>r.top&&v.clientY<r.bottom};
/* Drag an edge (n, s, e, w: yards and hallways) or a corner (nw, se ...) of one item to resize it. The opposite side stays put. */
function resize(e,c){
  const t=target()[0];if(!t)return;if(!ED.sel.has(t.id))pick([t.id]);
  const i=byId(t.id),o={...i},p0=at(e),before=snapS(),s=ED.scale,R=o.x+o.w,B=o.y+o.h,others=ED.items.filter(k=>k.id!==i.id);
  const xs=others.flatMap(k=>[k.x,k.x+k.w]),ys=others.flatMap(k=>[k.y,k.y+k.h]);
  track(e,v=>{
    const p=at(v),dx=p.x-p0.x,dy=p.y-p0.y,snap=(n,lines)=>LK.snapEdge(n,lines,6/s,ED.snap&&!v.altKey),guide=[];
    const lim=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
    if(c.includes("w")){const g=snap(o.x+dx,xs);i.x=LK.r2(lim(g.v,0,R-1));i.w=LK.r2(R-i.x);if(g.line===i.x)guide.push(["x",i.x])}
    if(c.includes("e")){const g=snap(R+dx,xs),r=lim(g.v,o.x+1,ED.w);i.w=LK.r2(r-o.x);if(g.line===r)guide.push(["x",r])}
    if(c.includes("n")){const g=snap(o.y+dy,ys);i.y=LK.r2(lim(g.v,0,B-1));i.h=LK.r2(B-i.y);if(g.line===i.y)guide.push(["y",i.y])}
    if(c.includes("s")){const g=snap(B+dy,ys),b=lim(g.v,o.y+1,ED.h);i.h=LK.r2(b-o.y);if(g.line===b)guide.push(["y",b])}
    put($("#lay"),i,s,"sel");$("#ov").innerHTML="";
    $("#fx").innerHTML=`<div class="l-size" style="left:${(i.x+i.w/2)*s}px;top:${(i.y+i.h)*s}px">${i.w} × ${i.h} ft</div>`+
      guide.map(([a,n])=>`<i class="l-guide" style="${a==="x"?`left:${n*s}px;top:0;width:1px;height:100%`:`top:${n*s}px;left:0;height:1px;width:100%`}"></i>`).join("");
  },(v,ok)=>ok?finish(before):restore(before));
}
/* The round +. Click = one more. Drag = as many as fit up to the pointer, shown as ghosts with a count. Works on a whole selected row. */
function pull(e,dir){
  const src=target(),b=LK.box(src),horiz=dir==="left"||dir==="right",px=e.clientX,py=e.clientY;let n=1,moved=false;
  track(e,v=>{
    if(!moved&&Math.hypot(v.clientX-px,v.clientY-py)<5)return;moved=true;
    const p=at(v),d=dir==="right"?p.x-b.x-b.w:dir==="left"?b.x-p.x:dir==="down"?p.y-b.y-b.h:b.y-p.y;
    $("#ov").style.visibility="hidden";
    n=Math.max(0,Math.min(100,Math.ceil(d/(horiz?b.w:b.h)-.3)));
    const g=LK.fill(src,dir,n,ED.items,floor(),newId);ghosts(g);
    const q=at(v);$("#fx").insertAdjacentHTML("beforeend",`<div class="l-size" style="left:${q.x*ED.scale}px;top:${q.y*ED.scale+10}px">+${g.length}</div>`);
  },(v,ok)=>{$("#fx").innerHTML="";$("#ov").style.visibility="";if(ok&&n)addMore(src,dir,n)});
}
/* Drag a box over empty floor to select what is inside. */
function marquee(e){
  const p0=at(e),keep=e.shiftKey?[...ED.sel]:[];let r=null;
  track(e,v=>{const p=at(v),s=ED.scale;r={x:Math.min(p.x,p0.x),y:Math.min(p.y,p0.y),w:Math.abs(p.x-p0.x),h:Math.abs(p.y-p0.y)};
    $("#fx").innerHTML=`<div class="l-marq" style="left:${r.x*s}px;top:${r.y*s}px;width:${r.w*s}px;height:${r.h*s}px"></div>`},
  (v,ok)=>{const big=r&&(r.w*ED.scale>4||r.h*ED.scale>4);if(!ok)return paint();
    /* Areas are only picked up when fully inside the box, so sweeping kennels does not grab the yard under them. */
    pick(big?[...keep,...ED.items.filter(i=>LK.hit(i,r)&&(LK.isKennel(i)||i.x>=r.x&&i.y>=r.y&&i.x+i.w<=r.x+r.w&&i.y+i.h<=r.y+r.h)).map(i=>i.id)]:keep)});
}
/* Change the zoom, keeping the point under the cursor still. */
function zoom(z,cx,cy){
  const st=$("#stage"),r=st.getBoundingClientRect();cx=cx??r.left+r.width/2;cy=cy??r.top+r.height/2;
  const p=at({clientX:cx,clientY:cy});ED.scale=Math.max(2,Math.min(60,z));paint();
  const f=$("#floor").getBoundingClientRect();st.scrollLeft+=f.left+p.x*ED.scale-cx;st.scrollTop+=f.top+p.y*ED.scale-cy;overlay();
}
/* Open or close the + Add menu. */
function menu(open){ED.menu=open;$("#menu").hidden=!open;$("#menu").style.opacity="";$("#addb").setAttribute("aria-expanded",open?"true":"false")}
/* Attach the editor's button, mouse and touch handlers (once per editor screen). */
function wireEdit(){
  const st=$("#stage"),app=$("#app");
  $("#addb").onclick=()=>menu(!ED.menu);
  $("#undo").onclick=()=>step(ED.undo,ED.redo);$("#redo").onclick=()=>step(ED.redo,ED.undo);
  const sn=()=>{$("#snap").setAttribute("aria-pressed",ED.snap);$("#snap").textContent="Snap: "+(ED.snap?"on":"off")};sn();$("#snap").onclick=()=>{ED.snap=!ED.snap;sn()};
  $("#zi").onclick=()=>zoom(ED.scale*1.25);$("#zo").onclick=()=>zoom(ED.scale/1.25);$("#zf").onclick=()=>{fit();paint()};
  st.addEventListener("wheel",e=>{if(!e.ctrlKey&&!e.metaKey)return;e.preventDefault();zoom(ED.scale*Math.exp(-e.deltaY*.005),e.clientX,e.clientY)},{passive:false});
  $("#ecan").onclick=async()=>{if(dirty()&&!await ask("Discard your changes?","The saved layout stays as it was. Your draft is deleted.",{ok:"Discard changes"}))return;draftClear();mode="view";draw()};
  $("#esave").onclick=save;
  $("#edraft").onclick=async()=>{if(document.activeElement)document.activeElement.blur();if(!dirty()){mode="view";return draw()}
    $("#edraft").disabled=true;if(await draftPush()){mode="view";draw();msg("Draft saved. Come back to it any time.")}else if($("#edraft"))$("#edraft").disabled=false};
  /* Steppers, quick actions and the add menu share one click handler. */
  app.onclick=e=>{
    if(mode!=="edit")return;
    const s=e.target.closest("[data-st]"),a=e.target.closest("[data-act]"),k=e.target.closest("[data-add]");
    if(s){const i=$("#"+s.dataset.st),v=Math.max(1,Math.min(50,(+i.value||1)+ +s.dataset.d));i.value=v;s.dataset.st==="qty"?ED.qty=v:(ED.more=v,preview())}
    else if(a)act(a.dataset.act);
    else if(k){if(k.dataset.skip){delete k.dataset.skip;return}addKind(k.dataset.add);menu(false)}
  };
  app.oninput=e=>{const v=Math.max(1,Math.min(50,Math.round(+e.target.value)||1));if(e.target.id==="qty")ED.qty=v;if(e.target.id==="more"){ED.more=v;preview()}};
  /* Drag a type from the menu straight onto the floor. */
  $("#menu").addEventListener("pointerdown",e=>{
    const b=e.target.closest("[data-add]");if(!b||e.button)return;const px=e.clientX,py=e.clientY;let on=false;
    const off=()=>{removeEventListener("pointermove",mv);removeEventListener("pointerup",off);removeEventListener("pointercancel",off);if(on){menu(false);setTimeout(()=>delete b.dataset.skip,0)}};
    const mv=v=>{if(v.pointerId!==e.pointerId)return;
      if(!on&&Math.hypot(v.clientX-px,v.clientY-py)<8)return;
      if(!on){on=true;b.dataset.skip="1";$("#menu").style.opacity="0";$("#menu").style.pointerEvents="none"}
      if(!inStage(v)||ED.items.length>=500)return;
      const before=snapS(),i=make(b.dataset.add),p=at(v);i.x=p.x-i.w/2;i.y=p.y-i.h/2;ED.items.push(i);ED.sel=new Set([i.id]);ED.hover=null;paint();
      off();$("#menu").style.pointerEvents="";moveSel(v,before)};
    addEventListener("pointermove",mv);addEventListener("pointerup",off);addEventListener("pointercancel",off);
  });
  let touch=false;
  st.addEventListener("pointerdown",e=>{
    touch=e.pointerType==="touch";if(e.button)return;if(ED.menu)menu(false);
    const f=e.target.closest("[data-fill]"),r=e.target.closest("[data-rs]"),i=e.target.closest(".l-it");
    if(f){e.preventDefault();return pull(e,f.dataset.fill)}if(r){e.preventDefault();return resize(e,r.dataset.rs)}
    if(e.target.closest(".l-tb"))return;
    if(i){
      const id=i.dataset.id;
      if(touch){if(ED.sel.has(id))moveSel(e);return}   /* on a phone: tap picks, then drag moves, so scrolling never shifts a kennel */
      if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();
      if(e.shiftKey||e.ctrlKey||e.metaKey){const n=new Set(ED.sel);n.has(id)?n.delete(id):n.add(id);e.preventDefault();return pick([...n])}
      if(!ED.sel.has(id))pick([id]);e.preventDefault();return moveSel(e,null,id);
    }
    if(!touch&&e.target.closest(".l-pad")){if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();e.preventDefault();marquee(e)}
  });
  st.addEventListener("click",e=>{
    if(!touch||e.target.closest("[data-fill],[data-rs],.l-tb"))return;const i=e.target.closest(".l-it");
    if(i){if(!ED.sel.has(i.dataset.id)){pick([i.dataset.id]);i.scrollIntoView({block:"nearest",inline:"nearest"})}}else if(ED.sel.size)pick([])});
  /* Hover shows the handles after a short pause, so sweeping the mouse across a row does not flash them. */
  st.addEventListener("pointerover",e=>{
    if(e.pointerType==="touch"||dragging)return;const i=e.target.closest(".l-it"),keep=e.target.closest(".l-tb,.l-plus,.l-rs,.l-ed");clearTimeout(hovT);
    if(keep)return;const id=i?i.dataset.id:null;if(id===ED.hover)return;
    hovT=setTimeout(()=>{if(dragging||mode!=="edit")return;ED.hover=id&&byId(id)?id:null;overlay()},id?300:500)});
  st.addEventListener("pointerleave",()=>{clearTimeout(hovT);hovT=setTimeout(()=>{if(!dragging&&mode==="edit"){ED.hover=null;overlay()}},500)});
}
document.addEventListener("keydown",e=>{
  if(mode!=="edit"||dragging||document.querySelector(".ov"))return;
  const t=e.target,typing=/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName),c=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
  if(k==="escape"){if(ED.menu){menu(false);$("#addb").focus()}else if(!typing&&ED.sel.size)pick([]);return}
  if(typing)return;
  const it=t.closest&&t.closest(".l-it");
  if(it&&(k==="enter"||k===" ")){e.preventDefault();const n=new Set(e.shiftKey?ED.sel:[]);n.has(it.dataset.id)?n.delete(it.dataset.id):n.add(it.dataset.id);return pick([...n])}
  const go=f=>{e.preventDefault();f()};
  if(c&&k==="z")return go(()=>e.shiftKey?step(ED.redo,ED.undo):step(ED.undo,ED.redo));
  if(c&&k==="y")return go(()=>step(ED.redo,ED.undo));
  if(c&&k==="a")return go(()=>pick(ED.items.map(i=>i.id)));
  if(!ED.sel.size)return;ED.hover=null;
  if(c&&k==="d")return go(()=>act("dup"));
  if(c)return;
  if(k==="delete"||k==="backspace")return go(()=>act("del"));
  if(k==="r")return go(()=>act("turn"));
  const d={arrowleft:[-1,0],arrowright:[1,0],arrowup:[0,-1],arrowdown:[0,1]}[k];
  if(d)go(()=>{const n=e.shiftKey?5:ED.snap?1:.25,b=LK.box(sel()),dx=Math.min(ED.w-b.x-b.w,Math.max(-b.x,d[0]*n)),dy=Math.min(ED.h-b.y-b.h,Math.max(-b.y,d[1]*n));change(()=>sel().forEach(i=>{i.x=LK.r2(i.x+dx);i.y=LK.r2(i.y+dy)}))});
});
document.addEventListener("pointerdown",e=>{if(mode==="edit"&&ED.menu&&!e.target.closest("#menu,#addb"))menu(false)});
/* A phone's address bar sliding away changes only the height; redrawing then would close an open dog card. */
let rsT,rsW=innerWidth;addEventListener("resize",()=>{clearTimeout(rsT);rsT=setTimeout(()=>{if(!SITE||!LIVE||dragging)return;if(mode==="edit")return overlay();if(innerWidth!==rsW&&!window.redraw)draw();rsW=innerWidth},200)});

/* ---------- Save ---------- */
const saveError=e=>/kennel_number_once/.test(e.message)?"Two kennels have the same number.":nice(e);
/* Check numbers, then save (admin) or send for approval (everyone else). */
async function save(){
  if(document.activeElement&&document.activeElement.blur)document.activeElement.blur();   /* takes in a number still being typed */
  if(ED.busy||!dirty())return;
  const bad=LK.badLabels(ED.items);
  if(bad.length){pick([bad[0].id]);const el=itemEl(bad[0].id);if(el)el.scrollIntoView({block:"center",inline:"center"});return msg(LK.key(bad[0].label)?`More than one kennel is numbered ${bad[0].label}.`:"One kennel has no number.",1)}
  ED.busy=true;$("#esave").disabled=true;
  const send=()=>sb.rpc("save_layout",{p_site_id:SITE.site_id,p_floor_w:ED.w,p_floor_h:ED.h,p_items:ED.items.map(LK.toDb),p_base_version:ED.base});
  let r=await send();
  if(r.error&&/Someone else changed/.test(r.error.message)){
    const d=await sb.from("facility_layouts").select("version").eq("site_id",SITE.site_id).maybeSingle();
    if(await ask("Someone else changed this layout","It was saved by another person while you were editing. Replace their version with yours?",{ok:"Replace with mine"})){ED.base=d.data?d.data.version:0;r=await send()}
    else{ED.busy=false;$("#esave").disabled=false;return msg("Not saved. Your draft is kept.",1)}
  }
  ED.busy=false;if(r.error){$("#esave").disabled=false;return msg(saveError(r.error),1)}
  draftClear();const sent=r.data.result==="sent";
  if(!sent)Object.assign(LIVE,{v:r.data.version,w:ED.w,h:ED.h,items:copy(ED.items),back:null});
  msg(sent?"Sent. An admin needs to approve it before it goes live.":"Layout saved.");
  if(sent&&!await loadLayout())return;
  mode="view";draw();loadCounts();
}
if(!document.body.dataset.page)start("index",async()=>{await loadCounts();route()});   /* stats.html starts itself */
