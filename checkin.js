/*
 * FILE: checkin.js = putting a dog in a kennel (check-in form on an empty kennel) and taking it out (pickup from its card).
 * WHY: Dean asked to create the dog on the kennel itself, and to stamp the pickup time from the card.
 * READS: feeding, find_dogs (dogs already on file). WRITES: the functions check_in_together (011), check_out, set_check, leave_today and set_vip (008-013) and new photos in the
 * private bucket dog-photos (009). No direct table writes.
 * LOADED BY: index.html and facility.html, before facilities.js, which calls openCheckIn and pickUp.
 * SOURCE: Dean's request, Dec 27 2026. Decisions K15 and K16.
 */
/* Admins anywhere, staff at their own facilities (they only see those). The database checks this again. */
const canHandle=()=>role==="admin"||role==="site_staff";
/* A clear message when the database part has not been added yet, instead of the server's wording. */
const dogError=e=>e.code==="PGRST202"||/Could not find the function/i.test(e.message)?"Check-in and pickup are not switched on yet: a database update is still waiting.":nice(e);
const two=n=>String(n).padStart(2,"0");
/* Today at the business (America/Chicago), as YYYY-MM-DD. The database uses the same day. */
const todayStr=()=>new Date().toLocaleDateString("en-CA",{timeZone:"America/Chicago"});
/* Leaving: the check-out date is today or has passed and the dog is still here. */
const leaving=d=>!!d.check_out_date&&d.check_out_date<=todayStr();
/* A time in the shape a date-and-time box wants. */
const localStamp=n=>`${n.getFullYear()}-${two(n.getMonth()+1)}-${two(n.getDate())}T${two(n.getHours())}:${two(n.getMinutes())}`;
const localNow=()=>localStamp(new Date());
let FEEDING=null;

/* ---------- Photos ----------
 * Test dogs use files in the site's images folder. Uploaded photos are in the private bucket dog-photos and need a short-lived link. */
const local=p=>/^images\/[\w\/-]+\.(jpg|png|webp)$/.test(p||"");
/* Add photo_url to each row that has a photo. Links last 8 hours, longer than the idle sign-out. */
async function signPhotos(rows){
  const need=rows.filter(r=>r.photo_path&&!local(r.photo_path));
  rows.forEach(r=>{if(local(r.photo_path))r.photo_url=r.photo_path});
  if(!need.length)return rows;
  const s=await sb.storage.from("dog-photos").createSignedUrls(need.map(r=>r.photo_path),28800);
  if(!s.error)need.forEach((r,n)=>{r.photo_url=(s.data[n]||{}).signedUrl||""});
  return rows;
}
/* Make any picture a small upright JPEG (900 px on the long side). This also drops the phone's location data. */
async function shrink(file){
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();img.src=url;await img.decode();
    const k=Math.min(1,900/Math.max(img.naturalWidth,img.naturalHeight)),c=document.createElement("canvas");
    c.width=Math.max(1,Math.round(img.naturalWidth*k));c.height=Math.max(1,Math.round(img.naturalHeight*k));
    const g=c.getContext("2d");g.fillStyle="white";g.fillRect(0,0,c.width,c.height);g.drawImage(img,0,0,c.width,c.height);
    return await new Promise((ok,no)=>c.toBlob(b=>b?ok(b):no(new Error("no image")),"image/jpeg",.85));
  }finally{URL.revokeObjectURL(url)}
}
/* What was typed in a form that was closed without checking in, so a stray click outside loses nothing. Cancel clears it. */
const KEPT={};

/* Pickup: confirm, stamp the time, show it on the card for a moment, then empty the kennel. Dogs that share the kennel and are due
 * with this one go home with it. */
