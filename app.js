/*
 * FILE: app.js  (shared code loaded by EVERY page)
 * ---------------------------------------------------------------------------
 * WHAT: everything the pages have in common: the top bar, the Supabase client,
 *   small helpers, plain-English error messages, the delete flow, the on-screen
 *   confirmation window, sign-in, and start(), which boots each page.
 * WHY A SHARED FILE [P4]: you asked for one html file per tab. Copying this code
 *   into eight files would let them drift apart, so it lives here once.
 * LOAD ORDER (matters): supabase-js CDN -> config.js -> app.js -> the page's own
 *   <script>. Pages call start(), ask(), msg() etc., so app.js must come first.
 * GLOBALS pages rely on: sb, S, role, $, H, I, msg, ask, askText, D, nice, ago, tenure, ini, toEmail, start, EDIT, BIZ_TZ.
 * SECURITY: only the publishable key is used here. Real protection is Row Level
 *   Security in Supabase, not this file. Never put a secret key in any file.
 * DATES: Dates are approximate: P1 planning ~Nov 16-17 2026, P2 first app ~Nov 17, P3 fixes from QA testing ~Nov 17-19, P4 page split, popups, receipt page ~Nov 19-20. See README 'How dates are given'.
 * MORE: README.md (overview and rebuild), CODE_MAP.md (where each thing lives).
 */
/*
 * TOP BAR injected here so all pages share one copy. Order: app name, nav links,
 * profile button (right side, a classic layout: you asked for this [P3-P4]). It is hidden
 * until sign-in succeeds (start() shows it). SOURCE: MDN insertAdjacentHTML.
 */
document.body.insertAdjacentHTML("afterbegin",'<header><button class="hb noprint" id="hb" hidden aria-label="Menu" aria-expanded="false" aria-controls="nav"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg></button><a class="brand" href="index.html" style="color:inherit;text-decoration:none;font-weight:700;font-size:17px">Dog Kennel Assignment</a><nav id="nav"></nav><div class="pwrap noprint" id="pwrap" style="display:none"><button class="pfb" id="pfb" aria-label="Profile menu" aria-haspopup="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/></svg></button><div class="pmenu" id="pmenu"></div></div></header>');
/*
 * $ = short for document.querySelector. H = escapes text before it goes into HTML so
 * a name like <b>x</b> cannot inject markup (XSS). [P2]
 * SOURCE: OWASP XSS Prevention Cheat Sheet (escape &, <, >, quote characters).
 */
const $=s=>document.querySelector(s),H=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
/*
 * THE SUPABASE CLIENT. CONFIG comes from config.js (project URL + publishable key).
 * The publishable key is meant to be public ONLY because Row Level Security is on. [P2]
 * SOURCE: your Supabase > API Keys screen (Nov 17): "Publishable keys can be safely shared publicly".
 * supabase-js docs: https://supabase.com/docs/reference/javascript/initializing
 */
const sb=supabase.createClient(CONFIG.SUPABASE_URL,CONFIG.SUPABASE_KEY);
/*
 * S = shared state. sites/skus/sup are the dropdown lists loaded by loadData().
 * S.me = the signed-in user ({id,name}). S.lines = order lines being typed on log.html.
 * S.task = a pending task being turned into an order. role = admin, purchaser or site_staff.
 */
const S={sites:[],skus:[],sup:[],groups:[],task:null,lines:[]};let role="none";
let BIZ_TZ="America/Chicago";
/* [P7, Dec 14 2026] Business timezone picker (admin only, on the People page; shared here so any page can show the name). The choices are the US timezones; the database accepts any real name
 * (set_business_timezone, migration 011), and a name set by hand that is not in this list is shown as typed. */
const TZ_CHOICES=[["America/New_York","Eastern"],["America/Chicago","Central"],["America/Denver","Mountain"],["America/Phoenix","Arizona"],["America/Los_Angeles","Pacific"],["America/Anchorage","Alaska"],["Pacific/Honolulu","Hawaii"]];
const tzName=tz=>(TZ_CHOICES.find(c=>c[0]===tz)||[0,tz])[1];
const tzOptions=sel=>(TZ_CHOICES.some(c=>c[0]===sel)?TZ_CHOICES:TZ_CHOICES.concat([[sel,sel]])).map(c=>`<option value="${H(c[0])}"${c[0]===sel?" selected":""}>${H(c[1])}</option>`).join("");
async function bizTzSave(after){
  const tz=$("#tz").value,label=$("#tz").selectedOptions[0].text;
  if(tz===BIZ_TZ)return;
  if(!await ask("Change the business timezone to "+label+"?","This changes what \"today\" is for everyone, and the automatic send hour is then read in "+label+" time.",{ok:"Change timezone",safe:true})){$("#tz").value=BIZ_TZ;return}
  const r=await sb.rpc("set_business_timezone",{p_tz:tz});
  if(r.error){msg(nice(r.error,"save the timezone"),1);$("#tz").value=BIZ_TZ;return}
  BIZ_TZ=tz;msg("Business timezone set to "+label+".");if(after)after();
}
/*
 * Page intro line shown under the menu. You asked every page to explain what it is for (Part 14 test). [P3]
 */
