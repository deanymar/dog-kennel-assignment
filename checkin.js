/*
 * FILE: checkin.js = putting a dog in a kennel (check-in form on an empty kennel) and taking it out (pickup from its card).
 * WHY: Dean asked to create the dog on the kennel itself, and to stamp the pickup time from the card.
 * READS: feeding, find_dogs (dogs already on file). WRITES: the functions check_in and check_out (migration 008). No direct table writes.
 * LOADED BY: index.html and facility.html, before facilities.js, which calls openCheckIn and pickUp.
 * SOURCE: Dean's request, Dec 27 2026. Decisions K15 and K16.
 */
/* Admins anywhere, staff at their own facilities (they only see those). The database checks this again. */
const canHandle=()=>role==="admin"||role==="site_staff";
/* A clear message when the database part has not been added yet, instead of the server's wording. */
const dogError=e=>e.code==="PGRST202"||/Could not find the function/i.test(e.message)?"Check-in and pickup are not switched on yet: a database update is still waiting.":nice(e);
const two=n=>String(n).padStart(2,"0");
/* Now, in the shape a date-and-time box wants. */
const localNow=()=>{const n=new Date();return `${n.getFullYear()}-${two(n.getMonth()+1)}-${two(n.getDate())}T${two(n.getHours())}:${two(n.getMinutes())}`};
let FEEDING=null;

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

/* The check-in form for one empty kennel. */
async function openCheckIn(kennelId){
  if(document.querySelector(".ov"))return;
  const i=LIVE.items.find(x=>x.id===kennelId),site=SITE.site_id;if(!i)return;cardHide();
  if(!FEEDING){const f=await sb.from("feeding").select("*");if(f.error)return msg(nice(f.error),1);FEEDING=(f.data||[]).sort((a,b)=>a.feeding_id-b.feeding_id)}
  if(document.querySelector(".ov")||!SITE||SITE.site_id!==site)return;
  const d=document.createElement("div");d.className="ov";
  /* Laid out like the dog card (a driver's license): photo on the left, the boxes to fill in on the right. */
  d.innerHTML=`<div class="mod ci dl" role="dialog" aria-modal="true" aria-labelledby="ci-h" data-enter="#ci-save"><div class="dl-top"><span>The Dog Stop</span><b id="ci-h">Check in to ${H(title(i))}</b></div>
    <div class="dl-in"><div class="dl-ph"><div id="ci-pic"><span>No photo</span></div><small id="ci-no">New dog</small></div>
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
  const q=s=>d.querySelector(s);let dogId=null,found=[],typed=0,timer=0,busy=false;
  const close=()=>{clearTimeout(timer);d.remove();document.removeEventListener("keydown",esc,true);const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})};
  const esc=e=>{if(e.key==="Escape"){e.preventDefault();e.stopPropagation();close()}};
  document.addEventListener("keydown",esc,true);
  q("#ci-cancel").onclick=close;   /* clicking outside does not close it, so a slip cannot lose what was typed */
  const showAge=()=>{const v=q("#ci-born").value;q("#ci-age").textContent=v?`(${age(v)})`:""};
  q("#ci-born").oninput=showAge;
  /* The photo and number on the left follow the dog picked. Same picture rule as the dog card. */
  const face=x=>{const pic=x&&/^images\/[\w\/-]+\.(jpg|png|webp)$/.test(x.photo_path||"")?x.photo_path:"";
    q("#ci-pic").innerHTML=pic?`<img src="${H(pic)}" alt="${H(x.first_name)}">`:"<span>No photo</span>";q("#ci-no").textContent=x?"No. "+String(x.dog_id).padStart(5,"0"):"New dog"};
  /* A returning dog: take its details from the file. Everything stays editable. */
  const use=x=>{dogId=x.dog_id;face(x);q("#ci-name").value=x.first_name;q("#ci-last").value=x.last_name||"";q("#ci-born").value=x.date_of_birth||"";
    q("#ci-feed").value=x.feeding_id||"";q("#ci-med").checked=!!x.needs_medicine;showAge();
    q("#ci-found").innerHTML=`<p>Returning dog: details filled from the file.</p><button type="button" id="ci-new">Not this dog</button>`;
    q("#ci-new").onclick=()=>{dogId=null;face(null);for(const s of["#ci-last","#ci-born","#ci-feed"])q(s).value="";q("#ci-med").checked=false;showAge();q("#ci-found").innerHTML="";q("#ci-last").focus()}};
  const list=()=>{q("#ci-found").innerHTML=found.map((x,n)=>`<button type="button" data-n="${n}" ${x.in_kennel?"disabled":""}><b>${H([x.first_name,x.last_name].filter(Boolean).join(" "))}</b><span>${x.in_kennel?"Checked in now":[x.date_of_birth?"Born "+day(x.date_of_birth):"",x.last_visit?"Last visit "+day(x.last_visit):""].filter(Boolean).join(" · ")||"On file"}</span></button>`).join("");
    q("#ci-found").querySelectorAll("[data-n]").forEach(b=>b.onclick=()=>use(found[+b.dataset.n]))};
  q("#ci-name").oninput=()=>{
    q("#ci-err").textContent="";
    const name=q("#ci-name").value.trim(),n=++typed;clearTimeout(timer);
    if(dogId){dogId=null;face(null);for(const s of["#ci-last","#ci-born","#ci-feed"])q(s).value="";q("#ci-med").checked=false;showAge()}   /* a different name is a different dog */
    if(name.length<2){found=[];return list()}
    timer=setTimeout(async()=>{const r=await sb.rpc("find_dogs",{p_site_id:site,p_name:name});if(n!==typed||!d.isConnected||dogId)return;
      if(r.error){q("#ci-err").textContent=dogError(r.error);return}found=r.data||[];list()},250)};
  q("#ci-save").onclick=async()=>{
    if(busy)return;const err=t=>{q("#ci-err").textContent=t;q("#ci-err").scrollIntoView({block:"nearest"})};
    const name=q("#ci-name").value.trim(),at=q("#ci-in").value,out=q("#ci-out").value;
    if(!name){q("#ci-name").focus();return err("Enter the pet's name.")}
    if(!at)return err("Enter the check-in date and time.");
    if(out&&out<at.slice(0,10))return err("Check-out is before check-in.");
    busy=true;q("#ci-save").disabled=true;err("");
    const r=await sb.rpc("check_in",{p_site_id:site,p_kennel_id:kennelId,
      p_dog:{dog_id:dogId,first_name:name,last_name:q("#ci-last").value.trim(),date_of_birth:q("#ci-born").value||null,feeding_id:q("#ci-feed").value||null,needs_medicine:q("#ci-med").checked},
      p_stay:{arrived:new Date(at).toISOString(),check_out_date:out||null,check_out_time:q("#ci-outt").value||null,brought:q("#ci-items").value.split(/[,\n]+/).map(s=>s.trim()).filter(Boolean)}});
    if(r.error){busy=false;q("#ci-save").disabled=false;return err(dogError(r.error))}
    close();msg(`${name} is checked in.`);loadCounts();
    if(SITE&&SITE.site_id===site&&await loadLayout()&&mode==="view"){draw();const el=itemEl(kennelId);if(el)el.focus({preventScroll:true})}
  };
  q("#ci-name").focus();
}
