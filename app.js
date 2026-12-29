// Ma musique : appli web autonome. Aucun serveur, aucune clé secrète (OAuth PKCE).
const $=i=>document.getElementById(i),API='https://api.spotify.com/v1',ACC='https://accounts.spotify.com';
const REDIRECT=location.origin+location.pathname.replace(/index\.html$/,''),LATIN='2NJx4b5IMKIjUMxrrrLrYe';
const SCOPES='playlist-read-private playlist-read-collaborative playlist-modify-private user-read-playback-state user-modify-playback-state';
const store={get(k,d){try{const v=JSON.parse(localStorage.getItem('mm.'+k));return v??d}catch{return d}},set(k,v){try{localStorage.setItem('mm.'+k,JSON.stringify(v));return true}catch{return false}},del(k){try{localStorage.removeItem('mm.'+k)}catch{}}};
const esc=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const plural=(n,a,b=a+'s')=>`${n} ${n>1?b:a}`;

/* ---------- styles ---------- */
const DEF=[['R','Reggaeton','#f5c518'],['T','Trap et rap','#8d5cf6'],['N','Dembow, club, électro','#00b8a9'],['F','Afro et dancehall','#ff7a3d'],['A','Pop, R&B, alternatif','#ff5fa2'],['C','Tropical','#7ed321'],['M','Mexicain','#3d91f4'],['X','Hors latino','#a7a7a7']];
let styles=store.get('styles',null)||DEF.map(d=>[...d]);const look=store.get('look',{acc:'#1ed760',font:'DM Sans'});
const sty=k=>styles.find(s=>s[0]===k)||['','Sans style','#535353'];
const on=h=>{const v=[1,3,5].map(i=>{const c=parseInt(h.substr(i,2),16)/255;return c<=.04045?c/12.92:((c+.055)/1.055)**2.4});return .2126*v[0]+.7152*v[1]+.0722*v[2]>.179?'#000':'#fff'};
let base={},fam=null,fixes=store.get('fixes',{});
// Chaque playlist triée a sa famille de styles ; les styles ajoutés à la main servent partout.
const famOf=k=>{for(const f in base)if(base[f].keys.has(k))return f;return null};
const usable=()=>styles.filter(s=>{const f=famOf(s[0]);return !f||f===fam||!fam});
const setBase=j=>{base=j||{};if(base.latin)base.latin.styles=DEF;for(const f in base){base[f].keys=new Set(base[f].styles.map(s=>s[0]));for(const d of base[f].styles)if(!styles.some(s=>s[0]===d[0]))styles.push([...d])}};
const pick=raw=>{let best=null,n=0;for(const f in base){let c=0;for(const r of raw)if(base[f].tracks[r.id])c++;if(c>n){n=c;best=f}}return n>=raw.length*.25&&n>=5?best:null};
const known=id=>{if(fam)return base[fam].tracks[id];for(const f in base)if(base[f].tracks[id])return base[f].tracks[id]};
const fixOf=id=>{const f=fixes[(fam||'-')+':'+id];if(f)return f;const o=fixes[id];return o&&(o[0]===''||usable().some(s=>s[0]===o[0]))?o:undefined};

/* ---------- cache IndexedDB ---------- */
const idb=()=>new Promise((ok,no)=>{const r=indexedDB.open('mamusique',1);r.onupgradeneeded=()=>r.result.createObjectStore('pl');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const cache=async(k,v)=>{try{const d=await idb();return await new Promise((ok,no)=>{const s=d.transaction('pl',v===undefined?'readonly':'readwrite').objectStore('pl'),q=v===undefined?s.get(k):s.put(v,k);q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error)})}catch{return undefined}};

/* ---------- connexion ---------- */
const b64=u=>btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const rnd=n=>b64(crypto.getRandomValues(new Uint8Array(n)));
const showLogin=m=>{$('app').hidden=true;$('login').hidden=false;$('ruri').textContent=REDIRECT;$('cid').value=store.get('cid','');$('lerr').textContent=m||''};
const login=async cid=>{const v=rnd(64),state=rnd(16);store.set('cid',cid);store.set('pkce',{v,state});const ch=b64(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v)));
 location.assign(ACC+'/authorize?'+new URLSearchParams({client_id:cid,response_type:'code',redirect_uri:REDIRECT,scope:SCOPES,state,code_challenge_method:'S256',code_challenge:ch}))};
