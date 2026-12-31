import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
import {createHash} from 'node:crypto';
const source=await readFile('public/js/pages/wallet-v2.js','utf8');
const coreSource=await readFile('public/js/core.js','utf8');
const subscriptionSource=await readFile('public/js/pages/wallet-subscriptions.js','utf8');
const cssSource=await readFile('public/css/wallet-v2.css','utf8');

// Minimal DOM surface to exercise the native settings controller without a browser.
function runtime(locale='en',initial='/',{preview=false,api,legalVersion=undefined,deviceLanguage=null,storedLanguage=undefined,projectOtp=false,search='',credentials=undefined}={}){
  const document={activeElement:null};
  const nodes=new Set();
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.handlers={};this.className='';this._text='';this.type='';this.disabled=false;this.parent=null;this.value='';nodes.add(this);
      this.classList={contains:x=>this.className.split(/\s+/).includes(x),add:(...xs)=>this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...xs])].join(' '),remove:(...xs)=>this.className=this.className.split(/\s+/).filter(x=>!xs.includes(x)).join(' '),toggle:(x,on)=>{const set=on??!this.classList.contains(x);set?this.classList.add(x):this.classList.remove(x);return set}};
    }
    set textContent(v){this._text=String(v);this.children=[]} get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}
    get childNodes(){return this.children} get firstChild(){return this.children[0]} get parentElement(){return this.parent}
    get isConnected(){let n=this;while(n.parent)n=n.parent;return n.tagName==='body'}
    append(...children){for(const node of children){if(node.parent)node.parent.children=node.parent.children.filter(x=>x!==node);node.parent=this;this.children.push(node)}}
    prepend(...children){for(const node of children.reverse()){if(node.parent)node.parent.children=node.parent.children.filter(x=>x!==node);node.parent=this;this.children.unshift(node)}}
    replaceChildren(...children){for(const x of this.children)x.parent=null;this.children=[];this._text='';this.append(...children)}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}
    setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]??null}
    addEventListener(k,fn){(this.handlers[k]??=[]).push(fn)}
    dispatchEvent(event){const e=typeof event==='string'?{type:event}:event;for(const fn of this.handlers[e.type]||[])fn(e);return true}
    click(){if(!this.disabled)for(const fn of this.handlers.click||[])fn({target:this,preventDefault(){},stopPropagation(){}})}
    focus(){document.activeElement=this}
    querySelectorAll(sel){const result=[];const visit=(e)=>{for(const c of e.children){if(sel.split(',').some(s=>matches(c,s.trim())))result.push(c);visit(c)}};visit(this);return result}
    querySelector(sel){return this.querySelectorAll(sel)[0]??null}
  }
  function matches(e,s){
    if(s.includes(' ')){const parts=s.split(' ');const last=parts.pop();if(!matches(e,last))return false;let p=e.parent;while(p){if(matches(p,parts.join(' ')))return true;p=p.parent}return false}
    const a=s.match(/^\[([^=\]]+)(?:="?([^"\]]+)"?)?\]$/);if(a)return a[1].startsWith('data-')?(a[2]?e.dataset[a[1].slice(5)]===a[2]:a[1].slice(5) in e.dataset):(a[2]?e.getAttribute(a[1])===a[2]:e.getAttribute(a[1])!==null);
    if(s.startsWith('.'))return s.slice(1).split('.').every(x=>e.classList.contains(x));
    return e.tagName===s;
  }
  const root=new Element('main'),overlay=new Element('div'),body=new Element('body');
  body.append(root,overlay);
  document.createElement=t=>new Element(t);document.createElementNS=(ns,t)=>new Element(t);document.getElementById=id=>id==='wallet'?root:overlay;document.documentElement=new Element('html');document.body=body;document.querySelector=s=>body.querySelector(s);document.addEventListener=()=>{};
  const redirects=[];
  const location={pathname:initial,search:preview?'?preview=1':search,redirects,get href(){return this.assigned||('https://wallet.example'+this.pathname+this.search)},replace(url){redirects.push(String(url));const u=new URL(url,'https://wallet.example');this.pathname=u.pathname;this.search=u.search},assign(url){this.assigned=String(url);redirects.push(String(url))}};
  const listeners={},timers=[],stack=[{state:{},url:location.href}];let i=0;
  const history={get state(){return stack[i].state},pushState(state,_,url){stack.splice(++i);stack.push({state,url:new URL(url,location.href).href});sync()},replaceState(state,_,url){stack[i]={state,url:new URL(url,location.href).href};sync()},back(){if(i>0){i--;sync();listeners.popstate?.()}}};
  function sync(){const u=new URL(stack[i].url);location.pathname=u.pathname;location.search=u.search}
  const storage=new Map(),session=new Map(),intervals=[];let clockOffset=0;const realNow=Date.now;const FakeDate=class extends Date{static now(){return realNow()+clockOffset}};
  const context={document,location,history,URL,URLSearchParams,atob,btoa,navigator:{language:deviceLanguage||(locale==='ar'?'ar-SA':'en-US'),languages:[deviceLanguage||(locale==='ar'?'ar-SA':'en-US')],credentials},localStorage:{getItem:k=>storage.has(k)?storage.get(k):(k.includes('lang')||k.includes('locale')?(storedLanguage===undefined?locale:storedLanguage):null),setItem:(k,v)=>storage.set(k,v)},RePay:{api,digits:v=>String(v).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)),safeId:x=>{if(!x)throw Error('Invalid ID');return x}},matchMedia:()=>({addEventListener(){}}),window:{scrollTo(){},addEventListener:(k,fn)=>listeners[k]=fn,...(projectOtp?{RePayPixel:{project(rootEl,screen){if(screen!=='otp')return;const src=rootEl.querySelector('.link-button');if(!src)return;const wrap=document.createElement('div');wrap.dataset.name='Resend';const p=document.createElement('p');p.textContent=src.textContent;wrap.append(p);wrap.setAttribute('aria-disabled',String(src.disabled));wrap.tabIndex=src.disabled?-1:0;wrap.addEventListener('click',()=>{if(!src.disabled)src.click()});src.remove();rootEl.append(wrap)}}}:{})},setTimeout:(fn)=>{timers.push(fn);return timers.length},clearTimeout(){},setInterval:(fn,ms)=>{intervals.push({fn,ms});return intervals.length},clearInterval(){},sessionStorage:{getItem:k=>session.has(k)?session.get(k):null,setItem:(k,v)=>session.set(k,String(v)),removeItem:k=>session.delete(k)},Date:FakeDate,console,queueMicrotask};
  vm.createContext(context);
  // Load the real core first so notifications use the shared RePay.toast;
  // only the API surface is mocked.
  vm.runInContext(coreSource,context);
  context.RePay={...context.window.RePay,api,digits:v=>String(v).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660)),safeId:x=>{if(!x)throw Error('Invalid ID');return x},openHandoff:(id,onMessage)=>{queueMicrotask(()=>onMessage({type:'frame',mime:'image/jpeg',data:'/9j/AAAA',width:390,height:844}));return {send(){},close(){}}}};
  const runnable=legalVersion===undefined?source:source.replace(/const legalVersion = [^;]+;/,"const legalVersion = "+JSON.stringify(legalVersion)+";");vm.runInContext(subscriptionSource,context);vm.runInContext(runnable,context);
  return {root,overlay,history,document,location,storage,session,timers,intervals,advance:ms=>{clockOffset+=ms},now:()=>realNow()+clockOffset};
}
for(const lang of ['ar','en']){
  test(lang+' profile avatar preview and save',async()=>{
    const api=async(path,options)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile'&&options?.method==='PATCH')return {fullName:'Verified User',phone:'+966511111111',avatar:{id:options.data.avatar.id}};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};throw Error('unexpected '+path)};
    const {root,overlay}=runtime(lang,'/',{api});await settled();await settled();
    assert.equal(root.querySelector('.profile-header').querySelector('h1'),null);
    assert.equal(root.querySelector('.profile-header').querySelector('.profile-name'),null);
    assert.ok(root.querySelector('.settings-row').textContent.includes(lang==='ar'?'الاسم':'Name'));
    root.querySelector('.identity').click();
    const selected=overlay.querySelectorAll('.avatar-option')[5];selected.click();
    assert.equal(overlay.querySelector('.avatar-preview').children[0].src,'/assets/avatars/remoji-06.png');
    assert.equal(selected.getAttribute('aria-pressed'),'true');
    overlay.querySelector('.primary').click();await settled();
    assert.equal(root.querySelector('.identity').children[0].src,'/assets/avatars/remoji-06.png');
    assert.ok(root.querySelector('.account-delete'));
  });
  test(lang+' cards screen fetches test cards and shows empty state with add button',async()=>{
    const calls=[];
    const api=async(path)=>{calls.push(path);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};throw Error('unexpected '+path)};
    const {root,location}=runtime(lang,'/cards/',{api});await settled();await settled();
    assert.ok(calls.includes('/api/wallet/test-cards'),'cards are fetched from the backend');
    assert.equal(root.querySelectorAll('.card-list-row').length,0);
    assert.equal(root.querySelector('.empty').textContent,lang==='ar'?'لا توجد بطاقات بعد':'No cards yet');
    assert.equal(root.querySelector('.primary'),null,'top plus is the only add-card CTA');
    const add=root.querySelectorAll('.nav .icon-btn')[1];
    assert.equal(add.getAttribute('aria-label'),lang==='ar'?'إضافة بطاقة':'Add card');
    add.click();
    assert.equal(location.pathname,'/cards/add/');
    assert.equal(root.querySelectorAll('input').length,0,'beta has no editable cardholder, number, expiry or CVV inputs');
    assert.equal(root.querySelectorAll('.fixture-choice').length,3,'three preset test card options');
  });
}

const settled=()=>new Promise(resolve=>setImmediate(resolve));
for(const lang of ['ar','en']){
  test(lang+' verification shows only masked digits after a confirmed request',async()=>{
    const sent=[];
    const api=async(path,options)=>{
      if(path==='/api/session')return {csrfToken:'test'};
      if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
      if(path==='/api/auth/otp/request'){sent.push(options.data.phone);return {status:'sent',challengeId:'test-challenge'};}
      if(path==='/api/auth/otp/resend')return {status:'sent',challengeId:'resent-challenge'};
      throw Error('Unexpected API');
    };
    const {root,location,storage}=runtime(lang,'/login/',{preview:false,api});
    await settled();
    root.querySelector('input').value=lang==='ar'?'٠٥١٢٣٤٥٦٧٨':'0512345678';root.querySelector('input').handlers.input?.forEach(f=>f());
    root.querySelector('.primary').click();
    await settled();
    assert.equal(sent[0],'+966512345678');
    assert.equal(location.pathname,'/otp/');
    assert.match(root.querySelector('.auth-heading .muted').textContent,/05••••••78/);
    assert.doesNotMatch(root.textContent,/0512345678|966512345678/);
    assert.doesNotMatch(location.href,/0512345678|966512345678|test-challenge/);
    assert.deepEqual([...storage.keys()],['repay-login-identifier']);
    root.querySelector('.link-button').click();await settled();
    assert.match(root.querySelector('.auth-heading .muted').textContent,/05••••••78/);
    root.querySelector('.back').click();
    assert.equal(location.pathname,'/login/');
    root.querySelector('input').value='0555555559';root.querySelector('input').handlers.input?.forEach(f=>f());
    root.querySelector('.primary').click();await settled();
    assert.match(root.querySelector('.auth-heading .muted').textContent,/05••••••59/);
  });
}
test('an unconfirmed OTP response cannot claim it was requested',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});return {status:'failed',challengeId:'not-confirmed'};};
  const {root,location}=runtime('en','/login/',{preview:false,api});await settled();
  root.querySelector('input').value='0512345678';root.querySelector('input').handlers.input?.forEach(f=>f());
  root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/login/');
  assert.equal(root.querySelector('.primary').disabled,false);
});

test('all ten approved avatars are local transparent 512px PNG assets',async()=>{
  for(let i=1;i<=10;i++){
    const id='remoji-'+String(i).padStart(2,'0');
    const png=await readFile('public/assets/avatars/'+id+'.png');
    assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
    assert.equal(png.readUInt32BE(16),512);
    assert.equal(png.readUInt32BE(20),512);
    assert.equal(png[25],6); // RGBA
  }
});
for(const lang of ['ar','en'])test(lang+' transactions show official empty state, no sample data',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};if(String(path).startsWith('/api/wallet/payments')){const error=Error('missing');error.status=404;throw error}throw Error('unexpected '+path)};
  const {root}=runtime(lang,'/transactions/',{api});await settled();await settled();
  assert.equal(root.querySelectorAll('.txn').length,0);
  assert.match(root.textContent,lang==='ar'?/سجل عمليات الدفع غير متاح حاليًا/:/Payment history is not available yet/);
  assert.doesNotMatch(root.textContent,/249\.00|Example Store|متجر تجريبي/);
});
for(const lang of ['ar','en'])test(lang+' subscriptions row sits under cards and transactions',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};throw Error('unexpected '+path)};
  const {root,location}=runtime(lang,'/',{api});await settled();await settled();
  const labels=root.querySelectorAll('.settings-row').map(row=>row.querySelector('strong').textContent);
  const expected=lang==='ar'?['البطاقات','العمليات','الاشتراكات']:['Cards','Transactions','Subscriptions'];
  assert.deepEqual(labels.slice(4,7),expected);
  const row=root.querySelectorAll('.settings-row')[6];
  assert.ok(row.querySelector('.icon-subscription'));
  row.click();
  assert.equal(location.pathname,'/subscriptions/');
  assert.equal(root.querySelector('h1').textContent,expected[2]);
});
for(const lang of ['ar','en'])test(lang+' subscriptions calendar is official empty calendar',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};if(path==='/api/subscriptions')return {subscriptions:[]};throw Error('unexpected '+path)};
  const {root}=runtime(lang,'/subscriptions/',{api});await settled();await settled();
  assert.equal(root.querySelectorAll('.subs-day').length,42);
  assert.equal(root.querySelectorAll('.subs-marker').length,0);
  assert.equal(root.querySelector('.subs-weekday').textContent,lang==='ar'?'الأحد':'Sun');
  assert.ok(root.querySelector('.subs-hero .amount'));
  assert.equal(root.querySelector('.subs-sort'),null);
  root.querySelector('.subs-next').click();
  assert.ok(root.querySelector('.subs-page.flip-next'));
  assert.equal(root.querySelectorAll('.subs-row').length,0);
  assert.ok(root.querySelector('.subs-hero').textContent.includes('0.00'));
  root.querySelector('.subs-prev').click();
  assert.ok(root.querySelector('.subs-page.flip-prev'));
});
test('transaction currency ink is the brand black in both layouts',async()=>{
  const svg=await readFile('public/assets/sar-ink.svg','utf8');
  assert.match(svg,/fill: #1d1d1f;/);
  const css=await readFile('public/css/wallet-v2.css','utf8');
  const figCss=await readFile('public/css/wallet-figma.css','utf8');
  const fig=await readFile('public/js/pages/wallet-figma.js','utf8');
  assert.match(css,/\.txn \.amount\{color:#1d1d1f\}/);
  assert.match(figCss,/\.fig-debit p\{color:#1d1d1f!important\}/);
  assert.match(fig,/symbol\.src="\/assets\/sar-ink\.svg"/);
});

for(const lang of ["ar","en"])test(lang+" production query cannot activate preview or access synthetic card data",async()=>{
  const calls=[];
  const api=async(path)=>{
    calls.push(path);
    if(path==="/api/session")return {csrfToken:"test"};
    if(path==="/api/profile")return {fullName:"Verified User",phone:"+966511111111"};
    if(path==="/api/wallet/test-cards")return {backend:"legacy",cards:[]};
    if(path==="/api/subscriptions")return {subscriptions:[]};
    if(String(path).startsWith("/api/wallet/payments")){const error=Error("missing");error.status=404;throw error}
    throw Error("unexpected: "+path);
  };
  for(const path of ["/","/agents/","/cards/","/cards/add/","/transactions/","/subscriptions/","/approval/"]){
    const {root,location}=runtime(lang,path,{preview:true,api});await settled();await settled();
    assert.equal(location.search,"");
    // Public beta exposes only preset fixture choices on the authenticated add page.
    if(path!=="/cards/add/")assert.doesNotMatch(root.textContent,/Demo user|Example Store|4242|Preview|معاينة|تجريبي|249\.00/);
    else assert.match(root.textContent,/بطاقات تجريبية فقط|Test cards only/);
    assert.equal(root.querySelectorAll(".card-list-row").length,path==="/cards/add/"?3:0);
    assert.equal(root.querySelectorAll(".test-card-picker").length,path==="/cards/add/"?1:0);
    assert.equal(root.querySelectorAll(".txn").length,0);
    assert.equal(root.querySelectorAll(".subs-row").length,0);
    assert.equal(root.querySelectorAll(".subs-marker").length,0);
    assert.equal(root.querySelectorAll(".approval-actions").length,0);
    if(path==="/cards/add/")assert.equal(root.querySelectorAll("input").length,0);
  }
  assert.ok(calls.every(p=>p==="/api/session"||p==="/api/profile"||p==="/api/wallet/vault/status"||p==="/api/wallet/test-cards"||p==="/api/subscriptions"||p==="/api/wallet/agents/connections"||p==="/api/wallet/passkeys"||String(p).startsWith("/api/wallet/payments")));
});
for(const lang of ['ar','en'])for(const failure of ['bootstrap-503','profile-network','profile-503','invalid-profile'])
test(lang+' startup '+failure+' preserves route and retries without new login',async()=>{
  let blocked=true;const calls=[];
  const api=async(path)=>{
    calls.push(path);
    if(path==='/api/session'){
      if(blocked&&failure==='bootstrap-503')throw Object.assign(Error('Temporarily unavailable'),{status:503});
      return {csrfToken:'test'};
    }
    if(path==='/api/profile'){
      if(blocked&&failure==='profile-network')throw Error('Network offline');
      if(blocked&&failure==='profile-503')throw Object.assign(Error('Temporarily unavailable'),{status:503});
      if(blocked&&failure==='invalid-profile')return {};
      return {fullName:'Fixture User',registrationRequired:false};
    }
    throw Error('unexpected '+path);
  };
  const {root,location}=runtime(lang,'/',{api});await settled();await settled();
  assert.equal(location.pathname,'/','transient failure does not redirect');
  assert.match(root.textContent,lang==='ar'?/تعذر الاتصال مؤقتًا/:/Temporarily unable to connect/);
  assert.equal(root.querySelector('input'),null,'never show sign-in or an invented cached profile');
  blocked=false;root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/');
  assert.ok(root.querySelector('.settings-row'),'actual profile loads after retry');
  assert.ok(calls.every(p=>p==='/api/session'||p==='/api/profile'||p==='/api/wallet/passkeys'),'only safe GETs are retried');
});
test('true 401 is still anonymous and prepares fresh sign-in bootstrap',async()=>{
  const calls=[];const api=async path=>{calls.push(path);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error('Unauthorized'),{status:401});throw Error('unexpected')};
  const {root,location}=runtime('en','/',{api});await settled();await settled();
  assert.equal(location.pathname,'/login/');
  assert.ok(root.querySelector('input'));assert.equal(root.querySelector('input').readOnly,false);
  assert.deepEqual(calls,['/api/session','/api/profile','/api/session']);
});
test("production requires a real session instead of a dummy profile",async()=>{
  const {root,location}=runtime("en","/",{preview:true,api:async path=>{if(path==="/api/session")return {csrfToken:"test"};throw Object.assign(Error("Not signed in"),{status:401})}});
  await settled();await settled();
  assert.equal(location.pathname,"/login/");
  assert.equal(location.search,"");
  assert.equal(root.querySelector(".identity"),null);
  assert.doesNotMatch(root.textContent,/preview|demo/i);
});

for(const lang of ["ar","en"])test(lang+" login is default; signup validates name, email and legal consent; phone linking is separate",async()=>{
  const calls=[];
  let verified=false,registered=false;
  const api=async(path,options)=>{
    calls.push([path,options?.data]);
    if(path==="/api/session")return {csrfToken:"test"};
    if(path==="/api/profile"){
      if(!verified)throw Object.assign(Error("Not signed in"),{status:401});
      return {fullName:registered?"سالم أحمد":"",email:"person@example.com",registrationRequired:!registered,phone:null};
    }
    if(path==="/api/auth/otp/request")return {status:"sent",challengeId:"test"};
    if(path==="/api/auth/otp/verify"){verified=true;return {status:"verified"}}
    if(path==="/api/auth/register"){registered=true;return {fullName:"سالم أحمد",email:"person@example.com",registrationRequired:false,phone:null}}
    if(path==="/api/profile/phone/request")return {status:"sent",challengeId:"phone-link"};
    if(path==="/api/profile/phone/verify")return {status:"verified",profile:{fullName:"سالم أحمد",email:"person@example.com",registrationRequired:false,phone:"+966512345678"}};
    throw Error("unexpected");
  };
  const {root,location,document}=runtime(lang,"/",{preview:false,api,legalVersion:"test-document-version"});
  await settled();assert.equal(location.pathname,"/login/");
  assert.match(root.querySelector("h1").textContent,/تسجيل الدخول|Sign in/);
  assert.ok(root.querySelector(".auth-brand-logo"));assert.ok(root.querySelector(".auth-panel .auth-field-label"));
  assert.equal(root.querySelectorAll("input").length,1);
  assert.equal(root.querySelector(".auth-footer .auth-contact-pill").href,"mailto:hi@repay.sa");
  assert.deepEqual(root.querySelectorAll(".auth-footer .legal-link").map(a=>a.href),["/legal/privacy.pdf","/legal/terms.pdf"]);
  root.querySelector(".auth-switch").click();
  assert.equal(location.pathname,"/register/");
  const [name,email,consent]=root.querySelectorAll("input");
  assert.equal(root.querySelectorAll(".auth-field").length,2);
  assert.equal(email.type,"email");assert.equal(email.required,true);
  assert.equal(root.querySelector('input[type="tel"]'),null);
  assert.equal(root.querySelector(".auth-country-select"),null);
  assert.equal(root.querySelector(".auth-country-code"),null);
  assert.equal(name.placeholder,"");assert.equal(email.placeholder,"");
  name.value="سالم أحمد";email.value="person@example.com";consent.checked=false;
  assert.equal(root.querySelectorAll(".consent-row .legal-link").length,2);
  assert.equal(root.querySelectorAll(".consent-row .legal-link")[0].href,"/legal/privacy.pdf");
  email.value="person@Example.com";
  for(const bad of ["محمد","سالم أب","سالم أحمد محمد","سالم 123"]){
    name.value=bad;consent.checked=true;root.querySelector(".primary").click();await settled();
    assert.equal(calls.filter(x=>x[0].includes("/otp/request")).length,0);
  }
  name.value=" سالم   أحمد ";consent.checked=false;root.querySelector(".primary").click();await settled();
  assert.equal(calls.filter(x=>x[0].includes("/otp/request")).length,0);
  consent.checked=true;
  for(const bad of ["", "person", "person@example", "person..name@example.com", "person@-example.com"]){email.value=bad;root.querySelector(".primary").click();await settled();assert.equal(calls.filter(x=>x[0].includes("/otp/request")).length,0)}
  email.value="person@Example.com";for(const f of [name,email])f.handlers.input?.forEach(fn=>fn());consent.handlers.change?.forEach(fn=>fn());root.querySelector(".primary").click();await settled();
  assert.equal(location.pathname,"/otp/");
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(x=>x[0].includes("/otp/request"))[1])),{email:"person@example.com",signup:true,language:lang});
  const code=root.querySelector("input");code.value="١٢٣٤٥٦٧";code.handlers.input[0]();assert.equal(code.value,"123456");
  root.querySelector(".primary").click();await settled();await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(x=>x[0]==="/api/auth/register")[1])),{fullName:"سالم أحمد",email:"person@example.com",acceptedTerms:true,legalVersion:"test-document-version"});
  assert.equal(location.pathname,"/");
  assert.equal(calls.filter(x=>x[0]==="/api/profile/phone/request").length,0);
  assert.ok(root.textContent.includes(lang==="ar"?"غير مربوط":"Not linked"));
  assert.equal(document.querySelector(".auth-loading-overlay"),null);
});
test("consent checkbox is tappable, unchecked by default, and blocks Continue with a toast",async()=>{
  const calls=[];
  const {root,document,overlay,location}=runtime("en","/register/",{preview:false,api:async path=>{calls.push(path);if(path==="/api/session")return {csrfToken:"test"};if(path==="/api/auth/otp/request")return {status:"sent",challengeId:"test"};throw Object.assign(Error("Not signed in"),{status:401})}});
  await settled();
  const [name,email,consent]=root.querySelectorAll("input");
  assert.equal(consent.disabled,false);
  assert.equal(consent.checked,false);
  assert.equal(root.querySelector(".auth-legal-note"),null);
  assert.deepEqual(root.querySelectorAll(".consent-row .legal-link").map(a=>[a.href,a.target,a.rel]),[["/legal/privacy.pdf","_blank","noopener noreferrer"],["/legal/terms.pdf","_blank","noopener noreferrer"]]);
  // Opening a policy link must not toggle the checkbox.
  root.querySelectorAll(".consent-row .legal-link")[0].click();
  assert.equal(consent.checked,false);
  name.value="Sami Ahmed";email.value="person@example.com";
  for(const f of [name,email])f.handlers.input?.forEach(fn=>fn());
  assert.equal(root.querySelector(".primary").disabled,false);
  root.querySelector(".primary").click();await settled();
  assert.equal(document.querySelector(".toast").textContent,"Accept the privacy policy and terms to continue");
  assert.equal(calls.filter(x=>x.includes("/otp/request")).length,0);
  // Checked by the user: signup proceeds (legalVersion 1.0 PDFs linked).
  consent.checked=true;consent.handlers.change?.forEach(fn=>fn());
  root.querySelector(".primary").click();await settled();
  assert.equal(calls.filter(x=>x.includes("/otp/request")).length,1);
  assert.equal(location.pathname,"/otp/");
});
for(const lang of ["ar","en"])test(lang+" backend phone_required shows the exact toast",async()=>{
  const {root,document,location}=runtime(lang,"/register/",{preview:false,api:async path=>{if(path==="/api/session")return {csrfToken:"test"};if(path==="/api/auth/otp/request"){const e=Error("rejected");e.code="phone_required";e.field="phone";e.status=400;throw e}throw Object.assign(Error("Not signed in"),{status:401})}});
  await settled();
  const [name,email,consent]=root.querySelectorAll("input");
  name.value="Sami Ahmed";email.value="person@example.com";consent.checked=true;
  for(const f of [name,email])f.handlers.input?.forEach(fn=>fn());consent.handlers.change?.forEach(fn=>fn());
  root.querySelector(".primary").click();await settled();
  assert.equal(location.pathname,"/register/");
  assert.equal(document.querySelector(".toast").textContent,lang==="ar"?"أدخل رقم الجوال":"Enter your mobile number");
});
test("provider failure does not display a fake code screen; loading logo and full-width top toast",async()=>{
  let resolve;
  const calls=[];
  const api=async(path)=>{calls.push(path);if(path==="/api/session")return{csrfToken:"test"};if(path==="/api/profile")throw Object.assign(Error("Not signed in"),{status:401});return new Promise(r=>resolve=r)};
  const {root,document,location}=runtime("en","/login/",{preview:false,api});await settled();
  root.querySelector("input").value="0512345678";root.querySelector("input").handlers.input?.forEach(f=>f());root.querySelector(".primary").click();
  assert.ok(document.querySelector(".auth-loading-overlay").querySelector(".loading-logo"));
  resolve({status:"failed"});await settled();
  assert.equal(location.pathname,"/login/");
  assert.equal(document.querySelector(".auth-loading-overlay"),null);
  assert.ok(document.querySelector(".toast"));
  const css=await readFile("public/css/wallet-v2.css","utf8");
  const toastCss=await readFile("public/css/toast.css","utf8");
  assert.match(toastCss,/\.toast\{position:fixed;top:/);
  assert.match(toastCss,/\.toast\{[^}]*left:max\(14px,env\(safe-area-inset-left\)\);right:max\(14px,env\(safe-area-inset-right\)\)/,'toast stretches edge-to-edge with small safe-area margins');
  assert.doesNotMatch(toastCss,/left:50%|translateX\(-50%\)/,'toast is not a centered pill');
  assert.match(toastCss,/\.toast\{[^}]*text-align:center;overflow-wrap:break-word/);
  assert.match(toastCss,/\.toast\{[^}]*background:rgba\(255,255,255,\.72\)[^}]*backdrop-filter:blur\(20px\) saturate\(180%\)[^}]*border-radius:999px/);
  assert.match(toastCss,/@keyframes toast-in\{from\{opacity:0;transform:translateY\(-12px\)/);
  assert.doesNotMatch(css,/\.toast|\.notice|auth-availability/,'no other notification styles in wallet css');
  assert.match(css,/\.loading-logo\{[^}]*width:38px;height:38px;[^}]+filter:grayscale\(1\)/);
  assert.match(css,/\.wallet>\.repay-loading\{position:fixed;inset:0;[^}]+place-items:center/);
  assert.match(css,/\.auth-loading-overlay\{position:fixed;inset:0;[^}]+place-items:center/);
});

