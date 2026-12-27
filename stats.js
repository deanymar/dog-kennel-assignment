/*
 * FILE: stats.js = the Today page: how many dogs are in, who is leaving, who arrived and who went home today.
 * WHY: Dean asked for a stats page for today's date.
 * READS: kennel_dogs (who is in now), exit_checklist, facility_kennel_counts, stays (who went home today). Writes nothing itself: the dog card opened from a kennel link is the facility page's own (facilities.js, checkin.js).
 * Row-level security decides which facilities a person sees. LOADED BY: stats.html, after app.js, layout.js, checkin.js and facilities.js. SOURCE: Dean's request, Dec 27 2026. K21.
 */
(()=>{   /* its own scope, so these names do not clash with the facility scripts */
const TZ="America/Chicago",dayOf=t=>new Date(t).toLocaleDateString("en-CA",{timeZone:TZ});
const hm=t=>new Date("2000-01-01T"+t).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
const at=t=>new Date(t).toLocaleTimeString([],{timeZone:TZ,hour:"numeric",minute:"2-digit"});
const full=d=>[d.first_name,d.last_name].filter(Boolean).join(" ");
let FILTER="out";   /* the tile that is pressed: here, out, late, in or home */
async function statsPage(){
  document.title="Today · Dog Kennel Assignment";
  const today=dayOf(Date.now()),short=d=>new Date(d+"T12:00").toLocaleDateString([],{month:"short",day:"numeric"});
  Object.keys(CACHE).forEach(k=>delete CACHE[k]);   /* read each facility again the next time its card opens */
  const[dg,cl,kc,gone]=await Promise.all([
    sb.from("kennel_dogs").select("*"),sb.from("exit_checklist").select("item_id"),sb.from("facility_kennel_counts").select("site_id,kennels,full_kennels"),
    sb.from("stays").select("stay_id,kennel_id,actual_check_out,dogs(*)").gte("actual_check_out",new Date(Date.now()-36*36e5).toISOString())]);
  const e=dg.error||kc.error;if(e){$("#app").innerHTML=`<h1>Today</h1><div class="card"><p>The numbers could not be loaded. ${H(nice(e))}</p></div>`;return}
  const dogs=dg.data||[],steps=cl.error?[]:(cl.data||[]).map(x=>x.item_id);
  const home=gone.error?null:(gone.data||[]).filter(s=>dayOf(s.actual_check_out)===today).sort((p,q)=>q.actual_check_out.localeCompare(p.actual_check_out));
  const ids=[...new Set(dogs.concat(home||[]).map(d=>d.kennel_id).filter(Boolean))],li=ids.length?await sb.from("layout_items").select("item_id,label,site_id").in("item_id",ids):{data:[]};
  const ken=Object.fromEntries((li.data||[]).map(x=>[x.item_id,x]));
  (home||[]).forEach(s=>{Object.assign(s,s.dogs||{});s.site_id=(ken[s.kennel_id]||{}).site_id});
  const site=id=>(S.sites||[]).find(s=>s.site_id===id)||{},name=id=>site(id).name||"Facility";
  const place=d=>`${H(name(d.site_id))}, kennel ${H((ken[d.kennel_id]||{}).label||"?")}`;
  /* The link opens the facility at that kennel with the card open (jumpTo in facilities.js). */
  const link=d=>`<a class="kc" data-site="${d.site_id}" data-kennel="${H(d.kennel_id)}" data-stay="${d.stay_id}" href="facility.html?s=${encodeURIComponent(site(d.site_id).site_code||"")}&amp;k=${encodeURIComponent(d.kennel_id)}&amp;d=${d.stay_id}">${place(d)}</a>`;
  const due=(p,q)=>String(p.check_out_date||"9").localeCompare(String(q.check_out_date||"9"))||String(p.check_out_time||"99").localeCompare(String(q.check_out_time||"99"));
  const out=dogs.filter(d=>d.check_out_date&&d.check_out_date<=today).sort(due);
  const leaves=d=>!d.check_out_date?"No check-out date":d.check_out_date>today?"Leaves "+short(d.check_out_date):
    (d.check_out_date<today?"Overdue since "+short(d.check_out_date):d.check_out_time?"Pickup "+hm(d.check_out_time):"Leaves today, no time given")+(steps.length?` · checklist ${steps.filter(x=>(d.checked||[]).includes(x)).length}/${steps.length}`:"");
  /* One entry per tile: its words, its dogs, what to say about each dog, and what to say when there are none. */
  const VIEWS={
    here:{tile:"Dogs here now",by:"here now",rows:dogs.slice().sort(due),say:leaves,none:"No dogs are here right now."},
    out:{tile:"Leaving today",by:"leaving today",rows:out,say:leaves,none:"No dogs are due to leave today."},
    late:{tile:"Of those, overdue",title:"Overdue",by:"overdue",rows:out.filter(d=>d.check_out_date<today),say:leaves,none:"No dogs are overdue."},
    in:{tile:"Arrived today",by:"arrived today",rows:dogs.filter(d=>dayOf(d.actual_check_in)===today),say:d=>"Arrived "+at(d.actual_check_in)+" · "+leaves(d),none:"No dogs have arrived today."},
    home:{tile:"Went home today",by:"went home today",rows:home||[],say:d=>"Left "+at(d.actual_check_out),none:home?"Nobody yet.":"Could not be loaded."}};
  const list=(rows,none)=>rows.length?`<ul class="rows">${rows.join("")}</ul>`:`<p class="m">${none}</p>`;
  $("#app").innerHTML=`<div class="l-head"><div><h1>Today</h1><p class="m">${H(new Date().toLocaleDateString([],{timeZone:TZ,weekday:"long",month:"long",day:"numeric",year:"numeric"}))}</p></div><div class="l-acts"><button type="button" id="tourb">How to use</button></div></div>
    <div class="tiles">${Object.keys(VIEWS).map(k=>`<button type="button" class="tile ${k}" data-view="${k}"><b>${k==="home"&&!home?"?":VIEWS[k].rows.length}</b>${VIEWS[k].tile}</button>`).join("")}</div>
    <div class="card" id="s-list" aria-live="polite"></div><div class="card" id="s-by"></div>`;
  /* Show the pressed tile's dogs, and count the same dogs per facility. */
  const show=()=>{
    const v=VIEWS[FILTER];cardHide();
    document.querySelectorAll("[data-view]").forEach(b=>b.setAttribute("aria-pressed",b.dataset.view===FILTER));
    $("#s-list").innerHTML=`<h2>${v.title||v.tile}</h2>`+list(v.rows.map(d=>`<li><b>${H(full(d))}${d.vip?' <span class="vip">VIP</span>':""}</b><span class="grow">${H(v.say(d))}</span>${FILTER!=="home"?link(d):ken[d.kennel_id]?`<span class="m">${place(d)}</span>`:""}</li>`),v.none);
    $("#s-by").innerHTML="<h2>By facility</h2>"+list((kc.data||[]).map(k=>`<li><b>${H(name(k.site_id))}</b><span class="grow">${v.rows.filter(d=>d.site_id===k.site_id).length} ${v.by} · ${k.full_kennels} of ${k.kennels} kennels full</span></li>`),"No facility has a layout yet.")};
  document.querySelectorAll("[data-view]").forEach(b=>b.onclick=()=>{FILTER=b.dataset.view;show()});
  show();
}

/* Hovering a kennel link shows the same dog card as on the facility floor. Clicking it goes to that kennel. */
let want=null;
async function peek(a){
  want=a;const s=(S.sites||[]).find(x=>x.site_id===+a.dataset.site);if(!s)return;
  let c=CACHE[s.site_id];if(!c)try{c=await fetchLayout(s.site_id)}catch(e){return msg(nice(e),1)}
  if(want!==a||!a.isConnected||pinned||document.querySelector(".ov,.tour"))return;
  SITE=s;LIVE=c;ANCHOR=a;const k=a.dataset.kennel;
  if(cardFor!==k){cardHide();cardShow(k)}
  cardTab("info",a.dataset.stay);clearTimeout(cardT);
}
document.addEventListener("pointerover",e=>{const a=e.pointerType==="mouse"&&e.target.closest("a.kc");if(!a||pinned||a.contains(e.relatedTarget))return;clearTimeout(cardT);want=a;cardT=setTimeout(()=>peek(a),150)});
document.addEventListener("pointerout",e=>{const a=e.pointerType==="mouse"&&e.target.closest("a.kc");if(!a||a.contains(e.relatedTarget))return;want=null;cardSoon(null)});
window.redraw=statsPage;
start("stats",statsPage);
})();
