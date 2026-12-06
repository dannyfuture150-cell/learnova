// Connects the app's storage and user calls to server.js, with a sign-in screen.
(function(){
  var tok=localStorage.getItem('ln_token'),uid=localStorage.getItem('ln_uid'),ready=null;
  function call(u,b){
    return fetch(u,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+(tok||'')},body:JSON.stringify(b||{})})
      .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Request failed');return j})});
  }
  function login(){
    return new Promise(function(done){
      var qref=(new URLSearchParams(location.search).get('ref')||'').toUpperCase().slice(0,30);
      var mode=qref?'up':'in',resetting=false;
      var o=document.createElement('div');
      o.style.cssText='position:fixed;inset:0;z-index:99;background:#33aefd;display:flex;align-items:center;justify-content:center;padding:20px;font-family:system-ui,sans-serif;color:#fff;overflow-y:auto';
      var f='width:100%;padding:16px;border-radius:16px;border:0;background:#fff;color:#0d2238;font-size:16px;margin-bottom:10px;box-sizing:border-box';
      var tab='flex:1;padding:12px;border:0;border-radius:999px;font-weight:800;font-size:15px;cursor:pointer;';
      o.innerHTML='<div style="width:100%;max-width:380px"><div style="text-align:center;font:800 44px/1 Lexend,system-ui,sans-serif;letter-spacing:-.04em;color:#fff;margin:0 0 16px">learnOVA</div>'+
        '<div role="group" aria-label="Sign in or sign up" style="display:flex;gap:6px;background:#ffffff33;border-radius:999px;padding:4px;margin-bottom:16px"><button id="tin" style="'+tab+'">Sign in</button><button id="tup" style="'+tab+'">Sign up</button></div>'+
        '<p id="lt" style="color:#fff;margin:0 0 16px;text-align:center;line-height:1.5"></p>'+
        '<input id="le" type="email" autocomplete="email" placeholder="Email" aria-label="Email" style="'+f+'">'+
        '<input id="lp" type="password" placeholder="Password (6+ characters)" aria-label="Password" style="'+f+'">'+
        '<div id="lr" style="display:none"><input id="lc" type="text" autocomplete="off" placeholder="Friend code (optional)" aria-label="Friend code, optional" style="'+f+';text-transform:uppercase;letter-spacing:1px;margin-bottom:6px"><div style="font-size:13px;line-height:1.4;margin:0 4px 10px;color:#fff">Optional. Got a code from a friend? Enter it for 15% off your first course. You can skip this.</div></div>'+
        '<div id="lx" role="alert" style="color:#fff;font-weight:700;min-height:22px;font-size:14px"></div>'+
        '<button id="lgo" style="width:100%;padding:16px;border:0;border-radius:999px;background:#fff;color:#0a78cc;font-weight:800;font-size:16px;margin-top:6px;cursor:pointer"></button>'+
        '<button id="lf" style="width:100%;padding:12px;border:0;background:none;color:#fff;font-weight:700;font-size:14px;margin-top:6px;cursor:pointer;text-decoration:underline">Forgot password? Use a reset code</button>'+
        '<a href="/terms.html" style="display:block;text-align:center;color:#fff;font-size:13px;margin-top:8px">Terms and refund policy</a></div>';
      document.body.appendChild(o);
      var $=function(i){return o.querySelector('#'+i)};
      function paint(){
        var up=mode==='up';
        $('tin').style.cssText=tab+(up?'background:none;color:#fff':'background:#fff;color:#0a78cc');
        $('tup').style.cssText=tab+(up?'background:#fff;color:#0a78cc':'background:none;color:#fff');
        $('tin').setAttribute('aria-pressed',!up);$('tup').setAttribute('aria-pressed',up);
        $('lt').textContent=up?'Create your free account to save your courses and progress.':'Welcome back. Sign in to continue.';
        $('lr').style.display=up?'block':'none';
        $('lf').style.display=up?'none':'block';
        $('lgo').textContent=up?'Create account':'Sign in';
        $('lp').autocomplete=up?'new-password':'current-password';
        $('lx').textContent='';
      }
      function post(path,body){
        return fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
          .then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||'Something went wrong');return j})});
      }
      function submit(){
        var e=$('le').value,p=$('lp').value,m=$('lx');
        if(resetting){
          post('/api/reset',{email:e,code:$('lrc').value,password:p}).then(function(){resetting=false;$('lrc').remove();m.textContent='Password changed. Sign in with your new password.';$('lgo').textContent='Sign in';$('lp').placeholder='Password (6+ characters)'}).catch(function(x){m.textContent=x.message});
          return;
        }
        var up=mode==='up',body={email:e,password:p};
        if(up)body.ref=$('lc').value.trim();
        post(up?'/api/signup':'/api/login',body)
          .then(function(j){tok=j.token;uid=j.id;localStorage.setItem('ln_token',tok);localStorage.setItem('ln_uid',uid);o.remove();done()})
          .catch(function(x){m.textContent=x.message});
      }
      $('tin').onclick=function(){if(resetting)return;mode='in';paint()};
      $('tup').onclick=function(){if(resetting)return;mode='up';paint()};
      $('lgo').onclick=submit;
      o.addEventListener('keydown',function(ev){if(ev.key==='Enter')submit()});
      $('lf').onclick=function(){
        var c=document.createElement('input');resetting=true;
        c.id='lrc';c.placeholder='Reset code from the merchant';c.setAttribute('aria-label','Reset code');c.style.cssText=$('le').style.cssText;
        $('lp').placeholder='New password (6+ characters)';$('lp').before(c);$('lgo').textContent='Reset password';this.style.display='none';
      };
      $('lc').value=qref;
      paint();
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
