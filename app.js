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
const say=(m,href,txt)=>{$('msg').textContent=m;if(href){const a=document.createElement('a');a.href=href;a.textContent=' '+txt;$('msg').append(a)}};
const explain=e=>{if(e.auth||e.status===401){store.del('tok');showLogin('La connexion a expiré ou a été refusée. Reconnecte-toi.');return''}
 if(e.status===429)return'Spotify limite les demandes. Réessaie après '+new Date(e.until||Date.now()+60000).toLocaleString('fr-FR',{weekday:'short',hour:'2-digit',minute:'2-digit'})+'.';
 if(e.status===403)return/premium/i.test((e.reason||'')+e.message)?'Spotify demande un compte Premium pour cette action.':'Spotify refuse cette action pour ce titre, cette playlist ou ce compte.';
 if(e instanceof TypeError)return navigator.onLine?'Spotify est injoignable.':'Pas de connexion internet.';return"Spotify n'a pas répondu comme prévu. Réessaie."};

/* ---------- données ---------- */
const st={pl:store.get('pl',LATIN),style:'',en:'',q:'',sort:'new',doubt:false,tab:'titres',max:50,who:''};
let playlists=store.get('lists',[]),T=[],byId=new Map(),G=null,playing=false;
const slim=x=>{const t=x.item||x.track;if(!t||t.type==='episode'||!t.uri)return null;const im=t.album?.images||[];return{id:t.id||t.uri,uri:t.uri,name:t.name||'Sans titre',by:(t.artists||[]).map(a=>a.name).filter(Boolean),img:(im[im.length-2]||im[0]||{}).url||'',add:x.added_at||'',local:!!(x.is_local||t.is_local)}};
const load=raw=>{fam=pick(raw||[]);T=[];byId=new Map();for(const r of raw||[])if(!byId.has(r.id)){const t={...r};byId.set(t.id,t);T.push(t)}
 for(const t of T){const f=fixOf(t.id),b=known(t.id);t.en=b?b[2]:-1;t.bpm=b?b[3]:0;if(f){t.st=f[0];t.sure=f[1];t.why=f[2]||''}else if(b){t.st=b[0];t.sure=b[1]}else t.st=null}
 const some=T.some(t=>t.st);for(const t of T)if(t.st===null){t.sure=some?0:1;t.st='';if(some){const c={};for(const u of T)if(u.st&&u.by[0]===t.by[0])c[u.st]=(c[u.st]||0)+(u.sure?3:1);t.st=Object.keys(c).sort((a,b)=>c[b]-c[a])[0]||''}}
 G=null;mapN=24;st.who='';$('who').innerHTML='';render()};
let run=0;
const sync=async force=>{const me=++run,id=st.pl;const c=await cache(id);if(me!==run)return;load(c?.items);if(!c)$('sm').textContent='Premier chargement…';
 try{const lists=[];let p='/me/playlists?limit=50';while(p){const r=await api(p);for(const x of r.items||[])if(x)lists.push({id:x.id,name:x.name,snap:x.snapshot_id,own:x.owner?.id,n:(x.items||x.tracks||{}).total});p=r.next}
  if(me!==run)return;const uid=store.get('uid',null)||(await api('/me')).id;store.set('uid',uid);playlists=lists.filter(l=>l.own===uid);store.set('lists',playlists);fillLists();
  const cur=playlists.find(l=>l.id===id);if(!cur){if(playlists.length){st.pl=playlists[0].id;store.set('pl',st.pl);fillLists();return sync()}$('sm').textContent='Aucune playlist à toi trouvée.';return}
  if(!force&&c&&c.snap===cur.snap){$('sm').textContent='Playlist à jour.';return}
  const raw=[];let u=`/playlists/${id}/items?limit=100`;while(u){const r=await api(u);for(const x of r.items||[]){const s=slim(x);if(s)raw.push(s)}if(me!==run)return;$('sm').textContent=`Chargement : ${raw.length} sur ${r.total}`;u=r.next}
  await cache(id,{snap:cur.snap,items:raw});if(me!==run)return;const old=new Set((c?.items||[]).map(x=>x.id)),nw=c?raw.filter(x=>!old.has(x.id)).length:0;load(raw);$('sm').textContent=nw?plural(nw,'nouveau titre','nouveaux titres')+'.':'Playlist à jour.'}
 catch(e){const m=explain(e);if(m&&me===run)$('sm').textContent=m+(c?' Je montre la dernière version enregistrée.':'')}};

