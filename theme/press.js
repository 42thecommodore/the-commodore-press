/* ===================== ENGINE ===================== */
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const EASE="cubic-bezier(.19,.9,.22,1)", EASE_IO="cubic-bezier(.62,.02,.2,1)";
/* The Press — Wing I, the titles — was retired on 2026-10-14. Its pages stay at t/<id>/ for
   anyone holding the link (build/pages.mjs marks them retired); the library itself is Lives and
   the Atlas. route() sends an old #press or #t/<id> address to the page that still holds it. */
const WINGS=[["home","Home"],["lives","Lives"],["atlas","The Atlas"],["colophon","Colophon"]];
let wing="home", searchFocus=null, readerFocus=null, current=null, currentKind=null, activeConst=null, activeRegion=null, selectedPerson=null;

/* ---------- derive ---------- */
PEOPLE.forEach((p,i)=>{p.id="p"+i;p.color=DCOLOR[p.domain];p.degree=0});
for(let i=0;i<PEOPLE.length;i++)for(let j=i+1;j<PEOPLE.length;j++)
  if(PEOPLE[i].p.some(x=>PEOPLE[j].p.includes(x))){PEOPLE[i].degree++;PEOPLE[j].degree++}
PRINCIPLES.forEach(pr=>pr.members=PEOPLE.filter(p=>p.p.includes(pr.id)));
const ACTIVE_PR=PRINCIPLES.filter(p=>p.members.length>=2);
const P_BY_ID=Object.fromEntries(PRINCIPLES.map(p=>[p.id,p]));
const DOM_BY_ID=Object.fromEntries(DOMAINS.map(d=>[d.id,d]));


/* ---------- cover art ---------- */
/* The pattern pressed into a cover: drawn once, in build/motif.mjs, shared with the entry pages. */
{{MOTIF_FN}}
function lifeBook(b){
  const plate=PLATES[b.id]?`<img class="cplate" src="${PLATES[b.id]}" alt="" loading="lazy">`:"";
  return `<div class="book">
    <div class="drop"></div><div class="topedge"></div><div class="pages"></div>
    <div class="spine" style="background:${b.spineC};color:${b.ink}"><span>${b.n}</span></div>
    <div class="face cover" style="background:${b.cover};color:${b.ink}">
      ${motifSVG(b.motif,b.accent)}<div class="gloss"></div>
      <div class="ct">${plate}<h4 class="ctitle">${b.n}</h4>
        <div class="cdiv" style="background:${b.accent}"></div>
        <div class="csub" style="color:${b.accent}">${b.field}</div></div>
      <div class="cfoot">Commodore Press</div>
    </div></div>`;
}
/* An entry's reading time, wherever the library prints it beside the entry: the shelf, search,
   the Captain of the day, the Log band. The number is b.mins, counted once at build by
   build/minutes.mjs, the count the reader and the entry page print; nothing here counts again.
   Data, so Plex Mono in its own case ("12 min"). tools/test-reading.mjs holds every Life's
   minutes on the shelf, in search and on the Captain to its own page's. */
const minsHTML=b=>b&&b.mins?`<span class="mins" data-mins="${b.mins}">${b.mins} min</span>`:"";

/* ---------- nav / router ---------- */
function renderNav(){
  document.getElementById("nav").innerHTML =
    WINGS.filter(w=>w[0]!=="home"&&w[0]!=="colophon").map(w=>`<button class="navbtn" data-w="${w[0]}" onclick="go('${w[0]}')">${w[1]}</button>`).join("")
    + (LOG.length?`<a class="navbtn solid" href="log/">The Log</a>`:"")
    + `<button class="navbtn" onclick="openSearch()" aria-label="Search the library" title="Search ( / )">Search</button>`
    // a word, and the mode it names: it was a ◐ labelled "night reading", which is the reader's
    // mode (body.night), not this one. Pressed means the lamps are lit.
    + `<button class="navbtn" id="themeBtn" onclick="toggleTheme()" aria-pressed="${document.body.classList.contains("dusk")}" title="Dim the house for reading after dark">Dusk</button>`;
}
function applyTheme(dark){
  document.body.classList.toggle("dusk",dark);
  const b=document.getElementById("themeBtn"); if(b)b.setAttribute("aria-pressed",String(dark));
}
function initTheme(){
  let pref=null; try{pref=localStorage.getItem("cp-theme")}catch(e){}
  const rt=document.documentElement.dataset?document.documentElement.dataset.theme:null;
  let dark; if(pref==="dark")dark=true; else if(pref==="light")dark=false;
  else if(rt==="dark")dark=true; else if(rt==="light")dark=false;
  else dark=false;   // everyone opens on paper; dusk is the reader's choice, never the device's (the colophon says the reading wings are set on paper)
  applyTheme(dark);
}
function toggleTheme(){
  const dark=!document.body.classList.contains("dusk");
  applyTheme(dark);
  lightTheHouse(dark);
  try{localStorage.setItem("cp-theme",dark?"dark":"light")}catch(e){}
}
/* THE LAMPS ARE LIT (motion rule 2). Pressing Dusk used to swap the colours and nothing was lit:
   the house was simply dark. Now the press lights it: a wave runs out from the switch, and each
   plate on screen (the faces, the Captain) and each book (its gloss and its edge) flares with
   lamplight as the wave reaches it, then settles to the dusk it already is. Pressed off, the
   lamps go out the other way, a gentler glow travelling back toward the switch. It plays once,
   from the press only (never on a page load from cp-theme: everyone opens on paper), only on
   what is on screen, never with reduced motion or while a reader is open, and is over in
   LAMPS.spread + LAMPS.flare ms. The walls change at once; only the objects carry the wave.
   npm run check holds all of it. */
const LAMPS={spread:700,flare:480,out:420};
let lampsNow=[];
function lightTheHouse(on){
  for(const a of lampsNow)a.cancel();lampsNow=[];
  if(reduce||!document.body.animate||document.getElementById("reader")?.classList.contains("on"))return;
  const sw=document.getElementById("themeBtn"),s=sw&&sw.getBoundingClientRect();if(!s||!s.width)return;
  const sx=s.left+s.width/2,sy=s.top+s.height/2,W=innerWidth,H=innerHeight;
  // read every box first, then write: one layout, and only what is on screen is lit
  const seen=[...document.querySelectorAll(".lit, .slot .book")].map(el=>{const r=el.getBoundingClientRect();
    if(!r.width||r.bottom<0||r.top>H||r.right<0||r.left>W)return null;
    const x=r.left+r.width/2,y=r.top+r.height/2;return {el,r,x,y,d:Math.hypot(x-sx,y-sy)}}).filter(Boolean);
  if(!seen.length)return;
  // the nearest lamp lights at once, so the press is answered within a frame; the farthest at LAMPS.spread
  const d0=Math.min(...seen.map(t=>t.d)),span=Math.max(1,Math.max(...seen.map(t=>t.d))-d0);
  const lamp="255,214,150",dur=on?LAMPS.flare:LAMPS.out,peak=on?1:.5;
  for(const {el,r,x,y,d} of seen){
    // the lamp lands on the edge facing the switch, the way the light arrives
    const mx=Math.min(96,Math.max(4,50+(sx-x)/r.width*40)).toFixed(0)+"%",my=Math.min(96,Math.max(4,50+(sy-y)/r.height*40)).toFixed(0)+"%";
    const k=(d-d0)/span,delay=(on?k:1-k)*LAMPS.spread,o={duration:dur,delay,easing:"ease-out"};
    const lampA=on?".72":".5",glow=[{offset:0,"--glare":lamp,"--glare-a":lampA,"--mx":mx,"--my":my},{opacity:peak,offset:.28},{offset:1,"--glare":lamp,"--glare-a":lampA,"--mx":mx,"--my":my}];
    // a light, never a shadow: the plate brightens as the lamp reaches it, and the lamp falls on it
    const up=on?[{filter:"brightness(1.2)",offset:.28}]:[{filter:"brightness(1.08)",offset:.28}];
    if(el.classList.contains("lit")){lampsNow.push(el.animate(glow,{...o,pseudoElement:"::after"}),el.animate(up,o))}
    else{const g=el.querySelector(".gloss");if(g)lampsNow.push(g.animate([{opacity:peak*.9,offset:.28}],o));
      for(const f of el.querySelectorAll(".cover,.spine"))lampsNow.push(f.animate(on?[{outlineColor:`rgb(${lamp})`,...up[0]}]:up,o))}
  }
  lampsNow.forEach(a=>a.finished.then(()=>{lampsNow=lampsNow.filter(b=>b!==a)},()=>{}));
}
// The front door lives at the bare address — the one the share card, the canonical link and
// every pasted URL name. "#home" still routes there; the house just never writes it.
function wingHash(w){return w==="home"?"":"#"+w}
function wingURL(w){return w==="home"?location.pathname+location.search:"#"+w}
function go(w,push){
  if(current)closeReader(false);
  closeDrawer();
  wing=w;
  document.querySelectorAll(".wing").forEach(s=>s.classList.toggle("on",s.dataset.wing===w));
  document.querySelectorAll("#nav .navbtn[data-w]").forEach(b=>b.setAttribute("aria-current",String(b.dataset.w===w)));
  document.body.classList.toggle("night",w==="atlas");
  if(push!==false&&location.hash!==wingHash(w))history.pushState({w},"",wingURL(w));
  document.title = (w==="home"?"The Commodore Press":(WINGS.find(x=>x[0]===w)[1]+" — The Commodore Press"));
  scrollTo({top:0,behavior:reduce?"auto":"smooth"});
  if(w==="atlas")requestAnimationFrame(atlasShown); // theme/atlas.js: re-measure the crossing once the wing is visible
  
}
function goTo(ref){
  const [w,id]=ref.split(":");
  if(w==="press")location.href="t/"+id+"/";   // a retired title: its own page still holds it
  else if(w==="lives"){go("lives");setTimeout(()=>openReader("lives",id),320)}
  else go(w);
}