const I=t=>`<p class="m" style="margin:0 0 12px">${t}</p>`;
/*
 * D = run a delete or update and CONFIRM something changed. WHY [P3]: with Row Level Security,
 * Supabase reports success even when a policy hides the row and 0 rows change. .select() returns the
 * affected rows, so an empty result means "blocked". Third argument z = message for that case.
 * SOURCE: Supabase docs, "Row Level Security" (silent zero-row updates) and delete()/select().
 */
async function D(q,c,z){const{data,error}=await q.select();if(error){msg(nice(error,c),1);return false}if(!data||!data.length){msg(z||"Nothing was deleted. You may not have permission to delete this.",1);return false}return true}
/*
 * IDLE SIGN-OUT [P5, Nov 25 2026]: part of the security work you asked for. If nothing is touched for CONFIG.IDLE_MINUTES (default 60),
 * the person is signed out and sent to the sign-in page with a note. Activity = mouse, keys, touch, scroll, click. Checked every 30 seconds.
 * It only runs once someone is signed in (S.me is set by start()). LIMIT: this is a browser timer, so it protects an unattended screen,
 * not a stolen password; Row Level Security and (planned) two-step verification do that. idleExpired(now) is separate so it can be tested.
 */
let lastActive=Date.now();
["mousemove","keydown","click","touchstart","scroll"].forEach(ev=>addEventListener(ev,()=>{lastActive=Date.now()},{passive:true}));
function idleExpired(now){const m=CONFIG.IDLE_MINUTES===undefined?60:CONFIG.IDLE_MINUTES;return m>0&&(now||Date.now())-lastActive>m*60000}
setInterval(async()=>{if(!S.me||!S.me.id)return;if(idleExpired()){await sb.auth.signOut();location.href="index.html?idle=1"}},30000);
/*
 * PEOPLE HELPERS [P5, Nov 25 2026] used by people.html and account.html.
 * ago(ts): "today", "yesterday", "12 days ago", "5 months ago", or "never" - friendlier than a raw timestamp and it makes a
 * person who has never signed in stand out. tenure(date): "2 years, 3 months" since the employment date. ini(name): initials for
 * the round avatar (no photos are stored, so nothing personal beyond the name is shown). All three are plain date maths, no library.
 */
function ago(ts){if(!ts)return"never";const d=Math.floor((Date.now()-new Date(ts))/864e5);if(d<=0)return"today";if(d===1)return"yesterday";if(d<45)return d+" days ago";if(d<700)return Math.round(d/30)+" months ago";return Math.round(d/365)+" years ago"}
function tenure(dt){if(!dt)return"";const a=new Date(dt),n=new Date();let m=(n.getFullYear()-a.getFullYear())*12+n.getMonth()-a.getMonth();if(n.getDate()<a.getDate())m--;if(m<1)return"just started";const y=Math.floor(m/12),r=m%12;return(y?y+" year"+(y===1?"":"s"):"")+(y&&r?", ":"")+(r?r+" month"+(r===1?"":"s"):"")}
function ini(n){const p=String(n||"?").trim().split(/\s+/);return((p[0]||"?")[0]+(p.length>1?p[p.length-1][0]:"")).toUpperCase()}
/*
 * PROFILE MENU open/close, and the global ENTER KEY rule below. [P3]
 * You asked: "anytime there is a button I want to press Enter". Rule: Enter inside a text/number/date box
 * clicks the nearest [data-enter] target, else the first enabled primary button in the same card or bar.
 * Excludes buttons, radios, checkboxes. Delete/edit icon buttons are never auto-clicked.
 */