const token=async body=>{const r=await fetch(ACC+'/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:store.get('cid',''),...body})});const j=await r.json().catch(()=>({}));if(!r.ok)throw Object.assign(new Error(j.error||'token'),{status:r.status,auth:true});
 const old=store.get('tok',{});store.set('tok',{a:j.access_token,r:j.refresh_token||old.r,x:Date.now()+(j.expires_in-60)*1000})};
let refreshing=null;
const access=async()=>{const t=store.get('tok',null);if(!t)throw Object.assign(new Error('login'),{auth:true});if(Date.now()<t.x)return t.a;refreshing??=token({grant_type:'refresh_token',refresh_token:t.r}).finally(()=>refreshing=null);await refreshing;return store.get('tok').a};
const api=async(path,method='GET',body)=>{const wait=store.get('blocked',0);if(Date.now()<wait)throw Object.assign(new Error('quota'),{status:429,until:wait});
 for(let i=0;i<4;i++){const r=await fetch(path.startsWith('http')?path:API+path,{method,headers:{Authorization:'Bearer '+await access(),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
  if(r.status===401&&!i){const t=store.get('tok',{});store.set('tok',{...t,x:0});continue}
  const x=await r.text();let j=null;try{j=x?JSON.parse(x):null}catch{}
  if(r.status===429){const s=Number(r.headers.get('Retry-After'))||2;if((j?.error?.reason)==='QUOTA_EXCEEDED'||s>20||i===3){const until=Date.now()+Math.max(s,30)*1000;store.set('blocked',until);throw Object.assign(new Error('quota'),{status:429,until})}await sleep(s*1000+200);continue}
  if(!r.ok)throw Object.assign(new Error(j?.error?.message||'HTTP '+r.status),{status:r.status,reason:j?.error?.reason});return j}
 throw Object.assign(new Error('auth'),{auth:true})};
const say=(m,href,txt)=>{$('msg').classList.remove('pop');void $('msg').offsetWidth;$('msg').classList.add('pop');$('msg').textContent=m;if(href){const a=document.createElement('a');a.href=href;a.textContent=' '+txt;$('msg').append(a)}};
const explain=e=>{if(e.auth||e.status===401){store.del('tok');showLogin('La connexion a expiré ou a été refusée. Reconnecte-toi.');return''}
 if(e.status===429)return'Spotify limite les demandes. Réessaie après '+new Date(e.until||Date.now()+60000).toLocaleString('fr-FR',{weekday:'short',hour:'2-digit',minute:'2-digit'})+'.';
 if(e.status===403)return/premium/i.test((e.reason||'')+e.message)?'Spotify demande un compte Premium pour cette action.':'Spotify refuse cette action pour ce titre, cette playlist ou ce compte.';
 if(e instanceof TypeError)return navigator.onLine?'Spotify est injoignable.':'Pas de connexion internet.';return"Spotify n'a pas répondu comme prévu. Réessaie."};

/* ---------- données ---------- */
const st={pl:store.get('pl',LATIN),style:'',en:'',q:'',sort:'new',doubt:false,tab:'titres',max:50,who:''};
// Playlists masquées : celles qui commencent par @ les Top 100 et « Ce soir je DJ ». Ordre : le numéro au début du nom (#1, #2, #3.0, #3.1…).
const HIDE=/^\s*@|\btop\b.*\b100\b|\b100\b.*\btop\b|\btop (songs|titres)\b|ce soir\W+je\W+dj/i,num=n=>{const m=n.match(/^\s*#?\s*(\d+)(?:[.,](\d+))?/);return m?+m[1]*1000+(+m[2]||0):1e9};
const tidy=l=>l.filter(p=>!HIDE.test(p.name)).map((p,i)=>[p,i]).sort((a,b)=>num(a[0].name)-num(b[0].name)||a[1]-b[1]).map(q=>q[0]);
let playlists=tidy(store.get('lists',[])),T=[],byId=new Map(),G=null,playing=false;
const slim=x=>{const t=x.item||x.track;if(!t||t.type==='episode'||!t.uri)return null;const im=t.album?.images||[];return{id:t.id||t.uri,uri:t.uri,name:t.name||'Sans titre',by:(t.artists||[]).map(a=>a.name).filter(Boolean),img:(im[im.length-2]||im[0]||{}).url||'',add:x.added_at||'',local:!!(x.is_local||t.is_local)}};
const load=raw=>{fam=pick(raw||[]);T=[];byId=new Map();for(const r of raw||[])if(!byId.has(r.id)){const t={...r};byId.set(t.id,t);T.push(t)}
 for(const t of T){const f=fixOf(t.id),b=known(t.id);t.en=b?b[2]:-1;t.bpm=b?b[3]:0;if(f){t.st=f[0];t.sure=f[1];t.why=f[2]||''}else if(b){t.st=b[0];t.sure=b[1]}else t.st=null}
 const some=T.some(t=>t.st);for(const t of T)if(t.st===null){t.sure=some?0:1;t.st='';if(some){const c={};for(const u of T)if(u.st&&u.by[0]===t.by[0])c[u.st]=(c[u.st]||0)+(u.sure?3:1);t.st=Object.keys(c).sort((a,b)=>c[b]-c[a])[0]||''}}
 G=null;st.who='';$('who').innerHTML='';if(only)first=true;render()};
let run=0;
const sync=async force=>{const me=++run,id=st.pl;const c=await cache(id);if(me!==run)return;load(c?.items);if(!c)$('sm').textContent='Premier chargement…';
 try{const lists=[];let p='/me/playlists?limit=50';while(p){const r=await api(p);for(const x of r.items||[])if(x)lists.push({id:x.id,name:x.name,snap:x.snapshot_id,own:x.owner?.id,n:(x.items||x.tracks||{}).total,img:((im,k)=>(im[k]||im[0]||{}).url||'')(x.images||[],1)});p=r.next}
  if(me!==run)return;const uid=store.get('uid',null)||(await api('/me')).id;store.set('uid',uid);playlists=tidy(lists.filter(l=>l.own===uid));store.set('lists',playlists);fillLists();
  const cur=playlists.find(l=>l.id===id);if(!cur){if(playlists.length){st.pl=playlists[0].id;store.set('pl',st.pl);fillLists();return sync()}$('sm').textContent='Aucune playlist à toi trouvée.';return}
  if(!force&&c&&c.snap===cur.snap){$('sm').textContent='Playlist à jour.';return}
  const raw=[];let u=`/playlists/${id}/items?limit=100`;while(u){const r=await api(u);for(const x of r.items||[]){const s=slim(x);if(s)raw.push(s)}if(me!==run)return;$('sm').textContent=`Chargement : ${raw.length} sur ${r.total}`;u=r.next}
  await cache(id,{snap:cur.snap,items:raw});if(me!==run)return;const old=new Set((c?.items||[]).map(x=>x.id)),nw=c?raw.filter(x=>!old.has(x.id)).length:0;load(raw);$('sm').textContent=nw?plural(nw,'nouveau titre','nouveaux titres')+'.':'Playlist à jour.'}
 catch(e){const m=explain(e);if(m&&me===run)$('sm').textContent=m+(c?' Je montre la dernière version enregistrée.':'')}};

/* ---------- affichage ---------- */
const mood=()=>T.filter(t=>(!st.style||t.st===st.style)&&(st.en===''||t.en===+st.en));
const view=()=>{const q=st.q.trim().toLowerCase(),l=mood().filter(t=>(!st.doubt||!t.sure)&&(!q||(t.name+' '+t.by.join(' ')).toLowerCase().includes(q)));return l.sort(st.sort==='az'?(a,b)=>a.name.localeCompare(b.name,'fr'):st.sort==='bpm'?(a,b)=>(a.bpm||999)-(b.bpm||999):(a,b)=>b.add.localeCompare(a.add))};
const RM=matchMedia('(prefers-reduced-motion:reduce)'),LINK='<svg viewBox="0 0 24 24" class="ic"><path d="M8 5h11v11M19 5 5 19"/></svg>';let pop=true,cur='';
const PLAY='<svg viewBox="0 0 20 20"><path d="M3 1l15 9L3 19z"/></svg>',PAUSE='<svg viewBox="0 0 20 20"><path d="M4 2h4v16H4zM12 2h4v16h-4z"/></svg>';
const fresh=t=>t.add&&Date.now()-Date.parse(t.add)<7*864e5;
const row=(t,i)=>{const s=sty(t.st);return`<div class="t" data-id="${esc(t.id)}" style="--i:${Math.min(i||0,12)}"><button class="p${cur===t.uri?' on':''}" data-play aria-label="Écouter ${esc(t.name)}">${t.img.startsWith('https://')?`<img src="${esc(t.img)}" alt="" loading="lazy">`:''}<i>${PLAY}</i></button><div><strong${fresh(t)?' class="new" title="Nouveau"':''}>${esc(t.name)}</strong><span>${esc(t.by.join(', '))}${t.bpm&&st.sort==='bpm'?' · '+t.bpm+' BPM':''}</span>${t.why?`<em>${esc(t.why)}</em>`:''}<div class="st"><i style="background:${s[2]}"></i><select aria-label="Style de ${esc(t.name)}"><option value=""${t.st?'':' selected'}>Sans style</option>${(us=>us.some(k=>k[0]===t.st)||!t.st?us:[sty(t.st),...us])(usable()).map(k=>`<option value="${esc(k[0])}"${k[0]===t.st?' selected':''}>${esc(k[1])}</option>`).join('')}</select>${t.sure||!t.st?'':'<button class="ok">Confirmer</button>'}</div></div>${t.local?'<i></i>':`<a class="lk" href="https://open.spotify.com/track/${esc(t.id)}" aria-label="Ouvrir ${esc(t.name)} dans Spotify">${LINK}</a>`}</div>`};
const cov=(l,c='')=>`<span class="cv ${c}">${l?.img?.startsWith('https://')?`<img src="${esc(l.img)}" alt="" loading="lazy">`:esc((l?.name||'').match(/\d+([.,]\d+)?/)?.[0]||'♪')}</span>`;
const fillLists=()=>{const c=playlists.find(l=>l.id===st.pl);$('plb').innerHTML=cov(c)+`<b>${esc(c?.name||'Playlists')}</b><svg viewBox="0 0 24 24" class="ic"><path d="M7 10l5 5 5-5"/></svg>`;$('plb').setAttribute('aria-label','Changer de playlist. Actuelle : '+(c?.name||'aucune'));
 $('pkg').innerHTML=playlists.map((l,i)=>`<button data-pl="${esc(l.id)}" style="--i:${Math.min(i,17)}"${l.id===st.pl?' aria-current="true"':''}>${cov(l)}<b>${esc(l.name)}</b><small>${Number.isFinite(l.n)?plural(l.n,'titre'):''}</small></button>`).join('')};
const head=()=>{const c={};T.forEach(t=>c[t.st]=(c[t.st]||0)+1);const ks=[...styles.map(s=>s[0]),''].filter(k=>c[k]),show=ks.some(Boolean);
 if(st.style&&!c[st.style])st.style='';const kk=ks.filter(Boolean).sort((a,b)=>c[b]-c[a]),sig=st.pl+kk.map(k=>k+sty(k)[1]+sty(k)[2]).join(),box=$('tiles');box.hidden=$('dist').hidden=!show;box.classList.toggle('on',!!st.style);$('dist').className=st.style?'on':'';
 if(box.dataset.s!==sig){box.dataset.s=sig;box.scrollLeft=0;box.innerHTML=kk.map(k=>`<button data-k="${esc(k)}"><i style="background:${sty(k)[2]}"></i>${esc(sty(k)[1])}<b></b></button>`).join('');$('dist').innerHTML=kk.map((k,i)=>`<i data-k="${esc(k)}" style="background:${sty(k)[2]};animation-delay:${i*45}ms"></i>`).join('')}
 for(const b of box.children){b.setAttribute('aria-pressed',st.style===b.dataset.k);b.lastChild.textContent=c[b.dataset.k]}for(const i of $('dist').children){i.style.flexGrow=c[i.dataset.k];i.classList.toggle('s',i.dataset.k===st.style)}
 const en=T.some(t=>t.en>=0);$('seg').hidden=!en;if(!en)st.en='';$('seg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===st.en));
 const n=mood().length;$('go').disabled=!n;if(!$('go').firstChild)$('go').innerHTML=PLAY;$('go').setAttribute('aria-label',n?'Lancer '+(st.style?sty(st.style)[1]:'au hasard'):'Aucun titre')};
let cn=0,cr=0;const count=n=>{cancelAnimationFrame(cr);const a=cn,t0=performance.now();if(RM.matches||a===n){cn=n;$('n').textContent=plural(n,'titre');return}const f=t=>{const p=Math.min((t-t0)/500,1);cn=Math.round(a+(n-a)*(1-(1-p)**4));$('n').textContent=plural(cn,'titre');if(p<1)cr=requestAnimationFrame(f)};cr=requestAnimationFrame(f)};
const list=()=>{const l=view();count(l.length);$('doubt').setAttribute('aria-pressed',st.doubt);$('mk').hidden=!l.length;$('list').innerHTML=l.slice(0,st.max).map((t,i)=>row(t,i)).join('')||(T.length?'<p style="padding:24px 0">Aucun titre ici. Élargis le style ou l\'énergie.</p>':'');$('more').hidden=l.length<=st.max;$('list').className=pop?'in':'';pop=false};
const tab=()=>{document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===st.tab));$('titres').hidden=st.tab!=='titres';$('carte').hidden=st.tab!=='carte';ink();if(st.tab==='carte')map()};
const ink=()=>{const b=document.querySelector('nav button[aria-selected=true]');if(b&&b.offsetWidth)$('ink').style.transform=`translateX(${b.offsetLeft}px) scaleX(${b.offsetWidth})`};
const render=()=>{head();list();tab();if(st.who)who()};

/* ---------- carte des artistes ---------- */
// Une seule carte pour toutes les playlists. Les positions sont calculées à l'avance (map.json) : la distance suit la
// parenté des genres, puis les styles, puis les groupes, puis les feats. Les nouveaux artistes se posent près de leurs feats.
let M=null,MP=null,ALL=new Map(),vw={k:.2,x:0,y:0},only=false,br=false,brp='',near=null,raf=0,anim=0,hulls=[];
const graph=()=>{const sc=new Map();for(const t of T)for(const a of new Set(t.by)){const m=sc.get(a)||{};m[t.st]=(m[t.st]||0)+1;sc.set(a,m)}
 G={cnt:sc,col:a=>{const m=sc.get(a);if(!m)return null;const k=Object.keys(m).sort((p,q)=>m[q]-m[p])[0];return k?sty(k)[2]:look.acc}}};
const rOf=n=>3.2+2.7*Math.sqrt(n);
const readAll=async()=>{ALL=new Map();for(const l of playlists){const c=l.id===st.pl?{items:T}:await cache(l.id);for(const t of c?.items||[])if(!ALL.has(t.id))ALL.set(t.id,{...t,pl:l.id})}};
const loadMap=()=>MP??=(async()=>{const r=await fetch('map.json');if(!r.ok)throw new Error('carte');const j=await r.json();
 const ids=[],seen=new Set();for(const f in base)for(const t in base[f].tracks)if(!seen.has(t)){seen.add(t);ids.push(t)}
 const N=new Map();for(const[n,f,s,x,y,t,c]of j.a)N.set(n,{n,f,s,x,y,c,t:new Set(t.map(i=>ids[i])),r:rOf(t.length)});M={...j,N,seen};
 hulls=j.crews.map((name,i)=>{const m=[...N.values()].filter(a=>a.c[0]===i);if(m.length<2)return null;return{i,name,m,h:hull(m),x:m.reduce((s,a)=>s+a.x,0)/m.length,y:Math.min(...m.map(a=>a.y-a.r)),f:m[0].f}}).filter(Boolean);
 return M})().catch(e=>{MP=null;throw e});
const hull=p=>{const s=[...p].sort((a,b)=>a.x-b.x||a.y-b.y),c=(o,a,b)=>(a.x-o.x)*(b.y-o.y)-(a.y-o.y)*(b.x-o.x),h=q=>{const l=[];for(const v of q){while(l.length>1&&c(l[l.length-2],l[l.length-1],v)<=0)l.pop();l.push(v)}l.pop();return l};return s.length<3?s:[...h(s),...h(s.reverse())]};
const grow=()=>{const nw=[];for(const t of ALL.values())if(!M.seen.has(t.id)){M.seen.add(t.id);nw.push(t)}
 for(const t of nw){const by=[...new Set(t.by)],kn=by.map(a=>M.N.get(a)).filter(Boolean);for(const a of by){let o=M.N.get(a);if(!o){const c=t.pl===st.pl&&fam?M.fam.findIndex(f=>f[0]===fam):-1,z=M.fam[c<0?M.fam.findIndex(f=>f[0]==='re'):c];let h=0;for(const q of a)h=(h*31+q.charCodeAt(0))>>>0;const g=kn[0]||{x:z[2],y:z[3],f:M.fam.indexOf(z)};let x=g.x,y=g.y;
   for(let i=2;i<900;i++){const an=h%360+i*2.4,d=6*Math.sqrt(i);x=g.x+Math.cos(an)*d;y=g.y+Math.sin(an)*d;let ok=true;for(const b of M.N.values())if(Math.hypot(b.x-x,b.y-y)<b.r+9){ok=false;break}if(ok)break}
   o={n:a,f:g.f,s:t.st||'',x,y,c:[],t:new Set(),r:rOf(1)};M.N.set(a,o)}o.t.add(t.id);o.r=rOf(o.t.size)}}
 for(const n in moves){const o=M.N.get(n),f=M.fam.findIndex(q=>q[0]===moves[n]);if(o&&f>=0&&o.f!==f)settle(o,f)}links()};
// Déplacer un artiste vers un autre genre : il prend la première place libre près du centre.
let moves=store.get('moves',{});
const settle=(o,f)=>{const z=M.fam[f];o.of??=o.f;o.f=f;o.s='';let h=0;for(const q of o.n)h=(h*31+q.charCodeAt(0))>>>0;for(let i=1;i<6000;i++){const an=h%360+i*2.4,d=5.5*Math.sqrt(i);o.x=z[2]+Math.cos(an)*d;o.y=z[3]+Math.sin(an)*d;if(d>z[4]-o.r)break;let ok=true;for(const b of M.N.values())if(b!==o&&Math.hypot(b.x-o.x,b.y-o.y)<b.r*.6+o.r*.6+16){ok=false;break}if(ok)break}
 hulls=hulls.map(q=>{const m=[...M.N.values()].filter(a=>a.c[0]===q.i&&a.f===q.f);return m.length<2?null:{...q,m,h:hull(m),x:m.reduce((s,a)=>s+a.x,0)/m.length}}).filter(Boolean)};
const links=()=>{const tr=new Map();for(const a of M.N.values()){a.l=new Map();for(const t of a.t){if(!tr.has(t))tr.set(t,[]);tr.get(t).push(a)}}
 for(const l of tr.values())for(const a of l)for(const b of l)if(a!==b)a.l.set(b,(a.l.get(b)||0)+1);
 M.cnt=M.fam.map(()=>0);for(const a of M.N.values())M.cnt[a.f]++;M.O=[...M.N.values()].sort((a,b)=>b.t.size-a.t.size||b.l.size-a.l.size);M.E=[];for(const a of M.O)for(const[b,w]of a.l)if(a.n<b.n)M.E.push([a,b,w]);M.B=M.E.filter(([a,b])=>a.f!==b.f).sort((p,q)=>q[2]-p[2]||q[0].t.size+q[1].t.size-p[0].t.size-p[1].t.size);const pc={};for(const e of M.B){const q=pair(e);pc[q]=(pc[q]||0)+1}M.R=Object.entries(pc).map(([q,n])=>[...q.split('-').map(Number),n]).sort((a,b)=>a[2]-b[2]);Z=null};
const pair=([a,b])=>Math.min(a.f,b.f)+'-'+Math.max(a.f,b.f),brl=()=>M.B.filter(e=>!brp||pair(e)===brp);
const BG=[13,13,14],mix2=(a,t)=>'#'+[1,3,5].map((i,j)=>Math.round(parseInt(a.substr(i,2),16)*t+BG[j]*(1-t)).toString(16).padStart(2,'0')).join('');
// Apparition au zoom : à chaque niveau, un artiste ne s'affiche que s'il a la place pour son point et son nom.
// Les plus présents passent d'abord. Une fois apparu, il reste en zoomant.
const FN=()=>'"'+look.font+'",system-ui,sans-serif',mc=document.createElement('canvas').getContext('2d'),wd=(t,f)=>{mc.font=f;return mc.measureText(t).width};
const cut=n=>n.length>24?n.slice(0,23)+'…':n,px=(a,k)=>(2.8+a.r*.34)*Math.min((k/.12)**.17,2),ss=(a,b,x)=>{x=Math.min(1,Math.max(0,(x-a)/(b-a)));return x*x*(3-2*x)};
const lod=(l,plain)=>{const z=new Map(),f700='500 13px '+FN(),rk={},rank=new Map();for(const a of l){a.w=wd(cut(a.n),f700);rank.set(a,rk[a.f]=(rk[a.f]??-1)+1)}
 for(let k=.05;k<16;k*=1.2){const g=new Map(),cells=b=>{const o=[];for(let x=Math.floor(b[0]/90);x<=Math.floor(b[2]/90);x++)for(let y=Math.floor(b[1]/45);y<=Math.floor(b[3]/45);y++)o.push(x+','+y);return o},
  free=b=>cells(b).every(c=>(g.get(c)||[]).every(q=>b[0]>=q[2]||b[2]<=q[0]||b[1]>=q[3]||b[3]<=q[1])),add=b=>{for(const c of cells(b)){const m=g.get(c);m?m.push(b):g.set(c,[b])}},
  box=a=>{const r=px(a,k),w=Math.max(a.w/2,r)+7;return[a.x*k-w,a.y*k-r-5,a.x*k+w,a.y*k+r+22]};
  if(!plain)for(const f of M.fam)if(f[4]*k>=130&&f[4]*k<900){const w=wd(f[1],'600 14px '+FN())/2+8,y=(f[3]-f[4])*k+26;add([f[2]*k-w,y-12,f[2]*k+w,y+12])}
  for(const a of l)if(z.has(a))add(box(a));for(const a of l)if(!z.has(a)){const q=M.fam[a.f][4]*k;if(!plain&&(q<130||rank.get(a)>=q*q/(only?500:900)))continue;const b=box(a);if(free(b)){add(b);z.set(a,k)}}if(z.size===l.length)break}
 return z};
let Z=null,zk='';
const scope=()=>{const sel=st.who&&M.N.get(st.who),key=[st.who,only&&st.pl,br&&brp,br,M.O.length,look.font,fk].join('|');if(Z&&key===zk)return;zk=key;
 const l=sel?[sel,...[...sel.l].sort((p,q)=>q[1]-p[1]||q[0].t.size-p[0].t.size).map(q=>q[0]),...M.O.filter(a=>a!==sel&&!sel.l.has(a)&&a.c.some(c=>sel.c.includes(c)))]:only?M.O.filter(a=>G.cnt.has(a.n)).sort((a,b)=>cntp(b)-cntp(a)):br?[...new Set(brl().flatMap(e=>[e[0],e[1]]))].sort((a,b)=>b.t.size-a.t.size):M.O;Z=lod(l,!!sel||br&&!!brp)};
let fk=0;const cntp=a=>Object.values(G.cnt.get(a.n)||{}).reduce((x,y)=>x+y,0);
// Animation : chaque point, chaque genre et chaque trait a sa propre valeur qui rejoint sa cible avec un petit ressort.
let T0=0,LT=0,selT=0,scT=0,idle=0,quiet=null;const FA=[];
const wrap=(t,w)=>{const l=[];for(const x of t.split(' ')){const n=l.length&&l[l.length-1]+' '+x;if(n&&(mc.measureText(n).width<=w||x.length<3))l[l.length-1]=n;else l.push(x)}for(let i=0;i<l.length-1;i++)if(l[i].length<3||/^(et|R&B)$/.test(l[i])&&mc.measureText(l[i]+' '+l[i+1]).width<=w*1.05){l[i]+=' '+l[i+1];l.splice(i+1,1)}return l};
const draw=now=>{raf=0;const cv=$('cv');if(!M?.O||!cv.clientWidth)return;now=performance.now();const still=RM.matches,dt=Math.min((now-LT)/1000,.034);LT=now;if(!T0)T0=now;
 const d=Math.min(devicePixelRatio||1,3),W=cv.clientWidth,H=cv.clientHeight;if(cv.width!==Math.round(W*d)||cv.height!==Math.round(H*d)){cv.width=Math.round(W*d);cv.height=Math.round(H*d)}
 scope();let more=false;const g=cv.getContext('2d'),{k,x,y}=vw,X=v=>(v-x)*k+W/2,Y=v=>(v-y)*k+H/2,F=FN();g.setTransform(d,0,0,d,0,0);g.fillStyle='#0d0d0e';g.fillRect(0,0,W,H);
 const spring=(o,p,v,t,s=190,c=19)=>{if(still){o[p]=t;return}o[v]=(o[v]||0)+((t-(o[p]||0))*s-(o[v]||0)*c)*dt;o[p]=(o[p]||0)+o[v]*dt;if(Math.abs(t-o[p])<.002&&Math.abs(o[v])<.01){o[p]=t;o[v]=0}else more=true};
 const sel=st.who&&M.N.get(st.who),fc=a=>M.fam[a.f][5],all=!sel&&!only,duo=br&&brp?brp.split('-').map(Number):null,hotF=sel?new Set([sel.f,...[...sel.l.keys()].map(a=>a.f)]):duo?new Set(duo):only&&fam?new Set([M.fam.findIndex(f=>f[0]===fam)]):null;
 g.lineCap=g.lineJoin='round';g.textAlign='center';g.textBaseline='middle';
 // genres : des disques nets, qui éclosent l'un après l'autre puis s'effacent derrière les artistes
 const ord=M.ord??=M.fam.map((f,i)=>[i,Math.hypot(f[2],f[3])]).sort((a,b)=>a[1]-b[1]).map(q=>q[0]);
 ord.forEach((i,n)=>{const f=M.fam[i],o=FA[i]??={s:0,m:0},q=f[4]*k;if(still||now-T0>n*38)spring(o,'s','sv',1,130,14);else more=true;spring(o,'m','mv',hotF&&!hotF.has(i)?.32:1,120,22);
  const p=X(f[2]),e=Y(f[3]),r=q*Math.max(o.s,0);if(p+r<0||p-r>W||e+r<0||e-r>H)return;const near=ss(95,240,q);g.globalAlpha=1;g.fillStyle=mix2(f[5],(.27-.2*near)*o.m);g.beginPath();g.arc(p,e,r,0,7);g.fill();if(near>.02){g.globalAlpha=near*.35*o.m;g.strokeStyle=f[5];g.lineWidth=1;g.stroke()}});
 // tracés : une courbe qui se dessine, puis une lueur qui la parcourt
 const live=still?0:Math.max(0,1-Math.max(0,(now-idle)/1000-14)/1.5);
 const arc=(x1,y1,x2,y2,c1,c2,w,o,p=1,flow=0,b=.13)=>{if(p<=0||o<=0)return;const mx=(x1+x2)/2-(y2-y1)*b,my=(y1+y2)/2+(x2-x1)*b,at=t=>[(1-t)**2*x1+2*(1-t)*t*mx+t*t*x2,(1-t)**2*y1+2*(1-t)*t*my+t*t*y2];let c=c1;if(c1!==c2){c=g.createLinearGradient(x1,y1,x2,y2);c.addColorStop(0,c1);c.addColorStop(1,c2)}
  g.strokeStyle=c;g.globalAlpha=o;g.lineWidth=w;const[ex,ey]=at(p);g.beginPath();g.moveTo(x1,y1);g.quadraticCurveTo(x1+(mx-x1)*p,y1+(my-y1)*p,ex,ey);g.stroke();if(flow&&p>=1&&live){const t=(now/2600+flow)%1,[q,e]=at(t);g.globalAlpha=Math.sin(t*Math.PI)*live;g.fillStyle='#fff';g.beginPath();g.arc(q,e,Math.max(1.5,w*.75),0,7);g.fill();more=true}};
 const prog=(t0,i,du=650)=>{if(still)return 1;const p=Math.min(1,Math.max(0,(now-t0-i)/du));if(p<1)more=true;return 1-(1-p)**3};
 if(br&&!brp&&!sel){const o=1-ss(.24,.42,k);if(o)M.R.filter(q=>q[2]>4).reverse().forEach(([a,b,n],i)=>{const p=M.fam[a],q=M.fam[b],D=Math.hypot(q[2]-p[2],q[3]-p[3]),ux=(q[2]-p[2])/D*.62,uy=(q[3]-p[3])/D*.62,x1=X(p[2]+ux*p[4]),y1=Y(p[3]+uy*p[4]),x2=X(q[2]-ux*q[4]),y2=Y(q[3]-uy*q[4]);arc(x1,y1,x2,y2,p[5],q[5],1.2+n*.11,o*.9,prog(scT,120+i*55,800),(i*.37)%1+.001)})}
 const shown=a=>{const z=Z.get(a);return z!==undefined&&k>=z};
 for(const a of M.O){const t=shown(a)?1:0;if(!t&&!a.v)continue;const p=X(a.x),q=Y(a.y);if(p<-90||p>W+90||q<-60||q>H+60){a.v=t;a.w2=0;continue}spring(a,'v','w2',t,t?210:260,t?17:32);if(!t&&a.v<.02)a.v=0}
 const V=M.O.filter(a=>a.v>0&&X(a.x)>-90&&X(a.x)<W+90&&Y(a.y)>-60&&Y(a.y)<H+60),al=a=>Math.min(1,Math.max(0,a.v||0));
 // groupes : un simple contour fin
 const hs=[];if(!br)for(const h of hulls){const v=h.m.filter(a=>al(a)>.4).length;spring(h,'o','ov',v>1&&(!sel||sel.c.includes(h.i))&&(k>.3||sel)?1:0,120,22);if(!h.o||X(h.x)<-300||X(h.x)>W+300)continue;const c=M.fam[h.f][5],R=Math.max(...h.m.map(a=>px(a,k)))+9,sh=mix2(c,.13);for(const[q,e]of[[mix2(c,.5),1],[sh,0]]){g.globalAlpha=h.o;g.beginPath();h.h.forEach((p,i)=>i?g.lineTo(X(p.x),Y(p.y)):g.moveTo(X(p.x),Y(p.y)));g.closePath();g.lineWidth=2*(R+e);g.strokeStyle=g.fillStyle=q;g.stroke();g.fill()}hs.push([h,c,R])}
 // feats
 if(sel){let i=0;for(const[a,w]of sel.l)arc(X(sel.x),Y(sel.y),X(a.x),Y(a.y),fc(sel),fc(a),Math.min(1+w*.5,6),shown(a)?.85:.35,prog(selT,i++*26,620),shown(a)?(i*.31)%1+.001:0);g.setLineDash([2,6]);for(const a of Z.keys())if(a!==sel&&!sel.l.has(a)&&shown(a))arc(X(sel.x),Y(sel.y),X(a.x),Y(a.y),'#fff','#fff',1.2,.5,prog(selT,200),0,0);g.setLineDash([])}
 else if(duo)brl().forEach(([a,b,w],i)=>{const s=a.f===duo[0]?[a,b]:[b,a];arc(X(s[0].x),Y(s[0].y),X(s[1].x),Y(s[1].y),fc(s[0]),fc(s[1]),Math.min(1.2+w*.5,5),.85,prog(scT,150+i*45,800),(i*.37)%1+.001)});
 else for(const[a,b,w]of br?M.B:M.E){const o=Math.min(al(a),al(b));if(!o)continue;const c=a.f!==b.f;arc(X(a.x),Y(a.y),X(b.x),Y(b.y),c?fc(a):'#ffffff',c?fc(b):'#ffffff',Math.min(.8+w*.35,4),o*(c?.5:.12))}
 if(sel||duo)for(const a of Z.keys())if(!shown(a)&&a!==sel){g.globalAlpha=.7*prog(sel?selT:scT,350);g.fillStyle=fc(a);g.beginPath();g.arc(X(a.x),Y(a.y),2,0,7);g.fill()}
 if(sel&&live&&!still&&now>selT){const t=((now-selT)%2400)/2400;g.globalAlpha=(1-t)**2*.6*live;g.strokeStyle=fc(sel);g.lineWidth=1.5;g.beginPath();g.arc(X(sel.x),Y(sel.y),px(sel,k)+t*34,0,7);g.stroke();more=true}
 const B=[];for(const a of V){const r=px(a,k)*Math.max(a.v,0);g.globalAlpha=1;g.fillStyle=only&&G.col(a.n)||fc(a);g.beginPath();g.arc(X(a.x),Y(a.y),r,0,7);g.fill();if(a===sel){g.strokeStyle='#fff';g.lineWidth=2.5;g.stroke()}B.push([X(a.x)-r,Y(a.y)-r,X(a.x)+r,Y(a.y)+r])}
 const put=(t,p,q,s,w,c,o=1,must,ha='#0d0d0e')=>{g.font=`${w} ${s}px ${F}`;const L=g.measureText(t).width/2+3,h=s*.62;if(o<=0||p+L<0||p-L>W||q<-h||q>H+h)return;if(!must)for(const b of B)if(p-L<b[2]&&p+L>b[0]&&q-h<b[3]&&q+h>b[1])return;B.push([p-L,q-h,p+L,q+h]);g.globalAlpha=o;if(ha){g.strokeStyle=ha;g.lineWidth=3;g.strokeText(t,p,q)}g.fillStyle=c;g.fillText(t,p,q)};
 for(const a of V)put(cut(a.n),X(a.x),Y(a.y)+px(a,k)+11+(1-al(a))*7,13,500,'#f5f5f7',al(a),true,mix2(fc(a),.08));
 M.fam.forEach((f,i)=>{const q=f[4]*k,o=FA[i],hot=(sel||duo)&&hotF.has(i),c0=hot?0:1-ss(88,118,q),c=c0<.12?0:c0,v=Math.max(0,Math.min(1,o.s*2-1))*(o.m<1?.35+.65*o.m:1),p=X(f[2]),e=Y(f[3]);if(q<14)return;
  if(c>0){let s=Math.min(Math.max(q*.25,10.5),19);mc.font=`600 ${s}px ${F}`;let l=wrap(f[1],q*1.72);const m=Math.max(...l.map(t=>mc.measureText(t).width));if(m>q*1.84)s*=q*1.84/m;const cnt=q>52&&!br&&!sel,lh=s*1.12,y0=e-(l.length-1)*lh/2-(cnt?7:0);l.forEach((t,j)=>put(t,p,y0+j*lh,s,600,'#f5f5f7',c*v,true,br&&!sel?mix2(f[5],.27):null));if(cnt)put(String(M.cnt[i]),p,y0+l.length*lh+3,13,400,mix2(f[5],.95),c*v,true,null)}
  if(hot&&q>50&&q<=100)put(f[1],p,Y(f[3]-f[4])+17,12,600,f[5],v,false,mix2(f[5],.2));if(q>100&&q<900)put(f[1],p,Y(f[3]-f[4])+26,14,600,f[5],(hot?1:ss(112,140,q))*v,!sel&&!duo,mix2(f[5],.08))});
 for(const[h,c,R]of hs)for(const y of[Math.min(...h.m.map(a=>Y(a.y)))-R-10,Math.max(...h.m.map(a=>Y(a.y)))+R+11]){const n=B.length;put(h.name,X(h.x),y,12,600,mix2(c,.95),h.o,false,mix2(c,.08));if(B.length>n)break}
 if(!br&&!sel)for(const s of M.sty){const i=M.fam.findIndex(f=>f[0]===s[0]),q=M.fam[i][4]*k;if(q>230&&k<1.7&&(!only||s[0]===fam)&&base[s[0]])put(sty(s[1])[1],X(s[2]),Y(s[3]),14,500,only?sty(s[1])[2]:'#8d8d94',.9,false,null)}
 g.globalAlpha=1;$('mhome').classList.toggle('off',!sel&&Math.abs(k/hk-1)<.12);if(more)redraw()};
let hk=1;
const redraw=()=>{raf||=requestAnimationFrame(draw)},touch=()=>{idle=performance.now()};
// Trajet de caméra qui recule légèrement avant de plonger (van Wijk et Nuij).
const fly=(k,x,y)=>{cancelAnimationFrame(anim);touch();if(RM.matches){vw={k,x,y};return redraw()}const W=$('cv').clientWidth,a={...vw},w0=W/a.k,w1=W/k,dx=x-a.x,dy=y-a.y,u=Math.hypot(dx,dy),h=1.25,h2=h*h;let S,at;
 if(u<w0*.001){S=Math.log(w1/w0)/h;at=s=>[0,w0*Math.exp(h*s)]}else{const b0=(w1*w1-w0*w0+h2*h2*u*u)/(2*w0*h2*u),b1=(w1*w1-w0*w0-h2*h2*u*u)/(2*w1*h2*u),r0=Math.log(Math.sqrt(b0*b0+1)-b0),r1=Math.log(Math.sqrt(b1*b1+1)-b1);S=(r1-r0)/h;at=s=>{const q=h*s+r0;return[w0/(h2*u)*(Math.cosh(r0)*Math.tanh(q)-Math.sinh(r0)),w0*Math.cosh(r0)/Math.cosh(q)]}}
 const du=Math.min(1250,Math.max(480,Math.abs(S)*520)),t0=performance.now(),f=t=>{const p=Math.min(Math.max((t-t0)/du,0),1),e=p<.5?4*p**3:1-(2-2*p)**3/2,[q,w]=at(e*S);vw=p<1?{k:W/w,x:a.x+dx*q,y:a.y+dy*q}:{k,x,y};redraw();if(p<1)anim=requestAnimationFrame(f)};anim=requestAnimationFrame(f)};
const fit=(l,max=2.4,go=fly,pad=0)=>{const cv=$('cv');if(!l.length)return;const a=v=>[Math.min(...l.map(o=>o[v]-o.r)),Math.max(...l.map(o=>o[v]+o.r))],[x0,x1]=a('x'),[y0,y1]=a('y');go(Math.min((cv.clientWidth-(pad?70:20))/(x1-x0),(cv.clientHeight-(pad?70:16)-pad)/(y1-y0),max),(x0+x1)/2,(y0+y1)/2)};
const disc=f=>({x:f[2],y:f[3],r:f[4]});
const home=go=>{const z=M.fam.findIndex(f=>f[0]===fam),l=only&&z>=0?[disc(M.fam[z])]:only?M.O.filter(a=>G.cnt.has(a.n)):br&&brp?brp.split('-').map(i=>disc(M.fam[i])):M.fam.map(disc);fit(l,2.4,(k,x,y)=>{hk=k;(go||fly)(k,x,y)})};
let first=true;
const bridges=()=>{if(!br||st.who){if(!st.who)$('who').innerHTML='';return}const l=brl();$('who').innerHTML=`<h2>${plural(l.length,'rencontre')}</h2><div class="duo br">${l.slice(0,brp?200:80).map(([a,b,w])=>`<div><button data-pa="${esc(a.n)}" data-pb="${esc(b.n)}" aria-label="Lancer ${esc(a.n)} et ${esc(b.n)}">${PLAY}</button><p><button data-a="${esc(a.n)}" style="color:${M.fam[a.f][5]}">${esc(a.n)}</button> <button data-a="${esc(b.n)}" style="color:${M.fam[b.f][5]}">${esc(b.n)}</button><em>${esc(M.fam[a.f][1])} × ${esc(M.fam[b.f][1])}</em></p><span>${w}</span></div>`).join('')}</div>${!brp&&l.length>80?'<p class="soft">Choisis une rencontre dans la liste au-dessus de la carte pour voir les autres.</p>':''}`};
const map=async()=>{try{if(!M){$('maph').textContent='Chargement de la carte…';await loadMap()}}catch{$('maph').textContent="La carte n'a pas pu se charger. Vérifie ta connexion et rouvre l'onglet.";say($('maph').textContent);return}
 if(near!==T){near=T;await readAll();grow();$('arts').innerHTML=M.O.map(a=>`<option value="${esc(a.n)}">`).join('')}if(!G)graph();if(st.tab!=='carte')return;
 $('mscope').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===(only?'1':br?'2':'0')));
 $('brs').hidden=!br;if(br){const c={};for(const e of M.B)c[pair(e)]=(c[pair(e)]||0)+1;if(brp&&!c[brp])brp='';$('brs').innerHTML=`<option value="">Tous les genres (${M.B.length})</option>`+Object.keys(c).sort((a,b)=>c[b]-c[a]).map(q=>`<option value="${q}">${esc(q.split('-').map(i=>M.fam[i][1]).join(' × '))} (${c[q]})</option>`).join('');$('brs').value=brp}bridges();
 $('maph').textContent=br?'Plus le ruban est épais, plus il y a de feats entre deux genres. Choisis une rencontre pour voir les artistes.':only?`${plural(G.cnt.size,'artiste')} dans cette playlist, en couleur selon leur style.`:`${M.O.length.toLocaleString('fr-FR')} artistes. Zoome ou touche un genre : plus tu te rapproches, plus d'artistes et de groupes apparaissent.`;
 const mb=$('mapbox');if(!mb.classList.contains('full'))mb.style.height=Math.max(400,innerHeight-mb.getBoundingClientRect().top-scrollY-$('bar').offsetHeight)+'px';if(first){first=false;T0=0;FA.length=0;for(const a of M.O)a.v=0;scT=performance.now();touch();home((k,x,y)=>{vw={k,x,y}})}card();redraw()};
const card=()=>{const a=st.who&&M?.N.get(st.who);$('mcard').hidden=!a;if(!a)return;const f=M.fam[a.f],s=a.s&&styles.some(q=>q[0]===a.s)?sty(a.s)[1]:'';
 $('mcard').innerHTML=`<button data-go="play" class="mp" style="background:${f[5]};color:${on(f[5])}" aria-label="Lancer ${esc(a.n)}">${PLAY}</button><div><b>${esc(a.n)}</b><span>${esc([f[1],s].filter(Boolean).join(', '))}</span><span>${plural(a.t.size,'titre')}, ${plural(a.l.size,'feat')}${a.c.length?' · '+esc(a.c.map(c=>M.crews[c]).join(', ')):''}</span></div><button data-go="x" aria-label="Fermer"><svg viewBox="0 0 24 24" class="ic"><path d="M6 6l12 12M18 6 6 18"/></svg></button><button data-go="more" class="ghost">Titres et feats</button>`};
const goto=(a,move=true)=>{const o=a&&M?.N.get(a);if(a&&!o)return false;if(st.who!==a){selT=performance.now()+(move&&a?350:0);$('mcard').hidden=true;void $('mcard').offsetWidth}touch();st.who=a;card();if(o){who();if(move){const ch=$('mcard').offsetHeight+16;fit([o,...o.l.keys(),...M.O.filter(b=>b.c.some(c=>o.c.includes(c)))],1.7,(k,x,y)=>fly(k,x,y+(ch-40)/2/k),ch+44)}else redraw()}else{$('who').innerHTML='';if(M?.B)bridges();redraw()}return true};
const uris=a=>[...a.t].map(t=>({uri:'spotify:track:'+t}));
const who=()=>{const o=M?.N.get(st.who);if(!o)return;const f=[...o.l].sort((a,b)=>b[1]-a[1]||a[0].n.localeCompare(b[0].n,'fr')),mx=f[0]?.[1]||1,l=T.filter(t=>t.by.includes(st.who)),here=new Set(l.map(t=>t.id)),els=[...o.t].filter(t=>!here.has(t)),kn=els.map(t=>ALL.get(t)).filter(Boolean),un=els.length-kn.length;
 $('who').innerHTML=`<h2>${esc(o.n)}</h2><button class="main" id="wgo">Lancer ${plural(o.t.size,'titre')}</button><label class="mv">Genre sur la carte<select id="wf">${M.fam.map(f=>[f[1],f[0]]).sort((a,b)=>a[0].localeCompare(b[0],'fr')).map(([n,k])=>`<option value="${k}"${k===M.fam[o.f][0]?' selected':''}>${esc(n)}</option>`).join('')}</select></label>${o.c.map(c=>`<h3>${esc(M.crews[c])}</h3><div class="rowb">${M.O.filter(a=>a!==o&&a.c.includes(c)).map(a=>`<button class="ghost" data-a="${esc(a.n)}">${esc(a.n)}</button>`).join('')}</div>`).join('')}${f.length?`<h3>${plural(f.length,'artiste')} en feat</h3><div class="duo">${f.slice(0,60).map(([a,w])=>`<div><button data-duo="${esc(a.n)}" aria-label="Lancer les titres avec ${esc(a.n)}">${PLAY}</button><button data-a="${esc(a.n)}"><b>${esc(a.n)}</b><i style="width:${w/mx*100}%;background:${M.fam[a.f][5]}"></i></button><span>${w}</span></div>`).join('')}</div>`:''}${l.length?`<h3>Dans cette playlist</h3><div>${l.slice(0,100).map((t,i)=>row(t,i)).join('')}</div>`:''}${kn.length?`<h3>Dans tes autres playlists</h3><div>${kn.slice(0,100).map(t=>`<div class="t"><button class="p" data-uri="${esc(t.uri)}" data-nm="${esc(t.name)}" aria-label="Écouter ${esc(t.name)}">${t.img?.startsWith('https://')?`<img src="${esc(t.img)}" alt="" loading="lazy">`:''}<i>${PLAY}</i></button><div><strong>${esc(t.name)}</strong><span>${esc(t.by.join(', '))}</span><span>${esc(playlists.find(p=>p.id===t.pl)?.name||'')}</span></div></div>`).join('')}</div>`:''}${un?`<p class="soft">${plural(un,'autre titre','autres titres')} dans des playlists que tu n'as pas encore ouvertes ici. Leurs noms apparaîtront après ouverture.</p>`:''}`};

/* ---------- lecture ---------- */
const ico=()=>{document.body.classList.toggle('playing',playing);$('pp').innerHTML=playing?PAUSE:PLAY};
const now=async()=>{try{const p=await api('/me/player');playing=!!p?.is_playing;if(p?.item){cur=p.item.uri||'';document.querySelectorAll('.t').forEach(e=>e.firstElementChild.classList.toggle('on',!!cur&&cur.endsWith(':'+e.dataset.id)))}if(p?.item)say(p.item.name+' · '+(p.item.artists||[]).map(a=>a.name).join(', '));ico()}catch(e){if(e.auth)explain(e)}};
const device=async()=>{const d=((await api('/me/player/devices'))?.devices||[]).filter(x=>!x.is_restricted);const x=d.find(x=>x.is_active)||d.find(x=>/smartphone/i.test(x.type))||d[0];return x&&x.id};
let busy=false;const guard=async f=>{if(busy)return;busy=true;try{await f()}catch(e){if(e.nodev||e.reason==='NO_ACTIVE_DEVICE'||(e.status===404))say('Spotify dort. Ouvre-le, lance un son, puis reviens ici.','https://open.spotify.com','Ouvrir Spotify');else{const m=explain(e);if(m)say(m)}}busy=false};
const play=(uris,label)=>guard(async()=>{uris=uris.filter(u=>u.startsWith('spotify:track:')).slice(0,100);if(!uris.length){say('Les fichiers locaux ne se lancent que dans Spotify.');return}say('Lancement…');const d=await device();if(!d)throw{nodev:true};await api('/me/player/play?device_id='+encodeURIComponent(d),'PUT',{uris});playing=true;ico();say(label);setTimeout(now,1500)});
const mix=l=>{const u=l.map(t=>t.uri);for(let i=u.length-1;i>0;i--){const j=Math.random()*(i+1)|0;[u[i],u[j]]=[u[j],u[i]]}play(u,plural(Math.min(u.length,100),'titre')+' au hasard.')};

/* ---------- corrections ---------- */
const fix=(t,k)=>{const f=k===''?['',1]:[k,1];fixes[(fam||'-')+':'+t.id]=f;t.st=k;t.sure=1;t.why='';G=null;head();list();if(st.who)who();say(store.set('fixes',fixes)?`${t.name} : ${sty(k)[1]}.`:"La correction n'a pas pu être enregistrée sur cet appareil.")};
const HEX=/^#[0-9a-f]{6}$/i,FT=['DM Sans','Montserrat','Outfit','Sora','Space Grotesk'];
const paint=()=>{const q=document.documentElement.style;q.setProperty('--acc',look.acc);q.setProperty('--ack',on(look.acc));q.setProperty('--font','"'+look.font+'"');$('font').value=look.font;$('sw').innerHTML=styles.map((s,i)=>!usable().includes(s)?'':`<div class="sty"><input type="color" data-c="${i}" value="${s[2]}" aria-label="Couleur de ${esc(s[1])}"><input data-n="${i}" value="${esc(s[1])}" maxlength="40" aria-label="Nom du style"></div>`).join('')+`<div class="sty"><input type="color" data-c="acc" value="${look.acc}" aria-label="Couleur des boutons"><span style="align-self:center">Boutons</span></div>`};
const saveLook=()=>{store.set('styles',styles);store.set('look',look);paint();G=null;render()};
const copy=async(t,ok)=>{try{await navigator.clipboard.writeText(t);say(ok)}catch{$('imp').value=t;$('imp').select();say('Copie automatique refusée. Le texte est dans le champ de sauvegarde : copie-le à la main.')}};
const doImport=()=>{try{const m=$('imp').value.match(/[\[{][\s\S]*[\]}]/),j=JSON.parse(m[0]);let n=0;
 if(Array.isArray(j)){for(const x of j)if(x&&typeof x.id==='string'&&styles.some(s=>s[0]===x.style)){const o=fixOf(x.id),k=(fam||'-')+':'+x.id;if(o&&o[1]===1&&!o[2])continue;fixes[k]=[x.style,x.sur===true?1:0,String(x.raison||'').slice(0,120)];n++}}
 else{if(Array.isArray(j.styles)){const s=j.styles.filter(s=>Array.isArray(s)&&/^\w{1,12}$/.test(s[0])&&typeof s[1]==='string'&&HEX.test(s[2])).map(s=>[s[0],s[1].slice(0,40),s[2]]);if(s.length)styles=s}for(const[k,v]of Object.entries(j.fixes||{}))if(Array.isArray(v)&&(v[0]===''||styles.some(s=>s[0]===v[0]))){fixes[k]=[v[0],v[1]?1:0,String(v[2]||'').slice(0,120)];n++}for(const[k,v]of Object.entries(j.moves||{}))if(typeof v==='string'){moves[k]=v;n++}store.set('moves',moves);if(near)near=null;if(HEX.test(j.look?.acc))look.acc=j.look.acc;if(FT.includes(j.look?.font))look.font=j.look.font}
 store.set('fixes',fixes);saveLook();load(T.map(({st,sure,why,en,bpm,...r})=>r));$('imp').value='';say(plural(n,'titre importé','titres importés')+'.')}catch{say("Ce texte n'est pas une sauvegarde ni une réponse lisible.")}};

/* ---------- événements ---------- */
$('lf').onsubmit=e=>{e.preventDefault();login($('cid').value.trim())};$('cpr').onclick=async()=>{try{await navigator.clipboard.writeText(REDIRECT);$('cpr').textContent='Copié'}catch{$('lerr').textContent="Copie refusée : sélectionne l'adresse à la main."}};
const choose=id=>{st.pl=id;st.style='';st.en='';st.max=50;st.doubt=false;pop=true;store.set('pl',id);fillLists();scrollTo(0,0);sync()};
const pkOff=f=>{const d=$('pk');if(!d.open||d.classList.contains('bye'))return;d.classList.add('bye');setTimeout(()=>{d.classList.remove('bye');d.close();f?.()},RM.matches?0:240)};
$('plb').onclick=()=>{fillLists();$('pk').showModal();$('pkg').querySelector('[aria-current]')?.scrollIntoView({block:'center'})};$('pkx').onclick=()=>pkOff();$('pk').oncancel=e=>{e.preventDefault();pkOff()};
$('pkg').onclick=e=>{const b=e.target.closest('[data-pl]');if(!b)return;const id=b.dataset.pl;if(id===st.pl)return pkOff();if(!document.startViewTransition||RM.matches){$('pk').close();return choose(id)}
 // la pochette choisie glisse jusqu'à l'en-tête
 const c=b.querySelector('.cv');c.style.viewTransitionName='cov';document.startViewTransition(()=>{$('pk').close();choose(id);$('plb').querySelector('.cv').style.viewTransitionName='cov'}).finished.finally(()=>{const v=$('plb').querySelector('.cv');if(v)v.style.viewTransitionName=''})};
$('tiles').onclick=e=>{const b=e.target.closest('button');if(b){pop=true;b.scrollIntoView({inline:'center',block:'nearest',behavior:'smooth'});st.style=st.style===b.dataset.k?'':b.dataset.k;st.max=50;head();list()}};
$('seg').onclick=e=>{const b=e.target.closest('button');if(b){pop=true;st.en=b.dataset.v;st.max=50;head();list()}};
$('go').onclick=()=>mix(mood());$('q').oninput=e=>{st.q=e.target.value;st.max=50;list()};$('sort').onchange=e=>{pop=true;st.sort=e.target.value;list()};$('doubt').onclick=()=>{pop=true;st.doubt=!st.doubt;list()};$('more').onclick=()=>{st.max+=50;list()};
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b){st.tab=b.dataset.t;tab()}};
const of=e=>{const r=e.target.closest('.t');return r&&byId.get(r.dataset.id)};
const clk=e=>{const t=of(e);if(!t)return;if(e.target.closest('[data-play]'))play([t.uri],t.name);else if(e.target.closest('.ok'))fix(t,t.st)},chg=e=>{const t=of(e);if(t)fix(t,e.target.value)};
$('list').onclick=clk;$('list').onchange=chg;$('who').onchange=e=>{if(e.target.id!=='wf')return chg(e);const o=M.N.get(st.who),k=e.target.value;if(M.fam[o.of??o.f]?.[0]===k&&o.of!==undefined)delete moves[o.n];else moves[o.n]=k;const ok=store.set('moves',moves);settle(o,M.fam.findIndex(f=>f[0]===k));links();$('mapbox').scrollIntoView({block:'start'});goto(o.n);say(ok?`${o.n} est maintenant dans ${M.fam[o.f][1]}.`:"Le changement n'a pas pu être enregistré sur cet appareil.")};$('who').onclick=e=>{const d=e.target.closest('[data-duo]'),a=e.target.closest('[data-a]'),u=e.target.closest('[data-uri]'),pb=e.target.closest('[data-pa]'),o=M.N.get(st.who);if(pb){const b=M.N.get(pb.dataset.pb);mix(uris(M.N.get(pb.dataset.pa)).filter(t=>b.t.has(t.uri.slice(14))))}else if(d){const b=M.N.get(d.dataset.duo);mix(uris(o).filter(t=>b.t.has(t.uri.slice(14))))}else if(a){goto(a.dataset.a);$('mapbox').scrollIntoView({block:'start'})}else if(u)play([u.dataset.uri],u.dataset.nm);else if(e.target.closest('#wgo'))mix(uris(o));else clk(e)};
$('mcard').onclick=e=>{const b=e.target.closest('[data-go]')?.dataset.go;if(b==='x')goto('');else if(b==='play')mix(uris(M.N.get(st.who)));else if(b==='more'){big(false);$('who').scrollIntoView({block:'start'})}};
$('brs').onchange=e=>{scT=performance.now()+300;brp=e.target.value;goto('');map();home()};
$('mscope').onclick=e=>{const b=e.target.closest('button');if(!b||!M)return;scT=performance.now();only=b.dataset.v==='1';br=b.dataset.v==='2';goto('');map();home()};
$('mq').onchange=e=>{const q=e.target.value.trim().toLowerCase();if(!q||!M?.O)return;const f=t=>M.O.find(a=>t(a.n.toLowerCase())),a=f(n=>n===q)||f(n=>n.startsWith(q))||f(n=>n.includes(q));if(a){e.target.value='';e.target.blur();$('mqw').hidden=true;$('msb').setAttribute('aria-expanded',false);map().then(()=>goto(a.n))}else say('Artiste introuvable dans tes playlists.')};
const big=v=>{const b=$('mapbox');v??=!b.classList.contains('full');b.classList.toggle('full',v);document.body.classList.toggle('lock',v);$('mfull').setAttribute('aria-label',v?'Réduire':'Plein écran');requestAnimationFrame(()=>{if(M?.O){if(!st.who)home((k,x,y)=>{vw={k,x,y}});redraw()}})};
const zoom=(f,px,py)=>{const c=$('cv'),W=c.clientWidth/2,H=c.clientHeight/2;px??=W;py??=H;const k=Math.min(Math.max(vw.k*f,.05),14),x=vw.x+(px-W)/vw.k,y=vw.y+(py-H)/vw.k;vw={k,x:x-(px-W)/k,y:y-(py-H)/k};touch();redraw()};
$('msb').onclick=()=>{const o=$('mqw').hidden;$('mqw').hidden=!o;$('msb').setAttribute('aria-expanded',o);if(o)$('mq').focus();map()};
$('mfull').onclick=()=>big();$('mhome').onclick=()=>{if(!M?.O)return;st.who?goto(''):0;home()};const step=(f,px,py)=>{const c=$('cv'),W=c.clientWidth/2,H=c.clientHeight/2,k=Math.min(Math.max(vw.k*f,.05),14);px??=W;py??=H;fly(k,vw.x+(px-W)/vw.k-(px-W)/k,vw.y+(py-H)/vw.k-(py-H)/k)};$('mplus').onclick=()=>step(1.8);$('mminus').onclick=()=>step(1/1.8);
{const c=$('cv'),P=new Map();let mv=0,lt=0,pd=0,ve=[0,0],vt=0;const slide=()=>{let l=performance.now();const f=t=>{const d=Math.min(t-l,34);l=t;vw.x-=ve[0]*d/vw.k;vw.y-=ve[1]*d/vw.k;const q=Math.exp(-d/300);ve=[ve[0]*q,ve[1]*q];redraw();if(Math.hypot(...ve)>.02)anim=requestAnimationFrame(f)};anim=requestAnimationFrame(f)};const at=e=>{const r=c.getBoundingClientRect();return[e.clientX-r.left,e.clientY-r.top]};
c.onpointerdown=e=>{cancelAnimationFrame(anim);c.setPointerCapture(e.pointerId);if(!P.size){mv=0;ve=[0,0];vt=0}touch();redraw();P.set(e.pointerId,at(e));if(P.size>1){mv=99;const[a,b]=[...P.values()];pd=Math.hypot(a[0]-b[0],a[1]-b[1])}};
c.onpointermove=e=>{const o=P.get(e.pointerId);if(!o)return;const p=at(e);if(P.size===1){mv+=Math.hypot(p[0]-o[0],p[1]-o[1]);if(mv>6){vw.x-=(p[0]-o[0])/vw.k;vw.y-=(p[1]-o[1])/vw.k;const n=performance.now(),d=Math.max(n-vt,1);if(vt)ve=[ve[0]*.6+(p[0]-o[0])/d*.4,ve[1]*.6+(p[1]-o[1])/d*.4];vt=n;touch();redraw()}P.set(e.pointerId,p)}
 else{const m=l=>[(l[0][0]+l[1][0])/2,(l[0][1]+l[1][1])/2],q=m([...P.values()]);P.set(e.pointerId,p);const l=[...P.values()],n=m(l),d=Math.hypot(l[0][0]-l[1][0],l[0][1]-l[1][1])||1;vw.x-=(n[0]-q[0])/vw.k;vw.y-=(n[1]-q[1])/vw.k;zoom(d/(pd||d),n[0],n[1]);pd=d}};
const up=(e,ok)=>{const p=P.get(e.pointerId);P.delete(e.pointerId);if(!P.size&&mv>8&&mv<9e9&&performance.now()-vt<60&&Math.hypot(...ve)>.15&&!RM.matches)slide();if(!ok||!p||P.size||mv>8||!M?.O)return;const[px_,py]=p,W=c.clientWidth/2,H=c.clientHeight/2;if(Date.now()-lt<300){lt=0;return step(2.2,px_,py)}lt=Date.now();
 let b=null,bd=1e9;for(const a of Z?.keys()||[]){const z=Z.get(a),v=vw.k>=z;if(!v&&!st.who&&!brp)continue;const d=Math.hypot((a.x-vw.x)*vw.k+W-px_,(a.y-vw.y)*vw.k+H-py)-px(a,vw.k);if(d<bd){bd=d;b=a}}
 if(b&&bd<20)return goto(b.n,false);if(st.who)return goto('');
 const wx=vw.x+(px_-W)/vw.k,wy=vw.y+(py-H)/vw.k,f=M.fam.find(f=>Math.hypot(f[2]-wx,f[3]-wy)<f[4]);if(f){if(f[4]*vw.k<130)fit([disc(f)],2);else step(1.9,px_,py)}};
c.onpointerup=e=>up(e,true);c.onpointercancel=e=>up(e,false);c.onwheel=e=>{e.preventDefault();cancelAnimationFrame(anim);const[a,b]=at(e);zoom(Math.exp(-e.deltaY*.0016),a,b)};
c.onkeydown=e=>{const s=60/vw.k,m={ArrowLeft:[-s,0],ArrowRight:[s,0],ArrowUp:[0,-s],ArrowDown:[0,s]}[e.key];if(m){e.preventDefault();vw.x+=m[0];vw.y+=m[1];redraw()}else if(e.key==='+'||e.key==='=')zoom(1.6);else if(e.key==='-')zoom(1/1.6);else if(e.key==='Escape')st.who?goto(''):big(false)}}
new ResizeObserver(redraw).observe($('cv'));addEventListener('resize',ink);document.addEventListener('visibilitychange',()=>{if(!document.hidden){touch();redraw()}});document.fonts?.ready.then(()=>{fk++;ink();redraw()});
$('pp').onclick=()=>guard(async()=>{await api(playing?'/me/player/pause':'/me/player/play','PUT');playing=!playing;ico()});$('nx').onclick=()=>guard(async()=>{await api('/me/player/next','POST');setTimeout(now,900)});
let mkl=[];$('mk').onclick=()=>{mkl=view().filter(t=>!t.local);const p=playlists.find(l=>l.id===st.pl);$('mkn').value=st.style?sty(st.style)[1]:(p?p.name+' (copie)':'Ma sélection');$('mkt').textContent=`${plural(mkl.length,'titre affiché','titres affichés')} avec ces filtres. Tes playlists actuelles ne changent pas.`;$('mkbox').hidden=false};$('mkno').onclick=()=>$('mkbox').hidden=true;
$('mkok').onclick=()=>guard(async()=>{const name=$('mkn').value.trim();if(!name||!mkl.length)return;$('mkok').disabled=true;let n=0;try{const p=await api('/me/playlists','POST',{name,public:false,description:'Créée avec Ma musique'});for(let i=0;i<mkl.length;i+=100){await api(`/playlists/${p.id}/items`,'POST',{uris:mkl.slice(i,i+100).map(t=>t.uri)});n=Math.min(i+100,mkl.length)}$('mkbox').hidden=true;say(`« ${name} » est créée avec ${plural(n,'titre')}.`,'https://open.spotify.com/playlist/'+p.id,'Voir')}catch(e){if(n){say(`Playlist créée, mais seulement ${n} titres sur ${mkl.length} ont été ajoutés.`);return}throw e}finally{$('mkok').disabled=false}});
$('setb').onclick=()=>{const o=$('set').hidden;if(o)paint();$('set').hidden=!o;document.querySelector('main').hidden=o;$('setb').setAttribute('aria-expanded',o);$('setb').setAttribute('aria-label',o?'Fermer les réglages':'Réglages');$('setb').style.transform=o?'rotate(90deg)':'';if(o)$('set').scrollIntoView()};
$('sw').onchange=e=>{const d=e.target.dataset;if(d.c==='acc')look.acc=e.target.value;else if(d.c)styles[d.c][2]=e.target.value;else if(d.n&&e.target.value.trim())styles[d.n][1]=e.target.value.trim();saveLook()};
$('adds').onclick=()=>{styles.push(['s'+Date.now().toString(36),'Nouveau style','#e0e0e0']);saveLook()};$('font').onchange=e=>{look.font=e.target.value;saveLook()};$('rst').onclick=()=>{styles.forEach(s=>{const d=Object.values(base).flatMap(b=>b.styles).find(d=>d[0]===s[0]);if(d)s[2]=d[2]});look.acc='#1ed760';look.font='DM Sans';saveLook()};
$('cpd').onclick=()=>{const l=T.filter(t=>!t.sure).slice(0,40);if(!l.length){say('Rien à confirmer dans cette playlist.');return}copy(`Classe chaque morceau selon sa production, pas selon l'artiste ni le seul tempo. Cherche des sources si besoin.\nStyles : ${usable().map(s=>s[0]+' = '+s[1]).join(' ; ')}\nMes corrections récentes : ${T.filter(t=>{const f=fixOf(t.id);return f&&f[1]&&!f[2]}).slice(-30).map(t=>`${t.name} (${t.by.join(', ')}) = ${t.st||'sans style'}`).join(' ; ')||'aucune'}\nMorceaux :\n${l.map(t=>JSON.stringify({id:t.id,titre:t.name,artistes:t.by,bpm:t.bpm||undefined})).join('\n')}\nRéponds uniquement en JSON : [{"id":"","style":"code","sur":true,"raison":"courte"}]`,plural(l.length,'titre copié','titres copiés')+'. Colle-les dans Claude.')};
$('cps').onclick=()=>copy(JSON.stringify({fixes,styles,look,moves}),'Sauvegarde copiée.');$('impb').onclick=doImport;$('ref').onclick=()=>{$('setb').click();sync(true)};
$('out').onclick=()=>{store.del('tok');store.del('uid');store.del('lists');try{indexedDB.deleteDatabase('mamusique')}catch{}showLogin()};
let last=0;document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('app').hidden&&Date.now()-last>6e5){last=Date.now();sync();now()}});

