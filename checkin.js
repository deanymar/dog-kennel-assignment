/*
 * FILE: checkin.js = putting a dog in a kennel (check-in form on an empty kennel) and taking it out (pickup from its card).
 * WHY: Dean asked to create the dog on the kennel itself, and to stamp the pickup time from the card.
 * READS: feeding, find_dogs (dogs already on file). WRITES: the functions check_in, check_out, set_check and leave_today (008-010) and new photos in the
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
/* Now, in the shape a date-and-time box wants. */
const localNow=()=>{const n=new Date();return `${n.getFullYear()}-${two(n.getMonth()+1)}-${two(n.getDate())}T${two(n.getHours())}:${two(n.getMinutes())}`};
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

/* Pickup: confirm, stamp the time, show it on the card for a moment, then empty the kennel. */
async function pickUp(d,cell){
  if(!await ask(`Has ${d.first_name} been picked up?`,"This records the time now and empties the kennel.",{ok:"Yes, picked up",safe:true}))return;
  const site=SITE&&SITE.site_id,r=await sb.rpc("check_out",{p_stay_id:d.stay_id});
  if(r.error)return msg(dogError(r.error),1);
  if(cell&&cell.isConnected)cell.textContent=when(r.data);
  msg(`${d.first_name} picked up, ${when(r.data)}.`);
  await new Promise(z=>setTimeout(z,1200));
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();loadCounts();if(await loadLayout()&&mode==="view")draw()}
}

/* Make today the check-out day (owner came early, or no date was given), which brings up the checklist. */
async function leaveToday(d){
  if(!await ask(`Is ${d.first_name} leaving today?`,"This changes the check-out date to today and opens the exit checklist.",{ok:"Yes, today",safe:true}))return;
  const site=SITE&&SITE.site_id,r=await sb.rpc("leave_today",{p_stay_id:d.stay_id});
  if(r.error)return msg(dogError(r.error),1);
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();if(await loadLayout()&&mode==="view"){draw();cardShow(d.kennel_id);pinned=true;cardTab("check",d.stay_id)}}
}

/* Tick one step. The database removes the dog itself when the last one is ticked. */
async function tick(d,box){
  const site=SITE&&SITE.site_id,item=+box.value,on=box.checked;box.disabled=true;
  const r=await sb.rpc("set_check",{p_stay_id:d.stay_id,p_item_id:item,p_done:on});
  if(r.error){box.checked=!on;box.disabled=false;return msg(dogError(r.error),1)}
  d.checked=(d.checked||[]).filter(x=>x!==item).concat(on?[item]:[]);
  if(box.isConnected){box.disabled=false;cardCount(d)}
  if(r.data!==true)return;
  msg(`Checklist done. ${d.first_name} is checked out.`);
  await new Promise(z=>setTimeout(z,900));
  if(SITE&&SITE.site_id===site&&mode==="view"){cardHide();loadCounts();if(await loadLayout()&&mode==="view")draw()}
}