/* ---------- front door ----------
   One screen that shows the method instead of describing it, then one band per wing showing
   what is actually in it, then the record of what the house got wrong. Everything is read
   from content/, so none of it can go stale. */
/* A life opens where the reader is. It used to switch to the Lives wing first: a face pressed
   1,147px down the front door opened over a shelf it had never seen, with the book "flying" from
   3,400px below the screen, and closing left the reader at the top of the Lives wing. */
function openLife(id,src){openReader('lives',id,src?{src}:undefined)}
/* Every entry opens from a real link to its own page — t/<id>/ or l/<id>/, written by
   build/pages.mjs — so a reader can open it in a new tab or copy it, and a crawler can follow
   it from the front door. A plain click stays in the library and opens the reader; a modified
   click is the browser's. `how` is lives (open the reader where you are), press (a retired title:
   its own page) or life (go
   to the Lives wing first). Until 2026-09-29 every book and face was a <button>: 144 of them,
   and not one link a reader could keep. `npm run check` now fails on an entry opened that way. */
function entryAttrs(how,id){return `href="${how==="press"?"t":"l"}/${id}/" data-open="${how}:${id}"`}
document.addEventListener("click",e=>{
  const a=e.target.closest&&e.target.closest("a[data-open]");
  if(!a||e.defaultPrevented||e.button||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
  e.preventDefault();
  // the first open waits for the entries' text; the pressed look holds until it is here (press.css)
  if(!libLoaded){a.setAttribute("aria-busy","true");loadLibrary().catch(()=>{}).then(()=>a.removeAttribute("aria-busy"))}
  const i=a.dataset.open.indexOf(":"),how=a.dataset.open.slice(0,i),id=a.dataset.open.slice(i+1);
  if(how==="life")openLife(id,a);else openReader(how,id,a.classList.contains("slot")?{src:a}:undefined);
});
const plateOrMark=(b,cls)=>PLATES[b.id]
  ? `<img class="${cls}" src="${PLATES[b.id]}" alt="" loading="lazy">`
  : `<span class="${cls} nomark" aria-hidden="true">{{MARK sw=0.9 pn}}</span>`;
const toCorrections=`href="#corrections" onclick="go('colophon');setTimeout(()=>document.getElementById('corrections').scrollIntoView(),60);return false;"`;
/* Captain of the day: one of the crew the editor picked in content/captains.json, in turn,
   changing at the reader's midnight. The card prints the person's own entry and nothing
   else: their act, in the entry's words, not a lesson drawn from them. */
function captainOfTheDay(){
  const crew=CAPTAINS.map(id=>LIVES.find(b=>b.id===id)).filter(Boolean);
  if(!crew.length)return null;
  const d=new Date(), day=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
  const cap=crew[day%crew.length];
  cap._next=crew[(day+1)%crew.length]; cap._crew=crew.length;
  return cap;
}
function captainHTML(b){
  return `<article class="captain" aria-labelledby="capN">
    <div class="sp-top"><span class="lbl q">Captain of the day</span><span class="sp-n">${b.years} · ${minsHTML(b)}</span></div>
    <a class="cap-plate lit" ${entryAttrs("life",b.id)} aria-label="Read the life of ${b.n}">${plateOrMark(b,"cap-img")}</a>
    <div class="cap-main"><h2 id="capN">${b.n}</h2><div class="sp-sub">${b.field}</div><p class="cap-ld">${b.lede}</p></div>
    <div class="cap-side">${b.keep?`<figure class="cap-keep"><p>${b.keep}</p><figcaption class="cap-by">— ${Reading.credit(b.n)}</figcaption></figure>`:""}<a class="sp-go" ${entryAttrs("life",b.id)}>Read the life →</a>
      ${b._crew>1?`<p class="watch">One of a crew of ${b._crew}, chosen by the editor. The watch changes at midnight; next, <a ${entryAttrs("life",b._next.id)}>${b._next.n}</a>.</p>`:""}</div>
  </article>`;
}
const bandHead=(tag,id,h,dek,go,link)=>`<div class="band-h"><div><h2 id="${id}">${h}</h2>${dek?`<p>${dek}</p>`:""}</div>`+
  (link?`<button class="band-go" onclick="${go}">${link}</button>`:"")+`</div>`;
/* One lesson from the Atlas, set beside the Life on the shelf who worked by it first — a
   different lesson each day. Until 2026-09-29 this band led with a maxim in large gold italic
   ("Follow your intuition") over four podcast notes: the one place on the front door where a
   reader met a line with no source, a scroll after being promised that every claim has one.
   The lesson is still the editor's note. What earns it the front door is the Life beside it,
   whose entry carries its sources and its dispute. Only a lesson a Life links to in its own
   `across` (atlas:<id>) can be picked, so nothing here guesses at a resemblance; and the Life's
   line is the house's, set in roman, never in italic beside a face where it would read as theirs. */
function lessonHTML(){
  const ports=[];
  for(const l of LIVES)for(const a of (l.across||[])){
    const pr=a.to.startsWith("atlas:")&&P_BY_ID[a.to.slice(6)]; if(!pr)continue;
    const t=a.txt.replace(/^—\s*/,"").replace(/^and\s+/i,"");   // written to follow a heading on the Life's page
    ports.push({l,pr,txt:t.charAt(0).toUpperCase()+t.slice(1)});
  }
  const L=PRINCIPLES.filter(pr=>ports.some(p=>p.pr===pr)); if(!L.length)return "";
  const d=new Date(), day=Math.floor(Date.UTC(d.getFullYear(),d.getMonth(),d.getDate())/86400000);
  const pr=L[day%L.length], names=pr.members.map(m=>m.name), more=names.length-3;
  const open=`href="#atlas/${pr.id}" onclick="go('atlas');setTimeout(()=>atlasRoute('${pr.id}'),120);return false;"`;
  return `<div class="fd-lesson">
      <div class="fl-idea"><div class="lbl">A lesson · in my notes on ${names.length} ${names.length===1?"person":"people"}</div>
        <p>${pr.name}</p>
        ${names.length?`<span class="fl-who">From ${names.slice(0,3).join(", ")}${more>0?` and ${more} more`:""}.</span>`:""}
        <a class="band-go" ${open}>Show it on the chart →</a></div>
      <div class="fl-lives"><div class="lbl">From the Lives shelf</div>
        ${ports.filter(p=>p.pr===pr).map(p=>`<a class="fl-life" ${entryAttrs("life",p.l.id)}><span class="lit">${plateOrMark(p.l,"fl-img")}</span><span><b>${p.l.n}</b><small>${p.l.years}</small><span class="fl-txt">${p.txt}</span></span></a>`).join("")}</div>
    </div>
    <p class="fc-foot">The lesson is my note of what they said, not their words. The Lives are entries, with their sources and the places they are argued.</p>`;
}
function renderFront(){
  /* The first screen is the shelf. It opened on a headline, two buttons and a strip of counts —
     any publication's first screen — with the shelf 1,501px down; then on the Press's 22 spines,
     with the faces 1,851px down and the Atlas 3,286px. The Press was retired on 2026-10-14 and
     the faces took its place. Of the counts only one proves anything, so it is the one kept, and
     it opens the record it counts. tools/test-reading.mjs holds the faces on the first screen at
     1440×900 and at 375×812. */
  const fresh=new Set(LIVES.slice(-4).map(b=>b.id));
  document.getElementById("frontShelf").innerHTML=
    `<div class="shelf-h"><p><b>{{W_LIVES_CAP}} lives, on one shelf.</b><span class="shelf-dek"> Pick a face. {{W_FAMOUS_CAP}} famous, {{N_OBSCURE}} you have never heard of, and the one book on each worth your time.</span></p>
      <button class="band-go" onclick="go('lives')">All lives →</button></div>
    <div class="wall">${LIVES.map(b=>`<a class="wface" ${entryAttrs("life",b.id)} aria-label="${b.n}, ${b.years}, number ${b.no}${fresh.has(b.id)?", new on the shelf":""}" title="№ ${b.no} · ${b.n} · ${b.years}">
        <span class="lit">${plateOrMark(b,"fp-img")}</span><span class="fn">${b.n}${fresh.has(b.id)?`<em class="nw">new</em>`:""}</span></a>`).join("")}</div>`;
  const latest=CORRECTIONS[CORRECTIONS.length-1];
  document.getElementById("tally").innerHTML=latest?
    `<a ${toCorrections}><b>${CORRECTIONS.length}</b> corrections so far. The latest: ${latest.t}&nbsp;<span class="arw">→</span></a>`:"";
  /* What this is, and what is in it: one plain line per part, under the shelf. Until this key,
     a first visitor met the nav words with no gloss, and on a phone the tagline that says
     whose library this is was hidden; each wing explained itself only once you had scrolled to
     it. Counts are filled by the build, never typed. tools/test-reading.mjs holds it. */
  const key=[
    ["#lives","go('lives')","Lives",`${LIVES.length} people. What each did, what it cost, and where it is still argued.<span class="key-you" id="keyYou"></span>`],
    ["#atlas","go('atlas')","The Atlas",`The people I learn from now, and the lessons I took from them, drawn as a sea chart.`],
    ...(LOG.length?[[`log/`,"","The Log","My own column. Signed, dated, and held to the same rules."]]:[]),
    ["#corrections",null,"Corrections","Each one dated, saying what the page got wrong and what it says now."]];
  document.getElementById("key").innerHTML=
    `<p class="key-h"><b>What this is.</b> A working library in {{W_WINGS}} wings, both about people, edited by {{EDITOR}}.</p>
    <ul>${key.map(([h,on,n,d])=>`<li><a ${on===null?toCorrections:`href="${h}"${on?` onclick="${on};return false;"`:""}`}><b>${n}</b><span>${d}</span></a></li>`).join("")}</ul>`;
  readTally();
  // the Atlas comes straight after the shelf: the people the house listens to now, beside the lives
  document.getElementById("atlasBand").innerHTML=
   `<section class="band night" aria-labelledby="bAtlas"><div class="wrap">
      ${bandHead("The Atlas","bAtlas","{{W_PEOPLE_CAP}} people, and what they taught me.",
        "Each island on the chart is one lesson; the people on it are the ones who taught it to me.","go('atlas')","Open the chart →")}
      ${lessonHTML()}
    </div></section>`;
  const cap=captainOfTheDay();
  document.getElementById("bridge").innerHTML=cap?captainHTML(cap):"";

  const last=CORRECTIONS.map((c,i)=>({c,n:i+1})).slice(-3).reverse();
  document.getElementById("bands").innerHTML=
   (LOG.length?`<section class="band logband" aria-labelledby="bLog"><div class="wrap">
      <div class="lbl">The Log · signed and dated</div>
      <a class="logpiece" href="log/${LOG[0].slug}/"><span class="lp-dt"><span class="dt">${LOG[0].date}</span> · ${minsHTML(LOG[0])}</span><h2 id="bLog">${LOG[0].title}</h2><p>${LOG[0].dek}</p><span class="band-go">Read it →</span></a>
    </div></section>`:"")+
   `<section class="band colo" aria-labelledby="bColo"><div class="wrap">
      <div class="colo-l"><figure class="seal">{{MARK size=56 sw=0.9 pn aria}}<figcaption>The press mark: a commodore’s broad pennant, over water.</figcaption></figure>
        <h2 id="bColo">How this house works.</h2><div id="coloFront"></div>
        <a class="band-go" href="#colophon" onclick="go('colophon');return false;">The whole colophon →</a></div>
      <div class="colo-r"><h3 class="colo-h3">The log of corrections</h3>
        <table class="log"><thead><tr><th scope="col">No.</th><th scope="col">Date</th><th scope="col">Entry</th></tr></thead>
        <tbody>${last.map(({c,n})=>`<tr><td class="no">${n}</td><td class="dt">${c.d}</td><td><a ${toCorrections}>${c.t}</a></td></tr>`).join("")}</tbody></table>
        <a class="band-go" ${toCorrections}>All ${CORRECTIONS.length} corrections →</a></div>
    </div></section>`;
  // The colophon's own paragraphs, copied from the colophon page at load, so the two can never disagree:
  // the method, and how the house is set and corrected.
  const colo=[...document.querySelectorAll('[data-wing="colophon"] .colophon .body > p')];
  document.getElementById("coloFront").innerHTML=[colo[0],colo[2]].filter(Boolean).map(p=>`<p>${p.innerHTML}</p>`).join("");

  document.getElementById("corrections").innerHTML=
    `<div class="lbl q" style="margin-bottom:10px">Corrections — kept visible</div>`+
    CORRECTIONS.map(c=>`<div style="margin-bottom:12px"><b>${c.t}</b> ${c.b} <span class="corr-d">${c.d}</span></div>`).join("");
  document.getElementById("stat").textContent=`${LIVES.length} lives · ${PEOPLE.length} people · ${PRINCIPLES.length} principles`;
}

/* ---------- lives shelf ---------- */
let livesFilter="all";
function renderLivesControls(){
  const fs=[["all","All lives"],["famous","The famous"],["obscure","The obscure but pivotal"]];
  document.getElementById("livesControls").innerHTML=
    fs.map(f=>`<button class="chip ${f[0]==="obscure"?"warn":""}" aria-pressed="${f[0]===livesFilter}" onclick="filterLives('${f[0]}')">${f[1]}</button>`).join("")
    +`<span class="spacer"></span>`+spineChip()
    +`<span class="count" id="livesCount"></span>`;
}
function filterLives(f){livesFilter=f;renderLivesControls();renderLivesShelf(true)}
function renderLivesShelf(anim){
  const shelf=document.getElementById("livesShelf"),prev=new Map();
  if(anim&&!reduce)shelf.querySelectorAll(".slot").forEach(s=>prev.set(s.dataset.id,s.getBoundingClientRect()));
  const list=LIVES.filter(b=>livesFilter==="all"||b.group===livesFilter);
  shelf.innerHTML=list.map((b,i)=>`<a class="slot" data-id="${b.id}" style="--i:${i}" ${entryAttrs("lives",b.id)} aria-label="Open ${b.n}">
      ${lifeBook(b)}<div class="meta"><h3>${b.n}</h3><p>№ ${b.no} · ${b.years}<span class="sep"> · </span>${minsHTML(b)}</p></div></a>`).join("");
  if(prev.size)slideFrom(shelf,prev);
  document.getElementById("livesCount").textContent=list.length+(list.length===1?" life":" lives");
  markRead();
}

/* ---------- reader ---------- */
/* The shelves carry each entry's card; the body — essay, timeline, figures, numbers, dispute,
   second thoughts, book, reading list — lives in LIBRARY_FILE, written beside the page by
   build/build.mjs, and is merged in the first time a reader reaches for a book or for search.
   Reading time (b.mins) is counted at build over the whole entry, by the entry pages' own count. */
let libLoaded=false, libLoading=null;
window.__library=data=>{
  for(const b of LIVES)Object.assign(b,data.lives[b.id]||{});
  libLoaded=true;
};
function loadLibrary(){
  if(libLoaded)return Promise.resolve();
  return libLoading||(libLoading=new Promise((res,rej)=>{
    const s=document.createElement("script");s.src=LIBRARY_FILE;s.async=true;
    s.onload=()=>libLoaded?res():rej(new Error("library.js ran without the entries"));
    s.onerror=()=>{libLoading=null;s.remove();rej(new Error("library.js did not load"))};
    document.head.appendChild(s);
  }));
}
/* a pointer over a book, a face or a link into one is the moment to fetch, so the text is
   usually in hand before the click lands */
{const warm=e=>{if(!libLoaded&&e.target.closest&&e.target.closest(".slot,.wface,.cap-plate,.sp-go,#nav,.rs-next,.watch"))loadLibrary().catch(()=>{})};
  addEventListener("pointerover",warm,{passive:true});addEventListener("focusin",warm);}
/* A portrait is a printed plate, and a plate catches the light. Until 2026-11-17 the 158 on the
   front door changed nothing under a pointer: the only hover rule on them was a dead filter left
   from when they rested grey. Now the lamp follows the pointer across the paper (--mx, --my) and
   the plate leans away from it a few degrees (--rx, --ry), the way a card gives under a finger;
   a press leans it further (press.css), and letting go springs it back. The light is in
   press.css; this only says where the pointer is. Reduced motion keeps the light, not the lean. */
{let raf=0,lit=null,pt=null;
  const place=()=>{raf=0;if(!lit||!pt)return;
    const r=lit.getBoundingClientRect();if(!r.width)return;
    const x=Math.min(1,Math.max(0,(pt.x-r.left)/r.width)),y=Math.min(1,Math.max(0,(pt.y-r.top)/r.height)),st=lit.style;
    st.setProperty("--mx",(x*100).toFixed(1)+"%");st.setProperty("--my",(y*100).toFixed(1)+"%");
    if(!reduce){st.setProperty("--ry",((x-.5)*-12).toFixed(2)+"deg");st.setProperty("--rx",((y-.5)*12).toFixed(2)+"deg")}};
  const rest=el=>{if(!el)return;for(const p of["--rx","--ry"])el.style.removeProperty(p)};
  const track=e=>{const el=e.target.closest&&e.target.closest(".lit");
    if(el!==lit){rest(lit);lit=el}
    pt={x:e.clientX,y:e.clientY};if(lit&&!raf)raf=requestAnimationFrame(place)};
  addEventListener("pointermove",track,{passive:true});
  addEventListener("pointerdown",track,{passive:true});
  addEventListener("pointerout",e=>{if(lit&&!lit.contains(e.relatedTarget)){rest(lit);lit=null}},{passive:true});
  // the plate comes back up past where it rested and settles, so the hand feels it give back
  addEventListener("pointerup",e=>{const el=e.target.closest&&e.target.closest(".lit");
    if(!el||reduce||!el.animate)return;
    el.animate([{scale:".96"},{scale:"1.045",offset:.4},{scale:".99",offset:.72},{scale:"1"}],{duration:520,easing:"cubic-bezier(.3,.7,.4,1)"})},{passive:true});}
/* THE WALL FEELS THE HAND (press.css, motion rule 3). The thing under the pointer leans and takes
   the lamp (a face, above; a book, tiltBooks); its neighbours, within reach, turn a little toward
   the pointer and catch the spill of that lamp, less the further away they are, so a hand moving
   over the wall passes like a lamp carried along a gallery, and over the Lives' shelf like one
   carried along the books. One field on two surfaces: FIELD is the rule, FIELDS says where it runs.
   `reach` scales FIELD.r to the thing's size (a book stands at about twice a face's pitch); `tip`
   is the sign of the vertical turn the thing under the hand already takes, so a neighbour answers
   the same way; `spot` is where the lamp's centre is said (a plate's ::after, a book's gloss), and
   both read --spill in press.css. Each centre is measured once per visit to its surface, in page
   coordinates, so scrolling does not re-measure: 157 books are read once, not on every move.
   Only where there is hover, never with reduced motion, and never in the spines view, where the
   books stand edge-out and do not turn (tiltBooks holds still there too). */
/* THE WALL HAS WEIGHT (motion rule 3). Until 2026-11-26 the field set where each thing should lean
   and a CSS transition eased it there, so a swipe across the wall and a slow drift felt the same.
   Now a hand moving fast gives what it passes a push in its direction of travel: a face swings on
   its nail (in its own plane, about the top of the frame), a book rocks on its spine, and a damped
   spring brings it back past rest once or twice, then still. A slow hand pushes nothing (`slow`,
   px/ms). The spring runs on its own frame loop that exists only while something is moving: when
   every angle and speed is under `rest`, the loop stops and the inline rotate is removed, so at
   rest nothing runs but the Captain's breath (rule 4). `max` caps the swing below the 6° the face
   under the hand leans, and with FIELD.lean below the 9° a book under the hand turns; `damp` ≥ 6.5
   settles it within 1.2s (the envelope e^(-damp·t/2) falls to 2% by 7.8/damp seconds). The swing
   writes `rotate` and `translate`, not `transform`, so the lean's transition never smooths the
   spring away. One spring for the wall, the shelf and the phone. Never with reduced motion. */
const SPRING={k:140,damp:7.2,max:3.5,kick:11,slow:.5,rest:.03};
const swing=(()=>{const on=new Map();let raf=0,last=0;
  const still=el=>{on.delete(el);el.style.removeProperty("rotate");el.style.removeProperty("translate")};
  const step=t=>{const dt=last?Math.min(.034,(t-last)/1000):1/60;last=t;
    for(const [el,s] of on){s.w+=(-SPRING.k*s.a-SPRING.damp*s.w)*dt;s.a+=s.w*dt;
      if(Math.abs(s.a)>SPRING.max){s.a=Math.sign(s.a)*SPRING.max;s.w*=-.5}   // the nail holds: never past max
      if(Math.abs(s.a)<SPRING.rest&&Math.abs(s.w)<SPRING.rest*20){still(el);continue}
      if(s.z){const r=s.a*Math.PI/180,h=s.h/2;   // about the nail at the top of the frame, not the plate's centre
        el.style.rotate=s.a.toFixed(2)+"deg";el.style.translate=`${(-h*Math.sin(r)).toFixed(2)}px ${(-h*(1-Math.cos(r))).toFixed(2)}px`}
      else el.style.rotate="y "+s.a.toFixed(2)+"deg"}
    if(on.size)raf=requestAnimationFrame(step);else{raf=0;last=0}};   // settled: the loop ends here
  /* push el with the hand's speed along the row, vx in px/ms, k its nearness 0–1; z: hung on a nail
     (a face, of height h) or turning on its spine (a book). A push only ever adds speed in its own
     direction, so a hand that lingers does not keep winding it up. */
  return (el,vx,k,z,h)=>{if(reduce)return;const v=Math.abs(vx)-SPRING.slow;if(v<=0||k<=0)return;
    const w=-Math.sign(vx)*Math.min(SPRING.max*16,SPRING.kick*v*k);
    const s=on.get(el)||{a:0,w:0,z,h};if(Math.abs(s.w)>=Math.abs(w)&&Math.sign(s.w)===Math.sign(w))return;
    s.w=w;on.set(el,s);if(!raf)raf=requestAnimationFrame(step)}})();
/* how fast the hand is going along the row, px/ms, smoothed over a frame or two; a pause resets it */
const pace=()=>{let x=0,t=0,v=0;return (nx,nt)=>{const dt=nt-t;v=t&&dt>0&&dt<100?v*.4+.6*(nx-x)/dt:0;x=nx;t=nt;return v}};
const FIELD={r:260,lean:5,spill:.6};
if(!reduce&&matchMedia("(hover:hover)").matches){
  const FIELDS=[{on:".wall",hand:".wface .lit",el:h=>h,reach:1,tip:1,hung:1,spot:el=>[el,"--mx","--my"]},
    {on:".shelf",hand:".slot",el:h=>h.querySelector(".book"),reach:2.5,tip:-1,spot:el=>[el.querySelector(".gloss")||el,"--gx","--gy"],
     still:()=>document.body.classList.contains("spines")}];
  let surf=null,spec=null,things=[],on=new Set(),raf=0,pt=null,vx=0;const speed=pace();
  const edge=v=>Math.min(96,Math.max(4,v));
  const measure=(w,s)=>{surf=w;spec=s;things=[...w.querySelectorAll(s.hand)].map(h=>{const el=s.el(h);if(!el)return null;
    const r=el.getBoundingClientRect(),b=h.getBoundingClientRect();
    return {el,spot:s.spot(el),x:r.left+scrollX+r.width/2,y:r.top+scrollY+r.height/2,w:r.width,h:r.height,
      l:b.left+scrollX,t:b.top+scrollY,R:b.right+scrollX,B:b.bottom+scrollY}}).filter(Boolean)};
  const calm=f=>{for(const p of["--fx","--fy","--spill"])f.el.style.removeProperty(p);on.delete(f)};
  const quiet=()=>{for(const f of[...on])calm(f)};
  const place=()=>{raf=0;if(!pt||!spec)return;
    if(spec.still&&spec.still()){quiet();return}
    const now=new Set(),R=FIELD.r*spec.reach,P=R/2;
    for(const f of things){const dx=pt.x-f.x,dy=pt.y-f.y,d=Math.hypot(dx,dy);
      if(d<P)swing(f.el,vx,1-d/P,spec.hung,f.h);   // the hand's weight: what it passes swings after it
      if(d>=R||(pt.x>=f.l&&pt.x<f.R&&pt.y>=f.t&&pt.y<f.B))continue;   // out of reach, or under the hand itself
      const k=(1-d/R)**1.3,st=f.el.style,[sp,sx,sy]=f.spot;
      st.setProperty("--fy",(-dx/d*FIELD.lean*k).toFixed(2)+"deg");st.setProperty("--fx",(spec.tip*dy/d*FIELD.lean*k).toFixed(2)+"deg");
      // the lamp lands on the edge nearest the hand, not off it: at -29% a neighbour's light fell beside the plate
      sp.style.setProperty(sx,edge(50+dx/f.w*100).toFixed(0)+"%");sp.style.setProperty(sy,edge(50+dy/f.h*100).toFixed(0)+"%");
      st.setProperty("--spill",(FIELD.spill*k).toFixed(3));now.add(f)}
    for(const f of on)if(!now.has(f))calm(f);on=now};
  addEventListener("pointermove",e=>{let w=null,s=null;
    if(e.target.closest)for(const x of FIELDS)if((w=e.target.closest(x.on))){s=x;break}
    if(!w){if(on.size){pt=null;quiet()}surf=null;return}   // the hand has gone: the next visit measures afresh
    if(w!==surf||!things.length||!things[0].el.isConnected){quiet();measure(w,s)}
    // not pageX: an event a script makes reports pageX without the scroll
    pt={x:e.clientX+scrollX,y:e.clientY+scrollY};vx=speed(pt.x,e.timeStamp);if(!raf)raf=requestAnimationFrame(place)},{passive:true});
  addEventListener("resize",()=>{surf=null},{passive:true});
}
/* THE WALL FEELS THE FINGER (motion rule 3, on a phone). With no hover the field above never
   runs, and a phone's wall was dead but for the face pressed. So while a finger is on the wall,
   the lamp stands where the finger is and the faces passing under it, as the wall scrolls,
   catch its spill and turn toward it; lifted, they settle back on --ease. Each face's place in
   the wall is measured once per touch; a frame reads only the wall's box and scroll, then writes,
   so a sideways scroll is never made to wait on layout. Every listener is passive. Never with
   reduced motion. */
const TOUCH={r:200,lean:5,spill:.6};
if(!reduce&&!matchMedia("(hover:hover)").matches){
  let wall=null,faces=[],on=new Set(),raf=0,pt=null,speed=pace();
  const clamp=v=>Math.min(96,Math.max(4,v));
  const calm=f=>{for(const p of["--fx","--fy","--spill"])f.el.style.removeProperty(p);on.delete(f)};
  const place=()=>{raf=0;if(!pt||!wall)return;const b=wall.getBoundingClientRect(),sx=wall.scrollLeft,now=new Set(),P=TOUCH.r/2;
    const vx=speed(pt.x-b.left+sx,performance.now());   // the finger's pace across the faces, the wall's scroll included
    for(const f of faces){const dx=pt.x-(b.left+f.x-sx),dy=pt.y-(b.top+f.y),d=Math.hypot(dx,dy);
      if(d<P)swing(f.el,vx,1-d/P,1,f.h);
      if(d>=TOUCH.r||(Math.abs(dx)<f.w/2&&Math.abs(dy)<f.h/2))continue;   // out of reach, or under the finger itself
      const k=(1-d/TOUCH.r)**1.3,st=f.el.style;
      st.setProperty("--fy",(-dx/d*TOUCH.lean*k).toFixed(2)+"deg");st.setProperty("--fx",(dy/d*TOUCH.lean*k).toFixed(2)+"deg");
      // the lamp lands on the plate's edge nearest the finger, not off it: a phone's faces sit a column apart
      st.setProperty("--mx",clamp(50+dx/f.w*100).toFixed(0)+"%");st.setProperty("--my",clamp(50+dy/f.h*100).toFixed(0)+"%");
      st.setProperty("--spill",(TOUCH.spill*k).toFixed(3));now.add(f)}
    for(const f of on)if(!now.has(f))calm(f);on=now};
  const ask=()=>{if(pt&&!raf)raf=requestAnimationFrame(place)};
  const at=e=>{const t=e.touches[0];if(t)pt={x:t.clientX,y:t.clientY};ask()};
  addEventListener("touchstart",e=>{const w=e.target.closest&&e.target.closest(".wall");if(!w){pt=null;return}
    if(w!==wall||!faces.length||!faces[0].el.isConnected){wall=w;const b=w.getBoundingClientRect(),sx=w.scrollLeft;
      faces=[...w.querySelectorAll(".wface .lit")].map(el=>{const r=el.getBoundingClientRect();
        return {el,x:r.left-b.left+sx+r.width/2,y:r.top-b.top+r.height/2,w:r.width,h:r.height}})}
    at(e)},{passive:true});
  addEventListener("touchmove",e=>{if(pt)at(e)},{passive:true});
  addEventListener("scroll",ask,{passive:true,capture:true});   // the wall carries faces under a finger that has stopped
  const lift=()=>{pt=null;speed=pace();for(const f of[...on])calm(f)};
  addEventListener("touchend",e=>{if(!e.touches.length)lift()},{passive:true});
  addEventListener("touchcancel",lift,{passive:true});
}
/* Read next: the first entry this one reads across to — a link that exists because the two
   argue (PUBLISHING.md) — and the next on the shelf only when there is none. Same choice as
   readNext() in build/pages.mjs. */
function readNextHTML(kind,b,next){
  let n=null;
  for(const a of b.across||[]){const [w,id]=a.to.split(":"),t=w==="lives"&&LIVES.find(x=>x.id===id);
    if(t){n={kind:w,b:t,why:a.txt};break}}
  if(!n)n={kind,b:next,why:""};
  return `<a class="rs-next" ${entryAttrs(n.kind,n.b.id)}>
    <span class="rs-nk lbl">${n.why?"Read next":"Next on the shelf"}</span><span class="rs-nt">${n.b.n}</span>
    ${n.why?`<span class="rs-nd">${n.why.replace(/^\s*[—–-]\s*/,"")}</span>`:""}
    <span class="rs-nm"><span>Lives · ${n.b.mins} min</span><b>Read →</b></span></a>`;
}
/* Entries this browser has finished get a mark on the shelf (Reading.memory, theme/reading.js).
   held: the life the reader is closing. If it was finished during this open (unmarked until now),
   its mark and its count are held back and returned, for stampHome to press in once the book is home. */
function markRead(held){
  let fresh=null;
  document.querySelectorAll("#livesShelf .slot").forEach(s=>{const d=Reading.memory.done("l/"+s.dataset.id);
    if(d&&held&&s.dataset.id===held&&!s.classList.contains("read"))fresh=s;else s.classList.toggle("read",d)});
  readTally(fresh&&held);
  return fresh;
}
/* A LIFE FINISHED IS STAMPED. Closing a life finished in this open sends its book home, and once it
   has landed (never mid-air) the read mark is pressed into it: the book, or the face it flew back
   to, gives and springs back once, the mark inks in, and the key's tally ticks over. Never on load,
   never for a life already finished, never for a reader who asked for less motion: then the mark
   is simply there. Nothing is stored for it; the shelf's own class is the memory of what was marked. */
const STAMP_MS=560;
function stampHome(slot,id,face){
  const f=flight&&flight.id===id&&flight.dir==="out"?flight:null;
  const land=()=>{
    slot.classList.add("read");readTally();
    if(reduce||!f||current===id)return;   // no flight home, or the reader took it back: the mark simply appears
    const pic=portraitOf(face),on=pic&&f.hidden.includes(pic)?face:f.hidden.includes(slot.querySelector(".book"))?slot:face||slot;
    if(!on.offsetParent)return;
    on.classList.add("stamp");setTimeout(()=>on.classList.remove("stamp"),STAMP_MS+120);
  };
  f?f.anims[0].finished.then(land,land):land();
}
/* The reader's own tally, in the key's Lives line: what this browser has finished and is partway
   through, counted from the same memory as the shelf's marks. A first visitor sees nothing, so the
   door's one public count stays the corrections. Only lives on the shelf count; a retired title's
   page remembers too, but it is not one of the "people" the line counts. */
function readTally(held){
  const el=document.getElementById("keyYou");if(!el)return;
  let done=0,part=0;
  for(const b of LIVES){const r=Reading.memory.get("l/"+b.id);if(!r)continue;if(r.d&&b.id!==held)done++;else if(r.p>0)part++}
  el.textContent=done===LIVES.length?" You have finished every one."
    :done&&part?` You have finished ${done} of them, and are partway through ${part}.`
    :done?` You have finished ${done} of them.`
    :part?` You are partway through ${part} of them.`:"";
}
function acrossHTML(b){
  if(!b.across||!b.across.length)return "";
  return `<section class="sec" id="s-across"><h4>Reads across to</h4>`+
    b.across.map(a=>`<div class="across"><a onclick="goTo('${a.to}')">${a.label}</a> ${a.txt}</div>`).join("")+`</section>`;
}
const MONTHS_LONG=["January","February","March","April","May","June","July","August","September","October","November","December"];
function longDate(d){const [y,m,day]=d.split("-").map(Number);return `${day} ${MONTHS_LONG[m-1]} ${y}`}
function readerHTML(kind,b){
  // only Lives open in the library now; a retired title is read on its own page (t/<id>/)
  const uni = LIVES, idx = uni.findIndex(x=>x.id===b.id);
  const prev = uni[(idx-1+uni.length)%uni.length], next = uni[(idx+1)%uni.length];
  const mins = b.mins;
  const title = b.n, sub = b.field+" · "+b.place;
  const S=[], toc=[];
  S.push(`<section class="sec" id="s-essay"><div class="copy">${b.copy.map(p=>`<p>${p}</p>`).join("")}</div></section>`);
  toc.push(["s-essay","Essay"]);
  if(b.timeline){S.push(`<section class="sec" id="s-timeline"><h4>How it happened</h4><ol class="tl">${b.timeline.map((t,i)=>`<li><span class="y">${t.y}</span><span class="t">${t.t}</span></li>`).join("")}</ol></section>`);toc.push(["s-timeline","Timeline"])}
  if(b.figures){S.push(`<section class="sec" id="s-figures"><h4>Who did the work</h4><div class="figs">${b.figures.map(f=>`<div><b>${f.n}</b><span>${f.d}</span></div>`).join("")}</div></section>`);toc.push(["s-figures","Figures"])}
  if(b.facts){S.push(`<section class="sec" id="s-numbers"><h4>By the numbers</h4><div class="facts">${b.facts.map(f=>`<div><b>${f.b}</b><span>${f.s}</span></div>`).join("")}</div></section>`);toc.push(["s-numbers","Numbers"])}
  if(b.bio){S.push(`<section class="sec" id="s-bio"><h4>${b.bio.u?"Where to start":"The definitive biography"}</h4><div class="biobox"><div class="t">${b.bio.t}</div><div class="a">${b.bio.a}${b.bio.y?` · ${b.bio.y}`:""}</div><div class="w">${b.bio.why}</div>${b.bio.u?`<a class="bookfind" href="${b.bio.u}" target="_blank" rel="noopener">Read it ↗</a>`:`<a class="bookfind" href="https://search.worldcat.org/search?q=${encodeURIComponent(b.bio.t.replace(/<[^>]*>/g,"")+" "+b.bio.a)}" target="_blank" rel="noopener">Find the book — WorldCat ↗</a>`}</div></section>`);toc.push(["s-bio","The book"])}
  // Listen: the episode's title is the link, in Garamond; the show is a name; number and date are data
  if(b.listen&&b.listen.length){S.push(`<section class="sec" id="s-listen"><h4>Listen</h4><ul class="reading listen">${b.listen.map(e=>{const m=[e.n&&`№ ${e.n}`,e.d&&longDate(e.d)].filter(Boolean).join(" · ");return `<li><a href="${e.u}" target="_blank" rel="noopener"><div class="row"><span class="t">${e.ep}</span><span class="a"><span class="sh">${e.show}</span>${m?`<span class="ld"> · ${m}</span>`:""} ↗</span></div>${e.why?`<div class="why">${e.why}</div>`:""}</a></li>`}).join("")}</ul></section>`);toc.push(["s-listen","Listen"])}
  if(b.corrected&&b.corrected.length){S.push(`<section class="sec" id="s-corrected"><h4>Corrected</h4><div class="corrbox">${b.corrected.map(n=>{const c=CORRECTIONS[n-1];return c?`<div><b>№ ${n} · ${c.d} · ${c.t}</b><span>${c.b}</span></div>`:""}).join("")}</div></section>`);toc.push(["s-corrected","Corrected"])}
  if(b.contested){S.push(`<section class="sec" id="s-contested"><h4>Where it is contested</h4><div class="quoteblock">${b.contested}</div></section>`);toc.push(["s-contested","Contested"])}
  if(b.changed){S.push(`<section class="sec" id="s-changed"><h4>What I changed my mind about</h4><div class="quoteblock">${b.changed}</div></section>`);toc.push(["s-changed","Second thoughts"])}
  if(b.keep){S.push(`<section class="sec" id="s-keep"><h4>If you keep one line</h4><div class="keepbox">${b.keep}</div><button class="rs-lineshare" type="button" onclick="shareLine('l','${b.id}',this)">Share this line ↗</button></section>`);toc.push(["s-keep","Take this"])}
  if(b.across){S.push(acrossHTML(b));toc.push(["s-across","Across"])}
  if(b.reading){S.push(`<section class="sec" id="s-reading"><h4>Go to the source</h4><ul class="reading">${b.reading.map(r=>`<li><a href="${r.u}" target="_blank" rel="noopener"><div class="row"><span class="t">${r.t}</span><span class="a">${r.a} ↗</span></div>${r.why?`<div class="why">${r.why}</div>`:""}</a></li>`).join("")}</ul></section>`);toc.push(["s-reading","Sources"])}

  const plate = (PLATES[b.id]
    ? (b.plateOf
      ? `<figure class="plate"><img src="${PLATES[b.id]}" alt="${b.plateOf.replace(/"/g,"&quot;")}"><figcaption class="obj">${b.plateOf}</figcaption></figure>`
      : `<figure class="plate"><img src="${PLATES[b.id]}" alt="Portrait of ${b.n}"><figcaption class="lbl">${b.n}</figcaption></figure>`)
    : `<figure class="plate mark">{{MARK size=84 sw=0.8 pn aria opacity=0.7}}<figcaption class="lbl">No portrait — see colophon</figcaption></figure>`);
  return `<div class="wrap">
    <div class="rbar">
      <button class="back" onclick="closeReader()"><span class="arw">←</span> All lives</button>
      <div class="rtools"><span class="rs-left" id="rleft" data-mins="${mins}">${mins} min read</span><button class="rs-go" type="button" onclick="shareEntry('l','${b.id}',this)">${SHARE_ICON}Share</button></div>
      <div class="nav"><button onclick="step(-1)" aria-label="Previous">‹</button><button onclick="step(1)" aria-label="Next">›</button></div>
    </div>
    <div class="rgrid">
      <div><div class="rail">
        <div class="rbook">${lifeBook(b)}</div>
        <div class="rmeta">
          <div><b class="lbl">Field</b><span>${b.field}</span></div>
          <div><b class="lbl">Lived</b><span>${b.years}</span></div>
          <div><b class="lbl">Life</b><span>№ ${b.no}</span></div>
          <div><b class="lbl">Reading</b><span>${mins} min</span></div>
        </div>
        <nav class="toc">${toc.map(t=>`<a href="#" data-sec="${t[0]}" onclick="gotoSec('${t[0]}');return false;">${t[1]}</a>`).join("")}</nav>
      </div></div>
      <div class="rbody">
        ${b.claim?`<p class="claim">${b.claim}</p>`:`<p class="claim">№ ${b.no} · ${b.group==="obscure"?"The obscure but pivotal":"The famous"}</p>`}
        <h1>${title}</h1>
        <p class="sub">${sub}</p>
        ${plate}
        <p class="lede">${b.lede}</p>
        ${S.join("")}
        <section class="rs-end" id="rend" aria-label="Share this entry">
          <div class="rs-fin lbl">End of entry</div>
          <h3>${title}</h3>
          <p>${END_LINE}</p>
          <div class="rs-row"><button class="rs-b rs-main" type="button" onclick="shareEntry('l','${b.id}',this)">Share this entry</button><a class="rs-b" href="l/${b.id}/">Open as its own page ↗</a></div>
          ${readNextHTML(kind,b,next)}
        </section>
        <div class="endnav">
          <a ${entryAttrs(kind,prev.id)}><small class="lbl">← Previous</small><em>${prev.n}</em></a>
          <a ${entryAttrs(kind,next.id)}><small class="lbl">Next →</small><em>${next.n}</em></a>
        </div>
      </div>
    </div></div>`;
}
let readerIO,readProg;
function wireReader(){
  const reader=document.getElementById("reader"),links=[...document.querySelectorAll(".toc a")];
  if(readerIO)readerIO.disconnect();
  readerIO=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting)links.forEach(a=>a.classList.toggle("on",a.dataset.sec===e.target.id))}),
    {root:reader,rootMargin:"-12% 0px -72% 0px",threshold:0});
  document.querySelectorAll("#sheet .sec").forEach(s=>readerIO.observe(s));
  if(links[0])links[0].classList.add("on");
  reader.onscroll=onReaderScroll; railScroll();
  if(readProg)readProg.destroy();
  const left=document.getElementById("rleft");
  const k="l",meta=entryMeta(k,current);
  readProg=Reading.progress({scroller:reader,start:document.querySelector("#sheet .rbody h1"),resumeBefore:document.querySelector("#sheet .rbody .lede"),end:document.getElementById("rend"),
    mins:+left.dataset.mins,label:left,bar:document.getElementById("rprog"),key:k+"/"+current,theme:meta&&meta.theme});
}
function onReaderScroll(){
  const r=document.getElementById("reader");
  const bar=r.querySelector(".rbar"); if(bar)bar.classList.toggle("float",r.scrollTop>24);
  railScroll();
}
let railRaf=0;
function railScroll(){
  if(reduce||railRaf)return;
  railRaf=requestAnimationFrame(()=>{railRaf=0;
    const bk=document.querySelector("#reader .rbook .book");
    if(!bk||bk.classList.contains("track"))return;
    const p=Math.min(1,document.getElementById("reader").scrollTop/900);
    bk.style.setProperty("--ry",(21-p*13).toFixed(2)+"deg");
    bk.style.setProperty("--rx",(4-p*3).toFixed(2)+"deg")});
}
function gotoSec(id){const el=document.getElementById(id);if(el)document.getElementById("reader").scrollTo({top:el.offsetTop-70,behavior:reduce?"auto":"smooth"})}
/* A filter reshuffles the shelf: books already on it slide to their new places, new ones rise in. */
function slideFrom(shelf,prev){
  shelf.querySelectorAll(".slot").forEach(s=>{const o=prev.get(s.dataset.id);if(!o)return;
    s.style.animation="none";const n=s.getBoundingClientRect(),dx=o.left-n.left,dy=o.top-n.top;
    if(Math.abs(dx)<1&&Math.abs(dy)<1)return;
    s.animate([{transform:`translate(${dx}px,${dy}px)`},{transform:"none"}],{duration:560,easing:EASE})});
}
/* The book follows the mouse: it turns toward the pointer and the gloss moves with it. */
function tiltBooks(){
  if(reduce||!matchMedia("(hover:hover)").matches)return;
  document.addEventListener("pointermove",e=>{
    const slot=e.target.closest&&e.target.closest(".shelf .slot");
    document.querySelectorAll(".shelf .book.track").forEach(bk=>{if(!slot||!slot.contains(bk)){bk.classList.remove("track");bk.style.removeProperty("--ry");bk.style.removeProperty("--rx")}});
    if(!slot||document.body.classList.contains("spines"))return;
    const bk=slot.querySelector(".book");if(!bk)return;
    const r=slot.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    bk.classList.add("track");
    bk.style.setProperty("--ry",(10+(x-.5)*-18).toFixed(1)+"deg");
    bk.style.setProperty("--rx",((y-.5)*-8).toFixed(1)+"deg");
    const g=bk.querySelector(".gloss");if(g){g.style.setProperty("--gx",(x*100).toFixed(0)+"%");g.style.setProperty("--gy",(y*100).toFixed(0)+"%")}
  },{passive:true});
}
tiltBooks();
/* Opening a title: the book lifts off the shelf and flies to its place in the reader; closing sends it back. */
let flight=null;   // the book in the air: {dir, id, anims, hidden}
function launch(dir,id,wrap,anims,hidden){
  const f={dir,id,anims,hidden};flight=f;
  const done=()=>{f.hidden.forEach(el=>el.style.opacity="");wrap.remove();if(flight===f)flight=null};
  anims[0].finished.then(done).catch(done);
}
/* A book in the air can be called back: it turns round where it is and goes home along the
   path it came, instead of a second book setting off while the first still flies. */