test("auth layout uses a small header mark, direction-aware heading and compact footer",async()=>{
  const css=await readFile("public/css/wallet-v2.css","utf8");
  assert.match(css,/\.auth-brand-logo\{[^}]*width:40px;height:40px/);
  assert.match(css,/\.wallet\.auth-native\{[^}]*grid-template-rows:1fr auto 1fr/);
  assert.match(css,/\.wallet\.auth-native \.auth-heading\{[^}]*align-items:flex-start;text-align:start/);
  assert.match(css,/\.auth-panel>\.primary\+\.auth-switch-row[^}]*margin-block-start:calc\(4px - 18px\)/);
  assert.match(css,/\.auth-contact-pill\{[^}]*min-width:104px;padding:8px 20px[^}]*font-size:13px/);
  assert.match(css,/\.auth-footer-links\{[^}]*align-items:center;flex-wrap:nowrap/);
  assert.match(css,/\.auth-footer-links \.legal-link,\.auth-footer-links \.auth-language\{display:inline-flex;align-items:center/);
});
test("the sample code cannot verify a production account without server confirmation",async()=>{
  const calls=[];
  const api=async(path,options)=>{
    if(path==="/api/session")return {csrfToken:"test"};
    if(path==="/api/profile")throw Object.assign(Error("Not signed in"),{status:401});
    if(path==="/api/auth/otp/request")return {status:"sent",challengeId:"test"};
    if(path==="/api/auth/otp/verify"){calls.push(options.data.code);return {status:"rejected"}}
    throw Error("Unexpected API");
  };
  const {root,location}=runtime("en","/login/",{preview:false,api});await settled();
  root.querySelector("input").value="0512345678";root.querySelector("input").handlers.input?.forEach(f=>f());root.querySelector(".primary").click();await settled();
  root.querySelector("input").value="123456";root.querySelector("input").handlers.input?.forEach(f=>f());root.querySelector(".primary").click();await settled();
  assert.deepEqual(calls,["123456"]);assert.equal(location.pathname,"/otp/");
  assert.equal(root.querySelector(".profile-header"),null);
});

test("preview challenge response is not accepted and no allowPreview is sent",async()=>{
  const calls=[];
  const api=async(path,options)=>{
    calls.push([path,options?.data]);
    if(path==="/api/session")return {csrfToken:"test"};
    if(path==="/api/profile")throw Object.assign(Error("Not signed in"),{status:401});
    if(path==="/api/auth/otp/request")return {status:"preview_challenge",challengeId:"sample"};
    throw Error("Unexpected API "+path);
  };
  const {root,location}=runtime("ar","/login/",{preview:false,api});await settled();
  root.querySelector("input").value="0500000078";root.querySelector("input").handlers.input?.forEach(f=>f());root.querySelector(".primary").click();await settled();
  assert.equal(location.pathname,"/login/");
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==="/api/auth/otp/request")[1])),{phone:"+966500000078",language:"ar"});
  assert.doesNotMatch(root.textContent,/تجريبي|معاينة/);
});
test("arabic login phone field is LTR so + sits left of the number, aligned right",async()=>{
  const api=async(path)=>{if(path==="/api/session")return {csrfToken:"test"};throw Object.assign(Error("Not signed in"),{status:401})};
  const {root}=runtime("ar","/login/",{preview:false,api});await settled();
  const input=root.querySelector("input");
  input.value="+966541009449";input.handlers.input?.forEach(f=>f());
  assert.equal(input.dir,"ltr");
  assert.ok(input.classList.contains("phone-bidi"));
  const css=await readFile("public/css/wallet-v2.css","utf8");
  assert.match(css,/\.phone-bidi\{unicode-bidi:plaintext/);
  assert.match(css,/\[dir="rtl"\] \.phone-bidi\{text-align:right\}/);
});

test('login accepts email, sends code by email, and disables continue for non-Saudi numbers',async()=>{
  const calls=[];
  const api=async(path,options)=>{calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
    if(path==='/api/auth/otp/request')return {status:'sent',challengeId:'email-challenge'};
    throw Error('Unexpected API')};
  const {root,location}=runtime('ar','/login/',{preview:false,api});await settled();
  const input=root.querySelector('input'),send=root.querySelector('.primary');
  assert.match(root.textContent,/أدخل رقم جوالك أو بريدك الإلكتروني للمتابعة/);
  assert.equal(root.querySelector('.auth-country-code'),null);assert.equal(root.querySelector('.auth-country-select'),null);assert.equal(input.dir,'ltr');assert.ok(input.classList.contains('phone-bidi'));
  input.value='٠٤١٢٣٤٥٦٧٨';input.handlers.input.forEach(f=>f());assert.equal(input.value,'0412345678');assert.equal(send.disabled,true);
  input.value='٠٥١٢٣٤٥٦٧٨';input.handlers.input.forEach(f=>f());assert.equal(input.value,'0512345678');assert.equal(send.disabled,false);
  input.value='person@Example.com';input.handlers.input.forEach(f=>f());assert.equal(send.disabled,false);
  send.click();await settled();
  assert.equal(location.pathname,'/otp/');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/auth/otp/request')[1])),{email:'person@example.com',language:'ar'});
  assert.match(root.querySelector('.auth-heading .muted').textContent,/بريدك الإلكتروني/);
});
test('signup checks while filling whether the account is already registered',async()=>{
  const calls=[];
  const api=async(path,options)=>{calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
    if(path==='/api/auth/check')return {registered:true};
    throw Error('Unexpected API')};
  const {root,timers,location,document}=runtime('ar','/register/',{preview:false,api,legalVersion:'test-document-version'});await settled();
  const [name,email,consent]=root.querySelectorAll('input');
  name.value='سالم أحمد';email.value='person@example.com';consent.checked=true;
  for(const f of [name,email])f.handlers.input?.forEach(fn=>fn());
  consent.handlers.change?.forEach(fn=>fn());
  for(const fn of timers.splice(0))await fn();
  await settled();
  assert.ok(calls.some(c=>c[0]==='/api/auth/check'));
  assert.equal(root.querySelector('.auth-availability'),null,'no inline text below fields');
  assert.equal(document.querySelector('.toast'),null,'no notification while typing');
  assert.equal(root.querySelector('.primary').disabled,false);
  root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/login/','duplicate signup goes straight to login');
  assert.equal(root.querySelector('input').value,'person@example.com','login prefilled');
  assert.equal(document.querySelector('.toast'),null,'no notification on redirect');
});

test('language follows device until user changes it, then stays saved',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});throw Error('Unexpected API')};
  const device=runtime(null,'/login/',{preview:false,api,deviceLanguage:'en-US',storedLanguage:null});await settled();
  assert.match(device.root.textContent,/Sign in/);
  assert.equal(device.storage.has('repay-wallet-language'),false);
  const toggle=device.root.querySelector('.auth-language');assert.ok(toggle);assert.equal(toggle.textContent,'العربية');
  assert.ok(device.root.querySelector('.auth-contact-pill'));
  toggle.click();await settled();
  assert.match(device.root.textContent,/تسجيل الدخول/);
  assert.equal(device.storage.get('repay-wallet-language'),'ar');
  const saved=runtime(null,'/login/',{preview:false,api,deviceLanguage:'en-US',storedLanguage:'ar'});await settled();
  assert.match(saved.root.textContent,/تسجيل الدخول/);
});

test('adding email from profile verifies on OTP page without footer, then saves',async()=>{
  const calls=[];let email='old@example.com';
  const api=async(path,options)=>{calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Test User',email,phone:'05••••••78',registrationRequired:false};
    if(path==='/api/profile/email/request')return {status:'sent',challengeId:'email-change'};
    if(path==='/api/profile/email/verify'){email='new@example.com';return {status:'verified',profile:{fullName:'Test User',email,phone:'05••••••78',registrationRequired:false}}}
    throw Error('Unexpected API '+path)};
  const {root,overlay,location}=runtime('en','/',{preview:false,api});
  await settled();
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('Email')).click();
  assert.ok(!overlay.textContent.includes('saved only after verification'),'email sheet has no description');
  assert.deepEqual(overlay.querySelector('.sheet-actions').children.map(b=>b.textContent),['Continue','Cancel'],'email sheet buttons side by side');
  const input=overlay.querySelector('input');assert.ok(!input.readOnly);
  input.value='new@example.com';overlay.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/otp/');
  assert.equal(root.querySelector('.auth-footer'),null);
  assert.match(root.querySelector('.auth-heading .muted').textContent,/n•••@example\.com/);
  root.querySelector('input').value='123456';root.querySelector('input').handlers.input?.forEach(f=>f());
  root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/');
  assert.ok(root.textContent.includes('new@example.com'));
  assert.deepEqual(calls.filter(c=>c[0].includes('/profile/email/')).map(c=>c[0]),['/api/profile/email/request','/api/profile/email/verify']);
});
for(const lang of ['ar','en'])test(lang+' historical email recovery uses original mobile OTP then re-verifies the unchanged email',async()=>{
  const calls=[];let signedIn=false,emailVerified=false;
  const email='legacy@example.com',profile=()=>({fullName:'Test User',email,emailVerified,phone:'05••••••78',phoneVerified:true,registrationRequired:false});
  const api=async(path,options)=>{
    calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile'){if(!signedIn)throw Object.assign(Error('Not signed in'),{status:401});return profile()}
    if(path==='/api/auth/otp/request'){
      if(options.data.email)throw Object.assign(Error('Recovery needed'),{status:403,code:'email_reverification_required',field:'email'});
      assert.equal(options.data.phone,'+966512345678');return {status:'sent',challengeId:'phone-recovery'};
    }
    if(path==='/api/auth/otp/verify'){assert.equal(options.data.challengeId,'phone-recovery');signedIn=true;return {status:'verified'}}
    if(path==='/api/profile/email/request'){assert.equal(options.data.email,email);return {status:'sent',challengeId:'email-recovery'}}
    if(path==='/api/profile/email/verify'){assert.equal(options.data.challengeId,'email-recovery');emailVerified=true;return {status:'verified',profile:profile()}}
    throw Error('Unexpected API '+path);
  };
  const {root,overlay,location,document}=runtime(lang,'/login/',{preview:false,api});await settled();
  const input=root.querySelector('input');
  input.value=email;input.handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/login/','no signup or email challenge after recovery rejection');
  assert.match(document.querySelector('.toast').textContent,lang==='ar'?/رقم جوالك الأصلي/:/original mobile number/);
  input.value='0512345678';input.handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/otp/');assert.match(root.querySelector('.auth-heading .muted').textContent,lang==='ar'?/جوالك/:/mobile/);
  root.querySelector('input').value='123456';root.querySelector('input').handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/');
  const emailRow=()=>root.querySelectorAll('.settings-row').find(r=>r.textContent.includes(email));
  assert.equal(emailRow().querySelector('.verified-check'),null);
  emailRow().click();assert.equal(overlay.querySelector('input').value,email);
  overlay.querySelector('.primary').click();await settled();assert.equal(location.pathname,'/otp/','unchanged unverified email can be submitted');
  root.querySelector('input').value='654321';root.querySelector('input').handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/');assert.equal(emailRow().querySelector('.verified-check')?.textContent,'✓');
  assert.equal(calls.filter(([path])=>path==='/api/profile/email/request').length,1);
});
for(const lang of ['ar','en'])test(lang+' pending mobile requires independent email login before authenticated activation',async()=>{
  const calls=[];let signedIn=false,linked=false;
  const email='owner@example.com',phone='+966512345678',profile=()=>({fullName:'Fixture Owner',email,emailVerified:true,phone:'05••••••78',phoneVerified:linked,pendingPhone:linked?null:phone,registrationRequired:false});
  const api=async(path,options)=>{
    calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile'){if(!signedIn)throw Object.assign(Error('Not signed in'),{status:401});return profile()}
    if(path==='/api/auth/otp/request'){
      if(options.data.phone)throw Object.assign(Error('Activation needed'),{status:403,code:'phone_verification_required',field:'phone'});
      assert.equal(options.data.email,email);return {status:'sent',challengeId:'email-login'};
    }
    if(path==='/api/auth/otp/verify'){assert.equal(options.data.challengeId,'email-login');signedIn=true;return {status:'verified'}}
    if(path==='/api/profile/phone/request'){assert.equal(options.data.phone,phone);return {status:'sent',challengeId:'phone-activation'}}
    if(path==='/api/profile/phone/verify'){assert.equal(options.data.challengeId,'phone-activation');linked=true;return {status:'verified',profile:profile()}}
    throw Error('Unexpected API '+path);
  };
  const {root,location,document}=runtime(lang,'/login/',{preview:false,api});await settled();
  const input=root.querySelector('input');input.value='0512345678';input.handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/login/');assert.match(document.querySelector('.toast').textContent,lang==='ar'?/ببريدك الموثّق/:/verified email/);
  input.value=email;input.handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/otp/');
  root.querySelector('input').value='123456';root.querySelector('input').handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/');assert.ok(root.querySelector('.phone-activate'));
  root.querySelector('.phone-activate').click();await settled();assert.equal(location.pathname,'/otp/');
  root.querySelector('input').value='654321';root.querySelector('input').handlers.input?.forEach(f=>f());root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/');assert.equal(root.querySelector('.phone-activate'),null);
  assert.equal(calls.filter(([path])=>path==='/api/profile/phone/request').length,1);
  assert.equal(calls.filter(([path])=>path==='/api/profile/phone/verify').length,1);
});
test('login and signup keep footer while OTP has none',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error('Not signed in'),{status:401});throw Error('no')};
  const login=runtime('en','/login/',{preview:false,api});await settled();
  assert.ok(login.root.querySelector('.auth-footer .auth-language'));
  const signup=runtime('en','/register/',{preview:false,api});await settled();
  assert.ok(signup.root.querySelector('.auth-footer .auth-contact-pill'));
});
for(const lang of ['ar','en'])test(lang+' login with unregistered email or phone goes straight to signup prefilled, no notification',async()=>{
  for(const [value,field,prefill] of [['nobody@example.com','email','nobody@example.com'],['0512345678','phone',null]]){
    const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
      if(path==='/api/auth/otp/request')return {status:'not_registered',field};throw Error('Unexpected API')};
    const {root,location,document}=runtime(lang,'/login/',{preview:false,api});await settled();
    const input=root.querySelector('input');input.value=value;input.handlers.input.forEach(f=>f());
    root.querySelector('.primary').click();await settled();await settled();
    assert.equal(location.pathname,'/register/','directly to signup, never OTP');
    assert.equal(document.querySelector('.toast'),null,'no notification at all');
    assert.equal(root.querySelector('.auth-availability'),null,'no inline text below fields');
    const inputs=root.querySelectorAll('input');
    if(prefill)assert.ok(inputs.some(i=>i.value===prefill),'email prefilled');else assert.ok(inputs.every(i=>i.value!==value),'phone not carried into signup');
  }
});
test('signup submit already registered goes straight to login prefilled, no notification',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
    if(path==='/api/auth/check')return {registered:false,available:true};
    if(path==='/api/auth/otp/request')return {status:'already_registered',field:'email'};throw Error('Unexpected API')};
  const {root,location,document}=runtime('ar','/register/',{preview:false,api,legalVersion:'test-document-version'});await settled();
  const [name,email,consent]=root.querySelectorAll('input');
  name.value='سالم أحمد';email.value='person@example.com';consent.checked=true;
  for(const f of [name,email])f.handlers.input?.forEach(fn=>fn());
  consent.handlers.change?.forEach(fn=>fn());
  root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/login/');
  assert.equal(root.querySelector('input').value,'person@example.com');
  assert.equal(document.querySelector('.toast'),null);
  assert.equal(root.querySelector('.auth-availability'),null);
});
test('otp errors explain exact cause in arabic and english',async()=>{
  const cases=[['invalid_code',/رمز التحقق غير صحيح/],['expired',/انتهت صلاحية الرمز، اطلب رمزًا جديدًا/],['too_many_attempts',/محاولات كثيرة، اطلب رمزًا جديدًا/]];
  for(const [code,pattern] of cases){
    const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
      if(path==='/api/auth/otp/request')return {status:'sent',challengeId:'c1'};
      if(path==='/api/auth/otp/verify'){const e=Error('x');e.status=401;e.code=code;throw e}throw Error('Unexpected')};
    const {root,document}=runtime('ar','/login/',{preview:false,api});await settled();
    const input=root.querySelector('input');input.value='person@example.com';input.handlers.input.forEach(f=>f());
    root.querySelector('.primary').click();await settled();await settled();
    const otpInput=root.querySelector('input');otpInput.value='123456';otpInput.handlers.input?.forEach(f=>f());
    root.querySelector('.primary').click();await settled();await settled();
    assert.match(document.body.textContent,pattern,code);
    assert.doesNotMatch(document.querySelector('.toast').textContent,/\.$/,'no period at end of toast');
  }
  // Network failure (no HTTP status) is named as a connection problem.
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
    if(path==='/api/auth/otp/request')throw TypeError('Failed to fetch');throw Error('Unexpected')};
  const {root,document,location}=runtime('en','/login/',{preview:false,api});await settled();
  const input=root.querySelector('input');input.value='person@example.com';input.handlers.input.forEach(f=>f());
  root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/login/');
  assert.match(document.body.textContent,/Could not reach the server, check your connection/);
});