/* The check-in form for one empty kennel. */
async function openCheckIn(kennelId){
  if(document.querySelector(".ov"))return;
  const i=LIVE.items.find(x=>x.id===kennelId),site=SITE.site_id;if(!i)return;cardHide();
  if(!FEEDING){const f=await sb.from("feeding").select("*");if(f.error)return msg(nice(f.error),1);FEEDING=(f.data||[]).sort((a,b)=>a.feeding_id-b.feeding_id)}
  if(document.querySelector(".ov")||!SITE||SITE.site_id!==site)return;
  const d=document.createElement("div");d.className="ov";
  /* Laid out like the dog card (a driver's license): photo on the left, the boxes to fill in on the right. */
  d.innerHTML=`<div class="mod ci dl" role="dialog" aria-modal="true" aria-labelledby="ci-h" data-enter="#ci-save"><div class="dl-top"><span>The Dog Stop</span><b id="ci-h">Check in to ${H(title(i))}</b></div>
    <div class="dl-in"><div class="dl-ph"><button type="button" id="ci-pic" class="ci-pic" aria-label="Add a photo"></button><input id="ci-file" type="file" accept="image/*" hidden>
      <small id="ci-no">New dog</small><p class="ci-hint">Click to choose, drag a picture here, or paste it</p><button type="button" id="ci-paste" class="ci-paste">Paste photo</button></div>
    <div class="ci-body">
    <label class="ci-name">Pet name<input id="ci-name" type="text" maxlength="60" autocomplete="off" autocapitalize="words"></label>
    <div id="ci-found" class="ci-found" aria-live="polite"></div>
    <div class="ci-two"><label>Last name<input id="ci-last" type="text" maxlength="60" autocomplete="off" autocapitalize="words"></label>
      <label><span>Born <b id="ci-age"></b></span><input id="ci-born" type="date" max="${localNow().slice(0,10)}"></label></div>
    <div class="ci-two ci-feedrow"><label>Feeding<select id="ci-feed"><option value="">Not entered</option>${FEEDING.map(f=>`<option value="${f.feeding_id}">${H(f.code+" - "+f.description)}</option>`).join("")}</select></label>
      <label class="ci-med"><input id="ci-med" type="checkbox">Needs medicine</label></div>
    <label>Check-in<input id="ci-in" type="datetime-local" value="${localNow()}"></label>
    <div class="ci-two"><label>Check-out date<input id="ci-out" type="date" min="${localNow().slice(0,10)}"></label><label>Check-out time<input id="ci-outt" type="time"></label></div>
    <label>Brought<textarea id="ci-items" rows="2" maxlength="1000" spellcheck="true" lang="en" autocapitalize="sentences" placeholder="Bed, blue leash, own food"></textarea></label>
    <p class="l-err" id="ci-err" role="alert"></p>
    <div class="mb"><button type="button" id="ci-cancel">Cancel</button><button type="button" class="pri" id="ci-save">Check in</button></div></div></div></div>`;
  document.body.appendChild(d);
  const q=s=>d.querySelector(s);let dogId=null,found=[],typed=0,timer=0,busy=false,done=false;
  let photo=null,uploaded="",preview="",filed=null;   /* photo = new picture chosen; filed = the dog picked from the file */
  const FIELDS=["#ci-name","#ci-last","#ci-born","#ci-feed","#ci-in","#ci-out","#ci-outt","#ci-items"];
  const close=()=>{
    clearTimeout(timer);
    if(done)delete KEPT[kennelId];
    else if(photo||["#ci-name","#ci-last","#ci-born","#ci-feed","#ci-out","#ci-outt","#ci-items"].some(s=>q(s).value))KEPT[kennelId]={v:FIELDS.map(s=>q(s).value),med:q("#ci-med").checked,dogId,filed,photo};
    d.remove();document.removeEventListener("keydown",esc,true);document.removeEventListener("paste",paste);if(preview)URL.revokeObjectURL(preview);
    const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})};
  const esc=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close()}};
  document.addEventListener("keydown",esc,true);
  q("#ci-cancel").onclick=()=>{done=true;close()};
  /* Clicking outside closes too. Both ends of the click must be outside, so selecting text and letting go outside does not. */
  let downOut=false;d.onpointerdown=e=>{downOut=e.target===d};d.onclick=e=>{if(e.target===d&&downOut&&!busy)close()};
  /* The photo box: choose a file, or paste a picture. */
  const face=()=>{
    if(preview){URL.revokeObjectURL(preview);preview=""}
    const src=photo?(preview=URL.createObjectURL(photo)):filed&&filed.photo_url||"";
    q("#ci-pic").innerHTML=src?`<img src="${H(src)}" alt="Photo of the dog">`:"<span><b>+</b>Add photo</span>";
    q("#ci-pic").setAttribute("aria-label",src?"Change the photo":"Add a photo");
    q("#ci-no").textContent=dogId?"No. "+String(dogId).padStart(5,"0"):"New dog"};
  const take=async file=>{
    if(!file)return;if(!/^image\//.test(file.type))return q("#ci-err").textContent="That file is not a picture.";
    try{const small=await shrink(file);photo=small;uploaded="";q("#ci-err").textContent="";face()}catch(e){q("#ci-err").textContent="That picture could not be read. Try a JPG or PNG."}};
  q("#ci-pic").onclick=()=>q("#ci-file").click();
  q("#ci-file").onchange=()=>{take(q("#ci-file").files[0]);q("#ci-file").value=""};
  const paste=e=>{
    const items=[...(e.clipboardData&&e.clipboardData.items||[])],pic=items.find(i=>i.kind==="file"&&/^image\//.test(i.type));
    const typing=/^(INPUT|TEXTAREA)$/.test(e.target.tagName),text=e.clipboardData&&e.clipboardData.getData("text/plain");
    if(pic&&!(typing&&text)){e.preventDefault();return take(pic.getAsFile())}
    if(!typing&&text)q("#ci-err").textContent="That was text or a link, not a picture. Right-click the picture and choose Copy image."};
  document.addEventListener("paste",paste);
  /* Drag and drop, anywhere while the card is open. Without preventDefault the browser would leave the page to show the file. */
  const dragging=e=>[...e.dataTransfer.types].some(t=>t==="Files"||t==="text/uri-list");
  const hot=on=>q("#ci-pic").classList.toggle("hot",on);
  d.ondragover=e=>{if(!dragging(e))return;e.preventDefault();e.dataTransfer.dropEffect="copy";hot(true)};
  d.ondragleave=e=>{if(!d.contains(e.relatedTarget))hot(false)};
  d.ondrop=e=>{if(!dragging(e))return;e.preventDefault();hot(false);
    const file=[...e.dataTransfer.files].find(f=>/^image\//.test(f.type));
    if(file)return take(file);
    q("#ci-err").textContent=e.dataTransfer.files.length?"That file is not a picture.":"Only a link came through, not the picture. Copy the image and paste it, or save it first and drag the file."};
  /* Phones have no Ctrl+V: this button reads the clipboard after the phone asks permission. */
  if(!(navigator.clipboard&&navigator.clipboard.read))q("#ci-paste").hidden=true;
  q("#ci-paste").onclick=async()=>{
    try{for(const it of await navigator.clipboard.read()){const t=it.types.find(x=>/^image\//.test(x));if(t)return take(await it.getType(t))}
      q("#ci-err").textContent="No picture has been copied."}catch(e){q("#ci-err").textContent="The browser did not allow pasting. Choose the photo instead."}};
  const showAge=()=>{const v=q("#ci-born").value;q("#ci-age").textContent=v?`(${age(v)})`:""};
  q("#ci-born").oninput=showAge;
  /* A returning dog: take its details from the file. Everything stays editable. */
  const use=x=>{dogId=x.dog_id;filed=x;photo=null;uploaded="";face();q("#ci-name").value=x.first_name;q("#ci-last").value=x.last_name||"";q("#ci-born").value=x.date_of_birth||"";
    q("#ci-feed").value=x.feeding_id||"";q("#ci-med").checked=!!x.needs_medicine;showAge();
    q("#ci-found").innerHTML=`<p>Returning dog: details filled from the file.</p><button type="button" id="ci-new">Not this dog</button>`;
    q("#ci-new").onclick=()=>{dogId=null;filed=null;face();for(const s of["#ci-last","#ci-born","#ci-feed"])q(s).value="";q("#ci-med").checked=false;showAge();q("#ci-found").innerHTML="";q("#ci-last").focus()}};
  const list=()=>{q("#ci-found").innerHTML=found.map((x,n)=>`<button type="button" data-n="${n}" ${x.in_kennel?"disabled":""}><b>${H([x.first_name,x.last_name].filter(Boolean).join(" "))}</b><span>${x.in_kennel?"Checked in now":[x.date_of_birth?"Born "+day(x.date_of_birth):"",x.last_visit?"Last visit "+day(x.last_visit):""].filter(Boolean).join(" · ")||"On file"}</span></button>`).join("");
    q("#ci-found").querySelectorAll("[data-n]").forEach(b=>b.onclick=()=>use(found[+b.dataset.n]))};
  q("#ci-name").oninput=()=>{
    q("#ci-err").textContent="";
    const name=q("#ci-name").value.trim(),n=++typed;clearTimeout(timer);
    if(dogId){dogId=null;filed=null;face();for(const s of["#ci-last","#ci-born","#ci-feed"])q(s).value="";q("#ci-med").checked=false;showAge()}   /* a different name is a different dog */
    if(name.length<2){found=[];return list()}
    timer=setTimeout(async()=>{const r=await sb.rpc("find_dogs",{p_site_id:site,p_name:name});if(n!==typed||!d.isConnected||dogId)return;
      if(r.error){q("#ci-err").textContent=dogError(r.error);return}found=await signPhotos(r.data||[]);if(n===typed&&d.isConnected&&!dogId)list()},250)};
  q("#ci-save").onclick=async()=>{
    if(busy)return;const err=t=>{q("#ci-err").textContent=t;q("#ci-err").scrollIntoView({block:"nearest"})};
    const name=q("#ci-name").value.trim(),at=q("#ci-in").value,out=q("#ci-out").value;
    if(!name){q("#ci-name").focus();return err("Enter the pet's name.")}
    if(!at)return err("Enter the check-in date and time.");
    if(out&&out<at.slice(0,10))return err("Check-out is before check-in.");
    busy=true;q("#ci-save").disabled=true;err("");
    if(photo&&!uploaded){
      const path=`${site}/${crypto.randomUUID()}.jpg`,u=await sb.storage.from("dog-photos").upload(path,photo,{contentType:"image/jpeg"});
      if(u.error){busy=false;q("#ci-save").disabled=false;return err("The photo did not upload. Try again, or check in without it.")}
      uploaded=path}
    const r=await sb.rpc("check_in",{p_site_id:site,p_kennel_id:kennelId,
      p_dog:{dog_id:dogId,first_name:name,last_name:q("#ci-last").value.trim(),date_of_birth:q("#ci-born").value||null,feeding_id:q("#ci-feed").value||null,needs_medicine:q("#ci-med").checked,photo_path:uploaded||null},
      p_stay:{arrived:new Date(at).toISOString(),check_out_date:out||null,check_out_time:q("#ci-outt").value||null,brought:q("#ci-items").value.split(/[,\n]+/).map(s=>s.trim()).filter(Boolean)}});
    if(r.error){busy=false;q("#ci-save").disabled=false;return err(dogError(r.error))}
    done=true;close();msg(`${name} is checked in.`);loadCounts();
    if(SITE&&SITE.site_id===site&&await loadLayout()&&mode==="view"){draw();const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})}
  };
  /* Put back what was typed before, if this form was closed by clicking outside. */
  const k=KEPT[kennelId];
  if(k){FIELDS.forEach((s,n)=>q(s).value=k.v[n]);q("#ci-med").checked=k.med;dogId=k.dogId;filed=k.filed;photo=k.photo;showAge()}
  face();q("#ci-name").focus();
}