/* ---------- démarrage ---------- */
const boot=async()=>{paint();ico();try{setBase(await(await fetch('styles.json')).json())}catch{}
 const q=new URLSearchParams(location.search);if(q.has('code')||q.has('error')){const p=store.get('pkce',null);history.replaceState(null,'',REDIRECT);store.del('pkce');if(q.has('error')||!p||q.get('state')!==p.state){showLogin(q.get('error')==='access_denied'?'Tu as refusé la connexion.':"La connexion n'a pas abouti. Réessaie.");return}try{await token({grant_type:'authorization_code',code:q.get('code'),redirect_uri:REDIRECT,code_verifier:p.v})}catch{showLogin("Spotify a refusé la connexion. Vérifie le Client ID et l'adresse de redirection.");return}}
 if(!store.get('tok',null)){showLogin();return}$('login').hidden=true;$('app').hidden=false;fillLists();last=Date.now();await sync();now()};
// Mise à jour automatique : vérifiée à l'ouverture et à chaque retour dans l'appli, puis rechargement si une version plus récente existe.
if('serviceWorker'in navigator&&isSecureContext){const had=!!navigator.serviceWorker.controller;let re=false;navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&!re){re=true;location.reload()}});
 navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}).then(r=>{const up=()=>{if(!document.hidden)r?.update()?.catch(()=>{})};document.addEventListener('visibilitychange',up);addEventListener('pageshow',up)}).catch(()=>{})}
boot();