// --- Required phone signup, locked email, phone linking ---
function signupApi(calls,overrides={}){
  let verified=false,registered=false;
  return async(path,options)=>{
    calls.push([path,options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile'){
      if(!verified)throw Object.assign(Error("Not signed in"),{status:401});
      return {fullName:registered?'Sami Ahmed':'',email:'person@example.com',phone:null,registrationRequired:!registered};
    }
    if(path==='/api/auth/otp/request')return {status:'sent',challengeId:'test'};
    if(path==='/api/auth/otp/verify'){verified=true;return {status:'verified'}}
    if(path==='/api/auth/register'){
      if(overrides.register)return overrides.register(()=>{registered=true});
      registered=true;return {fullName:'Sami Ahmed',email:'person@example.com',phone:null,phoneVerified:false,pendingPhone:options.data.phone||null,avatar:{id:'remoji-07'},registrationRequired:false};
    }
    if(path==='/api/profile/phone/request'){
      if(overrides.phoneRequest)return overrides.phoneRequest();
      return {status:'sent',challengeId:'phone-link'};
    }
    if(path==='/api/profile/phone/verify')return {status:'verified',profile:{fullName:'Sami Ahmed',email:'person@example.com',phone:'0512 XXXX 5678',phoneVerified:true,pendingPhone:null,avatar:{id:'remoji-07'},registrationRequired:false}};
    throw Error('unexpected '+path);
  };
}
function fillSignup(root,{name='Sami Ahmed',email='person@example.com'}={}){
  const [nameInput,emailInput,consent]=root.querySelectorAll('input');
  nameInput.value=name;emailInput.value=email;consent.checked=true;
  for(const f of [nameInput,emailInput])f.handlers.input?.forEach(fn=>fn());
  consent.handlers.change?.forEach(fn=>fn());
  return {nameInput,emailInput,consent};
}
async function submitAndVerify(root){
  root.querySelector('.primary').click();await settled();await settled();
  const code=root.querySelector('input');code.value='123456';code.handlers.input?.forEach(f=>f());
  root.querySelector('.primary').click();await settled();await settled();await settled();
}
test('email-only signup opens profile with no phone; adding Saudi phone then uses SMS',async()=>{
  const calls=[];
  const {root,overlay,location,document}=runtime('en','/register/',{preview:false,api:signupApi(calls)});
  await settled();fillSignup(root);
  assert.equal(root.querySelector('.primary').disabled,false);
  await submitAndVerify(root);
  assert.equal(location.pathname,'/');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/auth/otp/request')[1])),{email:'person@example.com',signup:true,language:'en'});
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/auth/register')[1])),{fullName:'Sami Ahmed',email:'person@example.com',acceptedTerms:true,legalVersion:'1.0'});
  assert.equal(calls.some(c=>c[0]==='/api/profile/phone/request'),false);
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('Phone')).click();
  const country=overlay.querySelector('.auth-country-code');
  assert.equal(country.textContent,'🇸🇦 +966');assert.equal(country.tagName.toLowerCase(),'span');
  assert.equal(overlay.querySelector('.auth-country-list'),null);
  const input=overlay.querySelector('input');input.value='٠٥١٢٣٤٥٦٧٨';input.handlers.input?.forEach(fn=>fn());
  assert.equal(input.value,'0512345678');
  overlay.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/otp/');
  assert.deepEqual(calls.filter(c=>c[0]==='/api/profile/phone/request').map(c=>c[1].phone),['+966512345678']);
  const code=root.querySelector('input');code.value='654321';code.handlers.input?.forEach(fn=>fn());
  root.querySelector('.primary').click();await settled();await settled();
  assert.equal(location.pathname,'/');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/profile/phone/verify')[1])),{challengeId:'phone-link',code:'654321'});
  assert.ok(root.querySelector('.verified-check'));
  assert.equal(document.querySelector('.toast').textContent,'Your mobile number is linked');
});
test('verified email is locked in completion retry, no phone requested',async()=>{
  const calls=[];let attempts=0;
  const api=signupApi(calls,{register:mark=>{
    attempts++;
    if(attempts===1){const e=Error('x');e.code='email_mismatch';e.status=409;throw e}
    mark();return {fullName:'Sami Ahmed',email:'person@example.com',phone:null,registrationRequired:false};
  }});
  const {root,location,document}=runtime('en','/register/',{preview:false,api});
  await settled();fillSignup(root);await submitAndVerify(root);
  assert.equal(location.pathname,'/register/');
  assert.equal(document.querySelector('.toast').textContent,'Email does not match the verified email');
  const [name,email,consent]=root.querySelectorAll('input');
  assert.equal(email.readOnly,true);assert.equal(email.value,'person@example.com');
  assert.equal(name.readOnly,false);assert.equal(name.value,'Sami Ahmed');
  assert.equal(root.querySelectorAll('.auth-field').length,2);
  email.value='other@example.com';consent.checked=true;consent.handlers.change?.forEach(fn=>fn());
  root.querySelector('.primary').click();await settled();await settled();await settled();
  const registers=calls.filter(c=>c[0]==='/api/auth/register');
  assert.equal(registers.length,2);assert.equal(registers[1][1].email,'person@example.com');
  assert.equal(location.pathname,'/');assert.equal(calls.some(c=>c[0]==='/api/profile/phone/request'),false);
});
test('phone-link request error leaves existing email account and add sheet intact',async()=>{
  const calls=[];
  const api=signupApi(calls,{phoneRequest:()=>{const e=Error('x');e.code='already_registered';e.field='phone';e.status=409;throw e}});
  const {root,overlay,location,document}=runtime('en','/register/',{preview:false,api});
  await settled();fillSignup(root);await submitAndVerify(root);
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('Phone')).click();
  overlay.querySelector('input').value='0512345678';overlay.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/');assert.ok(overlay.textContent.includes('Add mobile number'));
  assert.equal(document.querySelector('.toast').textContent,'This mobile number is already registered');
});
test('stale duplicate-check response is ignored in favour of the latest input',async()=>{
  const resolvers=[];
  const api=async(path,options)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});
    if(path==='/api/auth/check')return new Promise(resolve=>resolvers.push({data:options.data,resolve}));
    throw Error('unexpected '+path);
  };
  const {root,location,timers}=runtime('en','/register/',{preview:false,api});
  await settled();
  const [name,email,consent]=root.querySelectorAll('input');
  name.value='Sami Ahmed';consent.checked=true;
  email.value='first@example.com';email.handlers.input.forEach(f=>f());
  for(const fn of timers.splice(0))fn();
  assert.equal(resolvers.length,1);
  email.value='second@example.com';email.handlers.input.forEach(f=>f());
  for(const fn of timers.splice(0))fn();
  assert.equal(resolvers.length,2);
  assert.deepEqual(resolvers.map(r=>r.data.email),['first@example.com','second@example.com']);
  resolvers[1].resolve({registered:true,field:'email'});await settled();
  resolvers[0].resolve({registered:false,available:true});await settled();
  root.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/login/','newer duplicate result still applies');
  assert.equal(root.querySelector('input').value,'second@example.com');
});
test('profile with null phone shows Not linked and edit email still works',async()=>{
  const calls=[];
  const api=async(path,options)=>{calls.push(path);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',emailVerified:false,phone:null,registrationRequired:false};
    if(path==='/api/profile/email/request')return {status:'sent',challengeId:'email-change'};
    throw Error('unexpected '+path)};
  const {root,overlay,location}=runtime('en','/',{preview:false,api});
  await settled();await settled();
  assert.ok(root.textContent.includes('Not linked'));
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('Email')).click();
  const input=overlay.querySelector('input');
  assert.equal(input.value,'person@example.com');
  input.value='new@example.com';overlay.querySelector('.primary').click();await settled();
  assert.equal(location.pathname,'/otp/');
  assert.ok(calls.includes('/api/profile/email/request'));
});
test('profile with no phone can add a Saudi number only, duplicate rejected',async()=>{
  {
    const calls=[];
    const api=async(path,options)=>{calls.push([path,options?.data]);
      if(path==='/api/session')return {csrfToken:'test'};
      if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',phone:null,phoneVerified:false,pendingPhone:null,registrationRequired:false};
      if(path==='/api/profile/phone/request')return {status:'sent',challengeId:'phone-link'};
      throw Error('unexpected '+path)};
    const {root,overlay,location,document}=runtime('ar','/',{preview:false,api});
    await settled();await settled();
    root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('رقم الجوال')).click();
    assert.ok(overlay.textContent.includes('إضافة رقم جوال'));
    assert.ok(!overlay.textContent.includes('بنرسل لك رمز تحقق'));
    assert.equal(overlay.querySelector('.auth-country-code').textContent,'🇸🇦 +966');
    assert.equal(overlay.querySelector('.auth-country-select'),null);
    assert.equal(overlay.querySelector('.auth-country-list'),null);
    const sheetActions=overlay.querySelector('.sheet-actions');assert.ok(sheetActions);
    assert.deepEqual(sheetActions.children.map(b=>b.textContent),['متابعة','إلغاء']);
    overlay.querySelector('input').value='+971501234567';
    overlay.querySelector('.primary').click();await settled();
    assert.equal(calls.some(c=>c[0]==='/api/profile/phone/request'),false);
    assert.equal(document.querySelector('.toast').textContent,'صيغة رقم الجوال غير صحيحة');
    overlay.querySelector('input').value='0512345678';
    overlay.querySelector('.primary').click();await settled();await settled();
    assert.deepEqual(calls.filter(c=>c[0]==='/api/profile/phone/request').map(c=>c[1].phone),['+966512345678']);
    assert.equal(location.pathname,'/otp/');
  }
  // Duplicate (incl. pending on another account): exact toast, stays in sheet.
  {
    const api=async(path)=>{
      if(path==='/api/session')return {csrfToken:'test'};
      if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',phone:null,phoneVerified:false,pendingPhone:null,registrationRequired:false};
      if(path==='/api/profile/phone/request')return {status:'already_registered',field:'phone'};
      throw Error('unexpected '+path)};
    const {root,overlay,location,document}=runtime('ar','/',{preview:false,api});
    await settled();await settled();
    root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('رقم الجوال')).click();
    overlay.querySelector('input').value='0512345678';
    overlay.querySelector('.primary').click();await settled();await settled();
    assert.equal(document.querySelector('.toast').textContent,'رقم الجوال مسجل من قبل');
    assert.notEqual(location.pathname,'/otp/','duplicate sends no code');
    assert.ok(overlay.textContent.includes('إضافة رقم جوال'),'sheet stays open on duplicate');
  }
});
test('historical international pending phone remains visible but can be replaced with Saudi number',async()=>{
  const api=async path=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',phone:null,phoneVerified:false,pendingPhone:'+971512345678',registrationRequired:false};
    throw Error('unexpected '+path);
  };
  const {root,overlay}=runtime('en','/',{preview:false,api});await settled();await settled();
  assert.ok(root.textContent.includes('+971512345678'));
  assert.equal(root.querySelector('.phone-description'),null);
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('Phone')).click();
  assert.equal(overlay.querySelector('.auth-country-code').textContent,'🇸🇦 +966');
});
test('one shared toast is the only notification mechanism site-wide',async()=>{
  const cssFiles=['public/css/toast.css','public/css/wallet-v2.css','public/css/styles.css','public/css/wallet-figma.css'];
  const css=Object.fromEntries(await Promise.all(cssFiles.map(async f=>[f,await readFile(f,'utf8')])));
  assert.deepEqual(cssFiles.filter(f=>css[f].includes('.toast{')),['public/css/toast.css'],'single toast style');
  for(const f of cssFiles)assert.doesNotMatch(css[f],/notice|#(?:login|profile|payment|bank|home)-status/,f);
  const pages=['public/index.html','public/login.html','public/otp.html','public/profile.html','public/home.html','public/summary.html','public/success.html','public/expired.html','public/failure.html','public/waitlist/index.html'];
  for(const page of pages){
    const html=await readFile(page,'utf8');
    assert.match(html,/css\/toast\.css/,page+' links the shared toast style');
    assert.doesNotMatch(html,/id="(?:login|profile|payment|bank|home)-status"/,page+' has no inline status line');
  }
  const core=await readFile('public/js/core.js','utf8');
  assert.match(core,/function toast\(label\)/);
  const wallet=await readFile('public/js/pages/wallet-v2.js','utf8');
  assert.match(wallet,/function toast\(label\)\{RePay\.toast\(label\)\}/);
  assert.doesNotMatch(wallet,/"notice"|auth-availability/);
  for(const legacy of ['login','otp','profile','home','bank-account','summary']){
    const js=await readFile(`public/js/pages/${legacy}.js`,'utf8');
    assert.match(js,/RePay\.toast/,legacy+' notifies through the shared toast');
    assert.doesNotMatch(js,/Status\.textContent|status\.textContent|reportValidity|setCustomValidity/,legacy+' has no inline message');
  }
  const figma=await readFile('public/js/pages/wallet-figma.js','utf8');
  assert.doesNotMatch(figma,/notice|toast/);
});

test('pending Saudi phone shows activation pill and tapping it opens OTP page',async()=>{
  for(const [lang,activate,awaiting] of [['ar','تفعيل','بانتظار التفعيل'],['en','Activate','Awaiting activation']]){
    const calls=[];
    const api=async(path,options)=>{calls.push([path,options?.data]);
      if(path==='/api/session')return {csrfToken:'test'};
      if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',phone:'0512 XXXX 5678',phoneVerified:false,pendingPhone:'+966512345678',avatar:{id:'remoji-03'},registrationRequired:false};
      if(path==='/api/profile/phone/request')return {status:'sent',challengeId:'phone-link'};
      throw Error('unexpected '+path)};
    const {root,location}=runtime(lang,'/',{preview:false,api});
    await settled();await settled();
    assert.ok(root.textContent.includes('0512345678'),lang+' pending number in field');
    assert.equal(root.querySelector('.phone-description').textContent,awaiting);
    const button=root.querySelector('.phone-activate');
    assert.ok(button,lang+' activation pill');assert.equal(button.textContent,activate);
    assert.equal(root.querySelector('.verified-check'),null,lang+' pending phone has no verified badge');
    assert.ok(root.querySelector('.profile-header img')||root.querySelector('.avatar'),'saved memoji shown');
    button.click();await settled();await settled();
    assert.equal(location.pathname,'/otp/',lang+' activation opens verification page');
    assert.deepEqual(calls.filter(c=>c[0]==='/api/profile/phone/request').map(c=>c[1].phone),['+966512345678']);
  }
});
test('verified phone shows normally with no activation pill',async()=>{
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',phone:'0512 XXXX 5678',phoneVerified:true,pendingPhone:null,avatar:{id:'remoji-03'},registrationRequired:false};
    throw Error('unexpected '+path)};
  const {root}=runtime('en','/',{preview:false,api});
  await settled();await settled();
  assert.ok(root.textContent.includes('0512 XXXX 5678'));
  assert.equal(root.querySelector('.phone-activate'),null);
});
test('phone row description is smaller than the row value',async()=>{
  const css=await readFile('public/css/wallet-v2.css','utf8');
  assert.match(css,/\.phone-row \.value\{[^}]*font-size:13px/);
  assert.match(css,/\.phone-description\{font-size:11px/);
  assert.match(css,/\.phone-activate\{[^}]*background:#fff4e0/);
});

for(const lang of ["ar","en"])test(lang+" OTP resend shows one-minute countdown, persists deadline, enables at zero and restarts",async()=>{
  const calls=[];
  const api=async(path,options)=>{calls.push(path);if(path==="/api/session")return {csrfToken:"test"};if(path==="/api/profile")throw Object.assign(Error("Not signed in"),{status:401});if(path==="/api/auth/otp/request")return {status:"sent",challengeId:"first"};if(path==="/api/auth/otp/resend")return {status:"sent",challengeId:"second"};throw Error("unexpected")};
  const {root,location,session,intervals,advance,now}=runtime(lang,"/login/",{api});
  await settled();
  root.querySelector("input").value="person@example.com";root.querySelector("input").handlers.input?.forEach(f=>f());
  root.querySelector(".primary").click();await settled();
  assert.equal(location.pathname,"/otp/");
  const btn=root.querySelector(".link-button");
  assert.equal(btn.disabled,true);
  assert.match(btn.textContent,lang==="ar"?/إعادة الإرسال بعد (1:00|0:59)/:/Resend in (1:00|0:59)/);
  const deadline=Number(session.get("repay-otp-deadline"));
  assert.ok(deadline-now()>59000&&deadline-now()<=60000,"deadline persisted about 60s out");
  assert.equal(session.get("repay-otp-challenge"),"first");
  btn.click();await settled();
  assert.equal(calls.filter(x=>x==="/api/auth/otp/resend").length,0,"no resend during countdown");
  advance(30000);intervals.at(-1).fn();
  assert.match(btn.textContent,lang==="ar"?/إعادة الإرسال بعد 0:30/:/Resend in 0:30/);
  assert.equal(btn.disabled,true);
  advance(31000);intervals.at(-1).fn();
  assert.equal(btn.disabled,false,"enabled after one minute");
  assert.equal(btn.textContent,lang==="ar"?"إعادة إرسال الرمز":"Resend code");
  btn.click();await settled();
  assert.equal(calls.filter(x=>x==="/api/auth/otp/resend").length,1);
  assert.equal(btn.disabled,true,"countdown restarts after resend");
  assert.match(btn.textContent,lang==="ar"?/إعادة الإرسال بعد (1:00|0:59)/:/Resend in (1:00|0:59)/);
  assert.equal(session.get("repay-otp-challenge"),"second");
});

// Regression: the Figma projection copies the resend label once and removes
// the source button, which used to freeze the visible countdown at 1:00
// (the interval updated the detached button, then killed itself).
for(const lang of ["ar","en"])test(lang+" projected OTP countdown ticks immediately, enables and restarts after resend",async()=>{
  const calls=[];
  const api=async(path)=>{calls.push(path);if(path==="/api/session")return {csrfToken:"test"};if(path==="/api/profile")throw Object.assign(Error("Not signed in"),{status:401});if(path==="/api/auth/otp/request")return {status:"sent",challengeId:"first"};if(path==="/api/auth/otp/resend")return {status:"sent",challengeId:"second"};throw Error("unexpected")};
  const {root,location,intervals,advance}=runtime(lang,"/login/",{api,projectOtp:true});
  await settled();
  root.querySelector("input").value="person@example.com";root.querySelector("input").handlers.input?.forEach(f=>f());
  root.querySelector(".primary").click();await settled();
  assert.equal(location.pathname,"/otp/");
  assert.equal(root.querySelector(".link-button"),null,"projection removed the source resend button");
  const projected=root.querySelector('[data-name="Resend"]');
  assert.ok(projected,"projected resend node is on screen");
  assert.match(projected.textContent,lang==="ar"?/إعادة الإرسال بعد (1:00|0:59)/:/Resend in (1:00|0:59)/);
  assert.equal(projected.getAttribute("aria-disabled"),"true");
  advance(2000);intervals.at(-1).fn();
  assert.match(projected.textContent,lang==="ar"?/إعادة الإرسال بعد 0:5[78]/:/Resend in 0:5[78]/,"projected countdown ticks down from 1:00");
  advance(30000);intervals.at(-1).fn();
  assert.match(projected.textContent,lang==="ar"?/إعادة الإرسال بعد 0:2[78]/:/Resend in 0:2[78]/);
  advance(31000);intervals.at(-1).fn();
  assert.equal(projected.textContent,lang==="ar"?"إعادة إرسال الرمز":"Resend code","projected resend enables at zero");
  assert.equal(projected.getAttribute("aria-disabled"),"false");
  projected.click();await settled();
  assert.equal(calls.filter(x=>x==="/api/auth/otp/resend").length,1);
  assert.match(projected.textContent,lang==="ar"?/إعادة الإرسال بعد (1:00|0:59)/:/Resend in (1:00|0:59)/,"countdown restarts after resend");
  advance(2000);intervals.at(-1).fn();
  assert.match(projected.textContent,lang==="ar"?/إعادة الإرسال بعد 0:5[78]/:/Resend in 0:5[78]/,"restarted countdown also ticks");
});

test('OTP layout: logo top center, smaller subtitle, verify lower',async()=>{
  const figCss=await readFile('public/css/wallet-figma.css','utf8');
  const css=await readFile('public/css/wallet-v2.css','utf8');
  assert.match(figCss,/\.fig-page\.fig-auth\[data-screen="1"\]\{justify-content:flex-start/);
  assert.match(figCss,/\[data-screen="1"\] \[data-name="Identity"\]\{align-self:center;margin:0 auto\}/);
  assert.match(figCss,/\[data-screen="1"\] \[data-name="Heading"\] p:last-child\{font-size:12px!important/);
  assert.match(figCss,/\[data-screen="1"\] \[data-name="Verify"\]\{margin-top:28px\}/);
  assert.match(css,/\.wallet\[data-screen="otp"\] \.auth-heading \.muted\{font-size:12px/);
  assert.match(css,/\.wallet\[data-screen="otp"\]>\.pill\.primary\{margin-top:20px\}/);
});

test('settings rows use uploaded-style inline SVG icons and country code is fixed',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Test User',email:'person@example.com',emailVerified:true,phone:'0512 XXXX 5678',phoneVerified:true,pendingPhone:null,registrationRequired:false};throw Error('unexpected '+path)};
  const {root,overlay,document}=runtime('ar','/',{preview:false,api});
  await settled();await settled();
  assert.deepEqual(root.querySelectorAll('.settings-icon').map(i=>i.dataset.icon),['person','mail','phone','agents','card','list','subscription','passkey','globe','lock','document']);
  // Real SVG DOM nodes, not CSS mask data-URIs: page CSP img-src 'self'
  // blocks data: masks, which kept new icons from rendering live.
  for(const icon of root.querySelectorAll('.settings-icon'))assert.ok(icon.querySelector('svg'),'svg node for '+icon.dataset.icon);
  assert.ok(!cssSource.includes('mask-image:url("data:'),'no CSP-blocked mask data URIs');
  assert.match(cssSource,/\.settings-icon svg\{[^}]*stroke-width:2\.1/,'thick rounded stroke');
  assert.match(cssSource,/\.auth-country-code\{[^}]*flex:none/,'Saudi code fixed');
  assert.doesNotMatch(cssSource,/\.auth-country-list/,'no country list');
  // Verified email/phone: blue check badge instead of chevron.
  for(const label of ['البريد الإلكتروني','رقم الجوال']){
    const row=root.querySelectorAll('.settings-row').find(r=>r.textContent.includes(label));
    assert.equal(row.querySelector('.verified-check')?.textContent,'✓',label+' verified badge');
    assert.equal(row.querySelector('.row-chevron'),null,label+' no chevron');
  }
  assert.match(cssSource,/\.verified-check\{[^}]*border-radius:50%;background:var\(--blue\);color:#fff/,'verified badge blue circle white check');
  // Verified email: tap explains, no sheet, no edit.
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('البريد الإلكتروني')).click();await settled();
  assert.equal(overlay.querySelector('input'),null,'verified email opens no edit sheet');
  assert.equal(document.querySelector('.toast').textContent,'البريد موثّق ولا يمكن تغييره');
  // Verified phone: same.
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('رقم الجوال')).click();await settled();
  assert.equal(overlay.querySelector('input'),null,'verified phone opens no edit sheet');
  assert.equal(document.querySelector('.toast').textContent,'رقم الجوال موثّق ولا يمكن تغييره');
  // Name sheet: no description, buttons side by side.
  root.querySelectorAll('.settings-row').find(r=>r.textContent.includes('الاسم')).click();await settled();
  assert.ok(!overlay.textContent.includes('حدّث اسم العرض'),'name sheet has no description');
  assert.deepEqual(overlay.querySelector('.sheet-actions').children.map(b=>b.textContent),['حفظ','إلغاء']);
});

test('no sudden iOS zoom on focus/tap; language check is blue circle',async()=>{
  for(const f of ['public/css/wallet-v2.css','public/css/styles.css','public/css/wallet-figma.css']){
    const css=await readFile(f,'utf8');
    assert.match(css,/input,select,textarea\{font-size:16px\}/,f+' controls >=16px, no focus zoom');
    assert.match(css,/html,body\{touch-action:manipulation\}/,f+' no double-tap zoom across page');
    assert.ok(!/maximum-scale|user-scalable\s*=\s*no/.test(css.replace(/\/\*[\s\S]*?\*\//g,'')),f+' pinch zoom stays available');
  }
  assert.match(cssSource,/\.lang-choice \.selected-label:not\(:empty\)\{[^}]*border-radius:50%;background:var\(--blue\);color:#fff/,'selected language blue circle white check');
});

// --- Test cards: list, detail toggles, add-card form ---
const cardId=n=>String(n).repeat(32).slice(0,32).replace(/[^a-f0-9]/g,'a');
function cardsApi(calls,handler){
  return async(path,options)=>{
    calls.push([path,options?.method||'GET',options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    return handler(path,options);
  };
}
const toastText=document=>document.querySelector('.toast')?.textContent;
function chooseFixture(root,id){
  const choice=Array.from(root.querySelectorAll('.fixture-choice')).find(b=>b.dataset.fixture===id);
  assert.ok(choice,'fixture exists');
  choice.click();
  return choice;
}

for(const lang of ['ar','en'])test(lang+' cards list shows loading, then rows with brand, last4, primary and test badges',async()=>{
  let resolveCards;
  const calls=[];
  const api=cardsApi(calls,path=>{
    if(path==='/api/wallet/test-cards')return new Promise(r=>resolveCards=r);
    throw Error('unexpected '+path);
  });
  const {root}=runtime(lang,'/cards/',{api});
  await settled();await settled();
  assert.ok(root.querySelector('.card-loading'),'loading state while fetching');
  assert.equal(calls.filter(c=>c[0]==='/api/wallet/test-cards').length,1);
  resolveCards({backend:'legacy',cards:[
    {id:cardId(1),brand:'Visa',last4:'4242',isPrimary:true,agentEnabled:false,isTest:true},
    {id:cardId(2),brand:'mada',last4:'0002',isPrimary:false,agentEnabled:true,isTest:true},
  ]});
  await settled();await settled();
  const rows=root.querySelectorAll('.card-list-row');
  assert.equal(rows.length,2);
  assert.equal(rows[0].querySelector('.card-brand-icon .network-logo').src,'/assets/networks/visa.svg');
  assert.equal(rows[1].querySelector('.card-brand-icon .network-logo').src,'/assets/networks/mada.svg');
  assert.ok(rows[0].textContent.includes('•••• 4242'));
  assert.ok(rows[1].textContent.includes('•••• 0002'));
  assert.equal(rows[0].querySelector('.primary-tag').textContent,lang==='ar'?'أساسية':'Primary');
  assert.equal(rows[1].querySelector('.primary-tag'),null);
  assert.deepEqual(rows.map(r=>r.querySelector('.test-tag').textContent),[lang==='ar'?'تجريبية':'Test',lang==='ar'?'تجريبية':'Test']);
  assert.ok(root.querySelectorAll('.nav .icon-btn')[1],'plus button in nav');
});

for(const lang of ['ar','en'])test(lang+' cards list error state toasts exactly and retry refetches',async()=>{
  const calls=[];let attempts=0;
  const api=cardsApi(calls,path=>{
    if(path==='/api/wallet/test-cards'){attempts++;if(attempts===1)throw Error('boom');return {backend:'vault',cards:[]}}
    throw Error('unexpected '+path);
  });
  const {root,document}=runtime(lang,'/cards/',{api});
  await settled();await settled();
  assert.ok(root.querySelector('.card-error'));
  assert.equal(toastText(document),lang==='ar'?'تعذر تحميل البطاقات، حاول من جديد':'Could not load your cards, try again');
  assert.doesNotMatch(toastText(document),/\.$/);
  root.querySelector('.card-retry').click();
  await settled();await settled();
  assert.equal(attempts,2);
  assert.equal(root.querySelector('.empty').textContent,lang==='ar'?'لا توجد بطاقات بعد':'No cards yet');
});

test('legacy card detail toggles primary and agent, and remove flow returns to refreshed list',async()=>{
  const calls=[];
  let cards=[
    {id:cardId(1),brand:'Visa',last4:'4242',isPrimary:true,agentEnabled:false,isTest:true},
    {id:cardId(2),brand:'Mastercard',last4:'4444',isPrimary:false,agentEnabled:false,isTest:true},
  ];
  const api=cardsApi(calls,(path,options)=>{
    if(path==='/api/wallet/test-cards'&&!options?.method)return {backend:'legacy',cards};
    if(path==='/api/wallet/test-cards/agent'){cards=cards.map(c=>c.id===options.data.id?{...c,agentEnabled:options.data.enabled}:c);return {status:'ok'}}
    if(path==='/api/wallet/test-cards/primary'){cards=cards.map(c=>({...c,isPrimary:c.id===options.data.id}));return {status:'ok'}}
    if(path==='/api/wallet/test-cards/remove'){cards=cards.filter(c=>c.id!==options.data.id);return {status:'ok'}}
    throw Error('unexpected '+path);
  });
  const {root,overlay,location,document}=runtime('en','/cards/',{api});
  await settled();await settled();
  root.querySelectorAll('.card-list-row')[1].click();
  await settled();
  assert.equal(root.querySelector('h1').textContent,'Card details');
  assert.equal(root.querySelector('.test-tag').textContent,'Test');
  let switches=root.querySelectorAll('[role="switch"]');
  assert.equal(switches.length,2);
  assert.equal(switches[0].disabled,false,'primary toggle works on legacy backend');
  assert.equal(switches[1].disabled,false,'agent toggle works on legacy backend');
  switches[1].click();
  await settled();await settled();await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/wallet/test-cards/agent')[2])),{id:cardId(2),enabled:true});
  switches=root.querySelectorAll('[role="switch"]');
  assert.equal(switches[1].getAttribute('aria-checked'),'true','agent state refreshed from backend');
  switches[0].click();
  await settled();await settled();await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/wallet/test-cards/primary')[2])),{id:cardId(2)});
  switches=root.querySelectorAll('[role="switch"]');
  assert.equal(switches[0].getAttribute('aria-checked'),'true');
  assert.equal(switches[0].disabled,true,'current primary cannot be unset');
  root.querySelector('.card-remove').click();
  await settled();
  overlay.querySelector('.pill.danger').click();
  await settled();await settled();await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/wallet/test-cards/remove')[2])),{id:cardId(2)});
  assert.equal(location.pathname,'/cards/');
  assert.equal(root.querySelectorAll('.card-list-row').length,1,'list refreshed after removal');
  assert.equal(toastText(document),'Card removed');
});

for(const lang of ['ar','en'])test(lang+' add-card public beta does not accept real card data',async()=>{
  const calls=[];
  const api=cardsApi(calls,path=>{throw Error('must not call '+path)});
  const {root}=runtime(lang,'/cards/add/',{api});
  await settled();await settled();
  const warning=root.querySelector('.add-card-note');assert.equal(warning.dir,lang==='ar'?'rtl':'ltr');assert.ok(warning.children[0].querySelector('svg'));assert.equal(warning.textContent,lang==='ar'?'بطاقات تجريبية فقط. لا تدخل بيانات بطاقة حقيقية. هذه تجربة فقط. اختر بطاقة جاهزة للتجربة، لا يتم خصم أي مبلغ. يتم تطوير بيئة إضافة بطاقات الدفع مع مزودي خدمة معتمدين وتقنيات ري باي المالية':'Test cards only. Do not enter real card details. This is only a test. Choose a preset test card; no amount will be charged. We are developing the payment-card enrollment environment with approved service providers and RePay financial technologies');
  assert.equal(root.querySelectorAll('input').length,0,'no editable card data, including CVV');
  assert.equal(root.querySelectorAll('textarea').length,0);
  assert.equal(root.querySelectorAll('.fixture-choice').length,3);
  assert.equal(root.querySelector('.add-card-save').disabled,true);
  root.querySelector('.add-card-save').click();await settled();
  assert.equal(calls.filter(c=>c[0].includes('test-cards')).length,0,'no card selection means no request');
  assert.doesNotMatch(root.textContent,/4242424242424242|5555555555554444|5297410000000002/,'only masked fixture metadata rendered');
});
test('add-card fixture choice is explicit and mada sends only fixture id',async()=>{
  const calls=[];let added=false;
  const api=cardsApi(calls,(path,options)=>{
    if(path==='/api/wallet/test-cards'&&options?.method==='POST'){added=true;return {status:'ok'}}
    if(path==='/api/wallet/test-cards')return {backend:'vault',cards:added?[{id:cardId(3),brand:'mada',last4:'0002',isPrimary:true,agentEnabled:false,isTest:true}]:[]};
    throw Error('unexpected '+path);
  });
  const {root,location,document}=runtime('ar','/cards/add/',{api});
  await settled();await settled();
  const visa=chooseFixture(root,'visa');
  const mada=chooseFixture(root,'mada');
  assert.equal(visa.getAttribute('aria-pressed'),'false');
  assert.equal(mada.getAttribute('aria-pressed'),'true');
  assert.equal(root.querySelector('.add-card-save').disabled,false);
  assert.equal(calls.filter(c=>c[1]==='POST').length,0,'selection does not submit');
  root.querySelector('.add-card-save').click();
  await settled();await settled();await settled();
  const post=calls.find(c=>c[0]==='/api/wallet/test-cards'&&c[1]==='POST');
  assert.deepEqual(JSON.parse(JSON.stringify(post[2])),{fixture:'mada'},'only fixture id sent');
  assert.equal(location.pathname,'/cards/');
  assert.equal(root.querySelectorAll('.card-list-row').length,1);
  assert.equal(toastText(document),'تمت إضافة البطاقة التجريبية');
});
test('add-card selects Visa and Mastercard test fixtures',async()=>{
  for(const [fixture,brand,last4] of [['visa','Visa','4242'],['mastercard','Mastercard','4444']]){
    const calls=[];let added=false;
    const api=cardsApi(calls,(path,options)=>{
      if(path==='/api/wallet/test-cards'&&options?.method==='POST'){added=true;return {status:'ok'}}
      if(path==='/api/wallet/test-cards')return {backend:'vault',cards:added?[{id:cardId(4),brand,last4,isPrimary:true,agentEnabled:false,isTest:true}]:[]};
      throw Error('unexpected '+path);
    });
    const {root,location,document}=runtime('en','/cards/add/',{api});
    await settled();await settled();
    chooseFixture(root,fixture);
    root.querySelector('.add-card-save').click();
    await settled();await settled();await settled();
    assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[1]==='POST')[2])),{fixture});
    assert.equal(location.pathname,'/cards/');
    assert.equal(toastText(document),'Test card added');
  }
});

test('duplicate test card toasts exactly, from backend rejection and from the loaded list',async()=>{
  // Backend rejection (direct visit to the form, list not loaded).
  const calls=[];
  const api=cardsApi(calls,path=>{
    if(path==='/api/wallet/test-cards'){const e=Error('dup');e.status=409;e.code='duplicate';throw e}
    throw Error('unexpected '+path);
  });
  const first=runtime('en','/cards/add/',{api});
  await settled();await settled();
  chooseFixture(first.root,'visa');
  first.root.querySelector('.add-card-save').click();
  await settled();await settled();
  assert.equal(toastText(first.document),'This card is already added');
  assert.equal(first.location.pathname,'/cards/add/');
  // Already in the loaded list: refused locally, no second request.
  const calls2=[];
  const api2=cardsApi(calls2,path=>{
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[{id:cardId(1),brand:'Visa',last4:'4242',isPrimary:true,agentEnabled:false,isTest:true}]};
    throw Error('unexpected '+path);
  });
  const second=runtime('ar','/cards/',{api:api2});
  await settled();await settled();
  second.root.querySelectorAll('.nav .icon-btn')[1].click();
  await settled();
  chooseFixture(second.root,'visa');
  second.root.querySelector('.add-card-save').click();
  await settled();await settled();
  assert.equal(toastText(second.document),'هذه البطاقة مضافة من قبل');
  assert.equal(calls2.filter(c=>c[1]==='POST').length,0);
});

test('button size tokens stay fluid and keep a 44px touch minimum',async()=>{
  const css=await readFile('public/css/wallet-v2.css','utf8');
  const fig=await readFile('public/css/wallet-figma.css','utf8');
  assert.match(css,/--btn-touch:44px/);
  assert.match(css,/--btn-lg-h:clamp\(48px,46px \+ 0\.7vw,56px\)/);
  assert.match(css,/--btn-md-h:clamp\(44px,42px \+ 0\.6vw,52px\)/);
  assert.match(css,/--btn-icon:clamp\(44px,42px \+ 0\.4vw,48px\)/);
  assert.match(css,/\.pill,[^{]*\{min-height:var\(--btn-lg-h\)/);
  assert.match(css,/\.approval-actions>\*\{min-height:var\(--btn-lg-h\);height:var\(--btn-lg-h\)\}/);
  assert.match(css,/\.icon-btn,[^{]*\{[^}]*min-width:var\(--btn-touch\);min-height:var\(--btn-touch\)/);
  assert.match(fig,/data-name="Approve"[\s\S]*height:var\(--btn-lg-h\)!important/);
  assert.match(css,/input,select,textarea\{font-size:16px\}/);
});
test('add-card inputs are 16px so iOS does not focus-zoom',async()=>{
  const css=await readFile('public/css/wallet-v2.css','utf8');
  assert.match(css,/\.add-card-form \.input\{font-size:16px/);
  assert.match(css,/input,select,textarea\{font-size:16px\}/);
});

for(const lang of ['ar','en'])test(lang+' AI agent catalog above cards has local logos, English names and a link sheet',async()=>{
  const calls=[];
  const api=async(path)=>{calls.push(path);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};if(path==='/api/wallet/agents/connections'){const e=Error('missing');e.status=404;throw e}throw Error('unexpected '+path)};
  const {root,location,document,overlay}=runtime(lang,'/',{api});await settled();await settled();
  const rows=root.querySelectorAll('.settings-row');
  assert.equal(rows[3].querySelector('strong').textContent,lang==='ar'?'وكلاء الذكاء الاصطناعي':'AI Agents');
  assert.ok(rows[3].querySelector('.icon-agents'));
  assert.equal(rows[4].querySelector('strong').textContent,lang==='ar'?'البطاقات':'Cards');
  rows[3].click();await settled();await settled();assert.equal(location.pathname,'/agents/');
  const tiles=root.querySelectorAll('.agent-tile');
  assert.deepEqual(tiles.map(t=>t.querySelector('.agent-name').textContent),['ChatGPT','Claude','Muse','Gemini','Grok','Other']);
  for(const tile of tiles){
    const logo=tile.querySelector('img');
    if(logo){assert.match(logo.src,/^\/assets\/agents\/[a-z-]+\.svg$/);assert.match(await readFile('public'+logo.src,'utf8'),/<svg/)}
    assert.equal(tile.querySelector('.agent-name').dir,'ltr');
  }
  tiles[0].click();await settled();
  assert.equal(overlay.querySelector('h2').textContent,lang==='ar'?'ربط ChatGPT':'Link ChatGPT');
  assert.equal(overlay.querySelector('input'),null);
  const mcp=(await readFile('public/js/pages/wallet-v2.js','utf8')).match(/const mcpUrl="(https:\/\/[^"]+)"/)[1];
  assert.equal(overlay.querySelector('.agent-link-url').textContent,mcp);
  assert.match(await readFile('public/css/wallet-v2.css','utf8'),/\.agent-link-url\{[^}]*font-size:16px/);
  assert.equal(overlay.querySelector('.agent-link-line').textContent,lang==='ar'?'نسخنا الرابط، الصقه في ChatGPT واضغط سماح':'We copied the link. Paste it in ChatGPT and tap Allow');
  assert.equal(overlay.querySelector('.agent-link-copy').textContent,lang==='ar'?'نسخ':'Copy');
  assert.equal(overlay.querySelector('.agent-link-steps'),null);
  assert.equal(overlay.querySelector('.primary').textContent,lang==='ar'?'افتح ChatGPT':'Open ChatGPT');
  tiles[5].click();await settled();
  assert.equal(overlay.querySelector('.primary'),null);
  assert.equal(overlay.querySelector('.agent-link-steps'),null);
  assert.match(overlay.querySelector('.agent-link-line').textContent,lang==='ar'?/نسخنا الرابط/:/We copied the link/);
  assert.ok(calls.includes('/api/wallet/agents/connections'));
  root.querySelector('.back').click();assert.equal(location.pathname,'/');
});

test('connected agents mark matching tiles and disconnect after confirm',async()=>{
  const calls=[];
  let connections=[{id:'conn_1',clientName:'chatgpt',createdAt:'2026-12-29T00:00:00Z',lastUsedAt:null},{id:'conn_2',clientName:'Custom Bot',createdAt:'2026-12-29T00:00:00Z',lastUsedAt:null}];
  const api=async(path,options)=>{
    calls.push([path,options?.method||'GET']);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/agents/connections')return connections;
    if(path==='/api/wallet/agents/connections/conn_1'&&options?.method==='DELETE'){connections=connections.filter(item=>item.id!=='conn_1');return {}}
    throw Error('unexpected '+path);
  };
  const {root,overlay}=runtime('ar','/agents/',{api});
  await settled();await settled();await settled();
  const tiles=root.querySelectorAll('.agent-tile');
  assert.equal(tiles[0].querySelector('.agent-linked').textContent,'');
  assert.ok(tiles[0].querySelector('.agent-linked svg'));
  assert.equal(tiles[0].getAttribute('aria-label'),'ChatGPT مربوط');
  assert.equal(tiles[1].querySelector('.agent-unlinked').textContent,'');
  assert.ok(tiles[1].querySelector('.agent-unlinked svg'));
  assert.equal(tiles[1].getAttribute('aria-label'),'Claude ربط');
  assert.equal(tiles[5].querySelector('.agent-linked')!==null,true);
  assert.equal(root.querySelectorAll('.agent-connection').length,2);
  const disconnect=root.querySelector('.agent-disconnect');
  assert.equal(disconnect.textContent,'');
  assert.equal(disconnect.getAttribute('aria-label'),'فصل');
  assert.ok(disconnect.querySelector('svg'));
  disconnect.click();
  overlay.querySelector('.pill.danger').click();
  await settled();await settled();
  assert.ok(calls.some(c=>c[0]==='/api/wallet/agents/connections/conn_1'&&c[1]==='DELETE'));
  assert.equal(root.querySelectorAll('.agent-connection').length,1);
});

test('oauth consent requires login, shows the request, and follows the decision redirect',async()=>{
  const requestId='req_consent_1';
  const request={requestId,clientName:'Grok',redirectHost:'grok.com',scopes:['wallet.pay'],expiresAt:new Date(Date.now()+5*60*1000).toISOString()};
  const signedOut=runtime('en','/oauth/consent/',{api:async(path)=>{if(path==='/api/session')return {csrfToken:'test'};throw Object.assign(Error('no'),{status:401})},search:'?request='+requestId});
  await settled();await settled();
  assert.equal(signedOut.location.pathname,'/login/');

  const calls=[];
  const api=async(path,options)=>{
    calls.push([path,options?.method||'GET',options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/oauth/requests/'+requestId)return request;
    if(path==='/api/wallet/oauth/requests/'+requestId+'/decision')return {redirectUrl:'https://grok.com/oauth/done'};
    throw Error('unexpected '+path);
  };
  const page=runtime('ar','/oauth/consent/',{api,search:'?request='+requestId});
  await settled();await settled();await settled();
  assert.match(page.root.textContent,/Grok يطلب الربط بمحفظتك/);
  assert.match(page.root.textContent,/grok.com/);
  assert.match(page.root.textContent,/يشوف نوع بطاقاتك وآخر 4 أرقام فقط/);
  assert.match(page.root.textContent,/يطلب دفع وتوافق عليه أنت كل مرة/);
  assert.match(page.root.textContent,/PCI DSS/);
  assert.match(page.root.textContent,/معلومات البطاقة آمنة، ولن يتم مشاركتها مع أي طرف/);
  assert.match(page.root.textContent,/جميع البيانات محمية/);
  assert.match(page.root.textContent,/نؤكد على عدم بيع معلومات بطاقتك/);
  assert.doesNotMatch(page.root.textContent,/أرقام بطاقاتك لا تتم مشاركتها أبدًا/);
  assert.equal(page.root.querySelectorAll('.oauth-consent-point').length,6);
  assert.equal(page.root.querySelector('.oauth-consent-logo img').src,'/assets/repay-logo.png');
  assert.equal(page.root.querySelectorAll('.oauth-consent-logo img')[1].src,'/assets/agents/grok.svg');
  assert.ok(page.root.querySelector('.oauth-consent-actions'));
  assert.equal(page.root.querySelector('.approval-actions').children[0].textContent,'رفض');
  assert.equal(page.root.querySelector('.approval-actions').children[1].textContent,'سماح');
  page.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();
  assert.equal(calls.find(c=>c[0].endsWith('/decision'))[2].decision,'allow');
  assert.equal(page.location.href,'https://grok.com/oauth/done');

  const expired=runtime('en','/oauth/consent/',{api:async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/oauth/requests/'+requestId){const e=Error('gone');e.status=404;throw e}
    throw Error('unexpected '+path);
  },search:'?request='+requestId});
  await settled();await settled();await settled();
  assert.match(expired.root.textContent,/expired or is unavailable/);

  const claude=runtime('ar','/oauth/consent/',{api:async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/oauth/requests/'+requestId)return {...request,clientName:'Claude',agentKey:'claude',redirectHost:'claude.ai'};
    throw Error('unexpected '+path);
  },search:'?request='+requestId});
  await settled();await settled();await settled();
  assert.equal(claude.root.querySelectorAll('.oauth-consent-logo img')[1].src,'/assets/agents/claude-color.svg');

  const unknown=runtime('en','/oauth/consent/',{api:async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/oauth/requests/'+requestId)return {...request,clientName:'Helper Bot',agentKey:'helper',agentVerified:false,redirectHost:'helper.example'};
    throw Error('unexpected '+path);
  },search:'?request='+requestId});
  await settled();await settled();await settled();
  assert.equal(unknown.root.querySelectorAll('.oauth-consent-logo img').length,1);
  assert.ok(unknown.root.querySelector('.oauth-consent-logo-generic'));
  assert.match(unknown.root.textContent,/We confirm that your card information is never sold/);
});
test('unauthenticated direct agent route redirects to login',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};throw Object.assign(Error("Not signed in"),{status:401})};
  const {location}=runtime('en','/agents/',{api});await settled();await settled();assert.equal(location.pathname,'/login/');
});

test('subscription list adds a second same-service reminder and groups currencies separately',async()=>{
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),id='a'.repeat(32);
 let subscriptions=[{id,serviceId:'netflix',name:'Netflix',amountMinor:3500,currency:'SAR',interval:'monthly',startedDate:now,nextPaymentDate:now,trialEndDate:null}];const calls=[];
 const api=async(path,opts)=>{calls.push([path,opts]);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions'&&opts?.method==='POST'){const subscription={...opts.data,id:'b'.repeat(32)};subscriptions.push(subscription);return {subscription}}if(path==='/api/subscriptions')return {subscriptions};throw Error('Unexpected '+path)};
 const {root,overlay}=runtime('en','/subscriptions/',{api});await settled();await settled();
 assert.equal(root.querySelector('.subs-hero').querySelector('.amount').textContent,'35.00');
 const plus=root.querySelectorAll('.nav .icon-btn')[1];assert.equal(plus.getAttribute('aria-label'),'Add subscription');plus.click();
 assert.equal(overlay.querySelectorAll('.subs-service-tile').length,0);assert.equal(overlay.querySelectorAll('.subs-service-row').length,0);assert.equal(overlay.querySelector('.subs-custom-btn'),null);assert.equal(overlay.querySelectorAll('.subs-compact-fields .subs-form-row').length,3);assert.equal(overlay.querySelector('.subs-save').disabled,true);
 const search=overlay.querySelector('.subs-search');assert.equal(search.placeholder,'Enter subscription name');search.value='Netflix';search.handlers.input.forEach(fn=>fn());
 const tile=overlay.querySelectorAll('.subs-service-row').find(x=>x.textContent.includes('Netflix'));assert.ok(tile.textContent.includes('Added'));tile.click();assert.equal(overlay.querySelector('.subs-name-input').value,'Netflix');assert.equal(overlay.querySelector('.subs-name-icon').querySelector('img').src,'/assets/subscriptions/netflix.png');
 assert.equal(overlay.querySelector('.subs-trial-toggle'),null);assert.equal(overlay.querySelectorAll('.subs-date-input').length,1);
 const price=overlay.querySelector('.subs-amount-input');price.value='10.99';price.handlers.input.forEach(fn=>fn());const currency=overlay.querySelector('.subs-currency-select');currency.value='USD';currency.handlers.change.forEach(fn=>fn());assert.equal(overlay.querySelector('.subs-save').disabled,false);
 overlay.querySelector('.subs-save').click();await settled();await settled();
 assert.equal(subscriptions.length,2);assert.equal(subscriptions[1].amountMinor,1099);assert.equal(subscriptions[1].currency,'USD');assert.equal(subscriptions[1].trialEndDate,null);assert.equal(subscriptions[1].startedDate,now);
 assert.equal(root.querySelector('.subs-hero').querySelectorAll('.amount').length,2);assert.match(root.querySelector('.subs-hero').textContent,/\$10\.99/);assert.equal(root.querySelector('.subs-count').textContent,'2');
 const group=root.querySelector('.subs-group-row');assert.match(group.textContent,/2 subscriptions/);group.click();assert.equal(root.querySelectorAll('.subs-expanded-row').length,2);
});
test('subscription directory search uses local aliases then safe external lookup or manual fallback',async()=>{
 const calls=[];const api=async(path,opts)=>{calls.push([path,opts]);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions:[]};if(path==='/api/subscriptions/search')throw Error('disabled');throw Error(path)};
 const {root,overlay,timers}=runtime('ar','/subscriptions/',{api});await settled();await settled();
 root.querySelectorAll('.nav .icon-btn')[1].click();const input=overlay.querySelector('.subs-search');assert.equal(input.placeholder,'اكتب اسم الاشتراك');assert.equal(overlay.querySelectorAll('.subs-service-row').length,0);assert.equal(overlay.querySelector('.subs-custom-btn'),null);
 input.value='نتفلكس';input.handlers.input.forEach(fn=>fn());assert.equal(overlay.querySelectorAll('.subs-service-row').length,1);assert.match(overlay.querySelector('.subs-service-row').textContent,/Netflix/);
 input.value='Unknown Fixture';input.handlers.input.forEach(fn=>fn());timers.at(-1)();await settled();assert.equal(calls.at(-1)[0],'/api/subscriptions/search');assert.match(overlay.querySelector('.subs-search-status').textContent,/البحث الخارجي غير متاح/);
 overlay.querySelector('.subs-custom-btn').click();assert.equal(overlay.querySelector('.subs-name-input').value,'Unknown Fixture');assert.equal(overlay.querySelectorAll('input').length,3,'name, amount and next payment controls');assert.equal(overlay.querySelector('.subs-name-icon .subs-generic-mark').textContent,'U');
});
test('deletion confirmation is explicit; accepted server request signs out and no restoration is automatic',async()=>{
 const expires=new Date(Date.now()+30*86400000).toISOString(),calls=[];
 let signedIn=true,pending=false;
 const api=async(path,opts)=>{calls.push([path,opts]);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile'){if(signedIn)return {fullName:'Fixture'};throw Object.assign(Error("Not signed in"),{status:401})}if(path==='/api/profile/deletion'){signedIn=false;pending=true;return {status:'deletion_pending',deadline:expires}}if(path==='/api/auth/otp/request')return {status:'sent',challengeId:'fixture'};if(path==='/api/auth/otp/verify')return {status:'deletion_pending',deletionDeadline:expires};if(path==='/api/auth/deletion/restore'){pending=false;signedIn=true;return {status:'verified'}}throw Error(path)};
 const {root,overlay,location}=runtime('en','/',{api});await settled();await settled();
 root.querySelector('.account-delete').click();assert.match(overlay.textContent,/30 days/);assert.equal(pending,false);overlay.querySelector('.danger').click();await settled();assert.equal(pending,true);assert.equal(location.pathname,'/login/');
 const input=root.querySelector('input');input.value='0512345678';input.handlers.input?.forEach(fn=>fn());root.querySelector('.primary').click();await settled();assert.equal(location.pathname,'/otp/');
 const code=root.querySelector('input');code.value='123456';root.querySelector('.primary').click();await settled();assert.equal(location.pathname,'/deletion/');assert.equal(pending,true);assert.ok(!calls.some(c=>c[0]==='/api/auth/deletion/restore'));
 assert.match(root.textContent,/Verification alone does not cancel/);root.querySelector('.primary').click();await settled();assert.equal(pending,false);assert.equal(location.pathname,'/');
 assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/auth/deletion/restore')[1].data)),{confirmed:true});
});

test('subscription edit and remove affect tracking only and external service failure is not an empty-list claim',async()=>{
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),id='c'.repeat(32);
 let subscriptions=[{id,serviceId:'shahid',name:'Shahid',amountMinor:2500,currency:'SAR',interval:'monthly',startedDate:now,nextPaymentDate:now,trialEndDate:null}],available=true;const calls=[];
 const api=async(path,opts)=>{calls.push([path,opts]);if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions'){if(!available)throw Error('not available');return {subscriptions}}if(path==='/api/subscriptions/'+id&&opts?.method==='PATCH'){const subscription={...opts.data,id};subscriptions=[subscription];return {subscription}}if(path==='/api/subscriptions/'+id&&opts?.method==='DELETE'){subscriptions=[];return {deleted:true}}throw Error(path)};
 const {root,overlay}=runtime('en','/subscriptions/',{api});await settled();await settled();root.querySelector('.subs-row').click();
 assert.equal(overlay.querySelector('.subs-trial-toggle'),null);assert.equal(overlay.querySelectorAll('.subs-date-input').length,1);assert.equal(overlay.querySelector('.subs-edit-actions').children.length,2);assert.doesNotMatch(overlay.textContent,/Connect AI agent/);
 overlay.querySelector('.subs-amount-input').value='39.99';overlay.querySelector('.subs-save').click();await settled();await settled();assert.equal(subscriptions[0].amountMinor,3999);
 root.querySelector('.subs-row').click();overlay.querySelector('.subs-remove').click();assert.match(overlay.textContent,/does not cancel your subscription with the provider/);overlay.querySelector('.danger').click();await settled();await settled();assert.equal(subscriptions.length,0);
 available=false;const retry=runtime('en','/subscriptions/',{api});await settled();await settled();assert.match(retry.root.textContent,/Could not load subscriptions/);assert.doesNotMatch(retry.root.textContent,/No upcoming subscriptions/);assert.match(retry.root.querySelector('.subs-hero').textContent,/—/);
});

for(const brand of ['mada','Visa','Mastercard'])test(brand+' test card art displays RePay, matching network, masked digits and nickname saved only by owner-scoped API',async()=>{
 const calls=[],id=cardId(1),last4=brand==='mada'?'0002':brand==='Visa'?'4242':'4444';
 let cards=[{id,brand,last4,isPrimary:true,agentEnabled:false,isTest:true,nickname:null}];
 const api=cardsApi(calls,(path,opts)=>{if(path==='/api/wallet/test-cards'&&!opts?.method)return {backend:'vault',cards};if(path==='/api/wallet/test-cards/'+id+'/name'&&opts?.method==='PATCH'){cards=[{...cards[0],nickname:opts.data.nickname}];return {nickname:opts.data.nickname}}throw Error('unexpected '+path)});
 const {root,overlay,history,document}=runtime('en','/cards/',{api});await settled();await settled();root.querySelector('.card-list-row').click();
 const art=root.querySelector('.payment-card-art');assert.equal(art.querySelector('.payment-card-logo').src,'/assets/card-art/'+brand.toLowerCase()+'-mark.svg');assert.equal(art.querySelector('.payment-card-header').textContent,'');assert.equal(art.querySelector('.payment-card-test'),null);assert.equal(art.querySelector('.payment-card-network').src,'/assets/card-art/'+brand.toLowerCase()+'-network.svg');assert.equal(art.querySelector('.payment-card-number').textContent,'•••• '+last4);assert.equal(art.querySelector('.card-art-accent'),null);assert.equal(root.querySelector('.test-tag').textContent,'Test');
 root.querySelector('.card-name-setting').click();
 const field=overlay.querySelector('input');field.value='Sensitive 1234 5678 9012 3456';overlay.querySelector('.primary').click();await settled();assert.ok(!calls.some(c=>c[0].includes('/name')));assert.match(toastText(document),/short name/);
 field.value='My daily card 12';overlay.querySelector('.primary').click();await settled();assert.equal(cards[0].nickname,'My daily card 12');assert.equal(root.querySelector('.card-detail-hero').querySelector('h2').textContent,'My daily card 12');
 root.querySelector('.card-name-setting').click();overlay.querySelector('input').value='';overlay.querySelector('.primary').click();await settled();assert.equal(cards[0].nickname,null);
});
test('hidden subscription start/trial metadata is preserved on edit and trial end follows explicitly changed next payment',async()=>{
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),id='d'.repeat(32);
 const nextDate=new Date(now+'T00:00Z');nextDate.setUTCDate(nextDate.getUTCDate()+2);const future=nextDate.toISOString().slice(0,10);
 let record={id,serviceId:'shahid',name:'Shahid',amountMinor:2500,currency:'SAR',interval:'monthly',startedDate:now,nextPaymentDate:now,trialEndDate:now};
 const api=async(path,opts)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions:[record]};if(path==='/api/subscriptions/'+id&&opts?.method==='PATCH'){record={...opts.data,id};return {subscription:record}}throw Error(path)};
 const {root,overlay}=runtime('en','/subscriptions/',{api});await settled();await settled();root.querySelector('.subs-row').click();
 assert.equal(overlay.querySelectorAll('.subs-date-input').length,1);assert.equal(overlay.querySelector('.subs-trial-toggle'),null);overlay.querySelector('.subs-amount-input').value='39';overlay.querySelector('.subs-save').click();await settled();await settled();assert.equal(record.startedDate,now);assert.equal(record.trialEndDate,now);
 root.querySelector('.subs-row').click();overlay.querySelector('.subs-date-input').value=future;overlay.querySelector('.subs-save').click();await settled();await settled();assert.equal(record.startedDate,now);assert.equal(record.nextPaymentDate,future);assert.equal(record.trialEndDate,future);
});

