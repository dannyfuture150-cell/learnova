// learnOVA backend: zero dependencies, needs Node 18+.
const http=require('http'),fs=require('fs'),path=require('path'),crypto=require('crypto');
const PORT=process.env.PORT||3000,ADMIN=(process.env.ADMIN_EMAIL||'').toLowerCase();
const DATA=process.env.DATA_FILE||path.join(__dirname,'data','db.json');
const PUB=path.join(__dirname,'public');
const MERCHANT=process.env.MERCHANT_INFO||'Ask the merchant for payment details.';
// Optional: comma separated emails that are always merchants (survives a wiped database). They get a default display name until they set their own on /merchant.html.
const MER_EMAILS=(process.env.MERCHANT_EMAILS||'').toLowerCase().split(',').map(x=>x.trim()).filter(Boolean);
const PRICES={"1":16,"2":20,"3":19,"4":13,"5":20,"6":15,"7":8,"11":16,"12":20,"13":12,"14":16,"15":19,"16":11,"21":18,"22":19};
fs.mkdirSync(path.dirname(DATA),{recursive:true});
let db={users:{},sessions:{},docs:{}};
try{db=JSON.parse(fs.readFileSync(DATA,'utf8'))}catch(e){}
// Email alerts through Resend. Set RESEND_API_KEY and ADMIN_EMAIL (or NOTIFY_EMAIL). Without a key this does nothing.
const RKEY=process.env.RESEND_API_KEY||'',NOTIFY=process.env.NOTIFY_EMAIL||process.env.ADMIN_EMAIL||'',FROM=process.env.MAIL_FROM||'learnOVA <onboarding@resend.dev>',RURL=process.env.RESEND_API_URL||'https://api.resend.com/emails',APPURL=(process.env.APP_URL||process.env.RENDER_EXTERNAL_URL||'').replace(/\/$/,'');
const esc=x=>String(x==null?'':x).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
function notify(subject,rows){
  if(!RKEY||!NOTIFY)return;
  const html='<div style="font-family:system-ui,sans-serif;max-width:480px"><h2 style="margin:0 0 12px">'+esc(subject)+'</h2>'+rows.map(r=>'<p style="margin:4px 0"><b>'+esc(r[0])+':</b> '+esc(r[1])+'</p>').join('')+(APPURL?'<p style="margin-top:18px"><a href="'+esc(APPURL)+'/admin.html" style="background:#0a78cc;color:#fff;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:999px;display:inline-block">Open admin page</a></p>':'<p style="color:#667;margin-top:16px">Open /admin.html to review it.</p>')+'</div>';
  const text=subject+'\n'+rows.map(r=>r[0]+': '+r[1]).join('\n')+(APPURL?'\nReview: '+APPURL+'/admin.html':'');
  fetch(RURL,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+RKEY},body:JSON.stringify({from:FROM,to:[NOTIFY],subject,html,text})})
    .then(x=>{if(!x.ok)x.text().then(t=>console.log('Resend error',x.status,t.slice(0,200)))}).catch(e=>console.log('Resend failed',e.message));
}
const emailOf=u=>(db.users[u]&&db.users[u].email)||'unknown';
let t=null;function save(){clearTimeout(t);t=setTimeout(()=>fs.writeFile(DATA,JSON.stringify(db),()=>{}),200)}