/* HAMBURGER [P4, ~Nov 21 2026]: on phones (CSS shows the button under 800px wide) the nav links collapse into a
 * dropdown. WHY: you sent a phone screenshot where seven links wrapped into a tall block and pushed the profile icon
 * down; you asked for all options in a hamburger on every page. One change here covers every page because the bar is shared.
 * The nav and the profile menu close each other so only one is open. aria-expanded keeps screen readers informed (MDN ARIA). */
const closeNav=()=>{$("#nav").classList.remove("open");$("#hb").setAttribute("aria-expanded","false")};
$("#hb").onclick=e=>{e.stopPropagation();$("#pmenu").classList.remove("open");const o=$("#nav").classList.toggle("open");$("#hb").setAttribute("aria-expanded",o?"true":"false")};
/*
 * fitNav(): show the hamburger ONLY when the menu links genuinely do not fit on one line. [Nov 25 2026]
 * History: the first version switched at a fixed width (800px). On your computer the window was narrower than that in CSS pixels
 * (a Mac's browser zoom and window size count), so the hamburger showed even though all the links fit. A fixed number cannot know
 * your screen, zoom or how many links you have (admins also get People), so this MEASURES instead: it lays the links out normally,
 * and if any link wrapped onto a second line, or the bar grew tall, it adds class "compact" to the header (CSS then collapses the links
 * into the hamburger dropdown). Otherwise the hamburger stays hidden. It re-checks when the window is resized, when fonts finish loading,
 * and after sign-in builds the menu. SOURCE: MDN getBoundingClientRect and the resize event.
 */
function fitNav(){
  const h=document.querySelector("header"),nav=$("#nav"),hb=$("#hb");
  h.classList.remove("compact");closeNav();
  const links=Array.prototype.slice.call(nav.children);
  if(!links.length){hb.hidden=true;return}
  const t0=links[0].getBoundingClientRect().top;
  const wrapped=links.some(l=>l.getBoundingClientRect().top>t0+4)||h.offsetHeight>72;
  h.classList.toggle("compact",wrapped);hb.hidden=!wrapped;
}
let fitT;addEventListener("resize",()=>{clearTimeout(fitT);fitT=setTimeout(fitNav,120)});
if(document.fonts&&document.fonts.ready)document.fonts.ready.then(()=>{if($("#nav").children.length)fitNav()});
$("#pfb").onclick=e=>{e.stopPropagation();closeNav();$("#pmenu").classList.toggle("open")};
document.addEventListener("click",()=>{$("#pmenu").classList.remove("open");closeNav()});
/*
 * Capture of Escape (closes the menu) and Enter (see rule above). Selects are skipped on purpose: Enter
 * has its own meaning there. Table rows being edited set data-enter so Enter saves the row.
 */
document.addEventListener("keydown",e=>{
  if(e.key==="Escape"){$("#pmenu").classList.remove("open");closeNav()}
  if(e.key!=="Enter"||e.isComposing)return;
  const t=e.target;if(!t||t.tagName!=="INPUT"||["button","checkbox","radio","submit"].includes(t.type))return;
  const sc=t.closest("[data-enter],.card,.bar");if(!sc)return;
  const b=sc.dataset.enter?document.querySelector(sc.dataset.enter):(sc.querySelector("button.pri:not(:disabled)")||sc.querySelector("button:not(:disabled):not(.del):not(.xdel):not(.ed):not(.ed2)"));
  if(b&&!b.disabled){e.preventDefault();b.click()}
});
/*
 * msg() shows the green (ok) or red (bad) bar at the top for 5 seconds. [P3]
 * You asked for a green bar "Supplier added"; it moved to the top because the bottom was easy to miss.
 */
function msg(t,bad){const m=$("#msg");m.textContent=t;m.className=bad?"bad":"ok";setTimeout(()=>m.textContent="",5000)}
/*
 * nice() turns database errors into plain English. [P3]
 * Codes are PostgreSQL SQLSTATE: 23505 duplicate, 23514 check rule, 23503 linked record, 23502 required.
 * c = optional custom wording per call, e.g. {dup:"TEST-1 was already added."}.
 * A custom message raised by a database trigger (no "violates check constraint" text) is shown as-is,
 * because that is how the arrival-date rule explains itself. [P3, test 5.4]
 * SOURCE: https://www.postgresql.org/docs/current/errcodes-appendix.html
 */
function nice(e,c){c=c||{};const m=e.message||"";
  if(e.code==="23505")return c.dup||"That already exists.";
  if(e.code==="23514"){if(!/violates check constraint/.test(m))return m;const r=/constraint "([^"]+)"/.exec(m);return c.chk||("That value is not allowed"+(r?" (rule: "+r[1]+")":"")+". Please check what you typed.")}
  if(e.code==="23503")return c.fk||"That is linked to something that does not exist, or is still in use.";
  if(e.code==="23502")return "A required box was left empty.";
  if(/row-level security|permission denied/i.test(m))return "You do not have permission to do that.";
  return m}