for(const lang of ['ar','en'])test(lang+' compact subscription editor has one frame, editable typeahead name, valid-only save, and preserved custom entry',async()=>{
 const requests=[];
 const api=async(path,opts)=>{requests.push([path,opts]);if(path==='/api/session')return {csrfToken:'fixture'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions:[]};throw Error(path)};
 const {root,overlay}=runtime(lang,'/subscriptions/',{api});await settled();await settled();
 root.querySelectorAll('.nav .icon-btn')[1].click();
 const frame=overlay.querySelector('.subs-compact-fields'),name=frame.querySelector('.subs-name-input'),amount=overlay.querySelector('.subs-amount-input'),currency=overlay.querySelector('.subs-currency-select'),date=frame.querySelector('.subs-date-input'),save=overlay.querySelector('.subs-save');
 assert.equal(frame.querySelectorAll('.subs-form-row').length,3);assert.equal(frame.querySelector('.subs-amount-entry'),null);assert.ok(frame.parentElement.children.indexOf(overlay.querySelector('.subs-amount-entry'))<frame.parentElement.children.indexOf(frame));assert.equal(frame.querySelectorAll('input').length,2);assert.equal(frame.querySelectorAll('select').length,1);assert.equal(date.type,'date');assert.equal(date.dir,'ltr');assert.equal(save.disabled,true);assert.equal(overlay.querySelector('.subs-sar-symbol').src,'/assets/sar-ink.svg');assert.equal(frame.querySelector('.subs-name-control').children[0].className,'subs-name-brand');assert.equal(frame.querySelector('.subs-name-control').children[1].className,'subs-fitted-input');assert.equal(overlay.querySelector('.subs-amount-entry').children[0].className,'subs-currency-control');assert.equal(overlay.querySelector('.subs-amount-entry').children[1].className,'subs-fitted-input');
 assert.equal(overlay.querySelectorAll('.subs-service-row').length,0);assert.equal(overlay.querySelector('.subs-sheet-close').textContent,'×');
 amount.value='5.001';amount.handlers.input.forEach(fn=>fn());name.value=lang==='ar'?'كهرباء':'Electricity';name.handlers.input.forEach(fn=>fn());assert.equal(frame.querySelector('.subs-name-control .subs-field-mirror').textContent,name.value);assert.equal(overlay.querySelector('.subs-amount-entry .subs-field-mirror').textContent,amount.value);assert.equal(save.disabled,true);
 currency.value='KWD';currency.handlers.change.forEach(fn=>fn());assert.equal(overlay.querySelector('.subs-currency-symbol').textContent,'د.ك');assert.equal(save.disabled,false);
 date.value='';date.handlers.change.forEach(fn=>fn());assert.equal(save.disabled,true);
 assert.equal(overlay.querySelector('.subs-name-icon .subs-generic-mark').textContent,'⚡');
 assert.equal(requests.filter(c=>c[0]==='/api/subscriptions'&&c[1]?.method==='POST').length,0);
});