function recall(dir,id,hide){
  const f=flight;if(!f)return false;
  if(f.dir===dir||f.id!==id){f.anims.forEach(x=>x.finish());return false}
  f.dir=dir;if(hide){hide.style.opacity="0";f.hidden.push(hide)}
  f.anims.forEach(x=>x.playbackRate=-x.playbackRate);return true;   // the rate, not reverse(): it turns at once, from where it is
}
function flyIn(slot,kind){
  const target=document.querySelector("#sheet .rbook"),sBook=slot&&slot.querySelector(".book");
  if(!target||!sBook)return;
  if(recall("in",slot.dataset.id,target))return;
  const sr=slot.getBoundingClientRect(),tr=target.getBoundingClientRect();
  if(sr.bottom<0||sr.top>innerHeight)return;   // a book the reader cannot see does not fly in from off the page
  const fw=slot.clientWidth,fh=sBook.offsetHeight,tw=tr.width;
  if(!fw||!tw)return;
  const cs=getComputedStyle(sBook);
  const ry0=(cs.getPropertyValue("--ry")||"26deg").trim()||"26deg", rx0=(cs.getPropertyValue("--rx")||"3deg").trim()||"3deg";
  const wrap=document.createElement("div");wrap.className="ghostwrap";
  wrap.style.cssText=`left:${sr.left}px;top:${sr.top}px;width:${fw}px;height:${fh}px`;
  const clone=sBook.cloneNode(true);clone.classList.remove("track");clone.style.transform="none";wrap.appendChild(clone);
  document.getElementById("flip").appendChild(wrap);target.style.opacity="0";
  const s=tw/fw,opt={duration:660,easing:EASE_IO,fill:"forwards"};
  const a=wrap.animate([{transform:"translate(0,0) scale(1)"},{transform:`translate(${tr.left-sr.left}px,${tr.top-sr.top}px) scale(${s})`}],opt);
  const c=clone.animate([{transform:`rotateY(${ry0}) rotateX(${rx0})`},{transform:"rotateY(21deg) rotateX(4deg)"}],opt);
  launch("in",slot.dataset.id,wrap,[a,c],[target]);
}
/* Opening a life from its portrait: the face lifts off the wall at its own size and becomes the
   book. It flies to the reader inside the book, square to the reader, and as the book turns to
   its reading angle the portrait gives way to the cover. Closing plays the same path backwards,
   onto the face it came from. */