/*
 * Pencil and trash icons (inline SVG, no image files or icon libraries needed).
 * Drawn as simple strokes; SOURCE: hand-written SVG paths, no library.
 */
const EDIT='<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4zM13 7l4 4"/></svg>';
/* ---------- On-screen confirmation window ---------- */
/*
 * ON-SCREEN CONFIRMATION [P4]: replaces the browser confirm() box (you asked for an on-screen popup).
 * ask(title, body, {info:true}) = single OK button; otherwise Cancel + red Delete. Returns a Promise<boolean>.
 * Cancel is focused first so pressing Enter by accident does not delete. Escape and clicking outside cancel.
 */
function ask(title,body,o){o=o||{};return new Promise(res=>{
  const d=document.createElement("div");d.className="ov";
  d.innerHTML=`<div class="mod" role="dialog" aria-modal="true"><h3>${H(title)}</h3>${body?`<p>${H(body)}</p>`:""}<div class="mb">${o.info?"":'<button id="mn">Cancel</button>'}<button id="my" class="${o.info||o.safe?"pri":"dng"}">${H(o.ok||(o.info?"OK":"Delete"))}</button></div></div>`;
  document.body.appendChild(d);
  const kd=e=>{if(e.key==="Escape"){e.stopPropagation();done(false)}};
  const done=v=>{d.remove();document.removeEventListener("keydown",kd,true);res(v)};
  document.addEventListener("keydown",kd,true);
  d.querySelector("#my").onclick=()=>done(true);const n=d.querySelector("#mn");if(n)n.onclick=()=>done(false);
  d.onclick=e=>{if(e.target===d)done(false)};(n||d.querySelector("#my")).focus();
})}

/*
 * askText(title, body, o) [P6, Dec 11 2026]: like ask() but with one typed field. Returns the typed string (it can be "" if OK is pressed
 * on an empty box) or null on Cancel, Escape or a click outside. Enter in the box = OK. o.ok = button text, o.ph = placeholder, o.auto =
 * autocomplete value (default "new-password": the field is used for a password someone ELSE will sign in with, so the browser must not
 * offer to save it as the admin's own). The text is returned exactly as typed (no trimming): callers decide what to refuse.
 * o.password = true hides what is typed (used to confirm deleting a layout). [Dec 27 2026]
 * ask() is separate on purpose: it is used by every page and stays untouched.
 */
function askText(title,body,o){o=o||{};return new Promise(res=>{
  const d=document.createElement("div");d.className="ov";
  d.innerHTML=`<div class="mod" role="dialog" aria-modal="true"><h3>${H(title)}</h3>${body?`<p>${H(body)}</p>`:""}<p><input id="mt" type="${o.password?"password":"text"}" autocomplete="${H(o.auto||"new-password")}" autocapitalize="none" spellcheck="false" placeholder="${H(o.ph||"")}" value="${H(o.value||"")}" style="width:100%;box-sizing:border-box"></p><div class="mb"><button id="mn">Cancel</button><button id="my" class="pri">${H(o.ok||"OK")}</button></div></div>`;
  document.body.appendChild(d);
  const t=d.querySelector("#mt");
  const kd=e=>{if(e.key==="Escape"){e.stopPropagation();done(null)}};
  const done=v=>{d.remove();document.removeEventListener("keydown",kd,true);res(v)};
  document.addEventListener("keydown",kd,true);
  t.onkeydown=e=>{if(e.key==="Enter"&&!e.isComposing){e.preventDefault();done(t.value)}};
  d.querySelector("#my").onclick=()=>done(t.value);d.querySelector("#mn").onclick=()=>done(null);
  d.onclick=e=>{if(e.target===d)done(null)};t.focus();
})}

/* ---------- Sign in, data loading, page start ---------- */
/*
 * Loads the sites list (People needs it for site assignments) and the business timezone.
 * [Dec 25 2026] Trimmed to the kennel pages: the order-tracker lists (SKUs, suppliers, product groups) were removed.
 */
