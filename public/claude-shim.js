// Connects the app's storage and user calls to server.js, with a sign-in screen.
(function(){
  var tok=localStorage.getItem('ln_token'),uid=localStorage.getItem('ln_uid'),ready=null;
  function call(u,b){
    return fetch(u,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(tok||'')},body:JSON.stringify(b||{})})
      .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Request failed');return j})});
  }
  function login(){
    return new Promise(function(done){
      var o=document.createElement('div');
      o.style.cssText='position:fixed;inset:0;z-index:99;background:#33aefd;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif;color:#fff;overflow-y:auto';
      var f='width:100%;padding:16px;border-radius:16px;border:0;background:#fff;color:#0d2238;font-size:16px;margin-bottom:10px';
      o.innerHTML='<div style="width:100%;max-width:380px"><div style="text-align:center;font:800 44px/1 Lexend,system-ui,sans-serif;letter-spacing:-.04em;color:#fff;margin:0 0 16px">learnOVA</div><p style="color:#fff;margin:0 0 20px;text-align:center;line-height:1.5">Sign in or create an account to save your courses and progress.</p>'+
        '<input id="le" type="email" placeholder="Email" aria-label="Email" style="'+f+'">'+
        '<input id="lp" type="password" placeholder="Password (6+ characters)" aria-label="Password" style="'+f+'">'+
        '<div id="lx" role="alert" style="color:#fff;font-weight:700;min-height:22px;font-size:14px"></div>'+
        '<button id="li" style="width:100%;padding:16px;border:0;border-radius:999px;background:#fff;color:#0a78cc;font-weight:800;font-size:16px;margin-top:6px;cursor:pointer">Sign in</button>'+
        '<button id="ls" style="width:100%;padding:16px;border:0;border-radius:999px;background:#0a78cc;color:#fff;font-weight:800;font-size:16px;margin-top:10px;cursor:pointer">Create account</button><button id="lf" style="width:100%;padding:12px;border:0;background:none;color:#fff;font-weight:700;font-size:14px;margin-top:6px;cursor:pointer;text-decoration:underline">Forgot password? Use a reset code</button><a href="/terms.html" style="display:block;text-align:center;color:#fff;font-size:13px;margin-top:8px">Terms and refund policy</a></div>';
      document.body.appendChild(o);
      function go(path){
        var e=o.querySelector('#le').value,p=o.querySelector('#lp').value;
        fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:e,password:p})})
          .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error);return j})})
          .then(function(j){tok=j.token;uid=j.id;localStorage.setItem('ln_token',tok);localStorage.setItem('ln_uid',uid);o.remove();done()})
          .catch(function(x){o.querySelector('#lx').textContent=x.message});
      }
      o.querySelector('#li').onclick=function(){go('/api/login')};
      o.querySelector('#ls').onclick=function(){go('/api/signup')};
      o.querySelector('#lf').onclick=function(){
        var c=document.createElement('input'),pw=o.querySelector('#lp'),i=o.querySelector('#li'),m=o.querySelector('#lx');
        c.placeholder='Reset code from the merchant';c.setAttribute('aria-label','Reset code');c.style.cssText=o.querySelector('#le').style.cssText;
        pw.placeholder='New password (6+ characters)';pw.before(c);i.textContent='Reset password';
        i.onclick=function(){fetch('/api/reset',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:o.querySelector('#le').value,code:c.value,password:pw.value})}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error);return j})}).then(function(){m.textContent='Password changed. Reload the page and sign in.'}).catch(function(x){m.textContent=x.message})};
        this.remove();
      };
    });
  }
  function ensure(){
    if(!ready)ready=tok?call('/api/me').then(function(j){uid=j.id}).catch(function(){return login()}):login();
    return ready;
  }
  function snap(id,d){return{id:id,exists:!!d,data:function(){return d||undefined}}}
  var DB={
    doc:function(p){return{
      get:function(){return call('/api/db',{op:'get',path:p}).then(function(j){return snap(p.split('/').pop(),j.data)})},
      set:function(d){return call('/api/db',{op:'set',path:p,data:d}).then(function(){})}
    }},
    collection:function(p){return{
      get:function(){return call('/api/db',{op:'list',path:p}).then(function(j){var docs=j.docs.map(function(x){return snap(x.id,x.data)});return{docs:docs,size:docs.length,empty:!docs.length}})},
      add:function(d){return call('/api/db',{op:'add',path:p,data:d})}
    }}
  };
  document.addEventListener('DOMContentLoaded',function(){
    ensure().then(function(){return call('/api/wallet')}).then(function(d){window.EARN=d.balance;try{showBal()}catch(e){}}).catch(function(){});
  });
  window.LNAPI=function(u,b){return ensure().then(function(){return call(u,b)})};
  window.claude={use:function(n){return ensure().then(function(){
    if(n==='user')return{id:function(){return Promise.resolve(uid)}};
    if(n==='db')return DB;return null;
  })}};
})();