async function pickUp(d,cell){
  const group=inKennel(d.kennel_id).filter(x=>x.stay_id===d.stay_id||(leaving(d)?leaving(x):x.check_out_date===d.check_out_date)),names=andList(group.map(x=>x.first_name));
  if(!await ask(`Ha${group.length>1?"ve":"s"} ${names} been picked up?`,"This records the time now and empties the kennel.",{ok:"Yes, picked up",safe:true}))return;
  const site=SITE&&SITE.site_id;let at=null;
  for(const x of group){const r=await sb.rpc("check_out",{p_stay_id:x.stay_id});if(r.error){msg(dogError(r.error),1);break}at=r.data}
  if(at){if(cell&&cell.isConnected)cell.textContent=when(at);msg(`${names} picked up, ${when(at)}.`);await new Promise(z=>setTimeout(z,1200))}
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();loadCounts();if(await loadLayout()&&mode==="view")draw()}
}

/* The VIP switch on the card. The flag belongs to the dog, so it is still on at the next visit. */
async function setVip(d,box){
  const site=SITE&&SITE.site_id,on=box.checked,id=d.kennel_id,stay=d.stay_id;box.disabled=true;
  const r=await sb.rpc("set_vip",{p_stay_id:stay,p_vip:on});
  if(r.error){box.checked=!on;box.disabled=false;return msg(dogError(r.error),1)}
  msg(`${d.first_name} is ${on?"now":"no longer"} VIP.`);
  if(SITE&&SITE.site_id===site&&mode==="view"&&await loadLayout()&&mode==="view"){draw();if(!window.redraw){cardShow(id);pinned=true;cardTab("info",stay)}}
}

/* Make today the check-out day (owner came early, or no date was given), which brings up the checklist.
 * Dogs sharing a kennel keep the same dates, so the others move to today with this one. */
const andList=a=>a.length<2?a.join(""):a.slice(0,-1).join(", ")+" and "+a[a.length-1];
async function leaveToday(d){
  const move=[d].concat(inKennel(d.kennel_id).filter(x=>x.stay_id!==d.stay_id&&!leaving(x))),names=andList(move.map(x=>x.first_name));
  if(!await ask(move.length>1?`Are you sure ${names} are leaving today?`:`Is ${d.first_name} leaving today?`,
    move.length>1?"They share a kennel, so this changes all their check-out dates to today and opens their exit checklists.":"This changes the check-out date to today and opens the exit checklist.",{ok:"Yes, today",safe:true}))return;
  const site=SITE&&SITE.site_id;
  for(const x of move){const r=await sb.rpc("leave_today",{p_stay_id:x.stay_id});if(r.error){msg(dogError(r.error),1);break}}
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();if(await loadLayout()&&mode==="view"){draw();cardShow(d.kennel_id);pinned=true;cardTab("check","all")}}
}

/* Tick one step for every dog leaving from the kennel. The database removes each dog when its last step is ticked. */
async function tick(dogs,box){
  const site=SITE&&SITE.site_id,item=+box.value,on=box.checked;box.disabled=true;
  for(const d of dogs){
    if(d.gone)continue;
    const r=await sb.rpc("set_check",{p_stay_id:d.stay_id,p_item_id:item,p_done:on});
    if(r.error){box.checked=!on;box.disabled=false;return msg(dogError(r.error),1)}
    d.checked=(d.checked||[]).filter(x=>x!==item).concat(on?[item]:[]);d.gone=r.data===true;
  }
  if(box.isConnected){box.disabled=false;cardCount(dogs)}
  if(!dogs.every(d=>d.gone)||dogs.said)return;
  dogs.said=true;
  msg(`Checklist done. ${andList(dogs.map(d=>d.first_name))} ${dogs.length>1?"are":"is"} checked out.`);
  await new Promise(z=>setTimeout(z,900));
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();loadCounts();if(await loadLayout()&&mode==="view")draw()}
}

/* One dog's part of the form: photo on the left, boxes on the right. The first one carries the ids the rest of the page uses.
 * site = facility, H2 = hooks into the whole form: {all(), add(dog,from), drop(block), err(text)}. */
