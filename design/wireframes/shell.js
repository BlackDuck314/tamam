/* Shared shell for Tamam wireframes. Each page sets window.PAGE then includes this script. */
(function(){
var PAGES=[
 ["01-home.html","Home / inbox","1"],["02-plan.html","Thread plan","2"],["03-research.html","Research desk","3, 5"],
 ["04-deck.html","Presentation editor","4, 5"],["05-email.html","Email + scheduling","6"],["06-parked.html","Parked threads / green light","7, 8"],
 ["07-design.html","Design studio","9"],["08-build.html","Build / preview / publish","10, 11"],["09-automation.html","Automation designer","12, 13"],
 ["10-policy.html","Policy refusal (payroll)","14"],["11-cockpit.html","IT admin cockpit","15, 16, 17"],["12-audit.html","Auditor evidence","17"],["13-judge.html","Judge console","J1–J5"]];
window.TAMAM_PAGES=PAGES;
/* Mascots: own simple geometric drawings, not traces. */
function star(n,R,r,cx,cy){var p=[];for(var i=0;i<2*n;i++){var a=Math.PI*i/n-Math.PI/2,rr=i%2?r:R;p.push((cx+rr*Math.cos(a)).toFixed(1)+","+(cy+rr*Math.sin(a)).toFixed(1));}return p.join(" ");}
function eyes(c,closed){return closed?'<path d="M19 25h5M28 25h5" stroke="'+c+'" stroke-width="2" stroke-linecap="round"/>':'<circle cx="21.5" cy="25" r="2.6" fill="'+c+'"/><circle cx="30.5" cy="25" r="2.6" fill="'+c+'"/>';}
var TAMS={
 khatam:function(){return '<polygon points="'+star(8,23,17,26,26)+'" fill="#1f9a6a" stroke="#F2B84B" stroke-width="1.5"/>'+eyes("#08231a");},
 thinker:function(){return '<polygon points="16,4 36,4 48,16 48,36 36,48 16,48 4,36 4,16" fill="#1b8f99" stroke="#F2B84B" stroke-width="1.5"/><polygon points="'+star(8,7,4,26,36)+'" fill="none" stroke="#9ff3f0" stroke-width="1"/>'+eyes("#062326");},
 girih:function(){return '<circle cx="26" cy="28" r="19" fill="#ff8a3d" stroke="#ffd2a8" stroke-width="1.5"/><polygon points="'+star(4,6,2.5,34,8)+'" fill="#F2B84B"/>'+eyes("#3a1600");},
 tamam:function(done){return done?'<polygon points="'+star(8,24,17,26,26)+'" fill="#F2B84B" stroke="#fff3c4" stroke-width="1.5"/><path d="M16 26l7 7 13-14" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>':'<polygon points="'+star(8,24,17,26,26)+'" fill="#2f45c9" stroke="#F2B84B" stroke-width="1.5"/>'+eyes("#e8ecff");},
 rosette:function(){return '<polygon points="'+star(12,23,18,26,26)+'" fill="#d9487f" stroke="#F2B84B" stroke-width="1.2"/><circle cx="26" cy="26" r="9" fill="none" stroke="#ffc0d8" stroke-width="1"/>'+eyes("#3a0a1c");}
};
window.tam=function(kind,size,opt){size=size||40;opt=opt||{};var glow={khatam:"#3CC48D",thinker:"#36C2C8",girih:"#FF9A4D",tamam:opt.done?"#F2B84B":"#4C6FFF",rosette:"#E7609A"}[kind];
 return '<svg role="img" aria-label="'+kind+' Tam" width="'+size+'" height="'+size+'" viewBox="0 0 52 52" style="filter:drop-shadow(0 0 6px '+glow+');flex:none">'+TAMS[kind](opt.done)+(opt.ring?'<circle cx="26" cy="26" r="25" fill="none" stroke="#FF9A4D" stroke-width="1.5" stroke-dasharray="4 3"/>':'')+'</svg>';};
var P=window.PAGE||{};var idx=PAGES.findIndex(function(p){return location.pathname.endsWith(p[0]);});
var prev=idx>0?PAGES[idx-1]:null,next=idx<PAGES.length-1?PAGES[idx+1]:null;
var stateLbl={idle:"Idle",thinking:"Thinking…",working:"Working…",waiting:"Waiting for you",done:"Tamam — done"};
var st=P.tamState||"idle";
var rail=[["01-home.html","⌂<br>Home","home"],["06-parked.html","≡<br>Threads","threads"],["11-cockpit.html","◎<br>Cockpit","cockpit"],["12-audit.html","✓<br>Audit","audit"],["13-judge.html","⚖<br>Judge","judge"]];
var tabs=(P.tabs||[]).map(function(t){return '<a class="tab'+(t.on?' on':'')+'" href="'+(t.href||'#')+'">'+t.label+(t.dot?'<span class="dot" title="stale/unread"></span>':'')+'</a>';}).join("");
var html='<a href="#view" class="sr" style="position:absolute;left:-999px">Skip to view</a><div class="app'+(P.noDock?' nodock':'')+'">'+
 '<header class="status"><span class="brand">'+tam("tamam",22)+' Tamam</span><span class="pill">example.test</span>'+(P.kill?'<span class="pill danger">■ Actions held by Lina Ortiz 14:02</span>':'<span class="pill ok">● Actions running</span>')+(P.clock?'<span class="pill warn">⏱ '+P.clock+' · sped up [SIM]</span>':'')+'<span class="sp"></span><span class="scn">Scene '+(P.scenes||"")+'</span><span class="pill">🔔 Tray '+(P.tray||0)+'</span><span class="pill">'+(P.user||"Noor Haddad · training-lead")+'</span></header>'+
 '<nav class="rail" aria-label="Global">'+rail.map(function(r){return '<a href="'+r[0]+'" class="'+(P.rail===r[2]?'on':'')+'">'+r[1]+'</a>';}).join("")+'</nav>'+
 '<main class="main">'+(P.thread?'<div class="tabs" role="tablist"><span class="thr">◆ '+P.thread+' <span class="pill '+(P.threadStateCls||'')+'">'+(P.threadState||'active')+'</span></span>'+tabs+'<a class="tab" href="#">+</a><span class="sp"></span><span class="muted sm">Rolodex <span class="kbd">Ctrl</span>+<span class="kbd">Tab</span></span>&nbsp;<a class="btn ghost" href="06-parked.html">Park</a></div>':'')+
 '<section class="view" id="view">'+document.getElementById("content").innerHTML+'</section></main>'+
 '<aside class="dock" aria-label="Your Tam"><div class="who">'+tam("tamam",52,{done:st==="done",ring:st==="waiting"})+'<div><b>Noor\'s Tam</b><span class="muted sm" aria-live="polite">'+stateLbl[st]+'</span></div></div><div class="body"><span class="scope" title="What the Tam can see">👁 Sees: '+(P.scope||"Thread · brain (read)")+'</span>'+(P.dock||"")+'</div><div class="composer">Ask your Tam…  <span class="kbd">Ctrl</span>+<span class="kbd">J</span></div></aside></div>'+
 '<div class="foot">'+(prev?'<a href="'+prev[0]+'">← '+prev[1]+'</a>':'')+'<a href="index.html">Index</a>'+(next?'<a href="'+next[0]+'">'+next[1]+' →</a>':'')+'<a href="#" onclick="document.body.classList.toggle(\'light\');return false">◐ theme</a></div>'+
 '<div id="rolo" aria-hidden="true"><div class="stack">'+(P.tabs||[]).map(function(t){return '<div class="c'+(t.on?' on':'')+'"><b>'+t.label+'</b><div class="muted sm">state kept</div></div>';}).join("")+'</div></div>';
document.getElementById("content").remove();document.body.insertAdjacentHTML("afterbegin",html);
if(P.noDock){document.querySelector(".app").style.gridTemplateColumns="56px 1fr 0";document.querySelector(".dock").style.display="none";}
document.querySelectorAll("[data-tam]").forEach(function(e){e.innerHTML=tam(e.dataset.tam,+e.dataset.size||28,{done:e.hasAttribute("data-done")});});
/* rolodex: Ctrl+Tab / Alt+arrows cycle tabs */
var t=[].slice.call(document.querySelectorAll(".tab[href]:not([href='#'])"));
document.addEventListener("keydown",function(e){if((e.ctrlKey&&e.key==="Tab")||(e.altKey&&(e.key==="ArrowRight"||e.key==="ArrowLeft"))){e.preventDefault();document.getElementById("rolo").style.display="grid";var i=t.findIndex(function(x){return x.classList.contains("on");});var n=t[(i+(e.shiftKey||e.key==="ArrowLeft"?-1:1)+t.length)%t.length];if(n)setTimeout(function(){location.href=n.href;},350);}
 if(e.key==="ArrowRight"&&e.ctrlKey&&e.shiftKey&&next)location.href=next[0];});
})();