/* ---------- affichage ---------- */
const mood=()=>T.filter(t=>(!st.style||t.st===st.style)&&(st.en===''||t.en===+st.en));
const view=()=>{const q=st.q.trim().toLowerCase(),l=mood().filter(t=>(!st.doubt||!t.sure)&&(!q||(t.name+' '+t.by.join(' ')).toLowerCase().includes(q)));return l.sort(st.sort==='az'?(a,b)=>a.name.localeCompare(b.name,'fr'):st.sort==='bpm'?(a,b)=>(a.bpm||999)-(b.bpm||999):(a,b)=>b.add.localeCompare(a.add))};
const PLAY='<svg viewBox="0 0 20 20"><path d="M3 1l15 9L3 19z"/></svg>',PAUSE='<svg viewBox="0 0 20 20"><path d="M4 2h4v16H4zM12 2h4v16h-4z"/></svg>';
const fresh=t=>t.add&&Date.now()-Date.parse(t.add)<7*864e5;
const row=t=>{const s=sty(t.st);return`<div class="t" data-id="${esc(t.id)}"><button class="p" data-play style="background:${s[2]};color:${on(s[2])}" aria-label="Écouter ${esc(t.name)}">${t.img.startsWith('https://')?`<img src="${esc(t.img)}" alt="" loading="lazy">`:''}<i>${PLAY}</i></button><div><strong>${esc(t.name)}</strong><span>${esc(t.by.join(', '))}${t.bpm?' · '+t.bpm+' BPM':''}</span>${fresh(t)?'<em class="new">Nouveau</em>':''}${t.why?`<em>${esc(t.why)}</em>`:t.sure?'':'<em>Style à confirmer</em>'}</div><div class="r"><select aria-label="Style de ${esc(t.name)}"><option value=""${t.st?'':' selected'}>Sans style</option>${(us=>us.some(k=>k[0]===t.st)||!t.st?us:[sty(t.st),...us])(usable()).map(k=>`<option value="${esc(k[0])}"${k[0]===t.st?' selected':''}>${esc(k[1])}</option>`).join('')}</select>${t.sure||!t.st?'':'<button class="ok">C\'est bon</button>'}${t.local?'':`<a href="https://open.spotify.com/track/${esc(t.id)}">Spotify</a>`}</div></div>`};
const fillLists=()=>{$('pls').innerHTML=playlists.map(l=>`<option value="${esc(l.id)}">${esc(l.name)}${Number.isFinite(l.n)?` (${l.n})`:''}</option>`).join('');$('pls').value=st.pl};
const head=()=>{const c={};T.forEach(t=>c[t.st]=(c[t.st]||0)+1);const ks=[...styles.map(s=>s[0]),''].filter(k=>c[k]),show=ks.some(Boolean);
 if(st.style&&!c[st.style])st.style='';$('tiles').hidden=!show;$('tiles').className=st.style?'on':'';$('tiles').innerHTML=ks.filter(Boolean).map(k=>{const s=sty(k);return`<button data-k="${esc(k)}" aria-pressed="${st.style===k}" style="background:${s[2]};color:${on(s[2])}">${esc(s[1])}<b>${c[k]}</b></button>`}).join('');
 const en=T.some(t=>t.en>=0);$('seg').hidden=!en;if(!en)st.en='';$('seg').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.v===st.en));
 const n=mood().length;$('go').disabled=!n;$('go').textContent=n?'Lancer '+(st.style?sty(st.style)[1].toLowerCase():'au hasard'):'Aucun titre'};
const list=()=>{const l=view();$('n').textContent=plural(l.length,'titre');$('doubt').setAttribute('aria-pressed',st.doubt);$('mk').hidden=!l.length;$('list').innerHTML=l.slice(0,st.max).map(row).join('')||(T.length?'<p style="padding:24px 0">Aucun titre ici. Élargis le style ou l\'énergie.</p>':'');$('more').hidden=l.length<=st.max};
const tab=()=>{document.querySelectorAll('nav button').forEach(b=>b.setAttribute('aria-selected',b.dataset.t===st.tab));$('titres').hidden=st.tab!=='titres';$('carte').hidden=st.tab!=='carte';if(st.tab==='carte')map()};
const render=()=>{head();list();tab();if(st.who)who()};