// ---- Course fusion: 22 courses became 15. Saved progress, notes, practicals, reviews and chat rooms move to the fused course.
// [retired id] -> [fused course, offset]: the retired course's topics now follow the first course's 5 items in each level.
const MERGE={8:[6,5],20:[3,5],17:[5,5],19:[2,5],18:[14,5],9:[15,5],10:[12,5]};
const mkey=k=>{const p=String(k).split(':'),m=MERGE[+p[0]];if(!m)return k;p[0]=m[0];if(p.length>2)p[2]=String(+p[2]+m[1]);return p.join(':')};
function migrateMerge(){
  db.meta=db.meta||{};if(db.meta.merged)return;
  const uniq=(v,i,a)=>a.indexOf(v)===i;
  for(const k of Object.keys(db.docs)){
    if(/^data\/users\/[^/]+\/profile$/.test(k)){const pr=db.docs[k];
      if(Array.isArray(pr.owned))pr.owned=pr.owned.map(i=>MERGE[i]?MERGE[i][0]:i).filter(uniq);
      if(pr.prog)for(const o of Object.keys(MERGE)){if(pr.prog[o]!==undefined){const t=MERGE[o][0];pr.prog[t]=Math.max(pr.prog[t]||0,pr.prog[o]||0);delete pr.prog[o]}}
      if(pr.dn)for(const kk of Object.keys(pr.dn)){const p=kk.split(':'),m=MERGE[+p[0]];if(!m)continue;const nk=m[0]+':'+p[1];pr.dn[nk]=(pr.dn[nk]||[]).concat(pr.dn[kk].map(x=>x+m[1])).filter(uniq);delete pr.dn[kk]}
      for(const f of ['pra','nt'])if(pr[f])for(const kk of Object.keys(pr[f])){const nk=mkey(kk);if(nk!==kk){pr[f][nk]=pr[f][kk];delete pr[f][kk]}}
      if(Array.isArray(pr.int))pr.int=pr.int.map(i=>MERGE[i]?MERGE[i][0]:i).filter(uniq);
    }else if(/^reviews\//.test(k)){const rv=db.docs[k];for(const kk of Object.keys(rv)){const nk=mkey(kk);if(nk!==kk){rv[nk]=rv[kk];delete rv[kk]}}}
    else if(/^rooms\/\d+$/.test(k)){const o=+k.slice(6);if(MERGE[o]){const t='rooms/'+MERGE[o][0];db.docs[t]=db.docs[t]||{msgs:[]};db.docs[t].msgs=db.docs[t].msgs.concat(db.docs[k].msgs).sort((a,b)=>a.at-b.at).slice(-300);delete db.docs[k]}}
  }
  db.meta.merged=true;save();
}
migrateMerge();
const hash=(p,s)=>crypto.scryptSync(p,s,32).toString('hex');
const send=(r,c,o)=>{r.writeHead(c,{'Content-Type':'application/json'});r.end(JSON.stringify(o))};
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.jpg':'image/jpeg','.webmanifest':'application/manifest+json','.json':'application/json'};


const slug=u=>String(u).slice(0,8);
const nameOf=u=>(db.docs['data/users/'+u+'/profile']||{}).name||'Learner';
const done=u=>Object.entries((db.docs['data/users/'+u+'/profile']||{}).prog||{}).filter(e=>+e[1]>=4).map(e=>+e[0]);
const tx=(x,n)=>String(x||'').trim().slice(0,n);
// A course is Verified when it is finished AND the admin approved a practical at every one of its 4 levels.
function verified(u){
  const pr=db.docs['data/users/'+u+'/profile']||{},rv=db.docs['reviews/'+u]||{},keys=Object.keys(pr.pra||{});
  return done(u).filter(c=>[0,1,2,3].every(l=>keys.some(k=>k.startsWith(c+':'+l+':')&&rv[k]&&rv[k].status==='approved')));
}
function pub(u){const d=db.docs['portfolio/'+u];if(!d||!d.published)return null;
  return {slug:slug(u),name:nameOf(u),headline:d.headline,bio:d.bio,skills:d.skills,items:d.items,open:d.open,completed:done(u),verified:verified(u),contact:d.showContact?d.contact:''}}

const MINP=+process.env.MIN_PAYOUT||5;
// Referral earnings are counted on the server: $1 for each friend who signed up under a code the user really owns AND has bought at least one course.
const REF_BONUS=1;
function refsOf(u){
  const code=(db.docs['data/users/'+u+'/profile']||{}).code,c=code&&db.docs['codes/'+code];
  if(!c||c.owner!==u)return [];
  const pre='refs/'+code+'/uses/',buyers=new Set(Object.keys(db.docs).filter(k=>k.startsWith('buys/')).map(k=>db.docs[k].uid));
  return Object.keys(db.docs).filter(k=>k.startsWith(pre)).map(k=>({uid:k.slice(pre.length),at:(db.docs[k]||{}).at||0,bought:buyers.has(k.slice(pre.length))}));
}
function earned(u){return refsOf(u).filter(x=>x.bought).length*REF_BONUS}
const payoutsOf=u=>Object.keys(db.docs).filter(k=>k.startsWith('payouts/')&&db.docs[k].uid===u).map(k=>Object.assign({code:k.slice(8)},db.docs[k])).sort((a,b)=>b.at-a.at);
const MIND=+process.env.MIN_DEPOSIT||2;
const depsOf=u=>Object.keys(db.docs).filter(k=>k.startsWith('deposits/')&&db.docs[k].uid===u).map(k=>Object.assign({code:k.slice(9)},db.docs[k])).sort((a,b)=>b.at-a.at);
const deposited=u=>depsOf(u).filter(d=>d.status==='approved').reduce((a,d)=>a+d.amount,0);
const spent=u=>Object.keys(db.docs).filter(k=>k.startsWith('buys/')&&db.docs[k].uid===u).reduce((a,k)=>a+db.docs[k].total,0);
const withdrawn=u=>payoutsOf(u).filter(p=>p.status!=='rejected').reduce((a,p)=>a+p.amount,0);
// Wallet = approved deposits + referral earnings - course purchases - cash outs. Only referral earnings can be cashed out.
const TYPES=['freelance','remote','internship','business','project'];
const CATS=['Design','Video','Writing','Web','Marketing','Other'];
const FEE=Math.min(50,Math.max(0,+process.env.FEE_PCT||10))/100;
const gigsAll=()=>Object.keys(db.docs).filter(k=>k.startsWith('gigs/')).map(k=>Object.assign({id:k.slice(5)},db.docs[k]));
const mordersAll=()=>Object.keys(db.docs).filter(k=>k.startsWith('morders/')).map(k=>Object.assign({id:k.slice(8)},db.docs[k]));
const orderPaid=u=>mordersAll().filter(o=>o.buyer===u&&o.status!=='refunded').reduce((a,o)=>a+o.price,0);
const sold=u=>Math.round(mordersAll().filter(o=>o.seller===u&&o.status==='completed').reduce((a,o)=>a+o.price*(1-FEE),0)*100)/100;
const wallet=u=>Math.round((deposited(u)+earned(u)+sold(u)-spent(u)-orderPaid(u)-withdrawn(u))*100)/100;
const avail=u=>Math.max(0,Math.min(wallet(u),earned(u)+sold(u)-withdrawn(u)));

const isMer=u=>!!(db.users[u]&&db.users[u].merchant);
const merName=u=>(db.docs['merchants/'+u]||{}).name||'';
// Cedi rates a merchant sets per US$1. sell = cedis a learner pays to buy $1 (deposit). buy = cedis the merchant pays for $1 (cash out).
const merRate=(u,k)=>+((db.docs['merchants/'+u]||{})[k])||0;
const ghs=(usd,rate)=>rate>0?Math.round(usd*rate*100)/100:0;
const merPub=m=>({id:m,name:merName(m),info:(db.docs['merchants/'+m]||{}).info||'',buy:merRate(m,'buy'),sell:merRate(m,'sell')});
// ---- community helpers
const isPro=u=>!!(db.users[u]&&db.users[u].pro);
const muted=u=>!!(db.users[u]&&db.users[u].muted);
const nm=u=>{const n=nameOf(u);return n==='Learner'?'Student':n};
const ownedOf=u=>((db.docs['data/users/'+u+'/profile']||{}).owned||[]).map(Number);
const levelsOf=u=>Object.values((db.docs['data/users/'+u+'/profile']||{}).prog||{}).reduce((a,v)=>a+Math.min(4,+v||0),0);
const KINDS=['update','question','achievement','idea'];
const rl={};function limited(u,max=15){const n=Date.now(),a=(rl[u]=(rl[u]||[]).filter(t=>n-t<60000));if(a.length>=max)return true;a.push(n);return false}
const pkey=(a,b)=>[a,b].sort().join('_');
const AUTO=(+process.env.AUTO_RELEASE_DAYS||3)*864e5;
let lastSweep=0;
function sweep(){
  let ch=false;
  for(const k of Object.keys(db.docs)){if(!k.startsWith('morders/'))continue;const o=db.docs[k];
    if(o.status==='delivered'&&o.deliveredAt&&Date.now()-o.deliveredAt>=AUTO){o.status='completed';o.auto=true;ch=true}}
  if(ch)save();
}
setInterval(sweep,600000).unref();
function api(q,r,j){
  const u=q.url.split('?')[0];
  if(u==='/api/signup'||u==='/api/login'){
    const email=String(j.email||'').trim().toLowerCase(),pw=String(j.password||'');
    if(!/^\S+@\S+\.\S+$/.test(email)||pw.length<6)return send(r,400,{error:'Valid email and a password of 6+ characters required'});
    let id=Object.keys(db.users).find(k=>db.users[k].email===email);
    if(u==='/api/signup'){
      if(id)return send(r,409,{error:'Account already exists'});
      // Optional friend code: leave it empty to skip. A wrong code stops sign up so the person can fix it.
      const rc=String(j.ref||'').trim().toUpperCase().slice(0,30),rcd=rc&&db.docs['codes/'+rc];
      if(rc&&!rcd)return send(r,400,{error:'That friend code was not found. Check it or leave it empty.'});
      id=crypto.randomUUID();const salt=crypto.randomBytes(16).toString('hex');
      db.users[id]={email,salt,hash:hash(pw,salt)};
      if(rc){db.docs['refs/'+rc+'/uses/'+id]={at:Date.now()};db.docs['data/users/'+id+'/profile']={used:rc}}
    }else if(!id||db.users[id].hash!==hash(pw,db.users[id].salt))return send(r,401,{error:'Wrong email or password'});
    if(MER_EMAILS.includes(email)){db.users[id].merchant=true;if(!(db.docs['merchants/'+id]||{}).name)db.docs['merchants/'+id]=Object.assign({info:MERCHANT,buy:0,sell:0},db.docs['merchants/'+id],{name:'learnOVA Merchant'})}
    const token=crypto.randomBytes(24).toString('hex');db.sessions[token]=id;save();
    return send(r,200,{token,id});
  }
  if(u==='/api/reset'){
    const email=String(j.email||'').trim().toLowerCase(),uid=Object.keys(db.users).find(k=>db.users[k].email===email),us=db.users[uid];
    if(!us||!us.reset||us.reset.code!==String(j.code||'').trim()||us.reset.exp<Date.now()||String(j.password||'').length<6)return send(r,400,{error:'Invalid or expired reset code, or password too short'});
    us.salt=crypto.randomBytes(16).toString('hex');us.hash=hash(String(j.password),us.salt);delete us.reset;
    for(const t in db.sessions)if(db.sessions[t]===uid)delete db.sessions[t];
    save();return send(r,200,{ok:1});
  }
  if(u==='/api/portfolio/public'){
    const sl=String(j.slug||'');const uid=sl.length>=6&&Object.keys(db.users).find(k=>k.startsWith(sl)),p=uid&&pub(uid);
    return p?send(r,200,p):send(r,404,{error:'Portfolio not found'});
  }
  if(u==='/api/config')return send(r,200,{info:MERCHANT});
  const id=db.sessions[(q.headers.authorization||'').replace('Bearer ','')];
  if(!id)return send(r,401,{error:'Sign in required'});
  if(Date.now()-lastSweep>1000){lastSweep=Date.now();sweep()}
  if(u==='/api/me')return send(r,200,{id,admin:!!ADMIN&&db.users[id].email===ADMIN});
  if(u==='/api/portfolio/mine')return send(r,200,{p:db.docs['portfolio/'+id]||null,completed:done(id),verified:verified(id),slug:slug(id),pra:(db.docs['data/users/'+id+'/profile']||{}).pra||{}});
  if(u==='/api/portfolio/save'){
    if(!done(id).length)return send(r,400,{error:'Finish a course to publish your portfolio'});
    const items=(Array.isArray(j.items)?j.items:[]).slice(0,8).map(i=>({title:tx(i.title,80),desc:tx(i.desc,600),link:/^https?:\/\//.test(i.link||'')?tx(i.link,200):''})).filter(i=>i.title);
    db.docs['portfolio/'+id]={headline:tx(j.headline,100),bio:tx(j.bio,600),skills:tx(j.skills,150),contact:tx(j.contact,100),showContact:!!j.showContact,open:!!j.open,published:!!j.published,items,at:Date.now()};
    save();return send(r,200,{ok:1,slug:slug(id)});
  }
  if(u==='/api/portfolio/list')return send(r,200,{list:Object.keys(db.users).map(pub).filter(Boolean)});
  if(u==='/api/jobs/post'){
    const title=tx(j.title,100),desc=tx(j.desc,1000);
    if(title.length<4||desc.length<10)return send(r,400,{error:'Add a title and a description of the work'});
    db.docs['jobs/JOB-'+crypto.randomBytes(3).toString('hex').toUpperCase()]={owner:id,title,desc,budget:tx(j.budget,60),contact:tx(j.contact,100),status:'pending',type:TYPES.includes(j.type)?j.type:'freelance',at:Date.now()};
    save();return send(r,200,{ok:1});
  }
  if(u==='/api/jobs/list'){
    const jobs=Object.keys(db.docs).filter(k=>k.startsWith('jobs/')&&db.docs[k].status==='approved').map(k=>Object.assign({code:k.slice(5)},db.docs[k])).sort((a,b)=>b.at-a.at)
      .map(x=>({code:x.code,type:x.type||'freelance',title:x.title,desc:x.desc,budget:x.budget,by:nameOf(x.owner)==='Learner'?'Business':nameOf(x.owner),applied:!!db.docs['apps/'+x.code+'/'+id]}));
    return send(r,200,{jobs});
  }
  if(u==='/api/jobs/apply'){
    const jb=db.docs['jobs/'+j.code],k='apps/'+j.code+'/'+id;
    if(!jb||jb.status!=='approved')return send(r,400,{error:'This work is not open'});
    if(jb.owner===id)return send(r,400,{error:'You cannot apply to your own post'});
    if(db.docs[k])return send(r,400,{error:'You already applied'});
    const pt=db.docs['portfolio/'+id];
    db.docs[k]={msg:tx(j.msg,500),at:Date.now(),slug:pt&&pt.published?slug(id):''};save();return send(r,200,{ok:1,contact:jb.contact});
  }
  if(u==='/api/jobs/mine'){
    const posts=Object.keys(db.docs).filter(k=>k.startsWith('jobs/')&&db.docs[k].owner===id).map(k=>{const c=k.slice(5);
      return {code:c,title:db.docs[k].title,status:db.docs[k].status,at:db.docs[k].at,apps:Object.keys(db.docs).filter(a=>a.startsWith('apps/'+c+'/')).map(a=>({name:nameOf(a.split('/')[2]),msg:db.docs[a].msg,slug:db.docs[a].slug,verified:verified(a.split('/')[2]).length>0}))}}).sort((a,b)=>b.at-a.at);
    return send(r,200,{posts});
  }
  if(u==='/api/cashout/mine'){
    const merchants=Object.keys(db.users).filter(m=>isMer(m)&&merName(m)).map(merPub);
    return send(r,200,{available:avail(id),balance:wallet(id),min:MINP,merchants,payouts:payoutsOf(id).map(p=>({code:p.code,amount:p.amount,status:p.status,note:p.note||'',merchant:merName(p.merchant),rate:p.rate||0,ghs:p.ghs||0}))});
  }
  if(u==='/api/cashout/request'){
    const amt=Math.round(+j.amount*100)/100,det=tx(j.details,200),have=avail(id),m=String(j.merchant||'');
    if(!(amt>=MINP))return send(r,400,{error:'The minimum cash out is $'+MINP});
    if(amt>have)return send(r,400,{error:'You only have $'+have.toFixed(2)+' available'});
    if(det.length<6)return send(r,400,{error:'Add where the money should be sent'});
    if(!isMer(m)||!merName(m)||m===id)return send(r,400,{error:'Choose a merchant to pay you'});
    const pcode='PAY-'+crypto.randomBytes(3).toString('hex').toUpperCase();
    const prate=merRate(m,'buy');db.docs['payouts/'+pcode]={uid:id,amount:amt,details:det,merchant:m,status:'pending',rate:prate,ghs:ghs(amt,prate),at:Date.now()};
    notify('Withdrawal request: $'+amt.toFixed(2),[['Code',pcode],['User',emailOf(id)],['Amount','$'+amt.toFixed(2)+(prate?' = GHS '+ghs(amt,prate).toFixed(2)+' at '+prate:'')],['Send to',det],['Merchant',merName(m)]]);
    save();return send(r,200,{ok:1});
  }
  if(u.startsWith('/api/merchant/')){
    if(!isMer(id))return send(r,403,{error:'Merchant only'});
    if(u==='/api/merchant/profile'){
      const name=tx(j.name,40);if(name.length<2)return send(r,400,{error:'Enter the name learners will see'});
      const rt=v=>{if(v===undefined||v===null||String(v).trim()==='')return 0;const n=Math.round(+v*100)/100;return n>0&&n<1000?n:-1};
      const buy=rt(j.buy),sell=rt(j.sell);
      if(buy<0||sell<0)return send(r,400,{error:'Enter rates as cedis per $1, for example 11.80'});
      if(buy&&sell&&buy>sell)return send(r,400,{error:'Your buying rate should not be higher than your selling rate'});
      db.docs['merchants/'+id]={name,info:tx(j.info,160),buy,sell};save();return send(r,200,{ok:1});
    }
    if(u==='/api/merchant/queue'){
      const list=Object.keys(db.docs).filter(k=>k.startsWith('payouts/')&&db.docs[k].merchant===id).map(k=>{const o=db.docs[k];
        return {code:k.slice(8),amount:o.amount,details:o.details,status:o.status,note:o.note||'',at:o.at,learner:nameOf(o.uid),rate:o.rate||0,ghs:o.ghs||0}}).sort((a,b)=>b.at-a.at);
      const deposits=Object.keys(db.docs).filter(k=>k.startsWith('deposits/')&&db.docs[k].merchant===id).map(k=>{const o=db.docs[k];return {code:k.slice(9),amount:o.amount,status:o.status,ref:o.ref||'',at:o.at,learner:nameOf(o.uid),rate:o.rate||0,ghs:o.ghs||0}}).sort((a,b)=>b.at-a.at);
      return send(r,200,{profile:db.docs['merchants/'+id]||{name:'',info:'',buy:0,sell:0},list,deposits});
    }
    if(u==='/api/merchant/payout'){
      const o=db.docs['payouts/'+j.code];
      if(!o||o.merchant!==id||o.status!=='pending')return send(r,400,{error:'This request is not waiting for you'});
      o.status=j.status==='paid'?'paid':'rejected';o.note=tx(j.note,200);save();return send(r,200,{ok:1});
    }
  }
  if(u==='/api/wallet')return send(r,200,{balance:wallet(id),withdrawable:avail(id)});
  if(u==='/api/referrals'){const list=refsOf(id);return send(r,200,{joined:list.length,bought:list.filter(x=>x.bought).length,earned:earned(id),list:list.sort((a,b)=>b.at-a.at).map((x,i)=>({n:i+1,bought:x.bought}))})}
  if(u==='/api/deposit/mine'){
    const merchants=Object.keys(db.users).filter(m=>isMer(m)&&merName(m)).map(merPub);
    return send(r,200,{balance:wallet(id),min:MIND,merchants,deposits:depsOf(id).map(d=>({code:d.code,amount:d.amount,status:d.status,note:d.note||'',merchant:merName(d.merchant),rate:d.rate||0,ghs:d.ghs||0,info:(db.docs['merchants/'+d.merchant]||{}).info||''}))});
  }
  if(u==='/api/deposit/create'){
    const amt=Math.round(+j.amount*100)/100,m=String(j.merchant||'');
    if(!(amt>=MIND))return send(r,400,{error:'The minimum deposit is $'+MIND});
    if(amt>1000)return send(r,400,{error:'The maximum single deposit is $1000'});
    if(!isMer(m)||!merName(m)||m===id)return send(r,400,{error:'Choose a merchant to send your money to'});
    const code='DEP-'+crypto.randomBytes(3).toString('hex').toUpperCase();
    const drate=merRate(m,'sell');db.docs['deposits/'+code]={uid:id,amount:amt,merchant:m,status:'awaiting',ref:'',rate:drate,ghs:ghs(amt,drate),at:Date.now()};save();return send(r,200,{ok:1,code});
  }
  if(u==='/api/deposit/paid'){
    const d=db.docs['deposits/'+j.code],ref=tx(j.ref,120);
    if(!d||d.uid!==id||d.status!=='awaiting')return send(r,400,{error:'This deposit is not waiting for your payment details'});
    if(ref.length<3)return send(r,400,{error:'Enter your payment reference or the sender name'});
    d.ref=ref;d.status='submitted';d.paidAt=Date.now();
    notify('Money sent: $'+d.amount.toFixed(2),[['Code',j.code],['User',emailOf(id)],['Amount','$'+d.amount.toFixed(2)+(d.ghs?' = GHS '+d.ghs.toFixed(2)+' at '+d.rate:'')],['Payment reference',ref],['Merchant',merName(d.merchant)]]);
    save();return send(r,200,{ok:1});
  }
  if(u==='/api/buy'){
    const k='data/users/'+id+'/profile',pr=db.docs[k]=db.docs[k]||{},have=pr.owned||[];
    const todo=[...new Set((Array.isArray(j.ids)?j.ids:[]).map(Number))].filter(n=>PRICES[n]&&!have.includes(n));
    if(!todo.length)return send(r,400,{error:'Nothing to buy'});
    let total=todo.reduce((a,n)=>a+PRICES[n],0);if(pr.used&&!have.length)total=Math.round(total*85)/100;
    const bal=wallet(id);
    if(total>bal)return send(r,400,{error:'Your wallet has $'+bal.toFixed(2)+' but this costs $'+total.toFixed(2)+'. Tap Deposit on Home to add money first.'});
    db.docs['buys/BUY-'+crypto.randomBytes(3).toString('hex').toUpperCase()]={uid:id,ids:todo,total,at:Date.now()};
    pr.owned=[...new Set([...have,...todo])];save();
    return send(r,200,{owned:pr.owned,balance:wallet(id)});
  }
  // ---- Classrooms: a teacher makes a class and shares a code; students join with it ----
  if(u.startsWith('/api/class/')){
    const me=id,ALPHA='ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    const newCode=()=>{let c;do{c='';const b=crypto.randomBytes(6);for(let i=0;i<6;i++)c+=ALPHA[b[i]%ALPHA.length]}while(Object.keys(db.docs).some(k=>k.startsWith('classes/')&&db.docs[k].code===c));return c};
    const find=x=>{const k='classes/'+String(x||'').replace(/[^a-f0-9]/g,'').slice(0,16);return db.docs[k]?[k,db.docs[k]]:[null,null]};
    const role=c=>c.teacher===me?'teacher':c.members.includes(me)?'student':null;
    const stop=m=>send(r,404,{error:m||'Class not found'});
    if(u==='/api/class/mine'){
      const list=Object.keys(db.docs).filter(k=>k.startsWith('classes/')).map(k=>[k,db.docs[k]]).filter(x=>role(x[1])).map(x=>{const c=x[1];return {id:x[0].slice(8),name:c.name,desc:c.desc,role:role(c),teacher:nm(c.teacher),members:c.members.length,code:c.teacher===me?c.code:undefined,closed:!!c.closed,at:Math.max(c.at,(c.posts[0]||{at:0}).at,(c.msgs[c.msgs.length-1]||{at:0}).at)}}).sort((a,b)=>b.at-a.at);
      return send(r,200,{classes:list});
    }
    if(u==='/api/class/create'){
      const name=tx(j.name,60),desc=tx(j.desc,200);
      if(muted(me))return send(r,403,{error:'Your posting has been paused. Contact the admin.'});
      if(name.length<3)return send(r,400,{error:'Give the class a name of at least 3 letters'});
      if(Object.keys(db.docs).filter(k=>k.startsWith('classes/')&&db.docs[k].teacher===me).length>=10)return send(r,400,{error:'You can run up to 10 classes. Delete one you no longer need.'});
      if(limited(me))return send(r,429,{error:'Slow down a little and try again in a minute'});
      const cid=crypto.randomBytes(4).toString('hex'),code=newCode();
      db.docs['classes/'+cid]={teacher:me,name,desc,code,members:[],posts:[],msgs:[],at:Date.now(),closed:false};
      save();return send(r,200,{id:cid,code});
    }
    if(u==='/api/class/join'){
      let code=String(j.code||'').toUpperCase().replace(/[^A-Z0-9]/g,'');if(code.length>6&&code.startsWith('CLS'))code=code.slice(3);
      if(limited('join'+me,8))return send(r,429,{error:'Too many tries. Wait a minute and try again.'});
      const k=Object.keys(db.docs).find(x=>x.startsWith('classes/')&&db.docs[x].code===code),c=k&&db.docs[k];
      if(!c)return send(r,404,{error:'No class has that code. Check it with your teacher.'});
      if(c.teacher===me)return send(r,400,{error:'You are the teacher of this class'});
      if(c.members.includes(me))return send(r,200,{id:k.slice(8),name:c.name,already:1});
      if(c.closed)return send(r,400,{error:'This class is closed to new students.'});
      if(c.members.length>=200)return send(r,400,{error:'This class is full.'});
      c.members.push(me);save();return send(r,200,{id:k.slice(8),name:c.name});
    }
    const [ck,c]=find(j.id);
    if(!c||!role(c))return stop();
    const teacher=c.teacher===me;
    if(u==='/api/class/open'){
      return send(r,200,{id:ck.slice(8),name:c.name,desc:c.desc,role:role(c),teacher:nm(c.teacher),closed:!!c.closed,code:teacher?c.code:undefined,count:c.members.length,members:teacher?c.members.map(x=>({id:x,name:nm(x)})):undefined,
        posts:c.posts.slice(0,50).map(p=>({id:p.id,kind:p.kind,text:p.text,due:p.due,at:p.at})),
        msgs:c.msgs.slice(-80).map(x=>({name:nm(x.uid),mine:x.uid===me,teacher:x.uid===c.teacher,text:x.text,at:x.at}))});
    }
    if(u==='/api/class/msg'){
      const text=tx(j.text,400);
      if(muted(me))return send(r,403,{error:'Your posting has been paused. Contact the admin.'});
      if(c.closed)return send(r,400,{error:'This class is closed.'});
      if(!text)return send(r,400,{error:'Write something first'});
      if(limited(me))return send(r,429,{error:'Slow down a little and try again in a minute'});
      let at=Date.now();while(c.msgs.some(x=>x.at===at))at++;
      c.msgs.push({uid:me,text,at});if(c.msgs.length>300)c.msgs=c.msgs.slice(-300);save();return send(r,200,{ok:1});
    }
    if(u==='/api/class/report'){db.docs['reports/'+crypto.randomBytes(4).toString('hex')]={by:me,type:'msg',target:tx('class '+ck.slice(8)+':'+j.at,60),at:Date.now()};save();return send(r,200,{ok:1})}
    if(u==='/api/class/leave'){
      if(teacher)return send(r,400,{error:'Teachers cannot leave. Close or delete the class instead.'});
      c.members=c.members.filter(x=>x!==me);save();return send(r,200,{ok:1});
    }
    // everything below is for the teacher only
    if(!teacher)return send(r,403,{error:'Only the teacher can do that'});
    if(u==='/api/class/post'){
      const text=tx(j.text,800),kind=['announcement','assignment'].includes(j.kind)?j.kind:'announcement',due=/^\d{4}-\d{2}-\d{2}$/.test(String(j.due||''))?String(j.due):'';
      if(text.length<2)return send(r,400,{error:'Write something first'});
      if(limited(me))return send(r,429,{error:'Slow down a little and try again in a minute'});
      c.posts.unshift({id:crypto.randomBytes(3).toString('hex'),kind,text,due,at:Date.now()});if(c.posts.length>100)c.posts.length=100;
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/class/unpost'){c.posts=c.posts.filter(p=>p.id!==String(j.post||''));save();return send(r,200,{ok:1})}
    if(u==='/api/class/remove'){c.members=c.members.filter(x=>x!==String(j.member||''));save();return send(r,200,{ok:1})}
    if(u==='/api/class/close'){c.closed=!!j.closed;save();return send(r,200,{closed:c.closed})}
    if(u==='/api/class/newcode'){c.code=newCode();save();return send(r,200,{code:c.code})}
    if(u==='/api/class/delete'){delete db.docs[ck];save();return send(r,200,{ok:1})}
    return send(r,404,{error:'Not found'});
  }
  if(u.startsWith('/api/c/')){
    const me=id,g=Number(j.group||0),canGroup=c=>c===0||ownedOf(me).includes(c);
    const shape=(k,p)=>({id:k.slice(6),name:nm(p.uid),kind:p.kind,text:p.text,at:p.at,group:p.group,likes:p.likes.length,liked:p.likes.includes(me),mine:p.uid===me,replies:p.replies.map(x=>({name:nm(x.uid),text:x.text,at:x.at}))});
    const postOf=()=>{const p=db.docs['posts/'+j.id];return p&&!p.removed&&canGroup(p.group)?p:null};
    if(u==='/api/c/feed'){
      if(!canGroup(g))return send(r,403,{error:'Buy this course to join its group'});
      const posts=Object.keys(db.docs).filter(k=>k.startsWith('posts/')&&db.docs[k].group===g&&!db.docs[k].removed).map(k=>[k,db.docs[k]]).sort((a,b)=>b[1].at-a[1].at).slice(0,40).map(x=>shape(x[0],x[1]));
      return send(r,200,{posts});
    }
    if(u==='/api/c/post'){
      const text=tx(j.text,500);
      if(muted(me))return send(r,403,{error:'Your posting has been paused. Contact the admin.'});
      if(text.length<2)return send(r,400,{error:'Write something first'});
      if(!canGroup(g))return send(r,403,{error:'Buy this course to post in its group'});
      if(limited(me))return send(r,429,{error:'Slow down a little and try again in a minute'});
      db.docs['posts/'+crypto.randomBytes(4).toString('hex')]={uid:me,kind:KINDS.includes(j.kind)?j.kind:'update',text,group:g,at:Date.now(),likes:[],replies:[]};
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/rooms'){
      const count=gr=>gr===0?Object.keys(db.users).length:Object.keys(db.users).filter(x=>ownedOf(x).includes(gr)).length;
      return send(r,200,{rooms:[0,...ownedOf(me)].map(gr=>{const m=(db.docs['rooms/'+gr]||{msgs:[]}).msgs,l=m[m.length-1];return {group:gr,last:l?l.text:'',lastBy:l?nm(l.uid):'',mine:!!l&&l.uid===me,at:l?l.at:0,members:count(gr)}})});
    }
    if(u==='/api/c/room'){
      if(!canGroup(g))return send(r,403,{error:'Buy this course to join its group chat'});
      const m=(db.docs['rooms/'+g]||{msgs:[]}).msgs.slice(-80);
      return send(r,200,{msgs:m.map(x=>({name:nm(x.uid),mine:x.uid===me,text:x.text,at:x.at}))});
    }
    if(u==='/api/c/room/send'){
      const text=tx(j.text,400);
      if(muted(me))return send(r,403,{error:'Your chat access has been paused. Contact the admin.'});
      if(text.length<1)return send(r,400,{error:'Write a message first'});
      if(!canGroup(g))return send(r,403,{error:'Buy this course to chat in its group'});
      if(limited(me,30))return send(r,429,{error:'Slow down a little and try again in a minute'});
      const room=db.docs['rooms/'+g]=db.docs['rooms/'+g]||{msgs:[]};let at=Date.now();while(room.msgs.some(x=>x.at===at))at++;
      room.msgs.push({uid:me,text,at});room.msgs=room.msgs.slice(-300);save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/like'){const p=postOf();if(!p)return send(r,404,{error:'Post not found'});const i=p.likes.indexOf(me);i<0?p.likes.push(me):p.likes.splice(i,1);save();return send(r,200,{ok:1})}
    if(u==='/api/c/reply'){
      const p=postOf(),text=tx(j.text,300);
      if(!p)return send(r,404,{error:'Post not found'});
      if(muted(me))return send(r,403,{error:'Your posting has been paused. Contact the admin.'});
      if(text.length<1)return send(r,400,{error:'Write a reply first'});
      if(limited(me))return send(r,429,{error:'Slow down a little and try again in a minute'});
      p.replies.push({uid:me,text,at:Date.now()});p.replies=p.replies.slice(-50);save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/report'){db.docs['reports/'+crypto.randomBytes(4).toString('hex')]={by:me,type:['user','msg'].includes(j.type)?j.type:'post',target:tx(j.id,60),at:Date.now()};save();return send(r,200,{ok:1})}
    if(u==='/api/c/me'){
      const pk=db.docs['partners/'+me],net=db.docs['net/'+me]||{};
      return send(r,200,{net,name:nm(me),owned:ownedOf(me),levels:levelsOf(me),canMentor:done(me).length>0||isPro(me),
        partner:pk&&db.users[pk.with]?{id:pk.with,name:nm(pk.with),levels:levelsOf(pk.with)}:null});
    }
    if(u==='/api/c/profile'){
      db.docs['net/'+me]={goal:tx(j.goal,140),visible:!!j.visible,mentor:!!j.mentor&&(done(me).length>0||isPro(me)),partnerOpen:!!j.partnerOpen};
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/people'){
      const mine=new Set(ownedOf(me)),words=new Set(String((db.docs['net/'+me]||{}).goal||'').toLowerCase().split(/\W+/).filter(w=>w.length>3));
      let list=Object.keys(db.users).filter(x=>x!==me&&(db.docs['net/'+x]||{}).visible&&!muted(x)).map(x=>{
        const n=db.docs['net/'+x],oc=ownedOf(x),sh=oc.filter(c=>mine.has(c)).length+String(n.goal||'').toLowerCase().split(/\W+/).filter(w=>words.has(w)).length;
        return {id:x,name:nm(x),goal:n.goal||'',courses:oc,mentor:!!n.mentor,pro:isPro(x),partnerOpen:!!n.partnerOpen,sim:sh,levels:levelsOf(x)}});
      if(j.filter==='mentors')list=list.filter(p=>p.mentor);if(j.filter==='partners')list=list.filter(p=>p.partnerOpen);
      return send(r,200,{people:list.sort((a,b)=>b.sim-a.sim).slice(0,40)});
    }
    if(u==='/api/c/dm/send'){
      const to=String(j.to||''),text=tx(j.text,400),th='dm/'+pkey(me,to),old=db.docs[th];
      if(!db.users[to]||to===me)return send(r,400,{error:'Choose someone to message'});
      if(muted(me))return send(r,403,{error:'Your messaging has been paused. Contact the admin.'});
      if(text.length<1)return send(r,400,{error:'Write a message first'});
      if(!old&&!(db.docs['net/'+to]||{}).visible)return send(r,403,{error:'This person is not open to messages'});
      if(limited(me,30))return send(r,429,{error:'Slow down a little and try again in a minute'});
      const d=db.docs[th]=old||{a:me,b:to,msgs:[]};
      d.msgs.push({from:me,text,at:Date.now(),type:['mentor','partner'].includes(j.type)?j.type:''});d.msgs=d.msgs.slice(-200);
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/dm/list'){
      const list=Object.keys(db.docs).filter(k=>k.startsWith('dm/')&&(db.docs[k].a===me||db.docs[k].b===me)).map(k=>{const d=db.docs[k],o=d.a===me?d.b:d.a,l=d.msgs[d.msgs.length-1];return {id:o,name:nm(o),last:l.text,mine:l.from===me,at:l.at}}).sort((a,b)=>b.at-a.at);
      return send(r,200,{list});
    }
    if(u==='/api/c/dm/open'){
      const o=String(j.with||''),d=db.docs['dm/'+pkey(me,o)]||{msgs:[]};
      return send(r,200,{name:db.users[o]?nm(o):'',msgs:d.msgs.slice(-50).map(m=>({mine:m.from===me,text:m.text,at:m.at,type:m.type})),
        canAccept:d.msgs.some(m=>m.type==='partner'&&m.from===o)&&!db.docs['partners/'+me]&&!db.docs['partners/'+o]});
    }
    if(u==='/api/c/partner/accept'){
      const o=String(j.with||''),d=db.docs['dm/'+pkey(me,o)];
      if(!d||!d.msgs.some(m=>m.type==='partner'&&m.from===o))return send(r,400,{error:'There is no partner request to accept'});
      if(db.docs['partners/'+me]||db.docs['partners/'+o])return send(r,400,{error:'One of you already has an accountability partner'});
      db.docs['partners/'+me]={with:o,at:Date.now()};db.docs['partners/'+o]={with:me,at:Date.now()};
      d.msgs.push({from:me,text:'I accepted. We are accountability partners now!',at:Date.now(),type:''});save();return send(r,200,{ok:1});
    }
    if(u==='/api/c/partner/end'){const p=db.docs['partners/'+me];if(p)delete db.docs['partners/'+p.with];delete db.docs['partners/'+me];save();return send(r,200,{ok:1})}
    if(u==='/api/c/live'){
      const now=Date.now();
      return send(r,200,{sessions:Object.keys(db.docs).filter(k=>k.startsWith('live/')&&db.docs[k].when>now-3*3600e3).map(k=>{const s=db.docs[k];return {id:k.slice(5),title:s.title,desc:s.desc,host:s.host,when:s.when,link:s.link,going:s.rsvp.length,rsvp:s.rsvp.includes(me)}}).sort((a,b)=>a.when-b.when)});
    }
    if(u==='/api/c/live/rsvp'){const s=db.docs['live/'+j.id];if(!s)return send(r,404,{error:'Session not found'});const i=s.rsvp.indexOf(me);i<0?s.rsvp.push(me):s.rsvp.splice(i,1);save();return send(r,200,{ok:1})}
  }
  if(u.startsWith('/api/m/')){
    const me=id,ord=()=>db.docs['morders/'+j.order],bad=m=>send(r,400,{error:m||'Not allowed'});
    if(u==='/api/m/list'){
      const cat=String(j.category||'All');
      const gigs=gigsAll().filter(g=>g.status==='approved'&&!muted(g.uid)&&(cat==='All'||g.category===cat)).sort((a,b)=>b.at-a.at).map(g=>{
        const rs=mordersAll().filter(o=>o.gig===g.id&&o.stars);
        return {id:g.id,uid:g.uid,seller:nm(g.uid),title:g.title,desc:g.desc,price:g.price,days:g.days,category:g.category,verified:verified(g.uid).length>0,
          rating:rs.length?Math.round(rs.reduce((a,o)=>a+o.stars,0)/rs.length*10)/10:0,reviews:rs.length,mine:g.uid===me}});
      return send(r,200,{gigs});
    }
    if(u==='/api/m/mine'){
      const view=o=>({id:o.id,title:o.title,price:o.price,status:o.status,note:o.note,delivery:o.delivery,dispute:o.dispute||'',autoAt:o.deliveredAt?o.deliveredAt+AUTO:0,stars:o.stars||0,earn:Math.round(o.price*(1-FEE)*100)/100,buyer:nm(o.buyer),seller:nm(o.seller),at:o.at});
      return send(r,200,{canSell:done(me).length>0,fee:Math.round(FEE*100),
        gigs:gigsAll().filter(g=>g.uid===me).map(g=>({id:g.id,title:g.title,price:g.price,status:g.status,category:g.category})),
        selling:mordersAll().filter(o=>o.seller===me).sort((a,b)=>b.at-a.at).map(view),buying:mordersAll().filter(o=>o.buyer===me).sort((a,b)=>b.at-a.at).map(view)});
    }
    if(u==='/api/m/gig'){
      const title=tx(j.title,100),desc=tx(j.desc,600),price=Math.round(+j.price*100)/100,days=Math.round(+j.days);
      if(!done(me).length)return bad('Finish all 4 levels of a course before you sell your skills');
      if(muted(me))return bad('Your marketplace access has been paused. Contact the admin.');
      if(title.length<4||desc.length<20)return bad('Add a clear title and a description of at least 20 characters');
      if(!(price>=3&&price<=500))return bad('The price must be between $3 and $500');
      if(!(days>=1&&days<=60))return bad('Delivery time must be 1 to 60 days');
      if(gigsAll().filter(g=>g.uid===me&&g.status!=='rejected').length>=10)return bad('You can have up to 10 services');
      db.docs['gigs/'+crypto.randomBytes(3).toString('hex')]={uid:me,title,desc,price,days,category:CATS.includes(j.category)?j.category:'Other',status:'pending',at:Date.now()};
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/m/order'){
      const g=db.docs['gigs/'+j.gig];
      if(!g||g.status!=='approved')return bad('This service is not available');
      if(g.uid===me)return bad('You cannot order your own service');
      if(muted(me))return bad('Your marketplace access has been paused. Contact the admin.');
      const bal=wallet(me);if(bal<g.price)return bad('Your wallet has $'+bal.toFixed(2)+' but this costs $'+g.price.toFixed(2)+'. Tap Deposit on Home to add money first.');
      db.docs['morders/ORD-'+crypto.randomBytes(3).toString('hex').toUpperCase()]={buyer:me,seller:g.uid,gig:j.gig,title:g.title,price:g.price,status:'paid',note:tx(j.note,300),delivery:'',at:Date.now()};
      save();return send(r,200,{ok:1,balance:wallet(me)});
    }
    if(u==='/api/m/deliver'){const o=ord();if(!o||o.seller!==me||o.status!=='paid')return bad();const m=tx(j.msg,500);if(m.length<3)return bad('Describe or link your finished work');o.status='delivered';o.delivery=m;o.deliveredAt=Date.now();save();return send(r,200,{ok:1})}
    if(u==='/api/m/decline'){const o=ord();if(!o||o.seller!==me||o.status!=='paid')return bad();o.status='refunded';save();return send(r,200,{ok:1})}
    if(u==='/api/m/accept'){const o=ord();if(!o||o.buyer!==me||o.status!=='delivered')return bad();o.status='completed';save();return send(r,200,{ok:1})}
    if(u==='/api/m/dispute'){const o=ord();if(!o||o.buyer!==me||o.status!=='delivered')return bad();o.status='disputed';o.dispute=tx(j.note,300)||'No reason given';save();return send(r,200,{ok:1})}
    if(u==='/api/m/rate'){const o=ord(),n=Math.round(+j.stars);if(!o||o.buyer!==me||o.status!=='completed'||o.stars||!(n>=1&&n<=5))return bad();o.stars=n;save();return send(r,200,{ok:1})}
  }
  if(u.startsWith('/api/admin/')){
    if(!ADMIN||db.users[id].email!==ADMIN)return send(r,403,{error:'Admin only'});
    if(u==='/api/admin/overview'){
      const users=[],practicals=[];let purchases=0,referrals=0;
      for(const uid in db.users){
        const pr=db.docs['data/users/'+uid+'/profile']||{},owned=pr.owned||[],rv=db.docs['reviews/'+uid]||{};
        purchases+=owned.length;users.push({id:uid,email:db.users[uid].email,owned,prog:pr.prog||{},verified:verified(uid),merchant:isMer(uid),pro:isPro(uid),muted:muted(uid)});
        for(const k in (pr.pra||{}))practicals.push({uid,email:db.users[uid].email,key:k,text:pr.pra[k],review:rv[k]||null});
      }
      for(const k in db.docs)if(/^refs\/[^/]+\/uses\/[^/]+$/.test(k))referrals++;
      const requests=Object.keys(db.docs).filter(k=>k.startsWith('requests/')).map(k=>Object.assign({id:k.slice(9)},db.docs[k],{email:(db.users[db.docs[k].uid]||{}).email}));
      const deposits=Object.keys(db.docs).filter(k=>k.startsWith('deposits/')).map(k=>Object.assign({code:k.slice(9),email:(db.users[db.docs[k].uid]||{}).email,merchantName:merName(db.docs[k].merchant)},db.docs[k]));
      const jobs=Object.keys(db.docs).filter(k=>k.startsWith('jobs/')).map(k=>Object.assign({code:k.slice(5),email:(db.users[db.docs[k].owner]||{}).email},db.docs[k]));
      const payouts=Object.keys(db.docs).filter(k=>k.startsWith('payouts/')).map(k=>Object.assign({code:k.slice(8),email:(db.users[db.docs[k].uid]||{}).email,merchantName:merName(db.docs[k].merchant)},db.docs[k]));
      const reports=Object.keys(db.docs).filter(k=>k.startsWith('reports/')).map(k=>{const x=db.docs[k];let text='',author='';
        if(x.type==='post'){const po=db.docs['posts/'+x.target];if(po){text=po.text;author=po.uid}}
        else if(x.type==='msg'){const pr=String(x.target).split(':'),m=(db.docs['rooms/'+pr[0]]||{msgs:[]}).msgs.find(y=>String(y.at)===pr[1]);if(m){text=m.text;author=m.uid}}
        else author=x.target;
        return {id:k.slice(8),type:x.type,by:(db.users[x.by]||{}).email,at:x.at,target:x.target,text,author,authorEmail:((db.users[author]||{}).email)||''}}).sort((a,b)=>b.at-a.at);
      const live=Object.keys(db.docs).filter(k=>k.startsWith('live/')).map(k=>Object.assign({id:k.slice(5)},db.docs[k])).sort((a,b)=>a.when-b.when);
      const gigs=gigsAll().map(g=>Object.assign({},g,{email:(db.users[g.uid]||{}).email})).sort((a,b)=>b.at-a.at);
      const disputes=mordersAll().filter(o=>o.status==='disputed').map(o=>Object.assign({},o,{buyerEmail:(db.users[o.buyer]||{}).email,sellerEmail:(db.users[o.seller]||{}).email}));
      return send(r,200,{stats:{users:users.length,purchases,referrals,requests:requests.length,pending:practicals.filter(x=>!x.review).length,pendingDeposits:deposits.filter(o=>o.status==='submitted').length},users,practicals,requests,deposits,jobs,payouts,reports,live,gigs,disputes});
    }
    if(u==='/api/admin/resetcode'){
      const us=db.users[j.uid];if(!us)return send(r,404,{error:'No such user'});
      const code=String(crypto.randomInt(100000,999999));us.reset={code,exp:Date.now()+864e5};save();return send(r,200,{code});
    }
    if(u==='/api/admin/job'){
      const jb=db.docs['jobs/'+j.code];if(!jb)return send(r,404,{error:'No such post'});
      jb.status=j.status==='approved'?'approved':'rejected';save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/merchant'){
      if(!db.users[j.uid])return send(r,404,{error:'No such user'});
      db.users[j.uid].merchant=!!j.on;save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/deposit'){
      const d=db.docs['deposits/'+j.code];if(!d)return send(r,404,{error:'No such deposit'});
      if(d.status==='approved')return send(r,400,{error:'Already approved'});
      d.status=j.status==='approved'?'approved':'rejected';d.note=tx(j.note,200);save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/live'){
      if(j.del){delete db.docs['live/'+j.id];save();return send(r,200,{ok:1})}
      const when=Date.parse(j.when),link=tx(j.link,300),title=tx(j.title,100);
      if(!title||!(when>0))return send(r,400,{error:'Add a title and a valid date and time'});
      if(link&&!/^https:\/\//.test(link))return send(r,400,{error:'The join link must start with https://'});
      db.docs['live/'+crypto.randomBytes(3).toString('hex')]={title,desc:tx(j.desc,300),host:tx(j.host,60),when,link,rsvp:[],at:Date.now()};save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/mod'){
      if(j.action==='delpost'){const p=db.docs['posts/'+j.id];if(p)p.removed=true}
      else if(j.action==='mute'&&db.users[j.uid])db.users[j.uid].muted=!!j.on;
      else if(j.action==='pro'&&db.users[j.uid])db.users[j.uid].pro=!!j.on;
      else if(j.action==='delmsg'){const rm=db.docs['rooms/'+Number(j.group)];if(rm)rm.msgs=rm.msgs.filter(y=>String(y.at)!==String(j.at))}
      else if(j.action==='dismiss')delete db.docs['reports/'+j.id];
      else return send(r,400,{error:'Unknown action'});
      save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/gig'){
      const g=db.docs['gigs/'+j.id];if(!g)return send(r,404,{error:'No such service'});
      g.status=j.status==='approved'?'approved':'rejected';save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/morder'){
      const o=db.docs['morders/'+j.id];if(!o||o.status!=='disputed')return send(r,400,{error:'This order is not in dispute'});
      o.status=j.action==='release'?'completed':'refunded';save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/payout'){
      const o=db.docs['payouts/'+j.code];if(!o)return send(r,404,{error:'No such request'});
      o.status=j.status==='paid'?'paid':'rejected';o.note=tx(j.note,200);save();return send(r,200,{ok:1});
    }
    if(u==='/api/admin/review'){
      const uid=String(j.uid),key=String(j.key),st=j.status==='approved'?'approved':'revise';
      if(!db.users[uid])return send(r,404,{error:'No such user'});
      const rv=db.docs['reviews/'+uid]=db.docs['reviews/'+uid]||{};
      rv[key]={status:st,feedback:String(j.feedback||'').slice(0,500),at:Date.now()};
      if(st==='revise'){const pr=db.docs['data/users/'+uid+'/profile'],a=key.split(':');
        if(pr&&pr.dn&&pr.dn[a[0]+':'+a[1]])pr.dn[a[0]+':'+a[1]]=pr.dn[a[0]+':'+a[1]].filter(x=>x!==+a[2]);}
      save();return send(r,200,{ok:1});
    }
  }
  if(u==='/api/db'){
    const p=String(j.path||'').replace(/^\/+|\/+$/g,''),s=p.split('/');
    if(s[0]==='data'&&s[1]==='users'&&s[2]!==id)return send(r,403,{error:'Private data'});
    if(s[0]==='reviews'&&s[1]!==id)return send(r,403,{error:'Private data'});
    if(j.op==='get')return send(r,200,{data:db.docs[p]||null});
    if(j.op==='set'){
      if(!['data','codes','refs'].includes(s[0]))return send(r,403,{error:'Not allowed'});
      if(s[0]==='codes'){
        if(db.docs[p]&&db.docs[p].owner!==id)return send(r,403,{error:'Code taken'});
        if(!j.data||j.data.owner!==id)return send(r,403,{error:'Invalid code'});
      }
      if(s[0]==='refs'){
        const c=db.docs['codes/'+s[1]];
        if(s.length!==4||s[2]!=='uses'||s[3]!==id||!c||c.owner===id||db.docs[p])return send(r,403,{error:'Invalid referral'});
      }
      if(s[0]==='data'&&s[3]==='profile'&&j.data){
        const old=db.docs[p]||{},rv=db.docs['reviews/'+id];
        if(rv&&old.pra)for(const k in rv)if(old.pra[k]!==(j.data.pra||{})[k])delete rv[k]; // edited after review: needs review again
        j.data.owned=old.owned||[];delete j.data.bal;
      }
      db.docs[p]=j.data;save();return send(r,200,{ok:1});
    }
    if(j.op==='add'){
      if(s[0]!=='requests')return send(r,403,{error:'Not allowed'});
      const k=crypto.randomUUID();db.docs[p+'/'+k]=Object.assign({},j.data,{uid:id});save();return send(r,200,{id:k});
    }
    if(j.op==='list'){
      if(s[0]==='requests'&&(!ADMIN||db.users[id].email!==ADMIN))return send(r,403,{error:'Admin only'});
      if(s[0]==='data'||s[0]==='codes')return send(r,403,{error:'Not allowed'});
      const pre=p+'/';
      return send(r,200,{docs:Object.keys(db.docs).filter(k=>k.startsWith(pre)&&!k.slice(pre.length).includes('/')).map(k=>({id:k.slice(pre.length),data:db.docs[k]}))});
    }
  }
  send(r,404,{error:'Not found'});
}

http.createServer((q,r)=>{
  if(q.url.startsWith('/api/')){
    let b='';q.on('data',d=>{b+=d;if(b.length>1e6)q.destroy()});
    q.on('end',()=>{let j={};try{j=JSON.parse(b||'{}')}catch(e){}api(q,r,j)});return;
  }
  let f=decodeURIComponent(q.url.split('?')[0]);if(f==='/')f='/index.html';
  const p=path.join(PUB,path.normalize(f));
  if(!p.startsWith(PUB)){r.writeHead(403);return r.end()}
  fs.readFile(p,(e,d)=>{
    if(e){r.writeHead(404);return r.end('Not found')}
    const h={'Content-Type':types[path.extname(p)]||'application/octet-stream'};
    const b=path.basename(p);if(b==='sw.js'||b==='manifest.webmanifest'||b==='index.html'){h['Cache-Control']='no-cache';if(b==='sw.js')h['Service-Worker-Allowed']='/'}
    r.writeHead(200,h);r.end(d);
  });
}).listen(PORT,()=>console.log('learnOVA running on port '+PORT));