let readerFrom=null;   // the face the open reader came from, while it is still the same life
const portraitOf=a=>a&&a.querySelector&&a.querySelector(".fp-img,.cap-img");
function flyFace(face,id,dir){
  const pic=portraitOf(face),target=document.querySelector("#sheet .rbook"),tBook=target&&target.querySelector(".book");
  if(!pic||!tBook)return false;
  if(dir==="in"&&recall("in",id,target))return true;
  const sr=pic.getBoundingClientRect(),tr=target.getBoundingClientRect(),tw=tr.width,th=tBook.offsetHeight;
  if(!sr.width||!tw||!th||sr.bottom<0||sr.top>innerHeight)return false;
  const wrap=document.createElement("div");wrap.className="ghostwrap";
  wrap.style.cssText=`left:${tr.left}px;top:${tr.top}px;width:${tw}px;height:${th}px`;
  const book=tBook.cloneNode(true);book.style.transform="none";
  const p=pic.cloneNode(true);p.className="ghost-face"+(pic.classList.contains("nomark")?" nomark":"");p.removeAttribute("loading");
  book.appendChild(p);wrap.appendChild(book);document.getElementById("flip").appendChild(wrap);
  target.style.opacity="0";if(dir==="out")pic.style.opacity="0";
  // the frames are written for the way in; the way home is the same frames, played backwards
  const opt={duration:dir==="in"?660:560,easing:EASE_IO,fill:"forwards",direction:dir==="in"?"normal":"reverse"};
  const a=wrap.animate([{transform:`translate(${sr.left-tr.left}px,${sr.top-tr.top}px) scale(${sr.width/tw},${sr.height/th})`},{transform:"none"}],opt);
  const c=book.animate([{transform:"rotateY(0deg) rotateX(0deg)"},{transform:"rotateY(21deg) rotateX(4deg)"}],opt);
  const f=p.animate([{opacity:1},{opacity:1,offset:.25},{opacity:0,offset:.6},{opacity:0}],opt);
  launch(dir,id,wrap,[a,c,f],dir==="in"?[target]:[target,pic]);
  return true;
}
function flyOut(kind,id,after){
  if(recall("out",id)){after();return}
  if(readerFrom&&!reduce){const face=readerFrom;readerFrom=null;if(face.offsetParent&&flyFace(face,id,"out")){after();return}}
  const slot=document.querySelector(`#livesShelf .slot[data-id="${id}"]`);
  const source=document.querySelector("#sheet .rbook");
  if(reduce||!slot||!source||!slot.offsetParent){after();return}
  const sBook=source.querySelector(".book"),tBook=slot.querySelector(".book");
  const sr=source.getBoundingClientRect(),tr=slot.getBoundingClientRect();
  if(tr.bottom<-200||tr.top>innerHeight+200){after();return}
  const fw=sr.width,fh=sBook.offsetHeight,tw=slot.clientWidth;
  if(!fw||!tw){after();return}
  const ry0=(getComputedStyle(sBook).getPropertyValue("--ry")||"21deg").trim()||"21deg";
  const wrap=document.createElement("div");wrap.className="ghostwrap";
  wrap.style.cssText=`left:${sr.left}px;top:${sr.top}px;width:${fw}px;height:${fh}px`;
  const clone=sBook.cloneNode(true);clone.style.transform="none";wrap.appendChild(clone);
  document.getElementById("flip").appendChild(wrap);tBook.style.opacity="0";after();
  const s=tw/fw,opt={duration:560,easing:EASE_IO,fill:"forwards"};
  const a=wrap.animate([{transform:"translate(0,0) scale(1)"},{transform:`translate(${tr.left-sr.left}px,${tr.top-sr.top}px) scale(${s})`}],opt);
  const c=clone.animate([{transform:`rotateY(${ry0}) rotateX(4deg)`},{transform:"rotateY(26deg) rotateX(3deg)"}],opt);
  launch("out",id,wrap,[a,c],[tBook]);
}
function openReader(kind,id,opts){
  opts=opts||{};
  if(kind!=="lives"){location.href="t/"+id+"/";return}   // a retired title: its own page still holds it
  const b=LIVES.find(x=>x.id===id);
  if(!b)return;
  // the body is not here yet: fetch it, then open; if it cannot come, the entry's own page has it all
  if(!libLoaded){loadLibrary().then(()=>openReader(kind,id,opts),()=>{location.href="l/"+id+"/"});return}
  const wasOpen=!!current;
  if(!wasOpen)readerFocus=document.activeElement;
  current=id;currentKind=kind;
  const r=document.getElementById("reader");
  document.getElementById("sheet").innerHTML=readerHTML(kind,b);
  r.style.background=b.cover;r.style.color=b.ink;
  r.classList.add("on");r.setAttribute("aria-hidden","false");r.scrollTop=0;
  document.getElementById("rprog").style.transform="scaleX(0)";
  r.style.setProperty("--rs-bg",b.cover);r.style.setProperty("--rs-ink",b.ink);
  if(!wasOpen){const sbw=innerWidth-document.documentElement.clientWidth;
    if(sbw>0)document.body.style.paddingRight=sbw+"px";document.body.style.overflow="hidden"}
  wireReader();
  const hash="#l/"+id;
  if(opts.push!==false&&location.hash!==hash)history.pushState({kind:kind,id:id},"",hash);
  document.title=b.n+" — The Commodore Press";
  readerFrom=!wasOpen&&portraitOf(opts.src)?opts.src:null;
  if(!wasOpen&&!reduce){
    const src=opts.src||document.querySelector(`#livesShelf .slot[data-id="${id}"]`);
    if(readerFrom)requestAnimationFrame(()=>flyFace(readerFrom,id,"in"));
    else if(src&&src.classList.contains("slot")&&src.offsetParent)requestAnimationFrame(()=>flyIn(src,kind));
  }
}
/* Shares the entry's own page, never the #hash: a hash previews as the front door, the page
   previews as the entry, with its own card. The sheet itself is theme/reading.js, shared
   with the entry pages so the two behave the same. */