async function loadData(){
  const r=await sb.from("sites").select("*").order("name");
  if(r.error)msg(nice(r.error),1);
  S.sites=r.data||[];
  const tz=await bizTz();if(tz)BIZ_TZ=tz;
}
// The business timezone from the database (migration 011). Silent on any error: the pages keep Central.
async function bizTz(){
  try{const r=await sb.rpc("get_business_timezone");return r.error||typeof r.data!=="string"||!r.data?null:r.data}catch(e){return null}
}
/*
 * Sign-in form [P2]. Enter key works through the global rule. After success the page reloads
 * so start() runs again with a session. SOURCE: supabase-js auth.signInWithPassword.
 */
/*
 * toEmail(u): turns what a person types into the address Supabase stores. [P5, ~Nov 21 2026]
 * "Maria" -> maria@<CONFIG.AUTH_DOMAIN>. Anything containing "@" is used as typed, so your own real-email admin
 * login keeps working. Lower-cased so "Maria" and "maria" are the same person. WHY not look the email up from the
 * username in the database: that needs a function callable by anyone, which lets strangers test which usernames exist.
 * The same function is used by people.html when creating accounts, so the two can never disagree.
 */
function toEmail(u){u=String(u||"").trim().toLowerCase();return u.indexOf("@")>=0?u:u+"@"+(CONFIG.AUTH_DOMAIN||"staff.dogstop.invalid")}
function login(){
  $("#app").innerHTML=`<div class="card" style="max-width:360px;margin:40px auto"><h2>Sign in</h2><div class="g" style="grid-template-columns:1fr"><label>Username<input id="em" type="text" autocapitalize="none" autocorrect="off" autocomplete="username"></label><label>Password<input id="pw" type="password" autocomplete="current-password"></label><button class="pri" id="in">Sign in</button></div></div>`;
  $("#in").onclick=async()=>{const u=$("#em").value.trim();if(!u||!$("#pw").value)return msg("Enter your username and password.",1);
    $("#in").disabled=true;
    const{error}=await sb.auth.signInWithPassword({email:toEmail(u),password:$("#pw").value});
    if(error){msg(/invalid login/i.test(error.message)?"Wrong username or password.":error.message,1);$("#in").disabled=false;return}
    await sb.rpc("record_login");   /* stamps last_login in the database; a failure here must never block sign-in */
    location.reload()};
  if(/[?&]idle=1/.test(location.search))msg("You were signed out because you were away for a while. Please sign in again.");
  $("#pwrap").style.display="none";$("#em").focus();
}
/*
 * start(page, fn) runs on every page: session check -> profile -> role gate -> menu -> data -> fn().
 * site_staff users are sent to sites.html if they open any other page (the database enforces the real limits).
 * S.me.name falls back to the user id in the profile menu (your instruction, Nov 19).
 */
async function start(page,fn){
  const{data:{session}}=await sb.auth.getSession();
  if(!session)return login();
  /* Profile read [P5]: asks for the new account columns first. If the database has not been migrated yet (error), it falls
   * back to the two old columns so the app keeps working during the upgrade. Run the database prompts BEFORE relying on People. */
  let pr=await sb.from("profiles").select("role,display_name,first_name,last_name,username,position,employment_date,last_login,is_active").eq("user_id",session.user.id).maybeSingle();
  if(pr.error)pr=await sb.from("profiles").select("role,display_name").eq("user_id",session.user.id).maybeSingle();
  const p=pr.data;
  if(p&&p.is_active===false){await sb.auth.signOut();login();msg("This account is turned off. Ask a manager.",1);return}
  role=p?p.role:"none";
  const full=p?((p.first_name||"")+" "+(p.last_name||"")).trim():"";
  S.me={id:session.user.id,name:full||(p&&p.display_name?p.display_name.trim():""),username:(p&&p.username)||"",p:p||{}};
  if(page==="people"&&role!=="admin")return location.replace("index.html");
  $("#nav").innerHTML=(role==="admin"?[["people","People"],["account","Account"]]:[["account","Account"]]).map(x=>`<a href="${x[0]}.html" class="${page===x[0]||(page==="site"&&x[0]==="sites")||(page==="scan"&&x[0]==="log")?"on":""}">${x[1]}</a>`).join("");
  $("#pmenu").innerHTML=`<div class="pn">${H(S.me.name||S.me.id)}</div><a href="account.html">Account</a><a href="#" id="out">Sign out</a>`;
  $("#pwrap").style.display="block";
  $("#out").onclick=async e=>{e.preventDefault();await sb.auth.signOut();location.href="index.html"};
  fitNav();   /* menu and profile button now exist: decide hamburger or full links */
  await loadData();fn();
}