/* ---------- carte des artistes ---------- */
// Vue d'ensemble : les artistes les plus présents, sans chevauchement, avec leurs liens les plus forts.
// Vue d'un artiste : lui au centre, ses feats autour, puis la liste complète.
let mapN=24;
const graph=()=>{const cnt=new Map(),sc=new Map(),ln=new Map();for(const t of T){const by=[...new Set(t.by)];for(const a of by){cnt.set(a,(cnt.get(a)||0)+1);const m=sc.get(a)||{};m[t.st]=(m[t.st]||0)+1;sc.set(a,m);if(!ln.has(a))ln.set(a,new Map());for(const b of by)if(b!==a)ln.get(a).set(b,(ln.get(a).get(b)||0)+1)}}
 const col=a=>{const m=sc.get(a)||{},k=Object.keys(m).sort((p,q)=>m[q]-m[p])[0];return k?sty(k)[2]:look.acc};
 G={cnt,ln,col,names:[...cnt.keys()].filter(a=>ln.get(a).size).sort((a,b)=>cnt.get(b)-cnt.get(a)||ln.get(b).size-ln.get(a).size)}};
const short=(n,m=15)=>n.length>m?n.slice(0,m-1).trimEnd()+'…':n;
const node=(n,x,y,r,o)=>`<g data-a="${esc(n)}" tabindex="0" role="button" aria-label="${esc(n)}, ${plural(G.cnt.get(n),'titre')}"><circle cx="${x}" cy="${y}" r="${Math.max(r,22)}" fill="transparent"/><circle cx="${x}" cy="${y}" r="${r}" fill="${G.col(n)}"/>${o.in?`<text x="${x}" y="${y+5}" class="in" fill="${on(G.col(n))}">${o.in}</text>`:''}<text x="${x}" y="${y+r+15}"${o.big?' class="bigt"':''}>${esc(short(n,o.big?24:15))}</text></g>`;
const overview=W=>{const names=G.names.slice(0,mapN),n=names.length,ix=new Map(names.map((a,i)=>[a,i])),cols=Math.max(3,Math.floor(W/112)),rows=Math.ceil(n/cols),cw=W/cols,ch=94,H=rows*ch+24,mx=G.cnt.get(names[0]),K=names.map(G.col);
 // Liens les plus forts seulement : deux par artiste.
 const best=new Map();names.forEach((a,i)=>[...G.ln.get(a)].filter(([m])=>ix.has(m)).sort((p,q)=>q[1]-p[1]).slice(0,2).forEach(([m,w])=>{const k=ix.get(m);best.set(Math.min(i,k)+'-'+Math.max(i,k),[Math.min(i,k),Math.max(i,k),w])}));const E=[...best.values()],ad=names.map(()=>[]);for(const[a,b,w]of E){ad[a].push([b,w]);ad[b].push([a,w])}
 // Grille : on échange les places pour rapprocher ceux qui collaborent, puis ceux du même style.
 const cell=names.map((_,i)=>i),at=c=>[c%cols*cw+cw/2,(c/cols|0)*ch+38],D=(p,q)=>{const a=at(p),b=at(q);return Math.hypot(a[0]-b[0],a[1]-b[1])};
 const cost=i=>{let c=0;for(const[k,w]of ad[i])c+=D(cell[i],cell[k])**1.5*Math.min(w,4)**.5/40;for(let k=0;k<n;k++)if(k!==i&&K[k]===K[i]&&D(cell[i],cell[k])<ch*1.6)c-=4;return c};
 let sd=7;const R=()=>(sd=(sd*16807)%2147483647)/2147483647;const N=n*260;for(let t=0;t<N;t++){const a=R()*n|0,b=R()*n|0;if(a===b)continue;const o=cost(a)+cost(b);[cell[a],cell[b]]=[cell[b],cell[a]];const d=cost(a)+cost(b)-o;if(d>0&&R()>Math.exp(-d/(18*(1-t/N)+.01)))[cell[a],cell[b]]=[cell[b],cell[a]]}
 const P=cell.map(at);return`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`+E.map(([a,b,w])=>{const[x1,y1]=P[a],[x2,y2]=P[b],l=Math.hypot(x2-x1,y2-y1)||1,k=l>cw*1.6||l>ch*1.6?26:0;return`<path d="M${x1} ${y1}Q${(x1+x2)/2-(y2-y1)/l*k} ${(y1+y2)/2+(x2-x1)/l*k} ${x2} ${y2}" stroke-width="${Math.min(1.5+w*.7,8)}"/>`}).join('')+names.map((a,i)=>node(a,P[i][0],P[i][1],11+15*Math.sqrt(G.cnt.get(a)/mx),{})).join('')+'</svg>'};