const SHARE_ICON=`<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M6 1v7M3 4l3-3 3 3M2 7v4h8V7" fill="none" stroke="currentColor" stroke-width="1.1"/></svg>`;
const END_LINE="The link opens its own page: the whole entry, with its sources, its disputes and any corrections.";
function entryMeta(k,id){
  const b=LIVES.find(x=>x.id===id);if(!b)return null;
  return {url:"{{SITE}}/l/"+id+"/",title:b.n,sub:b.field+" · "+b.years,
    text:b.lede,keep:b.keep,theme:{bg:b.cover,ink:b.ink,accent:b.accent}};
}
function shareEntry(k,id,btn){const m=entryMeta(k,id);if(m)Reading.share(Object.assign({kind:"entry",from:btn},m))}
function shareLine(k,id,btn){const m=entryMeta(k,id);if(m)Reading.share(Object.assign({},m,{kind:"line",quote:m.keep,from:btn}))}
Reading.quotes({root:document.getElementById("reader"),scroller:document.getElementById("reader"),
  within:".rbody .lede,.rbody .copy,.rbody .quoteblock,.rbody .keepbox",
  meta:()=>current?entryMeta("l",current):null});
function closeReader(push){
  if(!current)return;
  const kind=currentKind,id=current,face=readerFrom;let fresh=null;
  const finish=()=>{current=null;currentKind=null;
    const r=document.getElementById("reader");
    r.classList.remove("on");r.setAttribute("aria-hidden","true");
    document.body.style.overflow="";document.body.style.paddingRight="";
    document.title=(wing==="home"?"The Commodore Press":(WINGS.find(x=>x[0]===wing)[1]+" — The Commodore Press"));
    if(readProg){readProg.destroy();readProg=null}
    fresh=markRead(id);
    const el=readerFocus;readerFocus=null;giveBack(el)};
  if(push!==false)history.pushState({w:wing},"",wingURL(wing));
  flyOut(kind,id,finish);
  if(fresh)stampHome(fresh,id,face);
}
function step(d){
  const i=LIVES.findIndex(x=>x.id===current); if(i<0)return;
  openReader("lives",LIVES[(i+d+LIVES.length)%LIVES.length].id);
}
function surprise(){
  const pick=LIVES[Math.floor(Math.random()*LIVES.length)];
  go("lives"); setTimeout(()=>openReader("lives",pick.id),320);
}
function onShelf(){return wing==="lives"}
function applySpines(on){
  document.body.classList.toggle("spines",on);
  if(on)document.querySelectorAll(".shelf .book").forEach(b=>["--ry","--rx","--ty","--sc"].forEach(p=>b.style.removeProperty(p)));
  document.querySelectorAll(".chip.spineview").forEach(c=>c.setAttribute("aria-pressed",String(on)));
}
function toggleSpines(){
  // off the shelves (the front door, the colophon) S means "show me the spines": take the reader there
  if(!onShelf()){if(wing==="atlas")return;go("lives");applySpines(true);return}
  applySpines(!document.body.classList.contains("spines"));
}
function spineChip(){
  return `<button class="chip spineview" aria-pressed="${document.body.classList.contains("spines")}" onclick="toggleSpines()" title="Spines ( S )">Spines</button>`;
}
function shelfStep(d){
  // from the front door the arrows open the Lives shelf and land on its first (or last) life
  if(!onShelf()){if(wing==="atlas")return;go("lives");setTimeout(()=>shelfStep(d),340);return}
  const slots=[...document.querySelectorAll("#livesShelf .slot")];
  if(!slots.length)return;
  const i=slots.indexOf(document.activeElement);
  slots[i<0?(d>0?0:slots.length-1):(i+d+slots.length)%slots.length].focus();
}