test('exact Figma pastel card assets and geometry match approved source',async()=>{
 const assets=[
  ['mada-mark','145ffd700ea97fc0161fcf934b6327c8ff76c4301febdd79c293cd5c904f0fbf','44','42.32','#E9F4EE'],
  ['mastercard-mark','a5c10bd246ea8706bcb69b1bb7b772e9ee1d25087592d6957ef24a00cc713f78','44','42.32','#F8EEE9'],
  ['visa-mark','15836163e27e07f35b9b446ed57c3f29ca98127906f119c5a1cb7494b1eacdbb','44','42.32','#E6F2FF'],
  ['mada-network','e52bbfc97a8d29efe9a20dcc879a44a233a3ed956fddaf5bda2d59e0e159f9e8','81.9891','27.34','#259BD6'],
  ['visa-network','8bfbe1091e9bf6778243595b39ce458b73600fa4ddbf3a369766680df0575278','82','44.57','#1434CB'],
  ['mastercard-network','d72d59f904f337a5be71db30b441ca836d7ff4d3e2c4c70fbd4480c149d40fc0','64','44.65','#EB001B']
 ];
 for(const [name,sha,width,height,color] of assets){const bytes=await readFile('public/assets/card-art/'+name+'.svg');assert.equal(createHash('sha256').update(bytes).digest('hex'),sha);const svg=bytes.toString();const root=svg.match(/<svg[^>]+>/)[0];assert.ok(root.includes('width="'+width+'"'));assert.ok(root.includes('height="'+height+'"'));assert.ok(svg.includes(color))}
 const css=await readFile('public/css/wallet-v2.css','utf8');
 assert.match(css,/\.payment-card-art\{width:min\(354px,100%\);aspect-ratio:354\/222;border:0;border-radius:24px;[^}]*padding:24px/);
 for(const [network,color] of [['mada','#e9f4ee'],['visa','#e6f2ff'],['mastercard','#f8eee9']])assert.ok(css.includes('.payment-card-art[data-brand='+network+']{background:'+color+'}'));
 assert.match(css,/\.payment-card-footer\{height:46px\}/);assert.match(css,/\.payment-card-number\{color:#1d1d1f;font-size:21px;font-weight:500;letter-spacing:1.1px/);
 assert.match(css,/\.payment-card-logo,\.payment-card-network\{display:block;flex:none;background:transparent\}/);
 assert.match(css,/\.card-brand-icon\{[^}]*background:transparent/);
 assert.match(css,/\.add-card-note\{[^}]*text-align:start!important/);
});

test('shared request logo refcounts overlapping page fetches, survives navigation, and clears on final error',async()=>{
 let completeCards,failSubscriptions;
 const api=async path=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/wallet/test-cards')return new Promise(resolve=>{completeCards=resolve});if(path==='/api/subscriptions')return new Promise((_,reject)=>{failSubscriptions=reject});throw Error(path)};
 const {root,document,location}=runtime('en','/cards/',{api});await settled();await settled();
 const indicators=()=>document.body.querySelectorAll('.wallet-action-loading');
 assert.equal(indicators().length,1);assert.ok(indicators()[0].querySelector('.loading-logo'));assert.equal(root.getAttribute('aria-busy'),'true');
 assert.equal(document.querySelector('.auth-loading-overlay'),null);
 root.querySelector('.nav .back').click();assert.equal(location.pathname,'/');
 root.querySelectorAll('.settings-row').find(x=>x.textContent==='Subscriptions').click();assert.equal(location.pathname,'/subscriptions/');
 assert.equal(indicators().length,1,'one logo despite overlapping requests');
 completeCards({backend:'vault',cards:[]});await settled();assert.equal(indicators().length,1);assert.equal(root.getAttribute('aria-busy'),'true');
 failSubscriptions(Error('network failure'));await settled();await settled();
 assert.equal(indicators().length,0);assert.equal(root.getAttribute('aria-busy'),'false');assert.match(root.textContent,/Could not load subscriptions/);
});
test('authentication keeps its single existing loader and quiet typeahead never triggers wallet loader',async()=>{
 let rejectOtp;
 const api=async path=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')throw Object.assign(Error("Not signed in"),{status:401});if(path==='/api/auth/otp/request')return new Promise((_,reject)=>{rejectOtp=reject});throw Error(path)};
 const {root,document}=runtime('en','/login/',{api});await settled();await settled();
 const input=root.querySelector('input');input.value='0512345678';input.handlers.input?.forEach(fn=>fn());root.querySelector('.primary').click();await settled();
 assert.ok(document.querySelector('.auth-loading-overlay'));assert.equal(document.querySelector('.wallet-action-loading'),null);assert.equal(root.getAttribute('aria-busy'),'true');
 rejectOtp(Error('network'));await settled();await settled();assert.equal(document.querySelector('.auth-loading-overlay'),null);assert.equal(root.getAttribute('aria-busy'),'false');
 let rejectSearch;
 const other=runtime('en','/subscriptions/',{api:async path=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions:[]};if(path==='/api/subscriptions/search')return new Promise((_,reject)=>{rejectSearch=reject});throw Error(path)}});
 await settled();await settled();other.root.querySelectorAll('.nav .icon-btn')[1].click();
 const name=other.overlay.querySelector('.subs-name-input');name.value='Fixture Unlisted Service';name.handlers.input.forEach(fn=>fn());other.timers.at(-1)();await settled();
 assert.equal(other.document.querySelector('.wallet-action-loading'),null);assert.equal(other.root.getAttribute('aria-busy'),'false');
 rejectSearch(Error('offline'));await settled();assert.match(other.overlay.querySelector('.subs-search-status').textContent,/External search unavailable/);
});
test('card mutation disables affected preference switches and clears shared logo when server rejects',async()=>{
 const id=cardId(1);let rejectPreference,mutations=0;
 const api=async(path,opts)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/wallet/test-cards')return {backend:'vault',cards:[{id,brand:'Visa',last4:'4242',isPrimary:true,agentEnabled:false,isTest:true}]};if(path==='/api/wallet/test-cards/agent'){mutations++;return new Promise((_,reject)=>{rejectPreference=reject})}throw Error(path)};
 const {root,document}=runtime('en','/cards/',{api});await settled();await settled();root.querySelector('.card-list-row').click();
 root.querySelectorAll('[role="switch"]')[1].click();await settled();
 assert.equal(root.querySelectorAll('[role="switch"]')[1].disabled,true);assert.ok(document.querySelector('.wallet-action-loading'));
 root.querySelectorAll('[role="switch"]')[1].click();assert.equal(mutations,1);
 rejectPreference(Error('server unavailable'));await settled();await settled();
 assert.equal(document.querySelector('.wallet-action-loading'),null);assert.equal(root.querySelectorAll('[role="switch"]')[1].disabled,false);assert.equal(root.querySelectorAll('[role="switch"]')[1].getAttribute('aria-checked'),'false');
});
test('profile name update cannot double submit and loader clears even on rejected server request',async()=>{
 let rejectUpdate,patches=0;
 const api=async(path,opts)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile'&&opts?.method==='PATCH'){patches++;return new Promise((_,reject)=>{rejectUpdate=reject})}if(path==='/api/profile')return {fullName:'Fixture User'};throw Error(path)};
 const {root,overlay,document}=runtime('en','/',{api});await settled();await settled();
 root.querySelector('.settings-row').click();overlay.querySelector('input').value='New Fixture';const save=overlay.querySelector('.primary');save.click();await settled();assert.equal(save.disabled,true);save.click();assert.equal(patches,1);assert.ok(document.querySelector('.wallet-action-loading'));
 rejectUpdate(Error('server unavailable'));await settled();await settled();assert.equal(save.disabled,false);assert.equal(document.querySelector('.wallet-action-loading'),null);assert.match(root.querySelector('.settings-row').textContent,/Fixture User/);
});
test('subscription edit disables fields and delete while a real update is pending, then recovers on failure',async()=>{
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()),id='f'.repeat(32);let rejectEdit;
 const api=async(path,opts)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions:[{id,serviceId:'shahid',name:'Shahid',amountMinor:1000,currency:'SAR',interval:'monthly',startedDate:now,nextPaymentDate:now,trialEndDate:null}]};if(path==='/api/subscriptions/'+id&&opts?.method==='PATCH')return new Promise((_,reject)=>{rejectEdit=reject});throw Error(path)};
 const {root,overlay,document}=runtime('en','/subscriptions/',{api});await settled();await settled();root.querySelector('.subs-row').click();
 const save=overlay.querySelector('.subs-save'),remove=overlay.querySelector('.subs-remove');save.click();await settled();
 assert.equal(save.disabled,true);assert.equal(remove.disabled,true);assert.ok(overlay.querySelectorAll('input,select').every(f=>f.disabled));assert.ok(document.querySelector('.wallet-action-loading'));
 rejectEdit(Error('server unavailable'));await settled();await settled();
 assert.equal(save.disabled,false);assert.equal(remove.disabled,false);assert.ok(overlay.querySelectorAll('input,select').every(f=>!f.disabled));assert.equal(document.querySelector('.wallet-action-loading'),null);
});
test('all wallet CSS edge declarations exclude saturated blue rings while keyboard focus and brand fills remain',async()=>{
 for(const file of ['public/css/wallet-v2.css','public/css/wallet-figma.css','public/css/styles.css','public/css/toast.css','public/css/touch.css','public/js/control-consent.css']){
  const css=await readFile(file,'utf8');
  for(const m of css.matchAll(/(?:outline(?:-[\w-]+)?|border(?:-[\w-]+)?|box-shadow)\s*:[^;{}]+/gi)){
   const declaration=m[0];
   assert.doesNotMatch(declaration,/var\(--(?:brand|blue)\)|\bblue\b/i,file+' blue edge '+declaration);
   for(const c of declaration.matchAll(/#([0-9a-f]{3,8})(?![0-9a-f])/gi)){
    let hex=c[1];if(hex.length===3||hex.length===4)hex=[...hex.slice(0,3)].map(x=>x+x).join('');if(hex.length<6)continue;
    const [r,g,b]=[0,2,4].map(i=>parseInt(hex.slice(i,i+2),16));
    assert.ok(!(b>g+5&&b>r+10&&g>=r&&(b-r>25||b>=220)),file+' blue edge '+declaration);
   }
  }
 }
 const css=await readFile('public/css/wallet-v2.css','utf8');
 assert.match(css,/input:focus-visible[^{}]*\{background-color:#e6e6e9/);assert.match(css,/button:focus-visible[^{}]*\{outline:2px solid #606060/);assert.match(css,/\.pill\.primary\{background:var\(--blue\)/);
 assert.match(css,/\.wallet-action-loading\{[^}]*pointer-events:none/);assert.match(css,/prefers-reduced-motion:reduce[^{}]*\{\.loading-logo\{animation:none/);
});

test('subscription controls use native options without visible arrows and physically aligned brand/date',async()=>{
 const css=await readFile('public/css/wallet-v2.css','utf8');
 assert.match(css,/\.subs-name-control\{direction:ltr;display:flex/);
 assert.match(css,/\.subs-currency-select\{[^}]*height:44px;opacity:0;[^}]*appearance:none/);
 assert.match(css,/\.subs-interval-select\{appearance:none;-webkit-appearance:none;[^}]*height:44px/);
 assert.match(css,/\[dir=rtl\] \.subs-date-input\{text-align:left\}/);
 assert.match(css,/\.subs-date-input::-webkit-calendar-picker-indicator\{opacity:0/);
});
test('form focus uses neutral fill with no outline; OTP native caret and button focus are retained',async()=>{
 const native=await readFile('public/css/wallet-v2.css','utf8'),fig=await readFile('public/css/wallet-figma.css','utf8'),legacy=await readFile('public/css/styles.css','utf8');
 for(const css of [native,legacy])assert.match(css,/input:focus,select:focus,textarea:focus\{outline:none;box-shadow:none\}/);
 assert.match(fig,/\.fig-page \.fig-otp,\.fig-page \.fig-input\{caret-color:#1d1d1f;outline:none\}/);
 assert.match(fig,/\.fig-page \.fig-otp:focus-visible,\.fig-page \.fig-input:focus-visible\{outline:none;background-color:#e6e6e9\}/);
 assert.match(fig,/\.fig-page \[role=button\]:focus-visible\{outline:2px solid #606060/);
 assert.match(native,/\.subs-currency-control:focus-within\{background:#e6e6e9\}/);
 assert.doesNotMatch(native,/\.auth-field:focus-within\{border-color:#/);
});

test('all supported currency totals use correct physical left symbol rather than ISO text, while staying separate',async()=>{
 const currencyMarks={SAR:'',USD:'$',EUR:'€',GBP:'£',AED:'د.إ',KWD:'د.ك',BHD:'د.ب',OMR:'ر.ع.',QAR:'ر.ق',JPY:'¥',CAD:'C$',AUD:'A$',CHF:'Fr',INR:'₹',CNY:'CN¥',EGP:'ج.م',JOD:'د.أ'};
 const now=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Riyadh',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
 const subscriptions=Object.keys(currencyMarks).map((currency,i)=>({id:(i+1).toString(16).padStart(32,'0'),name:'Fixture '+i,amountMinor:100,currency,interval:'monthly',startedDate:now,nextPaymentDate:now,trialEndDate:null}));
 const api=async path=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Fixture'};if(path==='/api/subscriptions')return {subscriptions};throw Error(path)};
 for(const lang of ['en','ar']){
  const {root}=runtime(lang,'/subscriptions/',{api});await settled();await settled();
  const totals=root.querySelector('.subs-hero').querySelectorAll('.subs-currency-amount');assert.equal(totals.length,17);
  for(const node of totals){const currency=node.getAttribute('aria-label').split(' ').at(-1);assert.equal(node.dir,'ltr');if(currency==='SAR')assert.equal(node.children[0].src,'/assets/sar-ink.svg');else assert.equal(node.children[0].textContent,currencyMarks[currency]);assert.match(node.children[1].textContent,/^\d/)}
 }
 const css=await readFile('public/css/wallet-v2.css','utf8');
 assert.match(css,/\.subs-name-control\{[^}]*gap:5px;flex:0 1 auto/);
 assert.match(css,/\.subs-amount-entry\{[^}]*gap:3px;[^}]*justify-content:center;align-self:center/);
 assert.match(css,/\.subs-currency-control\{[^}]*min-width:44px;height:44px/);
 assert.match(css,/\.subs-fitted-input>input\{[^}]*width:0;min-width:100%/);
 assert.doesNotMatch(css,/\[dir=rtl\] \.subs-name-input\[dir=auto\]\{text-align:right\}/);
});

const vaultCardId='b'.repeat(32),vaultApprovalId='c'.repeat(32),vaultPan='4000000000000002';
function vaultApi(calls,handler){
  return async(path,options)=>{
    calls.push([path,options?.method||'GET',options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/vault/status')return {enabled:true,storesCvv:false,mcp:false};
    try{return await handler(path,options)}
    catch(e){
      if(String(e?.message||'').startsWith('unexpected ')&&(String(path).endsWith('/assertion-options')||String(path).startsWith('/api/wallet/passkeys/'))){const missing=Error('missing');missing.status=404;throw missing}
      throw e;
    }
  };
}

for(const lang of ['ar','en'])test(lang+' vault add-card collects name number expiry and a local CVV, never sends CVV, and clears the PAN',async()=>{
  const calls=[];let saved=false;
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards'&&options?.method==='POST'){saved=true;return {id:vaultCardId,brand:'Visa',last4:'0002',expiryMonth:12,expiryYear:2030}}
    if(path==='/api/wallet/vault/cards')return {cards:saved?[{id:vaultCardId,brand:'Visa',last4:'0002',expiryMonth:12,expiryYear:2030}]:[]};
    throw Error('unexpected '+path);
  });
  const {root,location,storage,document}=runtime(lang,'/cards/add/',{api});
  await settled();await settled();
  const inputs=root.querySelectorAll('input');
  assert.equal(inputs.length,4,'name, number, expiry and CVV');
  assert.equal(root.querySelectorAll('.fixture-choice').length,0);
  assert.equal(inputs[2].inputMode,'numeric');
  assert.equal(inputs[2].maxLength,7);
  assert.equal(inputs[2].dataset.expiry,'1');
  assert.equal(inputs[3].type,'password');
  assert.equal(inputs[3].inputMode,'numeric');
  assert.equal(inputs[3].maxLength,4);
  assert.equal(inputs[3].dataset.cvv,'1');
  assert.equal(inputs[3].autocomplete,'off');
  inputs[3].value='12a345';inputs[3].dispatchEvent({type:'input',inputType:'insertText'});
  assert.equal(inputs[3].value,'1234');
  const lock=root.querySelector('.add-card-lock-note');
  assert.ok(lock.querySelector('svg'));
  assert.equal(lock.textContent,lang==='ar'?'بيانات بطاقتك محمية ومشفرة، لا يمكن الاطلاع عليها من أي طرف':'Your card details are protected and encrypted and cannot be viewed by anyone.');
  inputs[0].value='Test User';
  inputs[1].value=vaultPan;
  inputs[2].value='12/30';
  inputs[3].value='123';
  root.querySelector('.add-card-save').click();
  await settled();await settled();await settled();
  const post=calls.find(c=>c[0]==='/api/wallet/vault/cards'&&c[1]==='POST');
  assert.deepEqual(JSON.parse(JSON.stringify(post[2])),{cardholderName:'Test User',number:vaultPan,expiry:'12/30'});
  assert.equal('cvv' in post[2],false);
  assert.equal('cvc' in post[2],false);
  assert.equal(JSON.stringify(post[2]).includes('123'),false);
  assert.equal(location.pathname,'/cards/');
  assert.equal(root.querySelectorAll('.card-list-row').length,1);
  assert.ok(root.textContent.includes('•••• 0002'));
  assert.doesNotMatch(root.textContent,new RegExp(vaultPan));
  assert.equal([...storage.values()].some(v=>String(v).includes(vaultPan)||String(v).includes('123')),false);
  assert.equal([...storage.keys()].some(k=>/card|pan|cvv/i.test(k)),false);
});

test('vault add-card expiry formats MM/YY, accepts paste, and rejects months outside 01-12',async()=>{
  const api=vaultApi([],(path)=>{
    if(path==='/api/wallet/vault/cards')return {cards:[]};
    throw Error('unexpected '+path);
  });
  const {root}=runtime('en','/cards/add/',{api});
  await settled();await settled();
  const expiry=root.querySelectorAll('input')[2];
  const typeDigits=value=>{expiry.value=value;expiry.dispatchEvent({type:'input',inputType:'insertText'})};
  typeDigits('0');assert.equal(expiry.value,'0');
  typeDigits('08');assert.equal(expiry.value,'08/');
  typeDigits('08/2');assert.equal(expiry.value,'08/2');
  typeDigits('08/29');assert.equal(expiry.value,'08/29');
  expiry.value='08/';expiry.dispatchEvent({type:'input',inputType:'deleteContentBackward'});
  assert.equal(expiry.value,'08');
  typeDigits('13');assert.equal(expiry.value,'1');
  typeDigits('00');assert.equal(expiry.value,'0');
  expiry.value='0829';expiry.dispatchEvent({type:'input',inputType:'insertFromPaste'});
  assert.equal(expiry.value,'08/29');
  expiry.value='08/29';expiry.dispatchEvent({type:'input',inputType:'insertFromPaste'});
  assert.equal(expiry.value,'08/29');
});

test('add-card projection keeps CVV and the lock note after a duplicate-card error',async()=>{
  const figma=await readFile('public/js/pages/wallet-figma.js','utf8');
  const css=await readFile('public/css/wallet-figma.css','utf8');
  const frames=await readFile('public/js/pages/wallet-figma-frames.js','utf8');
  assert.doesNotMatch(figma,/q\(f,"CVV"\)\?\.remove\(\)/);
  assert.match(figma,/\["Cardholder name","Card number","Expiry date","CVV"\]/);
  for(const key of ['arm-2','enm-2','ard-2','end-2'])assert.match(frames,new RegExp('"'+key+'":"[\\s\\S]*?data-name=\\\\"CVV\\\\"'));
  assert.match(css,/\[data-screen="2"\] \[data-name="Expiry and security code"\]\{overflow:visible!important;height:auto!important/);
  assert.match(css,/\[data-name="CVV"\]\{overflow:visible!important;height:auto!important/);
  const calls=[];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards'&&options?.method==='POST'){const e=Error('duplicate');e.status=409;e.code='card_already_registered';throw e}
    throw Error('unexpected '+path);
  });
  const {root,document}=runtime('en','/cards/add/',{api});
  await settled();await settled();
  const note=root.querySelector('.add-card-lock-note');
  const before=note.textContent;
  const inputs=root.querySelectorAll('input');
  inputs[0].value='Test User';inputs[1].value=vaultPan;inputs[2].value='12/30';inputs[3].value='123';
  root.querySelector('.add-card-save').click();
  await settled();await settled();
  assert.equal(toastText(document),'This card is already registered');
  assert.equal(root.querySelector('.add-card-lock-note').textContent,before);
});

test('vault cards list uses the original row design and opens original card details',async()=>{
  const calls=[];
  const second='d'.repeat(32);
  let agentOn=false;
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards')return {cards:[{id:vaultCardId,brand:'mada',last4:'0002',expiryMonth:12,expiryYear:2030,agentEnabled:agentOn},{id:second,brand:'Visa',last4:'4242',expiryMonth:11,expiryYear:2031}]};
    if(path==='/api/wallet/vault/cards/'+vaultCardId&&options?.method==='PATCH'){agentOn=options.data.agentEnabled===true;return {id:vaultCardId,agentEnabled:agentOn}};
    throw Error('unexpected '+path);
  });
  const {root}=runtime('en','/cards/',{api});
  await settled();await settled();
  assert.ok(calls.some(c=>c[0]==='/api/wallet/vault/cards'));
  assert.equal(calls.some(c=>c[0]==='/api/wallet/test-cards'),false);
  const rows=root.querySelectorAll('.card-list-row');
  assert.equal(rows.length,2);
  assert.ok(rows[0].textContent.includes('•••• 0002'));
  assert.ok(rows[0].querySelector('.network-logo'));
  assert.equal(rows[0].querySelector('.primary-tag').textContent,'Primary');
  assert.equal(rows[0].querySelector('.test-tag'),null);
  assert.equal(rows[1].querySelector('.primary-tag'),null);
  assert.equal(root.querySelector('.card-record'),null);
  assert.equal(root.querySelector('.card-remove'),null);
  rows[0].click();await settled();
  assert.ok(root.querySelector('.payment-card-art'));
  assert.ok(root.querySelector('.card-name-setting'));
  assert.equal(root.querySelectorAll('.card-switch').length,2);
  assert.ok(root.querySelector('.card-remove'));
  assert.equal(root.querySelector('.test-tag'),null);
  root.querySelectorAll('.card-switch')[1].click();await settled();await settled();await settled();
  assert.equal(calls.some(c=>c[0]==='/api/wallet/vault/cards/'+vaultCardId&&c[1]==='PATCH'&&c[2].agentEnabled===true),true);
  assert.equal(calls.some(c=>String(c[0]).includes('/test-cards')),false);
});

for(const lang of ['ar','en'])test(lang+' unknown vault brand shows the add-card icon instead of a network logo',async()=>{
  const api=vaultApi([],path=>{
    if(path==='/api/wallet/vault/cards')return {cards:[{id:vaultCardId,brand:'Amex',last4:'0005',expiryMonth:12,expiryYear:2030}]};
    throw Error('unexpected '+path);
  });
  const {root}=runtime(lang,'/cards/',{api});
  await settled();await settled();
  const row=root.querySelector('.card-list-row');
  assert.equal(row.querySelector('.card-brand-fallback').src,'/assets/wallet-figma/fc1017414bca29e4.svg');
  assert.equal(row.querySelector('.network-logo').src.includes('/assets/networks/'),false);
  row.click();await settled();
  assert.equal(root.querySelector('.payment-card-network.card-brand-fallback').src,'/assets/wallet-figma/fc1017414bca29e4.svg');
  assert.equal(root.querySelector('.card-brand-fallback').textContent,'');
});

test('vault card delete uses the existing confirm dialog, DELETE, and updates the list',async()=>{
  const calls=[];let cards=[{id:vaultCardId,brand:'Visa',last4:'0002',expiryMonth:12,expiryYear:2030}];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards')return {cards};
    if(path==='/api/wallet/vault/cards/'+vaultCardId&&options?.method==='DELETE'){cards=[];return {}}
    throw Error('unexpected '+path);
  });
  const {root,overlay,location,document}=runtime('en','/cards/',{api});
  await settled();await settled();
  root.querySelector('.card-list-row').click();await settled();
  root.querySelector('.card-remove').click();await settled();
  assert.match(overlay.textContent,/Delete card\?/);
  overlay.querySelector('.pill.danger').click();
  await settled();await settled();await settled();
  const del=calls.find(c=>c[0]==='/api/wallet/vault/cards/'+vaultCardId&&c[1]==='DELETE');
  assert.ok(del);
  assert.equal(del[2],undefined);
  assert.equal(location.pathname,'/cards/');
  assert.equal(root.querySelectorAll('.card-list-row').length,0);
  assert.equal(root.querySelector('.empty').textContent,'No cards yet');
  assert.equal(toastText(document),'Card removed');
});

test('vault card delete keeps the card and toasts when the API rejects',async()=>{
  const calls=[];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards')return {cards:[{id:vaultCardId,brand:'Visa',last4:'0002',expiryMonth:12,expiryYear:2030}]};
    if(path==='/api/wallet/vault/cards/'+vaultCardId&&options?.method==='DELETE'){const e=Error('missing');e.status=404;throw e}
    throw Error('unexpected '+path);
  });
  const {root,overlay,location,document}=runtime('ar','/cards/',{api});
  await settled();await settled();
  root.querySelector('.card-list-row').click();await settled();
  root.querySelector('.card-remove').click();await settled();
  overlay.querySelector('.pill.danger').click();
  await settled();await settled();
  assert.equal(location.pathname,'/cards/');
  assert.ok(root.querySelector('.card-remove'));
  assert.ok(root.querySelector('.payment-card-art'));
  assert.equal(toastText(document),'تعذر إكمال الطلب، حاول من جديد');
  assert.equal(calls.filter(c=>c[1]==='DELETE').length,1);
});

test('vault approval loads quote and single-tap approve posts bound decision without PIN',async()=>{
  const calls=[];
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',passkeyRegistered:true,amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
  const asserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const {root}=runtime('ar','/approval/',{api,credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(root.querySelector('.vault-approval-source').dataset.merchant,'Test Shop');
  assert.equal(root.querySelector('.vault-approval-source').dataset.last4,'0002');
  assert.equal(root.querySelector('.approval-actions .primary').textContent,'موافقة');
  assert.equal(root.querySelector('.approval-actions').children[0].textContent,'رفض');
  assert.equal(root.querySelector('.approval-actions').children[1].textContent,'موافقة');
  assert.equal(root.querySelectorAll('input').length,1,'approval has the CVV field and no PIN');
  assert.equal(root.querySelector('input').dataset.cvv,'1');
  root.querySelector('input').value='123';
  root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  const decision=calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision');
  assert.equal(decision[2].cvv,'123');
  assert.equal(decision[2].webauthn.id,'cred-1');
  assert.equal(calls.filter(c=>c[1]==='POST'&&String(c[0]).endsWith('/decision')).length,1);
  assert.match(root.textContent,/تم الدفع/);
  assert.match(root.textContent,/تمت الموافقة بالبصمة/);
  assert.equal(root.querySelector('.approval-result strong').textContent,'تم الدفع');
  assert.equal(root.querySelector('input'),null);
  assert.equal(root.querySelector('.approval-actions'),null);
  assert.equal(root.querySelector('.approval-change-card'),null);
});

test('expired and reused vault approvals leave to the existing expired and failure pages',async()=>{
  const expiredApi=vaultApi([],path=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'expired',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const expired=runtime('en','/approval/',{api:expiredApi,search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(expired.location.redirects[0],'/expired/?lang=en');

  const usedApi=vaultApi([],(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',passkeyRegistered:true,amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision'){const e=Error('used');e.status=409;throw e}
    throw Error('unexpected '+path);
  });
  const usedAsserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const used=runtime('ar','/approval/',{api:usedApi,credentials:{get:async()=>usedAsserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  used.root.querySelector('input').value='123';
  used.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  used.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(used.location.redirects[0],'/failure/?lang=ar');
});

test('approval CVV is required to approve, sent only on approve, and never stored',async()=>{
  const figma=await readFile('public/js/pages/wallet-figma.js','utf8');
  const css=await readFile('public/css/wallet-figma.css','utf8');
  assert.match(figma,/q\(add,"CVV"\)/);
  assert.match(figma,/insertBefore\(cvv,actions\)/);
  assert.match(css,/\[data-screen="3"\] \[data-name="CVV"\]/);
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',passkeyRegistered:true,amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};

  const optionalCalls=[];
  const optionalApi=vaultApi(optionalCalls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const optionalAsserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const optional=runtime('en','/approval/',{api:optionalApi,credentials:{get:async()=>optionalAsserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  const optionalCvv=optional.root.querySelector('input');
  assert.equal(optionalCvv.type,'password');
  assert.equal(optionalCvv.inputMode,'numeric');
  assert.equal(optionalCvv.autocomplete,'off');
  assert.equal(optionalCvv.maxLength,3);
  optionalCvv.value='12a3';optionalCvv.dispatchEvent({type:'input',inputType:'insertText'});
  assert.equal(optionalCvv.value,'123');
  optional.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  const optionalDecision=optionalCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision');
  assert.equal(optionalDecision[2].cvv,'123');
  assert.equal(optionalCvv.value,'');
  assert.equal([...optional.storage.values()].some(v=>String(v).includes('123')),false);
  assert.equal([...optional.session.values()].some(v=>String(v).includes('123')),false);

  const blankCalls=[];
  const blankApi=vaultApi(blankCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const blank=runtime('ar','/approval/',{api:blankApi,search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(blank.root.querySelector('.approval-actions .primary').disabled,true);
  blank.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(blankCalls.some(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision'),false);

  const denyCalls=[];
  const denyApi=vaultApi(denyCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'denied',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const deny=runtime('en','/approval/',{api:denyApi,search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  deny.root.querySelector('input').value='123';
  deny.root.querySelector('.approval-actions button').click();
  await settled();await settled();
  const denyDecision=denyCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision');
  assert.equal(denyDecision[2].decision,'deny');
  assert.equal('cvv' in denyDecision[2],false);
  assert.equal('webauthn' in denyDecision[2],false);
  assert.equal(denyCalls.some(c=>String(c[0]).includes('passkeys')||String(c[0]).endsWith('/assertion-options')),false);

  const requiredCalls=[];
  const requiredApi=vaultApi(requiredCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {...quote,requiresCvv:true};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  const requiredAsserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const required=runtime('ar','/approval/',{api:requiredApi,credentials:{get:async()=>requiredAsserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(required.root.querySelector('.approval-actions .primary').disabled,true);
  required.root.querySelector('.approval-actions .primary').click();
  await settled();
  assert.equal(requiredCalls.some(c=>c[1]==='POST'),false);
  required.root.querySelector('input').value='123';
  required.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  required.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(requiredCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision')[2].cvv,'123');

  const amexCalls=[];
  const amexApi=vaultApi(amexCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {...quote,brand:'Amex',requiresCvv:true};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Amex',last4:'0005'};
    throw Error('unexpected '+path);
  });
  const amexAsserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const amex=runtime('en','/approval/',{api:amexApi,credentials:{get:async()=>amexAsserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  const amexCvv=amex.root.querySelector('input');
  assert.equal(amexCvv.maxLength,4);
  amexCvv.value='123';
  amexCvv.dispatchEvent({type:'input',inputType:'insertText'});
  assert.equal(amex.root.querySelector('.approval-actions .primary').disabled,true);
  amex.root.querySelector('.approval-actions .primary').click();
  await settled();
  assert.equal(amexCalls.some(c=>c[1]==='POST'),false);
  amexCvv.value='1234';
  amexCvv.dispatchEvent({type:'input',inputType:'insertText'});
  amex.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(amexCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision')[2].cvv,'1234');

  const invalidCalls=[];
  const invalidApi=vaultApi(invalidCalls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision'){const e=Error('invalid');e.status=400;e.code='invalid_cvv';throw e}
    throw Error('unexpected '+path);
  });
  const invalidAsserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const invalid=runtime('en','/approval/',{api:invalidApi,credentials:{get:async()=>invalidAsserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  invalid.root.querySelector('input').value='123';
  invalid.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  invalid.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(invalid.root.querySelector('.approval-cvv-message').textContent,'Incorrect CVV');
  assert.equal(invalid.root.querySelector('input').value,'');
});

test('approval layout keeps agent merchant and product rows and hides null values',async()=>{
  const figma=await readFile('public/js/pages/wallet-figma.js','utf8');
  const css=await readFile('public/css/wallet-figma.css','utf8');
  const nativeCss=await readFile('public/css/wallet-v2.css','utf8');
  assert.match(figma,/merchantLine\.remove\(\)/);
  assert.match(figma,/Agent request/);
  assert.match(figma,/approval-shield\.svg/);
  assert.match(figma,/approval-details-box/);
  assert.match(figma,/data-approval-detail|dataset\.approvalDetail/);
  assert.match(figma,/actions\.append\(denyBtn\);actions\.append\(approveBtn\)/);
  assert.match(css,/Approval actions"\]\{direction:ltr/);
  assert.match(nativeCss,/\.approval-actions\{display:flex;gap:12px;direction:ltr\}/);
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',agentName:'Grok',productName:'Coffee',amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
  const shown=runtime('ar','/approval/',{api:vaultApi([],path=>{if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;throw Error('unexpected '+path)}),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(shown.root.querySelector('.vault-approval-source').dataset.agent,'Grok');
  assert.equal(shown.root.querySelector('.vault-approval-source').dataset.merchant,'Test Shop');
  assert.equal(shown.root.querySelector('.vault-approval-source').dataset.product,'Coffee');
  const hidden=runtime('en','/approval/',{api:vaultApi([],path=>{if(path==='/api/wallet/approvals/'+vaultApprovalId)return {...quote,agentName:null,productName:null,merchantName:null};throw Error('unexpected '+path)}),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(hidden.root.querySelector('.vault-approval-source').dataset.agent,'');
  assert.equal(hidden.root.querySelector('.vault-approval-source').dataset.merchant,'');
  assert.equal(hidden.root.querySelector('.vault-approval-source').dataset.product,'');
  assert.equal(shown.root.querySelector('.approval-change-card').textContent,'');
  assert.equal(shown.root.querySelector('.approval-change-card').getAttribute('aria-label'),'تغيير البطاقة');
  assert.ok(shown.root.querySelector('.approval-change-card svg'));
});

test('approval card picker returns the chosen card and sends cardId only on approve',async()=>{
  const second='d'.repeat(32);
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',cardId:vaultCardId,agentName:'Grok',productName:'Coffee',passkeyRegistered:true,amountMinor:24900,currency:'SAR',quoteVersion:'e'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
  const cards={cards:[{id:vaultCardId,brand:'Visa',last4:'0002',expiryMonth:12,expiryYear:2030,agentEnabled:true},{id:second,brand:'mada',last4:'4242',expiryMonth:11,expiryYear:2031,agentEnabled:true}]};
  const calls=[];
  const asserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards')return cards;
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'mada',last4:'4242'};
    throw Error('unexpected '+path);
  });
  const picker=runtime('ar','/cards/',{api,credentials:{get:async()=>asserted},search:'?select=1&return='+encodeURIComponent('/approval/'+vaultApprovalId+'/')});
  await settled();await settled();await settled();
  assert.equal(picker.root.querySelector('h1').textContent,'اختر بطاقة');
  assert.equal(picker.root.querySelector('.card-add-return'),null);
  const pickerAdd=picker.root.querySelectorAll('.nav .icon-btn')[1];
  assert.equal(pickerAdd.getAttribute('aria-label'),'إضافة بطاقة');
  pickerAdd.click();
  assert.equal(picker.location.pathname,'/cards/add/');
  assert.equal(picker.location.search,'?return='+encodeURIComponent('/approval/'+vaultApprovalId+'/'));
  picker.history.back();
  await settled();await settled();
  picker.root.querySelectorAll('.card-list-row')[1].click();
  await settled();await settled();await settled();
  assert.equal(picker.location.pathname,'/approval/');
  assert.equal(picker.location.search,'?id='+vaultApprovalId+'&cardId='+second);
  assert.equal(picker.root.querySelector('.vault-approval-source').dataset.last4,'4242');
  assert.equal(picker.root.querySelector('.vault-approval-source').dataset.brand,'mada');
  picker.root.querySelector('input').value='123';
  picker.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  picker.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  const assertion=calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options');
  const decision=calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision');
  assert.equal(assertion[2].cardId,second);
  assert.equal(decision[2].cardId,second);
  assert.equal(decision[2].decision,'approve');
  assert.equal(decision[2].webauthn.id,'cred-1');

  const normal=runtime('en','/cards/',{api:vaultApi([],path=>{if(path==='/api/wallet/vault/cards')return cards;throw Error('unexpected '+path)})});
  await settled();await settled();
  normal.root.querySelector('.card-list-row').click();await settled();
  assert.ok(normal.root.querySelector('.payment-card-art'));

  const denyCalls=[];
  const deny=runtime('en','/approval/',{api:vaultApi(denyCalls,(path)=>{
    if(path==='/api/wallet/vault/cards')return cards;
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'denied',brand:'mada',last4:'4242'};
    throw Error('unexpected '+path);
  }),search:'?id='+vaultApprovalId+'&cardId='+second});
  await settled();await settled();await settled();await settled();
  deny.root.querySelector('.approval-actions button').click();
  await settled();await settled();
  assert.equal('cardId' in denyCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision')[2],false);

  const blocked=runtime('ar','/approval/',{api:vaultApi([],(path)=>{
    if(path==='/api/wallet/vault/cards')return cards;
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision'){const e=Error('no');e.status=400;e.code='card_not_allowed';throw e}
    throw Error('unexpected '+path);
  }),credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId+'&cardId='+second});
  await settled();await settled();await settled();await settled();
  blocked.root.querySelector('input').value='123';
  blocked.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  blocked.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(blocked.root.querySelector('.approval-card-message').textContent,'فعّل الشراء عبر الوكيل لهذه البطاقة ثم حاول مرة ثانية');
  assert.ok(blocked.root.querySelector('.approval-actions .primary'));

  const disabledQuote={...quote,agentEnabled:false};
  const disabled=runtime('en','/approval/',{api:vaultApi([],path=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return disabledQuote;
    throw Error('unexpected '+path);
  }),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(disabled.root.querySelector('.approval-card-message').textContent,'Enable agent purchases for this card, then try again');
  disabled.root.querySelector('input').value='123';
  disabled.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  disabled.root.querySelector('.approval-actions .primary').click();
  await settled();
  assert.equal(disabled.root.querySelector('.approval-card-message').hidden,false);

  const fallbackCalls=[];
  let attempts=0;
  const fallback=runtime('en','/approval/',{api:vaultApi(fallbackCalls,(path,options)=>{
    if(path==='/api/wallet/vault/cards')return cards;
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision'){
      attempts++;
      if(options.data.cardId){const e=Error('unknown');e.status=400;e.code='unknown_field';throw e}
      return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    }
    throw Error('unexpected '+path);
  }),credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId+'&cardId='+second});
  await settled();await settled();await settled();await settled();
  fallback.root.querySelector('input').value='123';
  fallback.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  fallback.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(attempts,2);
  assert.equal('cardId' in fallbackCalls.filter(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision').at(-1)[2],false);

  const currentCalls=[];
  const current=runtime('en','/approval/',{api:vaultApi(currentCalls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  }),credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(current.root.querySelector('.vault-approval-source').dataset.agent,'Grok');
  assert.equal(current.root.querySelector('.vault-approval-source').dataset.product,'Coffee');
  assert.equal(current.root.querySelector('.vault-approval-source').dataset.passkeyRegistered,'1');
  current.root.querySelector('input').value='123';
  current.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  current.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(currentCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')[2].cardId,vaultCardId);
  assert.equal(currentCalls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision')[2].cardId,vaultCardId);
});

test('approval WebAuthn registers when needed, sends assertion on approve, and keeps the page on cancel',async()=>{
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',agentName:'Grok',productName:'Coffee',passkeyRegistered:false,amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
  const created={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([4]).buffer,attestationObject:new Uint8Array([5]).buffer,getTransports:()=>['internal']},getClientExtensionResults:()=>({})};
  const asserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const calls=[];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/passkeys/register/options')return {challenge:'AQID',rp:{name:'RePay',id:'wallet.repay.sa'},user:{id:'AQID',name:'user',displayName:'User'},pubKeyCredParams:[{type:'public-key',alg:-7}]};
    if(path==='/api/wallet/passkeys/register/verify')return {ok:true};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa',allowCredentials:[{type:'public-key',id:'AQID'}]};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'filled',paymentReference:'pay_1',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  });
  let firstTimeNote='';
  const page=runtime('ar','/approval/',{api,credentials:{create:async()=>{firstTimeNote=page.root.querySelector('.approval-passkey-message').textContent;return created},get:async()=>asserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  page.root.querySelector('input').value='123';
  page.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  page.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(firstTimeNote,'فعّل التحقق بالوجه أو البصمة لأول مرة');
  assert.deepEqual(calls.filter(c=>c[1]==='POST').map(c=>c[0]),['/api/wallet/passkeys/register/options','/api/wallet/passkeys/register/verify','/api/wallet/approvals/'+vaultApprovalId+'/assertion-options','/api/wallet/approvals/'+vaultApprovalId+'/decision']);
  const decision=calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision')[2];
  assert.equal(decision.cvv,'123');
  assert.equal(decision.webauthn.id,'cred-1');
  assert.equal(decision.webauthn.response.signature,'CA');
  assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')[2])),{});
  assert.equal([...page.storage.values()].some(v=>String(v).includes('cred-1')),false);

  const cancelCalls=[];
  const cancelApi=vaultApi(cancelCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {...quote,passkeyRegistered:true};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    throw Error('unexpected '+path);
  });
  const cancel=runtime('en','/approval/',{api:cancelApi,credentials:{get:async()=>{const e=Error('cancel');e.name='NotAllowedError';throw e}},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  cancel.root.querySelector('input').value='123';
  cancel.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  cancel.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(cancel.root.querySelector('.approval-passkey-message').textContent,'Verification failed, try again');
  assert.equal(cancelCalls.some(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/decision'),false);
  assert.ok(cancel.root.querySelector('.approval-actions .primary'));

  const invalidCalls=[];
  const invalidApi=vaultApi(invalidCalls,(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {...quote,passkeyRegistered:true};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision'){const e=Error('bad');e.status=400;e.code='webauthn_invalid';throw e}
    throw Error('unexpected '+path);
  });
  const invalid=runtime('ar','/approval/',{api:invalidApi,credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  invalid.root.querySelector('input').value='123';
  invalid.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  invalid.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();
  assert.equal(invalid.root.querySelector('.approval-passkey-message').textContent,'لم يتم التحقق، حاول مرة ثانية');
  assert.ok(invalid.root.querySelector('.approval-actions .primary'));
});

test('needs_customer_action opens the existing OTP verify route and posts the code without storing it',async()=>{
  const calls=[];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'needs_customer_action',actionUrl:'https://wallet.repay.sa/approval/'+vaultApprovalId+'/verify/',brand:'Visa',last4:'0002'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/challenge'&&options?.method==='POST')return {id:vaultApprovalId,status:'filled'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/challenge')return {type:'otp',prompt:'Enter the bank code',fields:[]};
    throw Error('unexpected '+path);
  });
  const pending=runtime('ar','/approval/',{api,search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(pending.location.redirects[0],'https://wallet.repay.sa/approval/'+vaultApprovalId+'/verify/');

  const verify=runtime('en','/approval/'+vaultApprovalId+'/verify/',{api});
  await settled();await settled();await settled();await settled();
  assert.ok(calls.some(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/challenge'&&c[1]==='GET'));
  assert.match(verify.root.textContent,/Enter the bank code/);
  const input=verify.root.querySelector('input');
  input.value='654321';
  verify.root.querySelector('.pill.primary').click();
  await settled();await settled();
  const posted=calls.find(c=>c[0]==='/api/wallet/approvals/'+vaultApprovalId+'/challenge'&&c[1]==='POST');
  assert.deepEqual(JSON.parse(JSON.stringify(posted[2])),{code:'654321'});
  assert.equal(input.value,'');
  assert.equal([...verify.storage.values()].some(v=>String(v).includes('654321')),false);
  assert.equal([...verify.session.values()].some(v=>String(v).includes('654321')),false);
  assert.equal(String(verify.location.href).includes('654321'),false);
});

test('duplicate vault card shows the existing add-card message and missing actionUrl falls back to OTP verify',async()=>{
  const calls=[];
  const api=vaultApi(calls,(path,options)=>{
    if(path==='/api/wallet/vault/cards'&&options?.method==='POST'){const e=Error('duplicate');e.status=409;e.code='card_already_registered';throw e}
    throw Error('unexpected '+path);
  });
  const add=runtime('ar','/cards/add/',{api});
  await settled();await settled();
  const inputs=add.root.querySelectorAll('input');
  inputs[0].value='Test User';inputs[1].value=vaultPan;inputs[2].value='12/30';inputs[3].value='123';
  add.root.querySelector('.add-card-save').click();
  await settled();await settled();
  assert.equal(toastText(add.document),'البطاقة مسجلة مسبقاً');
  assert.equal(add.root.querySelector('.add-card-lock-note').textContent,'بيانات بطاقتك محمية ومشفرة، لا يمكن الاطلاع عليها من أي طرف');

  const bank='https://repay-whatsapp-gateway-xtnyng.tarout.app/api/wallet/approvals/'+vaultApprovalId+'/bank-challenge?token=once';
  const withUrl=runtime('en','/approval/',{api:vaultApi([],path=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'needs_customer_action',actionUrl:bank,brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  }),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(withUrl.location.redirects[0],bank);

  const missing=runtime('en','/approval/',{api:vaultApi([],path=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return {id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'needs_customer_action',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  }),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  assert.equal(missing.location.redirects[0],'/approval/'+vaultApprovalId+'/verify/');
});

const paymentFixtures=[
  {id:'pay_success',createdAt:'2026-12-20T11:37:00.000Z',updatedAt:'2026-12-20T11:38:00.000Z',status:'filled',failureReason:null,failureReasonLabel:null,agentName:'Grok',agentVerified:true,agentKey:'grok',merchantName:'متجر النور',merchantHost:'noor.example',productName:'سماعات',amountMinor:24900,currency:'SAR',cardBrand:'Visa',cardLast4:'4242',paymentReference:'ref_success',approvalUrl:null},
  {id:'pay_failed',createdAt:'2026-12-21T08:10:00.000Z',updatedAt:'2026-12-21T08:11:00.000Z',status:'failed',failureReason:'bank_declined',failureReasonLabel:{ar:'رفض البنك العملية',en:'The bank declined the payment'},agentName:'Claude',agentVerified:false,agentKey:'claude',merchantName:'Jarir',merchantHost:'jarir.example',productName:'Keyboard',amountMinor:65000,currency:'SAR',cardBrand:'mada',cardLast4:'0002',paymentReference:'ref_failed',approvalUrl:null},
  {id:'pay_rejected',createdAt:'2026-12-22T15:05:00.000Z',updatedAt:'2026-12-22T15:06:00.000Z',status:'denied',failureReason:'customer_denied',failureReasonLabel:{ar:'رفض العميل العملية',en:'Customer rejected the payment'},agentName:'ChatGPT',agentVerified:true,agentKey:'chatgpt',merchantName:'Extra',merchantHost:'extra.example',productName:'Monitor',amountMinor:120000,currency:'SAR',cardBrand:'Mastercard',cardLast4:'4444',paymentReference:'ref_rejected',approvalUrl:null},
  {id:'a'.repeat(32),createdAt:'2026-12-23T09:00:00.000Z',updatedAt:'2026-12-23T09:00:00.000Z',status:'pending',failureReason:null,failureReasonLabel:null,agentName:'Gemini',agentVerified:true,agentKey:'gemini',merchantName:'Noon',merchantHost:'noon.example',productName:'Charger',amountMinor:8900,currency:'SAR',cardBrand:'Visa',cardLast4:'1111',paymentReference:null,approvalUrl:'/approval/?id='+'a'.repeat(32)}
];
for(const lang of ['ar','en'])test(lang+' transactions list agent payments and open details or approval',async()=>{
  const calls=[];
  const api=async(path)=>{
    calls.push(path);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/payments?limit=20')return {payments:paymentFixtures,nextCursor:null};
    if(path==='/api/wallet/payments/pay_failed')return paymentFixtures[1];
    if(path==='/api/wallet/approvals/'+'a'.repeat(32))return {id:'a'.repeat(32),merchantId:'shop',merchantName:'Noon',amountMinor:8900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'1111',agentName:'Gemini',productName:'Charger'};
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const {root,overlay,location}=runtime(lang,'/transactions/',{api});
  await settled();await settled();await settled();
  assert.equal(root.querySelectorAll('.txn').length,4);
  assert.match(root.textContent,/Grok/);
  assert.match(root.textContent,/Claude/);
  assert.match(root.textContent,lang==='ar'?/غير موثّق/:/Unverified/);
  assert.match(root.textContent,/Jarir/);
  assert.match(root.textContent,/Keyboard/);
  assert.match(root.textContent,/249\.00|249/);
  assert.match(root.textContent,/4242/);
  assert.match(root.textContent,lang==='ar'?/ناجحة/:/Successful/);
  assert.match(root.textContent,lang==='ar'?/فاشلة/:/Failed/);
  assert.match(root.textContent,lang==='ar'?/مرفوضة/:/Denied/);
  assert.match(root.textContent,lang==='ar'?/قيد الانتظار/:/Pending/);
  assert.match(root.textContent,lang==='ar'?/رفض البنك العملية/:/The bank declined the payment/);
  assert.equal(root.querySelectorAll('.txn')[0].textContent.includes('Gemini'),true);
  const statuses=root.querySelectorAll('.txn-status').map(node=>node.textContent);
  assert.deepEqual(statuses,lang==='ar'?['قيد الانتظار','مرفوضة','فاشلة','ناجحة']:['Pending','Denied','Failed','Successful']);
  root.querySelectorAll('.txn')[2].click();
  await settled();await settled();
  assert.equal(location.pathname,'/transactions/pay_failed/');
  assert.match(overlay.textContent,lang==='ar'?/تفاصيل العملية/:/Payment details/);
  assert.match(overlay.textContent,/Claude/);
  assert.match(overlay.textContent,lang==='ar'?/رفض البنك العملية/:/The bank declined the payment/);
  overlay.querySelector('.pill').click();
  await settled();
  assert.equal(location.pathname,'/transactions/');
  root.querySelectorAll('.txn')[0].click();
  await settled();await settled();
  assert.equal(location.pathname,'/approval/');
  assert.equal(location.search,'?id='+'a'.repeat(32));
});
const handoffId='b'.repeat(32);
const handoffPayment={id:handoffId,createdAt:'2026-12-24T09:00:00.000Z',updatedAt:'2026-12-24T09:00:00.000Z',status:'needs_customer_action',failureReason:'merchant_login_required',failureReasonLabel:null,agentName:'Grok',agentVerified:true,agentKey:'grok',merchantName:'متجر النور',merchantHost:'noor.example',productName:'سماعات',amountMinor:24900,currency:'SAR',cardBrand:'Visa',cardLast4:'4242',paymentReference:null,approvalUrl:null};
for(const lang of ['ar','en'])test(lang+' handoff requires sign-in and returns after login',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};throw Object.assign(Error('no'),{status:401})};
  const page=runtime(lang,'/handoff/',{api,search:'?id='+handoffId});
  await settled();await settled();
  assert.equal(page.location.pathname,'/login/');
  assert.equal(page.session.get('repay-handoff-return'),handoffId);
});
for(const lang of ['ar','en'])test(lang+' handoff shows the store, reason, and continue result',async()=>{
  const calls=[];
  let complete={status:'needs_customer_action',reason:'merchant_details_required'};
  const api=async(path,options)=>{
    calls.push([path,options]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/handoff/'+handoffId)return {id:handoffId,status:'needs_customer_action',reason:'merchant_login_required',merchantHost:'noor.example',expiresAt:new Date(Date.now()+5*60*1000).toISOString(),viewport:{width:390,height:844}};
    if(path==='/api/wallet/handoff/'+handoffId+'/complete'&&options?.method==='POST')return complete;
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const page=runtime(lang,'/handoff/'+handoffId+'/',{api});
  await settled();await settled();await settled();
  assert.match(page.root.textContent,/noor\.example/);
  assert.match(page.root.textContent,lang==='ar'?/يلزم تسجيل الدخول إلى المتجر/:/Store sign-in is required/);
  assert.equal(page.root.querySelector('.handoff-done').textContent,lang==='ar'?'تم، كمّل':'Done, continue');
  assert.ok(page.root.querySelector('.handoff-text'));
  page.root.querySelector('.handoff-done').click();
  await settled();await settled();
  assert.match(page.root.textContent,lang==='ar'?/يلزم إدخال بيانات التوصيل في المتجر/:/Delivery details must be entered in the store/);
  complete={status:'pending',approvalUrl:'https://wallet.repay.sa/approval/'+handoffId+'/'};
  page.root.querySelector('.handoff-done').click();
  await settled();await settled();
  assert.equal(page.location.redirects.at(-1),'/approval/?id='+handoffId);
});
for(const lang of ['ar','en'])test(lang+' sandbox handoff only sends demo step, not credentials or personal fields',async()=>{
  const calls=[];let step='sign_in';
  const api=async(path,options)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/handoff/'+handoffId)return {id:handoffId,status:'needs_customer_action',reason:'merchant_login_required',merchantHost:'127.0.0.1',expiresAt:new Date(Date.now()+5*60*1000).toISOString(),demoStep:step,demoFields:['email','unexpected_secret']};
    if(path==='/api/wallet/handoff/'+handoffId+'/complete'&&options?.method==='POST'){
      calls.push(options.data);
      if(step==='sign_in'){step='verify';return {status:'needs_customer_action',reason:'merchant_verification_required',demoStep:step,demoFields:['verification']}}
      if(step==='verify'){step='delivery';return {status:'needs_customer_action',reason:'merchant_details_required',demoStep:step,demoFields:['street','city','postal_code']}}
      return {status:'pending',approvalUrl:'https://wallet.repay.sa/approval/'+handoffId+'/'};
    }
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const page=runtime(lang,'/handoff/'+handoffId+'/',{api});
  await settled();await settled();await settled();
  assert.ok(page.root.querySelector('.handoff-demo'));
  assert.equal(page.root.querySelector('.handoff-text'),null);
  assert.match(page.root.textContent,/demo@example\.test/);
  assert.equal(page.root.querySelector('.handoff-demo-create'),null);
  assert.ok(page.root.querySelector('.handoff-privacy-caption'));
  assert.equal(page.root.querySelectorAll('.handoff-demo-field').length,1);
  assert.doesNotMatch(page.root.textContent,/unexpected_secret/);
  page.root.querySelector('.handoff-demo-submit').click();await settled();await settled();
  assert.match(page.root.textContent,lang==='ar'?/لا يتطلب رمزًا حقيقيًا/:/No real code required/);
  page.root.querySelector('.handoff-demo-submit').click();await settled();await settled();
  assert.match(page.root.textContent,/1 Demo Street/);
  assert.match(page.root.textContent,/00000/);
  assert.equal(page.root.querySelectorAll('.handoff-demo-field').length,3);
  page.root.querySelector('.handoff-demo-submit').click();await settled();await settled();
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[{demoStep:'sign_in'},{demoStep:'verify'},{demoStep:'delivery'}]);
  assert.equal(page.location.redirects.at(-1),'/approval/?id='+handoffId);
});
test('merchant sign-up link points only to the checkout hostname',async()=>{
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/handoff/'+handoffId)return {id:handoffId,status:'needs_customer_action',reason:'merchant_login_required',merchantHost:'shop.example',merchantSiteUrl:'https://shop.example/',expiresAt:new Date(Date.now()+5*60*1000).toISOString()};
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const page=runtime('en','/handoff/'+handoffId+'/',{api});
  await settled();await settled();await settled();
  const link=page.root.querySelector('.handoff-merchant-link');
  assert.ok(link);assert.equal(link.href,'https://shop.example/');assert.equal(link.rel,'noopener noreferrer');
});
test('sandbox merchant asks for phone instead of email without editable secret fields',async()=>{
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/handoff/'+handoffId)return {id:handoffId,status:'needs_customer_action',reason:'merchant_login_required',merchantHost:'demo.example.test',demoStep:'sign_in',demoFields:['phone','password'],expiresAt:new Date(Date.now()+5*60*1000).toISOString()};
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const page=runtime('en','/handoff/'+handoffId+'/',{api});
  await settled();await settled();await settled();
  assert.match(page.root.textContent,/050 000 0000/);assert.doesNotMatch(page.root.textContent,/demo@example/);
  assert.equal(page.root.querySelectorAll('.handoff-demo-field').length,1);
  assert.equal(page.root.querySelector('.handoff-text'),null);
});
for(const lang of ['ar','en'])test(lang+' transactions open a store handoff and show its reason',async()=>{
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/payments?limit=20')return {payments:[handoffPayment],nextCursor:null};
    if(path==='/api/wallet/handoff/'+handoffId)return {id:handoffId,status:'needs_customer_action',reason:'merchant_login_required',merchantHost:'noor.example',expiresAt:new Date(Date.now()+5*60*1000).toISOString(),viewport:{width:390,height:844}};
    if(path==='/api/wallet/vault/status'){const error=Error('missing');error.status=404;throw error}
    if(path==='/api/wallet/test-cards')return {backend:'legacy',cards:[]};
    throw Error('unexpected '+path);
  };
  const {root,location}=runtime(lang,'/transactions/',{api});
  await settled();await settled();await settled();
  assert.match(root.textContent,lang==='ar'?/يلزم تسجيل الدخول إلى المتجر/:/Store sign-in is required/);
  root.querySelector('.txn').click();
  await settled();await settled();
  assert.equal(location.pathname,'/handoff/');
  assert.equal(location.search,'?id='+handoffId);
});
test('expired handoff stays on the store screen',async()=>{
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/handoff/'+handoffId){const error=Error('gone');error.status=404;throw error}
    throw Error('unexpected '+path);
  };
  const {root}=runtime('ar','/handoff/',{api,search:'?id='+handoffId});
  await settled();await settled();await settled();
  assert.match(root.textContent,/انتهت صلاحية جلسة المتجر/);
});
test('approval failed and denied results hide the decision controls',async()=>{
  const quote={id:vaultApprovalId,merchantId:'shop_1',merchantName:'Test Shop',agentName:'Claude',agentKey:'claude',passkeyRegistered:true,amountMinor:24900,currency:'SAR',quoteVersion:'d'.repeat(32),status:'pending',brand:'Visa',last4:'0002',expiresAt:new Date(Date.now()+4*60*1000).toISOString()};
  const asserted={id:'cred-1',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,authenticatorData:new Uint8Array([7]).buffer,signature:new Uint8Array([8]).buffer,userHandle:null},getClientExtensionResults:()=>({})};
  const failed=runtime('ar','/approval/',{api:vaultApi([],(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/assertion-options')return {challenge:'AQID',rpId:'wallet.repay.sa'};
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'failed',failureReason:'bank_declined',failureReasonLabel:{ar:'رفض البنك العملية',en:'The bank declined the payment'},brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  }),credentials:{get:async()=>asserted},search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  failed.root.querySelector('input').value='123';
  failed.root.querySelector('input').dispatchEvent({type:'input',inputType:'insertText'});
  failed.root.querySelector('.approval-actions .primary').click();
  await settled();await settled();await settled();await settled();
  assert.equal(failed.root.querySelector('.approval-result strong').textContent,'تعذر إكمال الدفع');
  assert.match(failed.root.textContent,/رفض البنك العملية/);
  assert.match(failed.root.textContent,/لم يتم خصم أي مبلغ/);
  assert.doesNotMatch(failed.root.querySelector('.approval-result strong').textContent,/بصمة/);
  assert.equal(failed.root.querySelector('input'),null);
  assert.equal(failed.root.querySelector('.approval-actions'),null);
  assert.equal(failed.root.querySelector('.approval-return .primary').textContent,'الرجوع إلى Claude');

  const denied=runtime('ar','/approval/',{api:vaultApi([],(path)=>{
    if(path==='/api/wallet/approvals/'+vaultApprovalId)return quote;
    if(path==='/api/wallet/approvals/'+vaultApprovalId+'/decision')return {id:vaultApprovalId,status:'denied',brand:'Visa',last4:'0002'};
    throw Error('unexpected '+path);
  }),search:'?id='+vaultApprovalId});
  await settled();await settled();await settled();
  denied.root.querySelector('.approval-actions button').click();
  await settled();await settled();
  assert.equal(denied.root.querySelector('.approval-result strong').textContent,'تم الرفض');
  assert.equal(denied.root.querySelector('input'),null);
  assert.equal(denied.root.querySelector('.approval-actions'),null);
});
for(const device of ['iPhone Face ID','Android fingerprint','Windows Hello','device PIN'])test('profile enables '+device+' directly through WebAuthn without a sheet or replacing existing devices',async()=>{
  const calls=[];
  let keys=[{id:'cred_iphone_1',createdAt:'2026-12-20T12:00:00.000Z',lastUsedAt:'2026-12-29T09:00:00.000Z',label:'iPhone'},{id:'cred_mac_0002',createdAt:'2026-12-21T12:00:00.000Z',lastUsedAt:null,label:null}];
  if(device==='iPhone Face ID')keys=[];
  const previousKeys=keys.map(key=>key.id);
  const created={id:'cred_new_0001',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,attestationObject:new Uint8Array([7]).buffer,getTransports:()=>['internal']},getClientExtensionResults:()=>({})};
  let completeVerification;
  const api=async(path,options)=>{
    calls.push([path,options?.method||'GET',options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/passkeys')return keys;
    if(path==='/api/wallet/passkeys/register/options'&&options?.method==='POST')return {challenge:'AQIDBA',rp:{id:'wallet.repay.sa'},user:{id:'AQID',name:'9665',displayName:'RePay'},authenticatorSelection:{userVerification:'required',residentKey:'preferred'},excludeCredentials:previousKeys.length?[{type:'public-key',id:'AQID'}]:[]};
    if(path==='/api/wallet/passkeys/register/verify'&&options?.method==='POST'){
      return new Promise(resolve=>{completeVerification=()=>{keys=[...keys,{id:created.id,createdAt:'2026-12-30T12:00:00.000Z',lastUsedAt:null,label:device}];resolve({ok:true})}});
    }
    if(path==='/api/wallet/passkeys/cred_mac_0002'&&options?.method==='DELETE'){keys=keys.filter(item=>item.id!=='cred_mac_0002');return {}}
    throw Error('unexpected '+path);
  };
  let createCount=0;
  const page=runtime('ar','/',{api,credentials:{create:async({publicKey})=>{
    createCount++;
    assert.equal(publicKey.authenticatorSelection.userVerification,'required');
    assert.equal(publicKey.authenticatorSelection.authenticatorAttachment,undefined,'do not restrict browser to a specific authenticator type');
    assert.equal(publicKey.excludeCredentials.length,previousKeys.length?1:0);
    assert.equal(page.overlay.children.length,0,'native browser prompt, not a RePay sheet');
    return created;
  }}});
  await settled();await settled();await settled();
  const row=page.root.querySelector('.passkey-setting');
  assert.equal(row.querySelector('strong').textContent,'التحقق بالجهاز');
  assert.equal(row.querySelector('[role=switch]').getAttribute('aria-checked'),String(previousKeys.length>0));
  const allRows=page.root.querySelectorAll('.settings-row');assert.equal(allRows[allRows.indexOf(row)+1].querySelector('strong').textContent,'اللغة');
  row.querySelector('[role=switch]').click();
  await settled();await settled();
  assert.equal(createCount,1);
  assert.equal(page.overlay.children.length,0);
  assert.equal(page.root.querySelector('.passkey-setting [role=switch]').getAttribute('aria-checked'),String(previousKeys.length>0),'do not enable before server confirmation');
  assert.equal(page.root.querySelector('.passkey-setting [role=switch]').disabled,true,'prevent concurrent registrations');
  completeVerification();
  await settled();await settled();await settled();
  const options=calls.find(call=>call[0]==='/api/wallet/passkeys/register/options');
  const verify=calls.find(call=>call[0]==='/api/wallet/passkeys/register/verify');
  assert.equal(options[2].replaceExisting,undefined);
  assert.equal(verify[2].replaceExisting,undefined);
  assert.equal(verify[2].credential.id,created.id);
  assert.deepEqual(keys.map(key=>key.id),[...previousKeys,created.id]);
  assert.equal(page.root.querySelector('.passkey-setting [role=switch]').getAttribute('aria-checked'),'true');
  assert.equal(page.document.querySelector('.toast').textContent,'تم تفعيل التحقق بالجهاز');
  assert.equal(page.overlay.children.length,0);
  // Device removal stays separately accessible, never part of activation.
  page.root.querySelector('.passkey-manage').click();
  assert.match(page.overlay.textContent,/أجهزة التحقق/);
  assert.equal(page.overlay.querySelectorAll('.passkey-delete').length,previousKeys.length?3:0);
  if(previousKeys.length){
    page.overlay.querySelectorAll('.passkey-delete')[1].click();
    await settled();await settled();
    assert.equal(calls.some(call=>call[0]==='/api/wallet/passkeys/cred_mac_0002'&&call[1]==='DELETE'),true);
  }
});
for(const outcome of ['cancel','unsupported','server-reject','duplicate','no-api'])test('device verification switch fails safely: '+outcome,async()=>{
  const calls=[];
  const keys=outcome==='duplicate'?[{id:'cred_existing',createdAt:'2026-12-20T12:00:00.000Z'}]:[];
  const api=async(path,options)=>{
    calls.push([path,options?.method||'GET',options?.data]);
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};
    if(path==='/api/wallet/passkeys')return keys;
    if(path==='/api/wallet/passkeys/register/options')return {challenge:'AQIDBA',user:{id:'AQID',name:'9665',displayName:'RePay'},authenticatorSelection:{userVerification:'required'}};
    if(path==='/api/wallet/passkeys/register/verify')return {ok:false};
    throw Error('unexpected '+path);
  };
  const created={id:'test-new',rawId:new Uint8Array([1,2,3]).buffer,type:'public-key',response:{clientDataJSON:new Uint8Array([6]).buffer,attestationObject:new Uint8Array([7]).buffer,getTransports:()=>[]}};
  const page=runtime('en','/',{api,credentials:outcome==='no-api'?undefined:{create:async()=>{
    if(outcome==='server-reject')return created;
    const error=Error(outcome);error.name=outcome==='duplicate'?'InvalidStateError':outcome==='unsupported'?'NotSupportedError':'NotAllowedError';throw error;
  }}});
  await settled();await settled();await settled();
  const row=page.root.querySelector('.passkey-setting');
  assert.equal(row.querySelector('strong').textContent,'Device verification');
  assert.equal(row.querySelector('[role=switch]').getAttribute('aria-checked'),String(keys.length>0));
  row.querySelector('[role=switch]').click();
  await settled();await settled();
  const expected={cancel:'Verification failed, try again',unsupported:'This browser does not support device verification. Try another browser','server-reject':'Could not enable device verification, try again',duplicate:'The selected verification method is already registered. Use another device if you want to add it','no-api':'Device verification is unavailable in this browser. Try a browser or device that supports passkeys'};
  assert.equal(page.document.querySelector('.toast').textContent,expected[outcome]);
  assert.equal(page.root.querySelector('.passkey-setting [role=switch]').getAttribute('aria-checked'),String(keys.length>0));
  assert.equal(page.overlay.children.length,0);
  assert.equal(calls.some(call=>call[0]==='/api/wallet/passkeys/register/verify'),outcome==='server-reject');
  assert.equal(calls.some(call=>call[1]==='DELETE'),false);
});
for(const lang of ['ar','en'])test(lang+' transactions empty payments stay empty',async()=>{
  const api=async(path)=>{if(path==='/api/session')return {csrfToken:'test'};if(path==='/api/profile')return {fullName:'Verified User',phone:'+966511111111'};if(path==='/api/wallet/payments?limit=20')return {payments:[],nextCursor:null};throw Error('unexpected '+path)};
  const {root}=runtime(lang,'/transactions/',{api});await settled();await settled();
  assert.equal(root.querySelectorAll('.txn').length,0);
  assert.match(root.textContent,lang==='ar'?/لا توجد عمليات حاليًا لعرضها/:/No activity to display yet/);
});


test('direct browser payment sends only a prepared URL and exact total, then opens wallet approval',async()=>{
  const id='a'.repeat(32);
  const requests=[];
  const api=async(path,opts)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/payments/prepare'){requests.push(JSON.parse(JSON.stringify(opts)));return {status:'pending',amountMinor:5400,currency:'SAR',approvalUrl:'https://wallet.repay.sa/approval/'+id+'/'}}
    throw Error('Unexpected API');
  };
  const {root,location,storage,session}=runtime('ar','/pay/',{api});
  await settled();await settled();
  const fields=root.querySelectorAll('input');assert.equal(fields.length,2);
  fields[0].value='https://reviewed-merchant.example/checkouts/fixture';
  fields[1].value='٥٤';
  root.querySelector('.primary').click();await settled();await settled();
  assert.deepEqual(requests,[{method:'POST',data:{checkoutUrl:'https://reviewed-merchant.example/checkouts/fixture',amountMinor:5400,currency:'SAR'}}]);
  assert.equal(location.assigned,'/approval/?id='+id);
  assert.equal([...storage.values(),...session.values()].some(v=>String(v).includes('checkouts/fixture')),false);
});
test('direct browser payment does not send a non-HTTPS checkout or open an unverified approval',async()=>{
  let prepareCalls=0;
  const api=async(path)=>{
    if(path==='/api/session')return {csrfToken:'test'};
    if(path==='/api/profile')return {fullName:'Verified User'};
    if(path==='/api/wallet/payments/prepare'){prepareCalls++;return {status:'pending',amountMinor:1,currency:'SAR',approvalUrl:'https://unreviewed.example/approval/'+'a'.repeat(32)}}
    throw Error('Unexpected API');
  };
  const {root,location}=runtime('en','/pay/',{api});
  await settled();await settled();
  const fields=root.querySelectorAll('input');fields[0].value='http://reviewed-merchant.example/checkout';fields[1].value='54';
  root.querySelector('.primary').click();await settled();assert.equal(prepareCalls,0);
  fields[0].value='https://reviewed-merchant.example/checkout';root.querySelector('.primary').click();await settled();
  assert.equal(prepareCalls,1);assert.equal(location.assigned,undefined);
});