const focus=W=>{const l=[...G.ln.get(st.who)||[]].sort((a,b)=>b[1]-a[1]||G.cnt.get(b[0])-G.cnt.get(a[0])),k=l.slice(0,W<520?8:12),H=k.length?430:150,cx=W/2,cy=k.length?H/2-10:60,rx=Math.min(W/2-58,300),ry=158,mw=k[0]?.[1]||1,P=k.map(([n,w],i)=>{const a=-Math.PI/2+i*2*Math.PI/k.length;return[n,w,cx+Math.cos(a)*rx,cy+Math.sin(a)*ry]});
 return`<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`+P.map(([n,w,x,y])=>`<line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke-width="${2+6*w/mw}" style="stroke:${G.col(n)}"/>`).join('')+P.map(([n,w,x,y])=>node(n,x,y,17,{in:w})).join('')+node(st.who,cx,cy,34,{in:G.cnt.get(st.who),big:1})+'</svg>'};
const map=()=>{if(!G)graph();const box=$('map'),W=Math.max(300,Math.floor(box.clientWidth));$('arts').innerHTML=G.names.map(n=>`<option value="${esc(n)}">`).join('');
 const f=!!st.who&&G.cnt.has(st.who);$('back').hidden=!f;$('mapm').hidden=f||mapN>=Math.min(G.names.length,120);
 $('maph').textContent=f?'Le chiffre donne le nombre de titres en commun. Touche un nom pour passer à cet artiste.':`Les ${Math.min(mapN,G.names.length)} artistes les plus présents, sur ${G.names.length} qui ont un feat. Touche un nom pour voir ses feats.`;
 $('leg').innerHTML=[...new Set(T.map(t=>t.st))].filter(Boolean).map(k=>`<span><i style="background:${sty(k)[2]}"></i>${esc(sty(k)[1])}</span>`).join('');
 box.innerHTML=!G.names.length?'<p style="padding:20px">Aucun feat dans cette playlist.</p>':f?focus(W):overview(W)};
const goto=a=>{if(!G)graph();if(a&&!G.cnt.has(a))return false;st.who=a;map();if(a)who();else $('who').innerHTML='';$('carte').scrollIntoView({block:'start'});return true};
const who=()=>{if(!G)graph();const l=T.filter(t=>t.by.includes(st.who)),f=[...G.ln.get(st.who)||[]].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0],'fr')),mx=f[0]?.[1]||1;
 $('who').innerHTML=`<h2>${esc(st.who)}</h2><button class="main" id="wgo">Lancer ${plural(l.length,'titre')}</button>${f.length?`<h3>${plural(f.length,'artiste')} en feat</h3><div class="duo">${f.slice(0,60).map(([a,w])=>`<div><button data-duo="${esc(a)}" aria-label="Lancer les titres avec ${esc(a)}">${PLAY}</button><button data-a="${esc(a)}"><b>${esc(a)}</b><i style="width:${w/mx*100}%;background:${G.col(a)}"></i></button><span>${w}</span></div>`).join('')}</div>`:''}<h3>Ses titres</h3><div>${l.slice(0,100).map(row).join('')}</div>`};

/* ---------- lecture ---------- */
const ico=()=>{$('pp').innerHTML=playing?PAUSE:PLAY};
const now=async()=>{try{const p=await api('/me/player');playing=!!p?.is_playing;if(p?.item)say(p.item.name+' · '+(p.item.artists||[]).map(a=>a.name).join(', '));ico()}catch(e){if(e.auth)explain(e)}};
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
 else{if(Array.isArray(j.styles)){const s=j.styles.filter(s=>Array.isArray(s)&&/^\w{1,12}$/.test(s[0])&&typeof s[1]==='string'&&HEX.test(s[2])).map(s=>[s[0],s[1].slice(0,40),s[2]]);if(s.length)styles=s}for(const[k,v]of Object.entries(j.fixes||{}))if(Array.isArray(v)&&(v[0]===''||styles.some(s=>s[0]===v[0]))){fixes[k]=[v[0],v[1]?1:0,String(v[2]||'').slice(0,120)];n++}if(HEX.test(j.look?.acc))look.acc=j.look.acc;if(FT.includes(j.look?.font))look.font=j.look.font}
 store.set('fixes',fixes);saveLook();load(T.map(({st,sure,why,en,bpm,...r})=>r));$('imp').value='';say(plural(n,'titre importé','titres importés')+'.')}catch{say("Ce texte n'est pas une sauvegarde ni une réponse lisible.")}};

