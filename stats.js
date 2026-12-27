/*
 * FILE: stats.js = the Today page: how many dogs are in, who is leaving, who arrived and who went home today.
 * WHY: Dean asked for a stats page for today's date.
 * READS: kennel_dogs (who is in now), exit_checklist, facility_kennel_counts, stays (who went home today). Writes nothing.
 * Row-level security decides which facilities a person sees. LOADED BY: stats.html, after app.js. SOURCE: Dean's request, Dec 27 2026. K21.
 */
const TZ="America/Chicago",dayOf=t=>new Date(t).toLocaleDateString("en-CA",{timeZone:TZ});
const hm=t=>new Date("2000-01-01T"+t).toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
const at=t=>new Date(t).toLocaleTimeString([],{timeZone:TZ,hour:"numeric",minute:"2-digit"});
const full=d=>[d.first_name,d.last_name].filter(Boolean).join(" ");
async function statsPage(){
  document.title="Today · Dog Kennel Assignment";
  const today=dayOf(Date.now());
  const[dg,cl,kc,gone]=await Promise.all([
    sb.from("kennel_dogs").select("*"),sb.from("exit_checklist").select("item_id"),sb.from("facility_kennel_counts").select("site_id,kennels,full_kennels"),
    sb.from("stays").select("stay_id,actual_check_out,dogs(first_name,last_name)").gte("actual_check_out",new Date(Date.now()-36*36e5).toISOString())]);
  const e=dg.error||kc.error;if(e){$("#app").innerHTML=`<h1>Today</h1><div class="card"><p>The numbers could not be loaded. ${H(nice(e))}</p></div>`;return}
  const dogs=dg.data||[],steps=cl.error?[]:(cl.data||[]).map(x=>x.item_id);
  const ids=dogs.map(d=>d.kennel_id),li=ids.length?await sb.from("layout_items").select("item_id,label").in("item_id",ids):{data:[]};
  const label=Object.fromEntries((li.data||[]).map(x=>[x.item_id,x.label]));
  const site=id=>(S.sites||[]).find(s=>s.site_id===id)||{},name=id=>site(id).name||"Facility";
  const link=d=>`<a href="facility.html?s=${encodeURIComponent(site(d.site_id).site_code||"")}">${H(name(d.site_id))}, kennel ${H(label[d.kennel_id]||"?")}</a>`;
  const out=dogs.filter(d=>d.check_out_date&&d.check_out_date<=today).sort((a,b)=>a.check_out_date.localeCompare(b.check_out_date)||String(a.check_out_time||"99").localeCompare(String(b.check_out_time||"99")));
  const overdue=out.filter(d=>d.check_out_date<today).length;
  const arrived=dogs.filter(d=>dayOf(d.actual_check_in)===today);
  const home=gone.error?null:(gone.data||[]).filter(s=>dayOf(s.actual_check_out)===today);
  const tile=(n,t,c)=>`<div class="tile${c?" "+c:""}"><b>${n}</b>${t}</div>`;
  const list=(rows,none)=>rows.length?`<ul class="rows">${rows.join("")}</ul>`:`<p class="m">${none}</p>`;
  $("#app").innerHTML=`<h1>Today</h1><p class="m">${H(new Date().toLocaleDateString([],{timeZone:TZ,weekday:"long",month:"long",day:"numeric",year:"numeric"}))}</p>
    <div class="tiles">${tile(dogs.length,"Dogs here now")}${tile(out.length,"Leaving today","out")}${tile(overdue,"Of those, overdue")}${tile(arrived.length,"Arrived today")}${tile(home?home.length:"?","Went home today")}</div>
    <div class="card"><h2>Leaving today</h2>${list(out.map(d=>`<li><b>${H(full(d))}</b><span class="grow">${d.check_out_date<today?"Overdue since "+H(new Date(d.check_out_date+"T12:00").toLocaleDateString([],{month:"short",day:"numeric"})):d.check_out_time?"Pickup "+H(hm(d.check_out_time)):"No time given"}${steps.length?` · checklist ${steps.filter(x=>(d.checked||[]).includes(x)).length}/${steps.length}`:""}</span>${link(d)}</li>`),"No dogs are due to leave today.")}</div>
    <div class="card"><h2>Went home today</h2>${home===null?'<p class="m">Could not be loaded.</p>':list(home.map(s=>`<li><b>${H(full(s.dogs||{}))}</b><span class="grow">${H(at(s.actual_check_out))}</span></li>`),"Nobody yet.")}</div>
    <div class="card"><h2>By facility</h2>${list((kc.data||[]).map(k=>`<li><b>${H(name(k.site_id))}</b><span class="grow">${k.full_kennels} of ${k.kennels} kennels full · ${out.filter(d=>d.site_id===k.site_id).length} leaving today</span></li>`),"No facility has a layout yet.")}</div>`;
}
start("stats",statsPage);
