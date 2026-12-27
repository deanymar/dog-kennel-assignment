/*
 * FILE: admin.js = the Admin page: the exit checklist, one list used for every dog that is leaving.
 * WHY: Dean wants to add and delete steps without code.
 * READS and WRITES: exit_checklist (admin only; row-level security in migration 010 enforces it).
 * LOADED BY: admin.html, after app.js. SOURCE: Dean's request, Dec 27 2026. Decision K19.
 */
let LIST=[];
async function loadList(){
  const r=await sb.from("exit_checklist").select("*").order("position").order("item_id");
  if(r.error){$("#app").innerHTML=`<h1>Admin</h1><div class="card"><p>The checklist could not be loaded. ${H(nice(r.error))}</p></div>`;return}
  LIST=r.data||[];drawAdmin();
}
function drawAdmin(){
  $("#app").innerHTML=`<div class="l-head"><h1>Admin</h1><div class="l-acts"><button type="button" id="tourb">How to use</button></div></div><div class="card"><h2>Exit checklist</h2>
    <p class="m">Every dog leaving today gets this list. When the last step is ticked, the dog is checked out.</p>
    <ul class="rows">${LIST.map((c,n)=>`<li data-id="${c.item_id}"><input type="text" maxlength="80" value="${H(c.label)}" aria-label="Step ${n+1}">
      <button type="button" data-up ${n?"":"disabled"} aria-label="Move ${H(c.label)} up">&uarr;</button><button type="button" data-del aria-label="Delete ${H(c.label)}">Delete</button></li>`).join("")}</ul>
    ${LIST.length?"":'<p>No steps. Dogs are checked out with the Mark picked up button.</p>'}
    <ul class="rows"><li data-enter="#add"><input id="new" type="text" maxlength="80" placeholder="New step, for example: Return the leash" aria-label="New step"><button type="button" class="pri" id="add">Add step</button></li></ul></div>`;
  $("#add").onclick=async()=>{
    const label=$("#new").value.trim();if(!label)return msg("Type the step first.",1);
    $("#add").disabled=true;
    const r=await sb.from("exit_checklist").insert({label,position:Math.max(0,...LIST.map(c=>c.position))+1});
    if(r.error){$("#add").disabled=false;return msg(nice(r.error),1)}
    await loadList();if($("#new"))$("#new").focus()};
  document.querySelectorAll("li[data-id]").forEach(li=>{
    const n=LIST.findIndex(c=>c.item_id==li.dataset.id),c=LIST[n],box=li.querySelector("input"),up=li.querySelector("[data-up]");
    box.onchange=async()=>{const label=box.value.trim();if(!label){box.value=c.label;return msg("A step needs some words.",1)}
      if(await D(sb.from("exit_checklist").update({label}).eq("item_id",c.item_id),{},"Nothing changed.")){c.label=label;msg("Saved.")}else box.value=c.label};
    up.onclick=async()=>{
      up.disabled=true;const order=LIST.slice();order.splice(n-1,0,...order.splice(n,1));
      for(let k=0;k<order.length;k++)if(order[k].position!==k+1&&!await D(sb.from("exit_checklist").update({position:k+1}).eq("item_id",order[k].item_id),{},"Nothing changed."))break;
      await loadList()};
    li.querySelector("[data-del]").onclick=async()=>{
      if(!await ask(`Delete "${c.label}"?`,"It disappears from every dog's checklist.",{ok:"Delete"}))return;
      if(await D(sb.from("exit_checklist").delete().eq("item_id",c.item_id))){msg("Step deleted.");loadList()}};
  });
}
start("admin",loadList);