const MAX_DOGS=4,NO_DOGS="Dogs cannot be placed in a utility kennel.";
function dogBlock(site,H2,n){
  const el=document.createElement("div");el.className="dl-in ci-dog";const id=x=>n?"":`id="${x}"`;
  el.innerHTML=`<div class="dl-ph"><button type="button" ${id("ci-pic")} class="ci-pic" aria-label="Add a photo"></button><input ${id("ci-file")} class="ci-file" type="file" accept="image/*" hidden>
      <small ${id("ci-no")} class="ci-no">New dog</small><p class="ci-hint">Click to choose, drag a picture here, or paste it</p><button type="button" ${id("ci-paste")} class="ci-paste">Paste photo</button></div>
    <div class="ci-body">
    ${n?`<div class="ci-sib"><b>Sibling</b><span><button type="button" class="ci-rm">Remove</button><button type="button" class="ci-unlink" hidden>Remove permanently</button></span></div>`:""}
    <label class="ci-name">Pet name<input ${id("ci-name")} class="ci-n" type="text" maxlength="60" autocomplete="off" autocapitalize="words"></label>
    <div ${id("ci-found")} class="ci-found" aria-live="polite"></div>
    <div class="ci-two"><label>Last name<input ${id("ci-last")} class="ci-l" type="text" maxlength="60" autocomplete="off" autocapitalize="words"></label>
      <label><span>Born <b ${id("ci-age")} class="ci-age"></b></span><input ${id("ci-born")} class="ci-b" type="date" max="${localNow().slice(0,10)}"></label></div>
    <div class="ci-two ci-feedrow"><label>Feeding<select ${id("ci-feed")} class="ci-f"><option value="">Not entered</option>${FEEDING.map(f=>`<option value="${f.feeding_id}">${H(f.code+" - "+f.description)}</option>`).join("")}</select></label>
      <label class="ci-med"><input ${id("ci-med")} class="ci-m" type="checkbox">Needs medicine</label></div>
    <label class="ci-vip sw"><input ${id("ci-vip")} class="ci-v" type="checkbox" role="switch"><i aria-hidden="true"></i>VIP</label></div>`;
  const q=s=>el.querySelector(s);
  const b={el,dogId:null,filed:null,photo:null,uploaded:"",from:null,preview:"",typed:0,timer:0,found:[],linked:false};
  /* A sibling that came from the file can be left out this time (Not this time) or unlinked for good. */
  b.link=on=>{b.linked=on;if(!q(".ci-rm"))return;q(".ci-unlink").hidden=!on;q(".ci-rm").textContent=on?"Not this time":"Remove"};
  const showAge=()=>{const v=q(".ci-b").value;q(".ci-age").textContent=v?`(${age(v)})`:""};
  /* The photo box: choose a file, drop one, or paste. */
  b.face=()=>{
    if(b.preview){URL.revokeObjectURL(b.preview);b.preview=""}
    const src=b.photo?(b.preview=URL.createObjectURL(b.photo)):b.filed&&b.filed.photo_url||"";
    q(".ci-pic").innerHTML=src?`<img src="${H(src)}" alt="Photo of the dog">`:"<span><b>+</b>Add photo</span>";
    q(".ci-pic").setAttribute("aria-label",src?"Change the photo":"Add a photo");
    q(".ci-no").textContent=b.dogId?"No. "+String(b.dogId).padStart(5,"0"):"New dog"};
  b.take=async file=>{
    if(!file)return;if(!/^image\//.test(file.type))return H2.err("That file is not a picture.");
    try{const small=await shrink(file);b.photo=small;b.uploaded="";H2.err("");b.face()}catch(e){H2.err("That picture could not be read. Try a JPG or PNG.")}};
  q(".ci-pic").onclick=()=>q(".ci-file").click();
  q(".ci-file").onchange=()=>{b.take(q(".ci-file").files[0]);q(".ci-file").value=""};
  /* Phones have no Ctrl+V: this button reads the clipboard after the phone asks permission. */
  if(!(navigator.clipboard&&navigator.clipboard.read))q(".ci-paste").hidden=true;
  q(".ci-paste").onclick=async()=>{
    try{for(const it of await navigator.clipboard.read()){const t=it.types.find(x=>/^image\//.test(x));if(t)return b.take(await it.getType(t))}
      H2.err("No picture has been copied.")}catch(e){H2.err("The browser did not allow pasting. Choose the photo instead.")}};
  q(".ci-b").oninput=showAge;
  /* Forget the dog picked from the file, and the siblings that came with it. */
  const forget=()=>{b.dogId=null;b.filed=null;b.link(false);H2.all().filter(x=>x.from===b).forEach(H2.drop);b.face();for(const s of[".ci-l",".ci-b",".ci-f"])q(s).value="";q(".ci-m").checked=false;q(".ci-v").checked=false;showAge()};
  /* A returning dog: take its details from the file (everything stays editable), then bring its siblings. */
  b.use=async(x,sib)=>{
    H2.all().filter(y=>y.from===b).forEach(H2.drop);
    b.dogId=x.dog_id;b.filed=x;b.photo=null;b.uploaded="";b.face();q(".ci-n").value=x.first_name;q(".ci-l").value=x.last_name||"";q(".ci-b").value=x.date_of_birth||"";
    q(".ci-f").value=x.feeding_id||"";q(".ci-m").checked=!!x.needs_medicine;q(".ci-v").checked=!!x.vip;showAge();H2.label();
    q(".ci-found").innerHTML=`<p>${sib?"Sibling, added from the file.":"Returning dog: details filled from the file."}</p>${sib?"":`<button type="button" class="ci-new" ${id("ci-new")}>Not this dog</button>`}`;
    if(!sib)q(".ci-new").onclick=()=>{forget();q(".ci-found").innerHTML="";q(".ci-l").focus()};
    if(sib)return b.link(true);
    b.link(false);
    const r=await sb.rpc("find_siblings",{p_site_id:site,p_dog_id:x.dog_id});
    if(!el.isConnected||b.dogId!==x.dog_id||r.error)return;
    const rows=await signPhotos(r.data||[]);if(!el.isConnected||b.dogId!==x.dog_id)return;
    rows.forEach(y=>{
      if(H2.all().some(z=>z.dogId===y.dog_id)||H2.here.includes(y.dog_id))return;
      if(y.in_kennel)return q(".ci-found").insertAdjacentHTML("beforeend",`<p>Sibling ${H(y.first_name)} is already checked in.</p>`);
      H2.add(y,b)});
  };
  const list=()=>{q(".ci-found").innerHTML=b.found.map((x,k)=>{const used=H2.all().some(z=>z!==b&&z.dogId===x.dog_id);return `<button type="button" data-n="${k}" ${x.in_kennel||used?"disabled":""}><b>${H([x.first_name,x.last_name].filter(Boolean).join(" "))}</b><span>${x.in_kennel?"Checked in now":used?"Already on this form":[x.date_of_birth?"Born "+day(x.date_of_birth):"",x.last_visit?"Last visit "+day(x.last_visit):""].filter(Boolean).join(" · ")||"On file"}</span></button>`}).join("");
    q(".ci-found").querySelectorAll("[data-n]").forEach(k=>k.onclick=()=>b.use(b.found[+k.dataset.n]))};
  q(".ci-n").oninput=()=>{
    H2.err("");H2.label();
    const name=q(".ci-n").value.trim(),seq=++b.typed;clearTimeout(b.timer);
    if(b.dogId)forget();   /* a different name is a different dog */
    if(name.length<2){b.found=[];return list()}
    b.timer=setTimeout(async()=>{const r=await sb.rpc("find_dogs",{p_site_id:site,p_name:name});if(seq!==b.typed||!el.isConnected||b.dogId)return;
      if(r.error)return H2.err(dogError(r.error));b.found=await signPhotos(r.data||[]);if(seq===b.typed&&el.isConnected&&!b.dogId)list()},250)};
  b.name=()=>q(".ci-n").value.trim();
  b.focus=()=>q(".ci-n").focus();
  b.filled=()=>!!(b.photo||q(".ci-v").checked||[".ci-n",".ci-l",".ci-b",".ci-f"].some(s=>q(s).value));
  b.save=()=>({v:[".ci-n",".ci-l",".ci-b",".ci-f"].map(s=>q(s).value),med:q(".ci-m").checked,vip:q(".ci-v").checked,dogId:b.dogId,filed:b.filed,photo:b.photo,linked:b.linked});
  b.load=k=>{[".ci-n",".ci-l",".ci-b",".ci-f"].forEach((s,i)=>q(s).value=k.v[i]);q(".ci-m").checked=k.med;q(".ci-v").checked=k.vip;b.dogId=k.dogId;b.filed=k.filed;b.photo=k.photo;showAge();b.link(k.linked);b.face();H2.label()};
  b.data=()=>({dog_id:b.dogId,first_name:b.name(),last_name:q(".ci-l").value.trim(),date_of_birth:q(".ci-b").value||null,feeding_id:q(".ci-f").value||null,needs_medicine:q(".ci-m").checked,vip:q(".ci-v").checked,photo_path:b.uploaded||null});
  b.face();return b;
}

/* The check-in form for a kennel. With join, the kennel already has a dog and this adds a sibling to it. */
async function openCheckIn(kennelId,join){
  if(document.querySelector(".ov"))return;
  const i=LIVE.items.find(x=>x.id===kennelId),site=SITE.site_id;if(!i)return;if(!LK.takesDogs(i))return msg(NO_DOGS,1);cardHide();
  if(!FEEDING){const f=await sb.from("feeding").select("*");if(f.error)return msg(nice(f.error),1);FEEDING=(f.data||[]).sort((a,b)=>a.feeding_id-b.feeding_id)}
  if(document.querySelector(".ov")||!SITE||SITE.site_id!==site)return;
  const there=join?inKennel(kennelId):[],room=MAX_DOGS-there.length,key=kennelId+(join?"+":"");
  const d=document.createElement("div");d.className="ov";
  /* Laid out like the dog card (a driver's license): photo on the left, the boxes to fill in on the right. */
  d.innerHTML=`<div class="mod ci dl" role="dialog" aria-modal="true" aria-labelledby="ci-h" data-enter="#ci-save"><div class="dl-top"><span>The Dog Stop</span><b id="ci-h">${join?"Add sibling to":"Check in to"} ${H(title(i))}</b></div>
    <div class="dl-tabs" role="tablist"><span id="ci-tabs"></span><button type="button" id="ci-add">+ Add sibling</button></div>
    <div id="ci-dogs"></div>
    <div class="ci-stay ci-body">
    <label>Check-in<input id="ci-in" type="datetime-local" value="${localNow()}"></label>
    <div class="ci-two"><label>Check-out date<input id="ci-out" type="date" min="${localNow().slice(0,10)}"></label><label>Check-out time<input id="ci-outt" type="time"></label></div>
    <label>Brought<textarea id="ci-items" rows="2" maxlength="1000" spellcheck="true" lang="en" autocapitalize="sentences" placeholder="Bed, blue leash, own food"></textarea></label>
    <p class="l-err" id="ci-err" role="alert"></p>
    <div class="mb"><button type="button" id="ci-cancel">Cancel</button><button type="button" class="pri" id="ci-save">Check in</button></div></div></div>`;
  document.body.appendChild(d);
  const q=s=>d.querySelector(s);let blocks=[],busy=false,done=false,made=0,active=null;
  /* One tab per dog, named after it. Only the chosen dog's boxes are on screen; the stay boxes below are shared. */
  const tabs=()=>{if(!blocks.includes(active))active=blocks[0];
    q("#ci-tabs").innerHTML=blocks.map((b,n)=>`<button type="button" role="tab" data-t="${n}" aria-selected="${b===active}">${H(b.name()||(n||join?"Sibling":"New dog"))}</button>`).join("");
    q("#ci-tabs").querySelectorAll("button").forEach(x=>x.onclick=()=>show(blocks[+x.dataset.t]));
    blocks.forEach(b=>b.el.hidden=b!==active)};
  const show=b=>{active=b;tabs()};
  const err=t=>{q("#ci-err").textContent=t;if(t)q("#ci-err").scrollIntoView({block:"nearest"})};
  const room2=()=>{q("#ci-add").hidden=blocks.length>=room;q("#ci-save").textContent=blocks.length>1?`Check in ${blocks.length} dogs`:"Check in"};
  const hooks={here:there.map(x=>x.dog_id),err,all:()=>blocks,label:tabs,
    drop:b=>{blocks.filter(x=>x.from===b).forEach(hooks.drop);clearTimeout(b.timer);blocks=blocks.filter(x=>x!==b);b.el.remove();room2();tabs()},
    add:(dog,from)=>{if(blocks.length>=room)return null;const b=dogBlock(site,hooks,made++);b.from=from||null;blocks.push(b);q("#ci-dogs").appendChild(b.el);
      const rm=b.el.querySelector(".ci-rm");if(rm)rm.onclick=()=>hooks.drop(b);
      const un=b.el.querySelector(".ci-unlink");if(un)un.onclick=async()=>{
        const name=b.name(),id=b.dogId;
        if(!await ask(`Remove ${name} as a sibling for good?`,`${name} stays on file but will no longer be added with the others. To link them again, check them in together.`,{ok:"Remove permanently"}))return;
        const r=await sb.rpc("remove_sibling",{p_site_id:site,p_dog_id:id});if(r.error)return err(dogError(r.error));
        hooks.drop(b);msg(`${name} is no longer a sibling.`)};
      if(dog)b.use(dog,true);room2();tabs();return b}};
  const STAY=["#ci-in","#ci-out","#ci-outt","#ci-items"];
  const close=()=>{
    blocks.forEach(b=>clearTimeout(b.timer));
    if(done)delete KEPT[key];
    else if(blocks.some(b=>b.filled())||["#ci-out","#ci-outt","#ci-items"].some(s=>q(s).value))KEPT[key]={stay:STAY.map(s=>q(s).value),dogs:blocks.map(b=>b.save())};
    d.remove();document.removeEventListener("keydown",esc,true);document.removeEventListener("paste",paste);blocks.forEach(b=>{if(b.preview)URL.revokeObjectURL(b.preview)});
    const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})};
  const esc=e=>{if(e.key==="Escape"&&document.querySelectorAll(".ov").length===1){e.preventDefault();e.stopPropagation();close()}};
  document.addEventListener("keydown",esc,true);
  q("#ci-cancel").onclick=()=>{done=true;close()};
  /* Clicking outside closes too. Both ends of the click must be outside, so selecting text and letting go outside does not. */
  let downOut=false;d.onpointerdown=e=>{downOut=e.target===d};d.onclick=e=>{if(e.target===d&&downOut&&!busy)close()};
  /* A picture goes to the dog on screen. */
  const blockAt=()=>active||blocks[0];
  const paste=e=>{
    const items=[...(e.clipboardData&&e.clipboardData.items||[])],pic=items.find(i=>i.kind==="file"&&/^image\//.test(i.type));
    const typing=/^(INPUT|TEXTAREA)$/.test(e.target.tagName),text=e.clipboardData&&e.clipboardData.getData("text/plain");
    if(pic&&!(typing&&text)){e.preventDefault();return blockAt(e.target).take(pic.getAsFile())}
    if(!typing&&text)err("That was text or a link, not a picture. Right-click the picture and choose Copy image.")};
  document.addEventListener("paste",paste);
  /* Drag and drop, anywhere while the card is open. Without preventDefault the browser would leave the page to show the file. */
  const dragging=e=>[...e.dataTransfer.types].some(t=>t==="Files"||t==="text/uri-list");
  const hot=b=>blocks.forEach(x=>x.el.querySelector(".ci-pic").classList.toggle("hot",x===b));
  d.ondragover=e=>{if(!dragging(e))return;e.preventDefault();e.dataTransfer.dropEffect="copy";hot(blockAt(e.target))};
  d.ondragleave=e=>{if(!d.contains(e.relatedTarget))hot(null)};
  d.ondrop=e=>{if(!dragging(e))return;e.preventDefault();hot(null);
    const file=[...e.dataTransfer.files].find(f=>/^image\//.test(f.type));
    if(file)return blockAt(e.target).take(file);
    err(e.dataTransfer.files.length?"That file is not a picture.":"Only a link came through, not the picture. Copy the image and paste it, or save it first and drag the file.")};
  q("#ci-add").onclick=()=>{const b=hooks.add(null,null);if(b){show(b);const l=blocks[0].el.querySelector(".ci-l").value||(there[0]&&there[0].last_name)||"";b.el.querySelector(".ci-l").value=l;b.focus()}};
  q("#ci-save").onclick=async()=>{
    if(busy)return;const at=q("#ci-in").value,out=q("#ci-out").value;
    const empty=blocks.find(b=>!b.name());if(empty){show(empty);empty.focus();return err(blocks.length>1?"Enter each pet's name, or remove the extra one.":"Enter the pet's name.")}
    if(!at)return err("Enter the check-in date and time.");
    if(out&&out<at.slice(0,10))return err("Check-out is before check-in.");
    const other=there.filter(x=>x.check_in_date!==at.slice(0,10)||(x.check_out_date||"")!==out);
    if(other.length){
      const has=other.map(x=>`${x.first_name}: ${day(x.check_in_date)} to ${day(x.check_out_date).replace("Not set","no date")}`).join(". ");
      if(!await ask("Are you sure the dates should differ?",`${has}. This check-in: ${day(at.slice(0,10))} to ${out?day(out):"no date"}. Dogs sharing a kennel normally have the same dates.`,{ok:"Yes, keep different",safe:true}))return;
      if(busy||!d.isConnected)return}
    busy=true;q("#ci-save").disabled=true;err("");
    const fail=t=>{busy=false;q("#ci-save").disabled=false;err(t)};
    for(const b of blocks)if(b.photo&&!b.uploaded){
      const path=`${site}/${crypto.randomUUID()}.jpg`,u=await sb.storage.from("dog-photos").upload(path,b.photo,{contentType:"image/jpeg"});
      if(u.error)return fail("A photo did not upload. Try again, or check in without it.");
      b.uploaded=path}
    const names=blocks.map(b=>b.name()).join(" and ");
    const r=await sb.rpc("check_in_together",{p_site_id:site,p_kennel_id:kennelId,p_dogs:blocks.map(b=>b.data()),p_join:!!join,
      p_stay:{arrived:new Date(at).toISOString(),check_out_date:out||null,check_out_time:q("#ci-outt").value||null,brought:q("#ci-items").value.split(/[,\n]+/).map(s=>s.trim()).filter(Boolean)}});
    if(r.error)return fail(dogError(r.error));
    done=true;close();msg(`${names} ${blocks.length>1?"are":"is"} checked in.`);loadCounts();
    if(SITE&&SITE.site_id===site&&await loadLayout()&&mode==="view"){draw();const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})}
  };
  /* Put back what was typed before, if this form was closed by clicking outside. */
  const k=KEPT[key];
  if(k){STAY.forEach((s,n)=>q(s).value=k.stay[n]);k.dogs.forEach(x=>{const b=hooks.add(null,null);if(b)b.load(x)})}
  else{
    const first=hooks.add(null,null);
    if(join&&there[0]){   /* a sibling usually goes home with the one already there, and may already be on file */
      const t=there[0];if(t.actual_check_in)q("#ci-in").value=localStamp(new Date(t.actual_check_in));
      q("#ci-out").removeAttribute("min");q("#ci-out").value=t.check_out_date||"";q("#ci-outt").value=t.check_out_time?t.check_out_time.slice(0,5):"";
      first.el.querySelector(".ci-l").value=t.last_name||"";
      const r=await sb.rpc("find_siblings",{p_site_id:site,p_dog_id:t.dog_id});
      if(!r.error&&d.isConnected){
        const free=(await signPhotos(r.data||[])).filter(y=>!y.in_kennel);
        if(d.isConnected&&!first.name()&&free.length){first.use(free[0],true);free.slice(1).forEach(y=>hooks.add(y,null))}}
    }
  }
  room2();if(blocks[0]){show(blocks[0]);blocks[0].focus()}
}