/* ---------- atlas ----------
   The chart, the crossing and the drawer live in theme/atlas.js, loaded before this file. */

/* ---------- chrome ---------- */
let pageRaf=0;
addEventListener("scroll",()=>{if(pageRaf)return;pageRaf=requestAnimationFrame(()=>{pageRaf=0;
  document.getElementById("mast").classList.toggle("stuck",scrollY>10)})},{passive:true});
addEventListener("keydown",e=>{
  if(e.metaKey||e.ctrlKey||e.altKey)return;
  if(/^(input|textarea|select)$/i.test(e.target.tagName))return;
  if(document.querySelector("dialog[open]"))return;
  // Esc closes the topmost thing open, one per press: search, the reader, the Atlas drawer,
  // then a lesson lit on the chart
  if(e.key==="Escape"){const sm=document.getElementById("smodal");if(sm.classList.contains("on"))return closeSearch();if(current)return closeReader();if(document.getElementById("drawer").classList.contains("on"))return closeDrawer();
    if(wing==="atlas"&&isleSel)return selectIsle(null);}
  if(e.key==="/"&&!document.getElementById("smodal").classList.contains("on")){e.preventDefault();return openSearch()}
  if(current&&e.key==="ArrowRight"){e.preventDefault();return step(1)}
  if(current&&e.key==="ArrowLeft"){e.preventDefault();return step(-1)}
  // On a shelf the arrows browse it. Anywhere else (the front door) they open the Lives shelf,
  // but only when nothing has focus: a reader tabbing through the page, or scrolling the
  // phone's sideways nav, keeps the arrows the browser gives them.
  const arrowsFree=onShelf()||document.activeElement===document.body||!document.activeElement;
  if(!current&&wing!=="atlas"&&arrowsFree&&e.key==="ArrowRight"){e.preventDefault();return shelfStep(1)}
  if(!current&&wing!=="atlas"&&arrowsFree&&e.key==="ArrowLeft"){e.preventDefault();return shelfStep(-1)}
  const k=e.key.toLowerCase();
  if(k==="r"){e.preventDefault();surprise()}
  if(k==="s"&&!current){e.preventDefault();toggleSpines()}
});
addEventListener("resize",()=>{if(wing==="atlas")atlasResize()});
function route(push){
  const h=location.hash.slice(1);
  // the Press is retired: an old #t/<id> or #press goes to the page that still holds it
  if(h.startsWith("t/")&&/^[a-z0-9-]+$/.test(h.slice(2))){location.replace("t/"+h.slice(2)+"/");return}
  if(h==="press"){location.replace("contents/#press");return}
  if(h.startsWith("l/")){const id=h.slice(2);if(LIVES.some(x=>x.id===id)){go("lives",false);openReader("lives",id,{push:false});return}}
  if(WINGS.some(w=>w[0]===h)){go(h,false);return}
  // a constellation or an island, linkable: #atlas/c/<idea> or #atlas/<lesson> (theme/atlas.js)
  if(h.startsWith("atlas/")){go("atlas",false);setTimeout(()=>atlasRoute(h.slice(6)),120);return}
  // corrections live on the colophon page; old and outside links use #corrections directly
  if(h==="corrections"){go("colophon",false);setTimeout(()=>document.getElementById("corrections").scrollIntoView(),60);return}
  go("home",false);
}
addEventListener("popstate",()=>{if(current)closeReader(false);route(false)});