/* ---------- événements ---------- */
$('lf').onsubmit=e=>{e.preventDefault();login($('cid').value.trim())};$('cpr').onclick=async()=>{try{await navigator.clipboard.writeText(REDIRECT);$('cpr').textContent='Copié'}catch{$('lerr').textContent="Copie refusée : sélectionne l'adresse à la main."}};
$('pls').onchange=e=>{st.pl=e.target.value;st.style='';st.en='';st.max=50;st.doubt=false;store.set('pl',st.pl);sync()};
$('tiles').onclick=e=>{const b=e.target.closest('button');if(b){st.style=st.style===b.dataset.k?'':b.dataset.k;st.max=50;head();list()}};
$('seg').onclick=e=>{const b=e.target.closest('button');if(b){st.en=b.dataset.v;st.max=50;head();list()}};
$('go').onclick=()=>mix(mood());$('q').oninput=e=>{st.q=e.target.value;st.max=50;list()};$('sort').onchange=e=>{st.sort=e.target.value;list()};$('doubt').onclick=()=>{st.doubt=!st.doubt;list()};$('more').onclick=()=>{st.max+=50;list()};
document.querySelector('nav').onclick=e=>{const b=e.target.closest('button');if(b){st.tab=b.dataset.t;tab()}};
const of=e=>{const r=e.target.closest('.t');return r&&byId.get(r.dataset.id)};
const clk=e=>{const t=of(e);if(!t)return;if(e.target.closest('[data-play]'))play([t.uri],t.name);else if(e.target.closest('.ok'))fix(t,t.st)},chg=e=>{const t=of(e);if(t)fix(t,e.target.value)};
$('list').onclick=clk;$('list').onchange=chg;$('who').onchange=chg;$('who').onclick=e=>{const d=e.target.closest('[data-duo]'),a=e.target.closest('[data-a]');if(d)mix(T.filter(t=>t.by.includes(st.who)&&t.by.includes(d.dataset.duo)));else if(a)goto(a.dataset.a);else if(e.target.closest('#wgo'))mix(T.filter(t=>t.by.includes(st.who)));else clk(e)};
const tapMap=e=>{const g=e.target.closest('g');if(g&&g.dataset.a!==st.who)goto(g.dataset.a)};$('map').onclick=tapMap;$('map').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();tapMap(e)}};
$('back').onclick=()=>goto('');$('mapm').onclick=()=>{mapN=Math.min(mapN+24,120);map()};
$('mq').onchange=e=>{const q=e.target.value.trim().toLowerCase();if(!q)return;if(!G)graph();const a=G.names.find(n=>n.toLowerCase()===q)||G.names.find(n=>n.toLowerCase().startsWith(q))||G.names.find(n=>n.toLowerCase().includes(q));if(a){goto(a);e.target.value=''}else say('Aucun feat trouvé pour cet artiste.')};
let rw=innerWidth;addEventListener('resize',()=>{if(innerWidth!==rw){rw=innerWidth;if(st.tab==='carte')map()}});
$('pp').onclick=()=>guard(async()=>{await api(playing?'/me/player/pause':'/me/player/play','PUT');playing=!playing;ico()});$('nx').onclick=()=>guard(async()=>{await api('/me/player/next','POST');setTimeout(now,900)});
let mkl=[];$('mk').onclick=()=>{mkl=view().filter(t=>!t.local);const p=playlists.find(l=>l.id===st.pl);$('mkn').value=st.style?sty(st.style)[1]:(p?p.name+' (copie)':'Ma sélection');$('mkt').textContent=`${plural(mkl.length,'titre affiché','titres affichés')} avec ces filtres. Tes playlists actuelles ne changent pas.`;$('mkbox').hidden=false};$('mkno').onclick=()=>$('mkbox').hidden=true;
$('mkok').onclick=()=>guard(async()=>{const name=$('mkn').value.trim();if(!name||!mkl.length)return;$('mkok').disabled=true;let n=0;try{const p=await api('/me/playlists','POST',{name,public:false,description:'Créée avec Ma musique'});for(let i=0;i<mkl.length;i+=100){await api(`/playlists/${p.id}/items`,'POST',{uris:mkl.slice(i,i+100).map(t=>t.uri)});n=Math.min(i+100,mkl.length)}$('mkbox').hidden=true;say(`« ${name} » est créée avec ${plural(n,'titre')}.`,'https://open.spotify.com/playlist/'+p.id,'Voir')}catch(e){if(n){say(`Playlist créée, mais seulement ${n} titres sur ${mkl.length} ont été ajoutés.`);return}throw e}finally{$('mkok').disabled=false}});
$('setb').onclick=()=>{const o=$('set').hidden;if(o)paint();$('set').hidden=!o;document.querySelector('main').hidden=o;$('setb').setAttribute('aria-expanded',o);$('setb').textContent=o?'Fermer':'Réglages';if(o)$('set').scrollIntoView()};
$('sw').onchange=e=>{const d=e.target.dataset;if(d.c==='acc')look.acc=e.target.value;else if(d.c)styles[d.c][2]=e.target.value;else if(d.n&&e.target.value.trim())styles[d.n][1]=e.target.value.trim();saveLook()};
$('adds').onclick=()=>{styles.push(['s'+Date.now().toString(36),'Nouveau style','#e0e0e0']);saveLook()};$('font').onchange=e=>{look.font=e.target.value;saveLook()};$('rst').onclick=()=>{styles.forEach(s=>{const d=Object.values(base).flatMap(b=>b.styles).find(d=>d[0]===s[0]);if(d)s[2]=d[2]});look.acc='#1ed760';look.font='DM Sans';saveLook()};
$('cpd').onclick=()=>{const l=T.filter(t=>!t.sure).slice(0,40);if(!l.length){say('Rien à confirmer dans cette playlist.');return}copy(`Classe chaque morceau selon sa production, pas selon l'artiste ni le seul tempo. Cherche des sources si besoin.\nStyles : ${usable().map(s=>s[0]+' = '+s[1]).join(' ; ')}\nMes corrections récentes : ${T.filter(t=>{const f=fixOf(t.id);return f&&f[1]&&!f[2]}).slice(-30).map(t=>`${t.name} (${t.by.join(', ')}) = ${t.st||'sans style'}`).join(' ; ')||'aucune'}\nMorceaux :\n${l.map(t=>JSON.stringify({id:t.id,titre:t.name,artistes:t.by,bpm:t.bpm||undefined})).join('\n')}\nRéponds uniquement en JSON : [{"id":"","style":"code","sur":true,"raison":"courte"}]`,plural(l.length,'titre copié','titres copiés')+'. Colle-les dans Claude.')};
$('cps').onclick=()=>copy(JSON.stringify({fixes,styles,look}),'Sauvegarde copiée.');$('impb').onclick=doImport;$('ref').onclick=()=>{$('setb').click();sync(true)};
$('out').onclick=()=>{store.del('tok');store.del('uid');store.del('lists');try{indexedDB.deleteDatabase('mamusique')}catch{}showLogin()};
let last=0;document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!$('app').hidden&&Date.now()-last>6e5){last=Date.now();sync();now()}});

/* ---------- démarrage ---------- */
const boot=async()=>{paint();ico();try{setBase(await(await fetch('styles.json')).json())}catch{}
 const q=new URLSearchParams(location.search);if(q.has('code')||q.has('error')){const p=store.get('pkce',null);history.replaceState(null,'',REDIRECT);store.del('pkce');if(q.has('error')||!p||q.get('state')!==p.state){showLogin(q.get('error')==='access_denied'?'Tu as refusé la connexion.':"La connexion n'a pas abouti. Réessaie.");return}try{await token({grant_type:'authorization_code',code:q.get('code'),redirect_uri:REDIRECT,code_verifier:p.v})}catch{showLogin("Spotify a refusé la connexion. Vérifie le Client ID et l'adresse de redirection.");return}}
 if(!store.get('tok',null)){showLogin();return}$('login').hidden=true;$('app').hidden=false;fillLists();last=Date.now();await sync();now()};
if('serviceWorker'in navigator&&location.protocol==='https:')navigator.serviceWorker.register('sw.js').catch(()=>{});
boot();