/* ---------- search ---------- */
let SIX=null;
/* Search matches letters, not typography: the build curls every quote (build/typeset.mjs) and
   readers type straight ones, so "Moore's law" found nothing while the page said Moore’s. Both
   sides are folded to straight quotes before they meet. */
const fold=s=>String(s).toLowerCase().replace(/[\u2018\u2019\u201B\u2032]/g,"'").replace(/[\u201C\u201D\u2033]/g,'"');
function buildIndex(){
  SIX=[];
  // m: what the hit takes to read, for the entries a reader reads (a Life, a Log piece); the Atlas's
  // people and lessons are notes on the chart, not reading, and carry none
  const push=(w,t,s,hay,act,m)=>SIX.push({w,t,s,hay:fold(t+" "+s+" "+hay),act,m:minsHTML(m)});
  LIVES.forEach(b=>push("Lives",b.n,"№ "+b.no+" · "+b.field+" · "+b.years,[b.lede,(b.copy||[]).join(" "),b.bio?b.bio.t+" "+b.bio.a:"",b.keep||""].join(" "),()=>{go("lives");setTimeout(()=>openReader("lives",b.id),320)},b));
  PEOPLE.forEach(p=>push("The Atlas",p.name,p.role||"",[p.take,(p.kept||[]).map(k=>typeof k==="string"?k:k.k).join(" ")].join(" "),()=>{go("atlas");setTimeout(()=>openDrawer(p),340)}));
  LOG.forEach(x=>push("The Log",x.title,x.date+" · "+x.dek,"",()=>{location.href="log/"+x.slug+"/"},x));
  PRINCIPLES.forEach(pr=>push("The Atlas",pr.name,"lesson — "+pr.gloss,pr.members.map(m=>m.name).join(" "),()=>{go("atlas");setTimeout(()=>lightConst(pr.id),340)}));
}
let sHits=[];
function giveBack(el){if(el&&el.isConnected&&typeof el.focus==="function")el.focus({preventScroll:true})}
function openSearch(){
  // titles and names are searchable at once; the full text joins the index when it arrives
  if(!libLoaded)loadLibrary().then(()=>{SIX=null;buildIndex();runSearch(document.getElementById("sinput").value)}).catch(()=>{});
  if(!SIX)buildIndex();
  searchFocus=document.activeElement;
  const m=document.getElementById("smodal");
  m.classList.add("on");m.setAttribute("aria-hidden","false");
  const inp=document.getElementById("sinput");
  inp.value="";runSearch("");
  setTimeout(()=>inp.focus(),30);
}
function closeSearch(){
  const m=document.getElementById("smodal");
  m.classList.remove("on");m.setAttribute("aria-hidden","true");
  const el=searchFocus;searchFocus=null;giveBack(el);
}
function runSearch(q){
  q=fold(q.trim());
  const box=document.getElementById("sresults");
  if(!q){box.innerHTML=`<div class="snone">Type to search the whole library — every life, source, person and lesson.</div>`;sHits=[];return}
  const terms=q.split(/\s+/);
  sHits=SIX.filter(e=>terms.every(t=>e.hay.includes(t)));
  const exact=sHits.filter(e=>fold(e.t).includes(q));
  sHits=[...exact,...sHits.filter(e=>!exact.includes(e))].slice(0,24);
  box.innerHTML=sHits.length?sHits.map((e,i)=>`<button class="sres${i===0?" sel":""}" onclick="pickResult(${i})"><span class="w lbl">${e.w}</span><b>${e.t}</b><span>${e.s}</span>${e.m}</button>`).join("")
    :`<div class="snone">Nothing in the library matches &ldquo;${q.replace(/[<>&]/g,"")}&rdquo;.</div>`;
}
function pickResult(i){const e=sHits[i];if(!e)return;closeSearch();e.act()}
document.getElementById("sinput").addEventListener("input",e=>runSearch(e.target.value));
document.getElementById("sinput").addEventListener("keydown",e=>{
  if(e.key==="Enter"){e.preventDefault();pickResult(0)}
  if(e.key==="Escape"){e.preventDefault();closeSearch()}
});
document.getElementById("smodal").addEventListener("click",e=>{if(e.target.id==="smodal")closeSearch()});

/* ---------- the holidays ---------- */
/* A small drawing beside the name on the major holidays, by the reader's own date: build/season.mjs. */
{{SEASON_FN}}
function initSeason(){
  let d=new Date();
  const q=/[?&]day=(\d\d)-(\d\d)/.exec(location.search);   // ?day=12-25 shows any one
  if(q)d=new Date(d.getFullYear(),+q[1]-1,+q[2]);
  const s=season(d), el=document.getElementById("season");
  if(!s||!el)return;
  el.innerHTML=s.svg;el.title=s.line;el.hidden=false;document.body.classList.add("hol-"+s.id);
}

/* ---------- boot ---------- */
initTheme();initSeason();renderNav();renderFront();
renderLivesControls();renderLivesShelf();
renderAtlas();

route(false);
