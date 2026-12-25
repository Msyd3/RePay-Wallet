"use strict";
(() => {
const root=document.getElementById("wallet"), overlay=document.getElementById("overlay");
const params=new URLSearchParams(location.search);
const internalDemo = false; // Enabled only by the separate local demo build.
const demoOtp = null; // Replaced only by the isolated demo build.
if(!internalDemo&&params.has("preview")){params.delete("preview");const query=params.toString();history.replaceState(history.state,"",location.pathname+(query?"?"+query:""));}
const reviewId=value=>/^[a-f0-9]{32}$/.test(value||"")?value:null;
const pathReview=location.pathname.match(/^\/approval\/([a-f0-9]{32})\/?$/)?.[1]||null;
const pendingTransfer=pathReview||reviewId(params.get("id"));
if(pendingTransfer && (location.pathname==="/" || location.pathname==="/index.html" || location.pathname.replace(/\/$/,"")==="/summary" || location.pathname==="/summary.html" || pathReview)){
  location.replace("/approval/?id="+pendingTransfer);return;
}
const readLocale=()=>{try{const saved=localStorage.getItem("repay-wallet-language");if(saved==="ar"||saved==="en")return saved}catch{}const device=(typeof navigator!=="undefined"&&(navigator.languages?.[0]||navigator.language))||"ar";return String(device).toLowerCase().startsWith("ar")?"ar":"en"};
let transferReview=null,transferError=false,transferLoading=false;
let lang=readLocale(), preview=internalDemo&&!pendingTransfer&&params.get("preview")==="1", profile=null, apiReady=false, loading=!preview, modal=null, lastFocus=null, cards=[{id:"visa",brand:"Visa",last4:"4242"}], savedCards=null, cardLoading=false, cardLoadError=false, demoName="", demoEmail="", avatarId="", challenge=null, maskedOtpPhone=null, maskedOtpEmail=null, emailChange=null, approvalDecision=null;
// The exact version must match the approved PDF pair and the server.
const legalVersion = null;
const legalFiles={privacy:"/legal/privacy.pdf",terms:"/legal/terms.pdf"};
let signupData=null,authOrigin="login",authBusy=false,previewChallenge=false;
let previewPrimaryId="visa", previewAgentCards=new Set(), cardBackend="legacy", cardSaving=false;
const t=(ar,en)=>lang==="ar"?ar:en;
const routes=["profile","cards","transactions","subscriptions","add-card","approval","login","register","otp"];
const page=()=>{const p=location.pathname.replace(/^\/|\/$/g,"").replace(/\.html$/,"");if(p==="cards/add")return "add-card";if(p==="cards"&&history.state?.cardDetailId)return "card-detail";if(p==="summary")return "approval";if(/^approval\/[a-f0-9]{32}$/.test(p))return "approval";if(/^transactions\/[a-f0-9]{32}$/.test(p))return "transactions";return routes.includes(p)?p:"profile"};
function el(tag, cls="", value=""){const x=document.createElement(tag);if(cls)x.className=cls;if(value)x.textContent=value;return x}
function append(parent,...children){for(const child of children)if(child)parent.append(child);return parent}
function btn(label,fn,cls=""){const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);return b}
function image(src,cls="",alt=""){const i=el("img",cls);i.src=src;i.alt=alt;return i}
const assets="/assets/wallet-v2/";
const title=(label)=>el("h1","",label), muted=(label)=>el("p","muted",label), spacer=()=>el("div","spacer");
function note(label){return el("p","notice",label)}
function toast(label){document.querySelector(".toast")?.remove();const n=el("div","toast",label);n.setAttribute("role","status");document.body.append(n);setTimeout(()=>n.remove(),3500)}
function applyLanguage(){document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr"}
function persistLanguage(){try{localStorage.setItem("repay-wallet-language",lang)}catch{}}
function go(p,replace=false){closeSheet(false);if(p==="profile"&&emailChange){emailChange=null;challenge=null;maskedOtpEmail=null}if(p==="login"||p==="register"){challenge=null;maskedOtpPhone=null;maskedOtpEmail=null;emailChange=null;signupData=null;previewChallenge=false;authOrigin=p;}const path=p==="profile"?"/":p==="add-card"?"/cards/add/":"/"+p+"/";const query=preview&&internalDemo?"?preview=1":pendingTransfer&&["login","register","otp","approval"].includes(p)?"?id="+pendingTransfer:"";history[replace?"replaceState":"pushState"]({}, "",path+query);render();window.scrollTo(0,0)}
function group(...rows){return append(el("section","group"),...rows)}
function row(label,value,action){const content=action?btn("",action,"row"):el("div","row");const val=el("div","value");if(value)append(val,el("span","",value));return append(content,el("strong","",label),val)}
function avatar(id="",small=false){return /^remoji-(0[1-9]|10)$/.test(id)?image("/assets/avatars/"+id+".png","avatar",t("الصورة الشخصية","Avatar")):el("span","avatar avatar-default")}
function nav(back="profile",plus=null,profileShortcut=false,backAction=()=>go(back)){const b=btn("",backAction,"icon-btn back");b.setAttribute("aria-label",t("رجوع","Back"));const i=image(assets+"3e656b89c8f7d76e.svg");b.append(i);const a=el("div","nav");a.append(b);if(plus){const add=btn("",plus,"icon-btn");add.setAttribute("aria-label",t("إضافة بطاقة","Add card"));add.append(image(assets+"77237a52356b1cc8.svg"));a.append(add)}if(profileShortcut){const profileBtn=btn("",()=>go("profile"),"icon-btn profile-shortcut");profileBtn.setAttribute("aria-label",t("الملف الشخصي","Profile"));profileBtn.append(avatar(preview?avatarId:profile?.avatar?.id));a.append(profileBtn)}return a}
function actions(...items){return append(el("div","actions"),...items)}
function primary(label,fn){return btn(label,fn,"pill primary")}
function secondary(label,fn){return btn(label,fn,"pill")}
function field(label,placeholder="",type="text",value="",readonly=false){const l=el("label","field",label),i=el("input","input");i.type=type;i.placeholder=placeholder;i.value=value;i.readOnly=readonly;i.autocomplete="off";l.append(i);return {l,i}}
function money(amount,ink=false){const a=el("span","amount");return append(a,image(ink?"/assets/sar-ink.svg":"/assets/sar.svg","",t("ريال","SAR")),el("span","",amount))}
function demoNote(){return note(t("معاينة تجريبية — بيانات افتراضية، لا توجد مدفوعات أو بطاقات حقيقية.","Preview — sample data only. No real cards or payments."))}
function resetPreviewCards(){cards=[{id:"visa",brand:"Visa",last4:"4242"}];previewPrimaryId="visa";previewAgentCards.clear();approvalDecision=null}
function enablePreview(){if(!internalDemo||pendingTransfer){noService();return}preview=true;loading=false;profile=null;resetPreviewCards();savedCards=null;go(page()==="card-detail"?"cards":page(),true)}
function closeSheet(restore=true){modal=null;overlay.replaceChildren();if(restore)lastFocus?.focus();lastFocus=null}
function sheet(heading,description,content,{avatarPicker=false,native=false}={}){lastFocus=document.activeElement;const shade=el("div","overlay"), panel=el("section","sheet");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label",heading);if(avatarPicker){
  shade.classList.add("avatar-overlay");panel.classList.add("avatar-sheet");
  const close=btn("",()=>closeSheet(),"icon-btn sheet-close");close.setAttribute("aria-label",t("إغلاق","Close"));close.append(el("span","close-mark","×"));
  append(panel,append(el("header","sheet-header"),el("h2","",heading),close),...content);
}else append(panel,el("div","handle"),el("h2","",heading),description?muted(description):null,...content);shade.append(panel);shade.addEventListener("click",e=>{if(e.target===shade)closeSheet()});overlay.replaceChildren(shade);modal=panel;const idx=({ "Choose your avatar":5,"اختر صورتك الشخصية":5,"Edit name":6,"تعديل الاسم":6,"Edit email":7,"تعديل البريد الإلكتروني":7,"Sign out":10,"تسجيل الخروج":10,"Delete account":11,"حذف الحساب":11,"Delete card?":12,"حذف البطاقة؟":12,"Language":13,"اللغة":13})[heading];if(!avatarPicker&&!native&&idx!=null&&window.RePayPixel){const projected=RePayPixel.projectSheet(root,overlay,panel,lang,idx);if(projected){shade.hidden=true;modal=projected;}}modal.querySelector("[role=button],button,input")?.focus()}
function confirm(heading,description,label,fn,options){sheet(heading,description,[btn(label,fn,"pill danger"),secondary(t("إلغاء","Cancel"),()=>closeSheet())],options)}
function available(){return preview||!!profile}
function noService(){toast(t("هذه الخدمة غير مرتبطة بالخادم بعد.","This service is not connected yet."))}
function showLanguage(){let selected=lang;const list=group();for(const [code,label] of [["ar","العربية"],["en","English"]]){const b=btn("",()=>{selected=code;for(const c of list.children)c.querySelector("span").textContent=c.dataset.code===selected?"✓":""},"lang-choice");b.dataset.code=code;append(b,el("strong","",label),el("span","selected-label",code===selected?"✓":""));list.append(b)}sheet(t("اللغة","Language"),"",[list,primary(t("تم","Done"),()=>{lang=selected;persistLanguage();applyLanguage();closeSheet(false);render()})])}
function chooseAvatar(){
  if(!available()){go("login");return}
  let chosen=(preview?avatarId:profile?.avatar?.id)||"remoji-01";
  const previewAvatar=append(el("div","avatar-preview"),avatar(chosen)),grid=el("div","avatar-grid");
  for(let i=1;i<=10;i++){
    const id="remoji-"+String(i).padStart(2,"0"),b=btn("",()=>{
      chosen=id;previewAvatar.replaceChildren(avatar(chosen));
      for(const c of grid.children){c.classList.toggle("selected",c.dataset.id===chosen);c.setAttribute("aria-pressed",String(c.dataset.id===chosen))}
    },"avatar-option"+(id===chosen?" selected":""));
    b.dataset.id=id;b.setAttribute("aria-label",t("الصورة","Avatar")+" "+i);b.setAttribute("aria-pressed",String(id===chosen));b.append(avatar(id));grid.append(b)
  }
  const save=primary(t("تأكيد","Confirm"),async()=>{
    if(preview){avatarId=chosen;closeSheet();render();return}
    save.disabled=true;
    try{
      profile=await RePay.api("/api/profile",{method:"PATCH",data:{avatar:{id:chosen}}});
      closeSheet();render();
    }catch{noService();save.disabled=false}
  });
  sheet(t("اختر صورتك الشخصية","Choose your avatar"),"",[previewAvatar,grid,save],{avatarPicker:true});
}
function editName(){if(!available()){go("login");return}const f=field(t("الاسم","Name"),t("اسم تجريبي","Example name"),"text",preview?demoName:profile.fullName||"");f.i.maxLength=80;sheet(t("تعديل الاسم","Edit name"),t("حدّث اسم العرض","Update your display name"),[f.l,primary(t("حفظ","Save"),async()=>{const value=f.i.value.trim();if(value.length<2){toast(t("أدخل اسمًا صالحًا","Enter a valid name"));return}if(preview){demoName=value;closeSheet();render();return}try{profile=await RePay.api("/api/profile",{method:"PATCH",data:{fullName:value}});closeSheet();render()}catch{toast(t("تعذر حفظ الاسم","Could not save name"))}}),secondary(t("إلغاء","Cancel"),()=>closeSheet())])}
function editEmail(){
  if(!available()){go("login");return}
  const current=preview?demoEmail:profile.email||"";
  const f=field(t("البريد الإلكتروني","Email"),"name@example.com","email",current);
  f.i.dir="ltr";f.i.autocomplete="email";f.i.maxLength=254;
  const send=primary(t("متابعة","Continue"),async()=>{
    const email=normalizedEmail(f.i.value);
    if(!email){toast(t("أدخل بريدًا إلكترونيًا صالحًا.","Enter a valid email address."));return}
    if(email.toLowerCase()===current.toLowerCase()){toast(t("هذا هو بريدك الحالي.","This is already your email."));return}
    if(preview){
      if(!email.endsWith("@example.com")){toast(t("استخدم بريدًا تجريبيًا ينتهي بـ example.com","Use an example.com test email"));return}
      emailChange={email};maskedOtpEmail=maskedEmail(email);authOrigin="profile";closeSheet();go("otp");return;
    }
    send.disabled=true;
    try{
      const result=await RePay.api("/api/profile/email/request",{method:"POST",data:{email}});
      if(result.status==="already_registered"){toast(t("هذا البريد مستخدم في حساب آخر.","This email is used by another account."));return}
      if(result.status!=="sent")throw Error();
      challenge=RePay.safeId(result.challengeId);emailChange={email};maskedOtpEmail=maskedEmail(email);maskedOtpPhone=null;previewChallenge=false;authOrigin="profile";
      closeSheet();go("otp");
    }catch(e){toast(e.status===429?t("انتظر قليلًا قبل طلب رمز جديد.","Wait before requesting a new code."):t("تعذر إرسال رمز التحقق. حاول مرة أخرى.","Unable to send the verification code. Try again."))}
    finally{send.disabled=false}
  });
  sheet(current?t("تعديل البريد الإلكتروني","Edit email"):t("إضافة البريد الإلكتروني","Add email"),t("بنرسل رمز تحقق لبريدك الجديد، وما ينحفظ إلا بعد التحقق","We will send a code to your new email; it is saved only after verification"),[f.l,send,secondary(t("إلغاء","Cancel"),()=>closeSheet())]);
}
function legalLink(type){
  const a=el("a","legal-link",type==="privacy"?t("سياسة الخصوصية","Privacy policy"):t("الشروط والأحكام","Terms and conditions"));
  if(legalVersion){a.href=legalFiles[type];a.target="_blank";a.rel="noopener noreferrer";}
  else{a.setAttribute("aria-disabled","true");}
  return a;
}
function legal(type){
  const heading=type==="privacy"?t("سياسة الخصوصية","Privacy policy"):t("الشروط والأحكام","Terms & conditions");
  sheet(heading,legalVersion?"":t("سيتم إتاحة النص المعتمد قبل التسجيل.","The approved document will be available before registration."),[legalVersion?legalLink(type):null,secondary(t("إغلاق","Close"),()=>closeSheet())],{native:true})
}
function settingsRow(label,value,action,icon){
  const r=row(label,value,action);r.classList.add("settings-row");
  const labelBox=append(el("div","settings-label"),el("span","settings-icon icon-"+icon),r.querySelector("strong"));
  r.prepend(labelBox);
  labelBox.firstChild.setAttribute("aria-hidden","true");
  if(action)append(r,el("span","row-chevron"));
  return r;
}
function profileScreen(){
  if(!preview&&!profile){if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}go("login",true);return}
  const fullName=preview?(demoName||t("مستخدم تجريبي","Demo user")):profile?.fullName||"—";
  const email=preview?(demoEmail||t("إضافة بريد إلكتروني","Add email")):profile?.email||t("إضافة بريد إلكتروني","Add email");
  const phone=preview?"05X XXX XXXX":(profile?.phone||"—").replace(/^\+?966\s*/, "0");
  const pic=btn("",chooseAvatar,"identity");pic.setAttribute("aria-label",t("تغيير الصورة الشخصية","Change profile avatar"));pic.append(avatar(preview?avatarId:profile?.avatar?.id),el("span","avatar-edit","⋯"));
  const heading=append(el("header","profile-header"),pic);heading.setAttribute("aria-label",t("الملف الشخصي","Profile"));
  root.append(heading);
  if(preview)root.append(demoNote());
  root.append(
    group(settingsRow(t("الاسم","Name"),fullName,editName,"person"),settingsRow(t("البريد الإلكتروني","Email"),email,editEmail,"mail"),settingsRow(t("رقم الجوال","Phone"),phone,null,"phone")),
    group(settingsRow(t("البطاقات","Cards"),"",()=>go("cards"),"card"),settingsRow(t("العمليات","Transactions"),"",()=>go("transactions"),"list"),settingsRow(t("الاشتراكات","Subscriptions"),"",()=>go("subscriptions"),"subscription")),
    group(settingsRow(t("اللغة","Language"),t("العربية","English"),showLanguage,"globe"),settingsRow(t("سياسة الخصوصية","Privacy policy"),"",()=>legal("privacy"),"lock"),settingsRow(t("الشروط والأحكام","Terms & conditions"),"",()=>legal("terms"),"document")),
    spacer());
  if(!available())return;
  root.append(actions(secondary(t("تسجيل الخروج","Sign out"),()=>sheet(t("تسجيل الخروج","Sign out"),t("هل أنت متأكد من تسجيل الخروج؟","Are you sure you want to sign out?"),[primary(t("تسجيل الخروج","Sign out"),async()=>{if(preview){preview=false;demoName="";demoEmail="";avatarId="";resetPreviewCards();go("login");return}try{await RePay.api("/api/auth/logout",{method:"POST"});profile=null;savedCards=null;cardLoadError=false;transferReview=null;transferError=false;approvalDecision=null;go("login")}catch{noService()}}),secondary(t("إلغاء","Cancel"),()=>closeSheet())])),btn(t("حذف الحساب","Delete account"),()=>{if(!preview){sheet(t("حذف الحساب","Delete account"),t("حذف الحساب من المحفظة غير متاح حاليًا.","Account deletion is not available in the wallet yet."),[secondary(t("إغلاق","Close"),()=>closeSheet())],{native:true});return}confirm(t("حذف الحساب","Delete account"),t("سيبدأ هذا إجراء حذف الحساب.","This will start the account deletion process."),t("متابعة الحذف","Continue to delete"),()=>{if(!preview){noService();return}demoName="";demoEmail="";avatarId="";cards=[];previewPrimaryId=null;previewAgentCards.clear();closeSheet();toast(t("تم محو البيانات التجريبية فقط","Preview data cleared only"));go("profile")})},"text-danger account-delete")))
}
const fixtures=[{id:"visa",brand:"Visa",last4:"4242"},{id:"mada",brand:"mada",last4:"0002"},{id:"mastercard",brand:"Mastercard",last4:"4444"}];
function cardTile(card){const logo=image("/assets/networks/"+card.brand.toLowerCase()+".svg","network-logo",card.brand);return append(el("div","card-tile"),logo,el("small","",("XXXX "+card.last4)))}
function fetchCards(){
  if(preview||!profile||cardLoading||savedCards!==null||cardLoadError)return;
  const account=profile;cardLoading=true;
  RePay.api("/api/wallet/test-cards").then(r=>{
    if(profile!==account||preview)return;
    const isVault=r.backend==="vault";
    if(!Array.isArray(r.cards)||r.cards.length>3||r.cards.some(c=>!c||!fixtures.some(f=>f.brand===c.brand&&f.last4===c.last4)||!/^[a-f0-9]{32}$/.test(c.id)))throw Error();
    if(isVault&&(r.cards.some(c=>c.isTest!==true||typeof c.isPrimary!=="boolean"||typeof c.agentEnabled!=="boolean")||r.cards.filter(c=>c.isPrimary).length!==(r.cards.length?1:0)))throw Error();
    if(new Set(r.cards.map(c=>c.id)).size!==r.cards.length||new Set(r.cards.map(c=>c.brand)).size!==r.cards.length)throw Error();
    cardBackend=isVault?"vault":"legacy";
    savedCards=r.cards.map(c=>({id:c.id,brand:c.brand,last4:c.last4,isPrimary:isVault&&c.isPrimary,agentEnabled:isVault&&c.agentEnabled}));
  }).catch(()=>{if(profile===account){cardBackend="legacy";cardLoadError=true}}).finally(()=>{cardLoading=false;if(["cards","card-detail"].includes(page()))render()})
}
function cardMutating(){return cardSaving||cardLoading}
async function updateVaultCard(c,operation,enabled){
  if(preview||cardBackend!=="vault"||!profile||cardMutating())return;
  const account=profile;cardSaving=true;render();
  try{
    await RePay.api("/api/wallet/test-cards/"+operation,{method:"POST",data:operation==="agent"?{id:c.id,enabled}:{id:c.id}});
    if(profile!==account||preview)return;
    savedCards=null;cardLoadError=false;
  }catch{if(profile===account)toast(t("تعذر تحديث البطاقة","Unable to update card"))}
  finally{cardSaving=false;if(profile===account&&["cards","card-detail"].includes(page()))render()}
}
function beginCardDetails(card){
  history.pushState({cardDetailId:card.id},"",location.href);
  render();window.scrollTo(0,0)
}
function cardName(card){return card.brand==="mada"?t("مدى","mada"):card.brand}
function cardListStatus(){
  if(!available()){root.append(note(t("سجل الدخول لعرض بطاقاتك","Sign in to see your cards")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return false}
  if(preview){root.append(demoNote());return true}
  root.append(el("div","empty",t("لا توجد بطاقات متاحة للدفع","No cards available for payment")),muted(t("إضافة بطاقات الدفع غير متاحة حاليًا.","Adding payment cards is not available yet.")));
  return false;
}
function cardListRow(c){
  const b=btn("",()=>beginCardDetails(c),"card-list-row");
  b.setAttribute("aria-label",cardName(c)+" •••• "+c.last4);
  const art=append(el("span","card-brand-icon"),image("/assets/networks/"+c.brand.toLowerCase()+".svg","network-logo",""));
  const text=append(el("div","stack card-list-copy"),el("strong","",cardName(c)),el("small","masked-card","•••• "+c.last4));
  append(b,art,text,(preview?previewPrimaryId===c.id:c.isPrimary)?el("span","primary-tag",t("أساسية","Primary")):null,el("span","row-chevron"));
  return b;
}
function cardsScreen(){
  root.append(nav("profile",preview?()=>go("add-card"):null),title(t("البطاقات","Cards")));
  if(!cardListStatus())return;
  const list=preview?cards:(savedCards||[]);
  if(list.length)root.append(group(...list.map(cardListRow)));else root.append(el("div","empty",t("لا توجد بطاقات","No cards")));
}
function removeCard(c){
  confirm(t("حذف البطاقة؟","Delete card?"),cardName(c)+" •••• "+c.last4,t("حذف البطاقة","Delete card"),async()=>{
    try{
      if(preview){cards=cards.filter(x=>x.id!==c.id);if(previewPrimaryId===c.id)previewPrimaryId=cards[0]?.id??null;previewAgentCards.delete(c.id)}
      else{
        if(cardSaving)return;const account=profile;cardSaving=true;
        try{await RePay.api("/api/wallet/test-cards/remove",{method:"POST",data:{id:c.id}});if(profile!==account||preview)return;savedCards=null;cardLoadError=false}
        finally{cardSaving=false}
      }
      closeSheet(false);go("cards",true);
    }catch{toast(t("تعذر حذف البطاقة","Unable to delete card"))}
  },{native:true})
}
function toggleRow(label,sub,checked,onChange,disabled){
  const toggle=btn("",()=>{
    onChange(!checked);
    [...root.querySelectorAll('[role="switch"]')].find(x=>x.getAttribute("aria-label")===label)?.focus()
  },"card-switch");
  toggle.setAttribute("role","switch");toggle.setAttribute("aria-label",label);toggle.setAttribute("aria-checked",String(checked));toggle.disabled=disabled;
  toggle.append(el("span","switch-knob"));
  return append(el("div","card-setting"),append(el("div","setting-copy"),el("strong","",label),sub?el("small","",sub):null),toggle)
}
function cardDetailScreen(){
  root.append(nav("cards",null,false,()=>history.back()),title(t("تفاصيل البطاقة","Card details")));
  if(!cardListStatus())return;
  const list=preview?cards:(savedCards||[]),c=list.find(x=>x.id===history.state?.cardDetailId);
  if(!c){root.append(el("div","empty",t("البطاقة غير متاحة","Card unavailable")),secondary(t("العودة للبطاقات","Back to cards"),()=>go("cards",true)));return}
  const art=append(el("div","payment-card-art"),el("span","card-art-accent"),image("/assets/networks/"+c.brand.toLowerCase()+".svg","payment-card-network",c.brand),el("span","payment-card-number","•••• "+c.last4));
  art.dataset.brand=c.brand.toLowerCase();
  const isPrimary=preview?previewPrimaryId===c.id:c.isPrimary===true;
  const summary=append(el("div","card-detail-hero"),art,el("h2","",cardName(c)),isPrimary?el("span","primary-tag",t("البطاقة الأساسية","Primary card")):null);
  const primarySetting=toggleRow(t("البطاقة الأساسية","Primary card"),t("البطاقة المفضلة عند الدفع","Preferred payment card"),isPrimary,value=>{if(preview){if(value){previewPrimaryId=c.id;render()}}else if(value)updateVaultCard(c,"primary")},isPrimary||(!preview&&(cardBackend!=="vault"||cardMutating())));
  const agentSetting=toggleRow(t("تفعيل الشراء عبر الوكيل","Enable agent purchases"),t("تفضيل تجريبي فقط، لا يصرّح بالدفع","Test preference only, not payment authorization"),preview?previewAgentCards.has(c.id):c.agentEnabled===true,value=>{if(preview){if(value)previewAgentCards.add(c.id);else previewAgentCards.delete(c.id);render()}else updateVaultCard(c,"agent",value)},!preview&&(cardBackend!=="vault"||cardMutating()));
  const remove=btn(t("حذف البطاقة","Remove card"),()=>removeCard(c),"card-remove");remove.append(el("span","row-chevron"));remove.disabled=cardMutating();
  root.append(summary,group(primarySetting,agentSetting,remove));
  if(!preview&&cardBackend!=="vault")root.append(muted(t("إعدادات البطاقة الأساسية وشراء الوكيل غير مرتبطة بالخادم بعد.","Primary card and agent purchase settings are not connected yet.")));
}
function transactionScreen(){root.append(nav(),title(t("العمليات","Transactions")));if(!preview){root.append(note(t("سجل عمليات الدفع غير متاح حاليًا.","Payment history is not available yet.")));return}root.append(demoNote());for(const item of [["249.00",t("شراء إلكتروني · متجر تجريبي","Online purchase · Example Store"),"20 Dec 2026 · 2:37 PM"],["650.00",t("حجز رحلة","Flight booking"),"19 Dec 2026 · 9:15 AM"]]){const card=append(el("div","txn"),avatar(),append(el("div","stack"),el("strong","","Re"),el("small","",item[1]),el("small","",item[2])),money(item[0],true));root.append(card)}}
let subscriptionMonthOffset=0, subscriptionFlip=0;
const previewSubscriptions=[
  {day:2,ar:"ملاحظات",en:"Notes",amount:39,initial:"N",tone:0},
  {day:6,ar:"حماية",en:"Security",amount:14.99,initial:"1",tone:1},
  {day:18,ar:"موسيقى",en:"Music",amount:21.99,initial:"M",tone:2},
  {day:21,ar:"تصميم",en:"Design",amount:75,initial:"D",tone:3},
  {day:24,ar:"تخزين",en:"Storage",amount:11.99,initial:"S",tone:4},
  {day:28,ar:"أفلام",en:"Movies",amount:39.99,initial:"F",tone:5}
];
function subscriptionScreen(){
  root.append(nav(),title(t("الاشتراكات","Subscriptions")));
  if(preview)root.append(demoNote());
  const items=preview?previewSubscriptions:[];
  const now=new Date(), today=new Date(now.getFullYear(),now.getMonth(),now.getDate());
  const shown=new Date(today.getFullYear(),today.getMonth()+subscriptionMonthOffset,1);
  const year=shown.getFullYear(), month=shown.getMonth();
  const daysInMonth=new Date(year,month+1,0).getDate();
  const dated=items.map(item=>{const day=Math.min(item.day,daysInMonth);return {...item,day,date:new Date(year,month,day)}}).sort((a,b)=>a.day-b.day);
  const remaining=dated.filter(item=>item.date>=today).reduce((sum,item)=>sum+item.amount,0);
  const locale=lang==="ar"?"ar-SA-u-ca-gregory":"en-GB";
  const monthName=new Intl.DateTimeFormat(locale,{month:"long"}).format(shown);
  const caption=subscriptionMonthOffset===0?t("المتبقي هذا الشهر","Remaining this month"):subscriptionMonthOffset>0?t("المستحق في هذا الشهر","Due this month"):t("استحق في هذا الشهر","Was due this month");
  root.append(append(el("section","subs-hero"),money(remaining.toFixed(2),true),el("p","muted",caption)));
  const rings=el("div","subs-rings");rings.setAttribute("aria-hidden","true");for(let i=0;i<9;i++)rings.append(el("span"));
  const chevron=point=>{const c=el("span","subs-chevron point-"+point);c.setAttribute("aria-hidden","true");return c};
  const prev=btn("",()=>{subscriptionMonthOffset--;subscriptionFlip=-1;render()},"icon-btn subs-prev");prev.append(chevron("left"));prev.setAttribute("aria-label",t("الشهر السابق","Previous month"));
  const next=btn("",()=>{subscriptionMonthOffset++;subscriptionFlip=1;render()},"icon-btn subs-next");next.append(chevron("right"));next.setAttribute("aria-label",t("الشهر التالي","Next month"));
  const calHead=append(el("div","subs-cal-head"),append(el("h2","subs-month"),el("span","subs-month-name",monthName+" "),el("span","subs-year",String(year))),append(el("div","subs-cal-nav"),prev,next));
  const weekdays=lang==="ar"?["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const grid=el("div","subs-grid");
  for(const day of weekdays)grid.append(el("span","subs-weekday",day));
  const firstOffset=shown.getDay();
  for(let cell=0;cell<42;cell++){
    const date=new Date(year,month,cell-firstOffset+1);
    const inMonth=date.getMonth()===month;
    const item=inMonth?dated.find(x=>x.day===date.getDate()):null;
    const box=el("div","subs-day"+(inMonth?"":" outside")+(date.getTime()===today.getTime()?" today":""));
    if(item){
      const marker=el("span","subs-marker tone-"+item.tone,item.initial);
      const paid=date<today;
      const badge=el("span","subs-badge"+(paid?" paid":""),paid?"✓":String(date.getDate()));
      box.append(marker,badge);
      box.setAttribute("aria-label",t(item.ar,item.en)+" · "+date.getDate()+" "+monthName);
    }else box.append(el("span","subs-date",String(date.getDate())));
    grid.append(box);
  }
  const pageFlip=subscriptionFlip>0?" flip-next":subscriptionFlip<0?" flip-prev":"";subscriptionFlip=0;
  root.append(append(el("section","subs-calendar"),rings,append(el("div","subs-page"+pageFlip),calHead,grid)));
  const upcoming=dated.filter(item=>item.date>=today);
  root.append(append(el("div","subs-upcoming-head"),el("h2","",t("القادمة","Upcoming"))));
  if(!upcoming.length)root.append(el("div","empty",t("لا توجد اشتراكات قادمة","No upcoming subscriptions")));
  for(const item of upcoming){
    const diff=Math.round((item.date-today)/86400000);
    const when=diff===0?t("اليوم","Today"):diff===1?t("غدًا","Tomorrow"):new Intl.DateTimeFormat(locale,{weekday:"long",day:"numeric",month:"long"}).format(item.date);
    const icon=el("span","subs-icon tone-"+item.tone,item.initial);icon.setAttribute("aria-hidden","true");
    root.append(append(el("article","subs-row"),icon,append(el("div","stack"),el("strong","",t(item.ar,item.en)),el("small","",when)),money(item.amount.toFixed(2),true)));
  }
}
function addCard(){if(!preview){root.append(nav("cards"),title(t("إضافة بطاقة دفع","Add payment card")),note(t("إضافة بطاقات الدفع غير متاحة حاليًا.","Adding payment cards is not available yet.")));return}root.append(nav("cards",null,true),append(el("div","hero"),append(el("div","card-icon"),image(assets+"fc1017414bca29e4.svg")),title(t("إضافة بطاقة دفع","Add a payment card")),muted(t("احفظ بطاقتك في خزنة ري باي","Save your card in your RePay Vault"))));root.append(note(t("بطاقات تجريبية فقط. لا تدخل أي بيانات بنكية حقيقية.","Test cards only. Never enter real bank card details.")));const name=field(t("اسم حامل البطاقة","Cardholder name"),t("الاسم على البطاقة","Name on card"),"text","",true),number=field(t("رقم البطاقة","Card number"),"XXXX XXXX XXXX XXXX","text","",true),expiry=field(t("تاريخ الانتهاء","Expiry date"),"MM / YY","text","",true),cvv=field("CVV","XXX","text","",true);for(const f of [number,expiry,cvv])f.i.dir="ltr";root.append(name.l,number.l,append(el("div","field-row"),expiry.l,cvv.l));
const picker=el("div","test-card-picker"), label=el("label","",t("اختر بطاقة تجريبية","Choose a test card")),select=el("select","input");select.setAttribute("aria-label",label.textContent);for(const c of fixtures){const o=el("option","",c.brand+" · "+c.last4);o.value=c.id;select.append(o)}label.append(select);picker.append(label);root.append(picker);
const save=primary(t("حفظ البطاقة التجريبية","Save test card"),async()=>{if(!available())return;const c=fixtures.find(x=>x.id===select.value);if(!c)return;save.disabled=true;try{if(preview){if(cards.some(x=>x.id===c.id)){toast(t("البطاقة محفوظة مسبقًا","Card already saved"));return}cards.push(c);if(!previewPrimaryId)previewPrimaryId=c.id}else{await RePay.api("/api/wallet/test-cards",{method:"POST",data:{fixture:c.id}});savedCards=null;cardLoadError=false}go("cards")}catch(e){toast(e.status===409?t("البطاقة محفوظة مسبقًا","Card already saved"):t("تعذر حفظ البطاقة","Unable to save card"))}finally{save.disabled=false}});save.disabled=!available();root.append(save);if(!available())root.append(primary(t("تسجيل الدخول","Sign in"),()=>go("login")),btn(t("استعراض تجريبي","Explore preview"),enablePreview,"link-button"))}
function legacyApproval(){root.append(nav("profile"),title(t("الموافقة على التحويل","Transfer approval")));if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}if(!profile){root.append(note(t("سجّل الدخول للاستعراض الآمن لطلب التحويل.","Sign in to securely view your transfer request.")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}if(!transferReview&&!transferError&&!transferLoading){transferLoading=true;RePay.api("/api/wallet/transfer-reviews/"+pendingTransfer).then(r=>{if(r.id!==pendingTransfer||r.currency!=="SAR"||r.demo!==true||!Number.isSafeInteger(r.amountMinor)||r.amountMinor<=0)throw Error();transferReview=r}).catch(()=>transferError=true).finally(()=>{transferLoading=false;render()})}if(!transferReview){root.append(note(transferError?t("انتهت صلاحية الطلب أو لم يعد متاحًا. اطلب تحويلًا جديدًا من المحادثة.","This request expired or is unavailable. Request a new transfer in chat."):t("جارٍ تحميل تفاصيل الطلب…","Loading request…")));return}root.append(append(el("div","hero"),append(el("div","card-icon"),image(assets+"fc1017414bca29e4.svg")),money(RePay.money(transferReview.amountMinor)),muted(t("إلى ","To ")+String(transferReview.recipient||""))),note(t("عملية تجريبية فقط — لا يتم تحويل أو خصم الأموال.","Pilot preview only — no funds are sent or charged.")),group(append(el("div","detail"),el("strong","",t("تفاصيل العملية","Transaction details")),muted(transferReview.note||t("تحويل من ري باي","RePay transfer")))),spacer());if(approvalDecision)root.append(note(approvalDecision==="approve"?t("تم تسجيل إشعار التجربة فقط، لم يتم تحويل الأموال.","Demo acknowledged only; no money was transferred."):t("تم رفض الطلب التجريبي.","Demo request denied.")),primary(t("العودة للبروفايل","Back to profile"),()=>go("profile")));else {const confirmButton=primary(t("تأكيد تجريبي","Demo confirm"),async()=>{confirmButton.disabled=true;try{await RePay.api("/api/wallet/transfer-reviews/"+pendingTransfer+"/acknowledge",{method:"POST"});approvalDecision="approve";render()}catch{confirmButton.disabled=false;toast(t("تعذر تسجيل التجربة","Unable to acknowledge demo"))}});root.append(append(el("div","approval-actions"),secondary(t("رفض","Deny"),()=>{approvalDecision="deny";render()}),confirmButton))}}
function approval(){root.append(nav("profile"));if(!preview){root.append(title(t("الموافقة على الدفع","Payment approval")),note(t("لا يوجد طلب دفع موثّق من الخادم. لا يمكن تنفيذ أي عملية.","No verified payment request from the server. No transaction can be executed.")));return}root.append(demoNote(),append(el("div","hero"),append(el("div","card-icon"),image(assets+"fc1017414bca29e4.svg")),money("249.00"),muted(t("لصالح متجر تجريبي","for Example Store"))),group(append(el("div","card-tile"),avatar(),append(el("div","stack"),el("strong","","Re"),el("small","",t("الآن","Just now")))),append(el("div","detail"),el("p","",t("دفع قيمة طلبك الإلكتروني. الموافقة على هذا المبلغ لهذه العملية فقط.","Pay Example Store for your online order. Approval authorizes this amount for this purchase only.")))),group(cardTile(cards.find(c=>c.id===previewPrimaryId)||cards[0]||{brand:"Visa",last4:"4242"})),group(append(el("div","detail"),el("strong","",t("تفاصيل العملية","Transaction details")),muted("RP-DEMO · 20 Dec 2026 · 2:37 PM AST"))),spacer(),muted(t("رقم البطاقة الحقيقي لا يظهر للوكيل. هذه تجربة فقط.","No real card number is shared with the agent. This is a preview only.")));if(approvalDecision)root.append(note(approvalDecision==="approve"?t("تمت الموافقة التجريبية؛ لم يتم خصم أي مبلغ.","Sample approval recorded; no money was charged."):t("تم رفض الطلب التجريبي.","Sample request denied.")),primary(t("العودة للبروفايل","Back to profile"),()=>go("profile")));else root.append(append(el("div","approval-actions"),secondary(t("رفض","Deny"),()=>{approvalDecision="deny";render()}),primary(t("موافقة","Approve"),()=>{approvalDecision="approve";render()})))}
function otpDescription(){
  const phone=preview?"05••••••78":maskedOtpPhone;
  if(preview||previewChallenge)return t("رمز تحقق تجريبي للرقم ","Sample verification code for ")+"\u2066"+(phone||"05••••••78")+"\u2069";
  if(maskedOtpEmail)return t("تم إرسال رمز التحقق إلى بريدك الإلكتروني ","Verification code sent to your email ")+"\u2066"+maskedOtpEmail+"\u2069";
  if(phone)return t("سيصلك رمز التحقق على بريدك الإلكتروني المرتبط بالرقم ","Verification code will be sent to the email linked to ")+"\u2066"+phone+"\u2069";
  return t("أدخل رمز التحقق المرسل إلى بريدك الإلكتروني.","Enter the verification code sent to your email.");
}
function normalizedName(value){
  const name=String(value??"").trim().replace(/\s+/gu," ");
  const words=name.split(" ");
  return name.length<=80&&words.length===2&&words.every(w=>/^\p{L}[\p{L}\p{M}]*$/u.test(w)&&[...w].filter(x=>/\p{L}/u.test(x)).length>=3)?name:null;
}
function normalizedEmail(value){
  const email=String(value??"").trim(),parts=email.split("@");
  if(email.length>254||parts.length!==2||parts[0].length>64)return null;
  const local=parts[0],labels=parts[1].split(".");
  if(!/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/.test(local)||labels.length<2||!labels.every(label=>/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/.test(label)))return null;
  return local+"@"+parts[1].toLowerCase();
}
function normalizedSaudiMobile(value){
  let digits=RePay.digits(value).replace(/[^0-9]/g,"");
  if(digits.startsWith("966"))digits="0"+digits.slice(3);
  else if(/^5[0-9]{8}$/.test(digits))digits="0"+digits;
  return /^05[0-9]{8}$/.test(digits)?digits:null;
}
function loginIdentifier(value){
  const email=normalizedEmail(value);
  if(email)return {email};
  const raw=String(value??"").trim();
  const local=normalizedSaudiMobile(raw);
  if(local)return {phone:"+966"+local.slice(1)};
  if(raw.startsWith("+")||raw.startsWith("00")){
    let digits=RePay.digits(raw).replace(/[^0-9]/g,"");
    if(digits.startsWith("00"))digits=digits.slice(2);
    if(digits.length>=7&&digits.length<=15)return {phone:"+"+digits};
  }
  return null;
}

const COUNTRY_DIAL={"SA":966,"AE":971,"KW":965,"QA":974,"BH":973,"OM":968,"EG":20,"JO":962,"LB":961,"SY":963,"IQ":964,"YE":967,"PS":970,"IL":972,"TR":90,"IR":98,"PK":92,"IN":91,"BD":880,"LK":94,"NP":977,"AF":93,"ID":62,"MY":60,"SG":65,"TH":66,"VN":84,"PH":63,"CN":86,"HK":852,"TW":886,"JP":81,"KR":82,"AU":61,"NZ":64,"GB":44,"IE":353,"FR":33,"DE":49,"IT":34,"ES":351,"PT":351,"NL":31,"BE":32,"CH":41,"AT":43,"SE":46,"NO":47,"DK":45,"FI":358,"PL":48,"CZ":420,"SK":421,"HU":36,"GR":30,"RO":40,"BG":359,"HR":385,"RS":381,"BA":387,"AL":355,"MK":389,"ME":382,"SI":386,"EE":372,"LV":371,"LT":370,"IS":354,"MT":356,"CY":357,"LU":352,"MC":377,"AD":376,"LI":423,"SM":378,"VA":379,"US":1,"CA":1,"MX":52,"BR":55,"AR":54,"CL":56,"CO":57,"PE":51,"VE":58,"EC":593,"BO":591,"PY":595,"UY":598,"GT":502,"HN":504,"SV":503,"NI":505,"CR":506,"PA":507,"CU":53,"DO":1,"JM":1,"TT":1,"BS":1,"BB":1,"BZ":501,"GY":592,"SR":597,"HT":509,"ZA":27,"NG":234,"KE":254,"GH":233,"ET":251,"TZ":255,"UG":256,"AO":244,"MZ":258,"ZM":260,"ZW":263,"BW":267,"NA":264,"SN":221,"CI":225,"CM":237,"MA":212,"DZ":213,"TN":216,"LY":218,"SD":249,"SS":211,"SO":252,"DJ":253,"ER":291,"MR":222,"ML":223,"BF":226,"NE":227,"TD":235,"CG":242,"CD":243,"GA":241,"GQ":240,"ST":239,"CV":238,"GM":220,"GW":245,"SL":232,"LR":231,"TG":228,"BJ":229,"RW":250,"BI":257,"MW":265,"LS":266,"SZ":268,"MG":261,"MU":230,"SC":248,"KM":269,"RE":262,"YT":262,"RU":7,"UA":380,"BY":375,"MD":373,"GE":995,"AM":374,"AZ":994,"KZ":7,"UZ":998,"TM":993,"TJ":992,"KG":996,"MN":976,"KH":855,"LA":856,"MM":95,"BN":673,"MO":853,"KP":850,"FJ":679,"PG":675,"SB":677,"VU":678,"NC":687,"PF":689,"WS":685,"TO":676,"KI":686,"FM":691,"MH":692,"PW":680,"NR":674,"TV":688,"CK":682,"NU":683};
function countryFlag(iso){return [...iso].map(c=>String.fromCodePoint(127397+c.charCodeAt(0))).join("")}
function countryName(iso){try{return new Intl.DisplayNames([lang==="ar"?"ar":"en"],{type:"region"}).of(iso)||iso}catch{return iso}}
function e164Phone(value,dial){
  let digits=RePay.digits(value).replace(/[^0-9]/g,"");
  if(dial==="966"){const local=normalizedSaudiMobile(value);return local?"+966"+local.slice(1):null}
  if(digits.startsWith("00"))digits=digits.slice(2);
  if(digits.startsWith("0"))digits=digits.slice(1);
  const full=dial+digits;
  return digits.length>=5&&full.length>=7&&full.length<=15?"+"+full:null;
}
function rememberedLogin(){try{return localStorage.getItem("repay-login-identifier")||""}catch{return ""}}
function rememberLogin(value){try{localStorage.setItem("repay-login-identifier",value)}catch{}}
function maskedEmail(email){
  const [local,domain]=email.split("@");
  return local.slice(0,1)+"•••@"+domain;
}
function numericField(f,max){
  const normalize=()=>{f.i.value=RePay.digits(f.i.value).replace(/[^0-9]/g,"").slice(0,f.i.maxLength>0?f.i.maxLength:max)};
  f.i.inputMode="numeric";f.i.maxLength=max;f.i.dir="ltr";f.i.addEventListener("input",normalize);return normalize;
}
function authHeading(heading,description,withLogo=true){
  return append(el("div","auth-heading"),withLogo?image(assets+"b9233c54be36e33e.png","logo","RePay"):null,title(heading),description?muted(description):null);
}
function authField(label,placeholder,type,value=""){
  const f=field(label,placeholder,type,value);
  f.l.classList.add("auth-field");
  f.l.replaceChildren(el("span","auth-field-label",label),f.i);
  return f;
}
function authFooter(){
  const contact=el("a","auth-contact-pill",t("تواصل معنا","Contact us"));
  contact.href="mailto:hi@repay.sa";
  const language=btn(lang==="ar"?"English":"العربية",()=>{lang=lang==="ar"?"en":"ar";persistLanguage();render()},"auth-language");
  language.setAttribute("aria-label",t("تغيير اللغة إلى الإنجليزية","Change language to Arabic"));
  const links=append(el("div","auth-footer-links"),legalVersion?legalLink("privacy"):btn(t("سياسة الخصوصية","Privacy policy"),()=>legal("privacy"),"legal-link"),legalVersion?legalLink("terms"):btn(t("الشروط والأحكام","Terms and conditions"),()=>legal("terms"),"legal-link"),language);
  return append(el("footer","auth-footer"),contact,links);
}
function loadingLogo(){
  const box=append(el("div","repay-loading"),image(assets+"b9233c54be36e33e.png","loading-logo",""));
  box.setAttribute("role","status");box.setAttribute("aria-label",t("جارٍ التحميل","Loading"));return box;
}
function beginAuthBusy(){
  if(authBusy)return null;
  authBusy=true;
  const indicator=append(el("div","auth-loading-overlay"),loadingLogo());
  document.body.append(indicator);root.setAttribute("aria-busy","true");
  return ()=>{authBusy=false;indicator.remove();root.setAttribute("aria-busy","false")};
}
function signupConsent(){
  const consent=el("input","consent-checkbox");consent.type="checkbox";consent.checked=false;consent.required=true;consent.disabled=!legalVersion;consent.setAttribute("aria-label",t("أوافق على سياسة الخصوصية والشروط والأحكام","I accept the privacy policy and terms and conditions"));
  const copy=append(el("label","consent-copy"),el("span","",t("أوافق على ","I agree to the ")),legalLink("privacy"),el("span","",t(" و"," and ")),legalLink("terms"));
  consent.id="wallet-consent";copy.setAttribute("for","wallet-consent");
  const row=append(el("div","consent-row"),consent,copy);
  return {row,consent};
}
function authForm(signup=false,verified=false){
  root.classList.add("auth-native");
  const brand=append(el("header","auth-brand"),image(assets+"b9233c54be36e33e.png","auth-brand-logo","RePay"));
  const panel=append(el("section","auth-panel"),authHeading(signup?t("إنشاء حساب جديد","Create an account"):t("تسجيل الدخول","Sign in"),signup?t("أنشئ حسابك في ري باي","Create your RePay account"):t("أدخل رقم جوالك أو بريدك الإلكتروني للمتابعة","Enter your mobile number or email to continue"),false));
  const fields=el("div","auth-fields");panel.append(fields);
  root.append(brand,panel,authFooter());
  let name=null,email=null,consent=null;
  if(signup){name=authField(t("الاسم الثنائي","Full name"),"","text",signupData?.fullName||"");name.i.autocomplete="name";name.i.maxLength=80;name.i.required=true;fields.append(name.l);
    email=authField(t("البريد الإلكتروني","Email address"),"","email",signupData?.email||"");email.i.autocomplete="email";email.i.maxLength=254;email.i.dir="ltr";email.i.required=true;fields.append(email.l)}
  const phoneLabel=signup||verified?t("رقم الجوال","Mobile number"):t("رقم الجوال أو البريد الإلكتروني","Mobile number or email");
  const phone=authField(phoneLabel,"",signup||verified?"tel":"text",verified?(profile?.phone||maskedOtpPhone||""):signup?"":rememberedLogin());
  phone.i.setAttribute("aria-label",phoneLabel);phone.i.autocomplete=signup||verified?"tel-national":"username";phone.i.required=true;
  phone.i.readOnly=verified||!apiReady||preview;
  phone.i.addEventListener("input",()=>{phone.i.value=RePay.digits(phone.i.value)});
  if(signup&&!verified)numericField(phone,15);else phone.i.dir=lang==="ar"?"rtl":"ltr";
  // Login shows no country code: the number is remembered and its context
  // (Saudi local or international prefix) is accepted as typed. Signup gets
  // a country picker with every flag and dial code.
  let countrySelect=null;
  if(signup&&!verified){
    countrySelect=el("select","auth-country-select");
    countrySelect.dir="ltr";countrySelect.setAttribute("aria-label",t("رمز الدولة","Country code"));
    let savedCountry="SA";try{savedCountry=localStorage.getItem("repay-country")||"SA"}catch{}
    for(const [iso,dial] of Object.entries(COUNTRY_DIAL).sort((a,b)=>countryName(a[0]).localeCompare(countryName(b[0]),lang))){
      const option=el("option","",countryFlag(iso)+" "+countryName(iso)+" +"+dial);
      option.value=iso;option.selected=iso===savedCountry;countrySelect.append(option);
    }
    if(!COUNTRY_DIAL[countrySelect.value])countrySelect.value="SA";phone.i.maxLength=countrySelect.value==="SA"?10:15;
    const phoneRow=append(el("div","auth-phone-row"),countrySelect,phone.l);
    phoneRow.dir="ltr";fields.append(phoneRow);
  }else fields.append(phone.l);
  const availability=el("p","auth-availability");availability.setAttribute("role","status");availability.hidden=true;fields.append(availability);
  if(signup){const c=signupConsent();consent=c.consent;fields.append(c.row)}
  let alreadyRegistered=false,checkTimer=null,checkedKey="";
  const identifier=()=>signup?{phone:e164Phone(phone.i.value,COUNTRY_DIAL[countrySelect?.value||"SA"])}:loginIdentifier(phone.i.value);
  const valid=()=>{
    if(verified)return apiReady&&!preview;
    if(!apiReady||preview||alreadyRegistered)return false;
    if(signup)return !!normalizedName(name.i.value)&&!!normalizedEmail(email.i.value)&&!!identifier().phone&&!!legalVersion&&consent.checked;
    return !!identifier();
  };
  const send=primary(t("متابعة","Continue"),async()=>{
    if(authBusy)return;
    const fullName=signup?normalizedName(name.i.value):null;
    const contactEmail=signup?normalizedEmail(email.i.value):null;
    if(signup&&!fullName){toast(t("أدخل اسمًا ثنائيًا، كل اسم ثلاثة حروف على الأقل.","Enter two names, each at least three letters."));return}
    if(signup&&!contactEmail){toast(t("أدخل بريدًا إلكترونيًا صالحًا.","Enter a valid email address."));return}
    if(signup&&!identifier().phone){toast(t("أدخل رقم جوال صالحًا.","Enter a valid mobile number."));return}
    if(signup&&(!legalVersion||!consent.checked)){toast(t("وافق على سياسة الخصوصية والشروط والأحكام للمتابعة.","Accept the privacy policy and terms to continue."));return}
    if(signup&&alreadyRegistered){toast(t("هذا الحساب مسجل من قبل. سجل الدخول.","This account is already registered. Sign in."));return}
    const id=identifier(),local=id?.phone||null;
    if(!verified&&signup&&!local){toast(t("أدخل رقم جوال صالحًا.","Enter a valid mobile number."));return}
    if(!verified&&!signup&&!id){toast(t("أدخل رقم جوال أو بريدًا إلكترونيًا صالحًا.","Enter a valid mobile number or email address."));return}
    const done=beginAuthBusy();if(!done)return;
    send.disabled=true;
    try{
      if(signup)signupData={fullName,email:contactEmail,acceptedTerms:true,legalVersion};
      if(verified){await finishRegistration();return}
      challenge=null;maskedOtpPhone=null;maskedOtpEmail=null;previewChallenge=false;authOrigin=signup?"register":"login";
      // Until Saudi mobile OTP is activated, the code is delivered by email:
      // login by email sends {email}; signup sends both so the code goes to the new email.
      const data=signup?{phone:local,email:contactEmail}:id.email?{email:id.email,...(!pendingTransfer?{allowPreview:true}:{})}:{phone:local,...(!pendingTransfer?{allowPreview:true}:{})};
      const result=await RePay.api("/api/auth/otp/request",{method:"POST",data});
      if(result.status==="preview_challenge"&&!signup&&!pendingTransfer)previewChallenge=true;
      else if(result.status==="already_registered"){alreadyRegistered=true;availability.hidden=false;availability.textContent=t("هذا الحساب مسجل من قبل. سجل الدخول.","This account is already registered. Sign in.");return}
      else if(result.status!=="sent")throw Error("Unconfirmed challenge");
      challenge=RePay.safeId(result.challengeId);
      if(signup||id.email)maskedOtpEmail=maskedEmail(signup?contactEmail:id.email);
      if(local)maskedOtpPhone=(local.startsWith("+966")?"05":local.slice(0,local.length-8))+"•".repeat(6)+local.slice(-2);
      if(!signup)rememberLogin(id.email||local);if(signup&&countrySelect)try{localStorage.setItem("repay-country",countrySelect.value)}catch{}
      go("otp");
    }catch(e){toast(e.status===429?t("انتظر قليلًا قبل طلب رمز جديد.","Wait before requesting a new code."):verified?t("تعذر إنشاء الحساب.","Unable to create your account."):t("تعذر إرسال رمز التحقق. حاول مرة أخرى.","Unable to send the verification code. Try again."));}
    finally{send.disabled=!valid();done()}
  });
  const updateSend=()=>{send.disabled=!valid()};
  const scheduleCheck=()=>{
    if(!signup||verified||!apiReady||preview)return;
    const contactEmail=normalizedEmail(email.i.value),local=identifier().phone;
    if(!contactEmail&&!local){alreadyRegistered=false;availability.hidden=true;updateSend();return}
    const key=(contactEmail||"")+"|"+(local||"");
    if(key===checkedKey)return;
    clearTimeout(checkTimer);
    checkTimer=setTimeout(async()=>{
      checkedKey=key;
      try{
        const result=await RePay.api("/api/auth/check",{method:"POST",data:{...(contactEmail?{email:contactEmail}:{}),...(local?{phone:local}:{})}});
        alreadyRegistered=result.registered===true||result.available===false;
        availability.hidden=!alreadyRegistered;
        if(alreadyRegistered)availability.textContent=t("هذا الحساب مسجل من قبل. سجل الدخول.","This account is already registered. Sign in.");
      }catch{alreadyRegistered=false;availability.hidden=true}
      updateSend();
    },600);
  };
  for(const f of [name,email,phone].filter(Boolean))f.i.addEventListener("input",()=>{alreadyRegistered=false;availability.hidden=true;checkedKey="";updateSend();scheduleCheck()});
  countrySelect?.addEventListener("change",()=>{phone.i.maxLength=countrySelect.value==="SA"?10:15;phone.i.value=phone.i.value.slice(0,phone.i.maxLength);alreadyRegistered=false;availability.hidden=true;checkedKey="";updateSend();scheduleCheck()});
  if(consent)consent.addEventListener("change",updateSend);
  panel.append(send);
  updateSend();
  if(!apiReady&&!preview)panel.append(note(t("تسجيل الدخول غير متاح حاليًا.","Sign-in is currently unavailable.")));
  if(verified){
    panel.append(btn(t("العودة لتسجيل الدخول","Back to sign in"),async()=>{if(authBusy)return;try{await RePay.api("/api/auth/logout",{method:"POST"});profile=null;signupData=null;go("login",true)}catch{noService()}}, "auth-switch link-button"));
  }else{
    const switchRow=append(el("div","auth-switch-row"),el("span","",signup?t("مسجل من قبل؟","Already registered?"):t("ما عندك حساب؟","New to RePay?")),btn(signup?t("تسجيل الدخول","Sign in"):t("حساب جديد","Create an account"),()=>go(signup?"login":"register"),"auth-switch link-button"));
    panel.append(switchRow)
  }
  if(internalDemo&&preview)panel.append(btn(t("تجربة رمز التحقق","Preview verification"),()=>go("otp"),"link-button"));
}
function login(){authForm(false)}
function register(){authForm(true)}
async function finishRegistration(){
  if(!signupData?.acceptedTerms||signupData.legalVersion!==legalVersion||!legalVersion)throw Error("Consent required");
  const result=await RePay.api("/api/auth/register",{method:"POST",data:signupData});
  if(result.registrationRequired)throw Error("Registration incomplete");
  profile=result;signupData=null;go(pendingTransfer?"approval":"profile",true);
}
function otp(){
  root.append(nav(authOrigin),authHeading(t("رمز التحقق","Verification code"),otpDescription()));
  const f=field(t("رمز التحقق","Verification code"),"000000","text");f.i.classList.add("otp");numericField(f,6);f.i.autocomplete="one-time-code";f.i.readOnly=!preview&&!challenge;f.i.value="";root.append(f.l);
  const resend=btn(t("إعادة إرسال الرمز","Resend code"),async()=>{
    if(preview||previewChallenge){toast(t("هذا رمز تجريبي فقط، لم تُرسل رسالة.","Sample code only; nothing was sent."));return}
    if(!challenge||authBusy)return;const done=beginAuthBusy();if(!done)return;resend.disabled=true;
    try{const r=emailChange?await RePay.api("/api/profile/email/request",{method:"POST",data:{email:emailChange.email}}):await RePay.api("/api/auth/otp/resend",{method:"POST",data:{challengeId:challenge}});if(r.status!=="sent")throw Error();challenge=RePay.safeId(r.challengeId);toast(t("تم طلب إرسال الرمز","Code requested"))}
    catch(e){toast(e.status===429?t("انتظر قليلًا قبل طلب رمز جديد.","Wait before requesting a new code."):t("تعذر إرسال الرمز.","Unable to send the code."))}finally{resend.disabled=false;done()}
  },"link-button");root.append(resend);
  const verify=primary(t("تحقق","Verify"),async()=>{
    const code=RePay.digits(f.i.value);
    if(preview){if(internalDemo&&demoOtp&&code===demoOtp){if(emailChange){demoEmail=emailChange.email;emailChange=null;maskedOtpEmail=null;toast(t("تم حفظ بريدك الإلكتروني","Your email has been saved"))}go("profile");return}toast(t("أدخل الرمز التجريبي الصحيح","Enter the correct sample code"));return}
    if(!challenge||!/^\d{6}$/.test(code)){toast(t("أدخل الرمز الصحيح","Enter the correct code"));return}
    const done=beginAuthBusy();if(!done)return;verify.disabled=true;
    try{
      if(previewChallenge){
        const r=await RePay.api("/api/auth/otp/preview-verify",{method:"POST",data:{challengeId:challenge,code}});
        if(r.status!=="preview_verified"||r.sessionToken)throw Error();
        // Preview has only synthetic client-side fixtures, never a real profile/session.
        previewChallenge=false;challenge=null;maskedOtpPhone=null;profile=null;signupData=null;savedCards=null;resetPreviewCards();preview=true;go("profile",true);return;
      }
      if(emailChange){
        const r=await RePay.api("/api/profile/email/verify",{method:"POST",data:{challengeId:challenge,code}});
        if(r.status==="already_registered"){toast(t("هذا البريد مستخدم في حساب آخر.","This email is used by another account."));return}
        if(r.status!=="verified")throw Error();
        profile=r.profile||await RePay.api("/api/profile");challenge=null;emailChange=null;maskedOtpEmail=null;
        toast(t("تم حفظ بريدك الإلكتروني","Your email has been saved"));go("profile",true);return;
      }
      const r=await RePay.api("/api/auth/otp/verify",{method:"POST",data:{challengeId:challenge,code}});if(r.status!=="verified")throw Error();
      profile=await RePay.api("/api/profile");challenge=null;maskedOtpPhone=null;savedCards=null;cardLoadError=false;
      if(profile.registrationRequired){
        if(authOrigin==="register"&&signupData){
          try{await finishRegistration()}catch{go("register",true);toast(t("تعذر إكمال التسجيل. حاول مرة أخرى.","Unable to complete registration. Try again."))}
        }else{go("register",true);toast(t("لا يوجد حساب مسجل بهذا الرقم. أنشئ حسابك.","No account was found for this number. Create one."))}
      }else{signupData=null;go(pendingTransfer?"approval":"profile",true)}
    }catch{toast(t("تعذر التحقق من الرمز","Unable to verify code"))}
    finally{verify.disabled=false;done()}
  });verify.disabled=!preview&&!challenge;root.append(verify);
}
function completeRegistration(){
  root.classList.remove("fig-shell");root.classList.add("registration-form");authForm(true,true);
}
function render(){applyLanguage();root.replaceChildren();root.classList.remove("registration-form","auth-native","fig-shell");root.dataset.screen=page();if(loading&&!preview){root.append(loadingLogo());return}if(profile?.registrationRequired){completeRegistration();return}if(!preview&&!loading&&!profile&&page()==="profile"){go("login",true);return}const screens={profile:profileScreen,cards:cardsScreen,"card-detail":cardDetailScreen,transactions:transactionScreen,subscriptions:subscriptionScreen,"add-card":addCard,approval,login,register,otp};screens[page()]();if(!["login","register"].includes(page()))window.RePayPixel?.project(root,page(),lang,preview,approvalDecision)}
matchMedia("(min-width:600px)").addEventListener("change",()=>{closeSheet(false);render()});window.addEventListener("popstate",()=>{closeSheet(false);render()});document.addEventListener("keydown",e=>{if(e.key==="Escape"&&modal)closeSheet();if(e.key==="Tab"&&modal){const nodes=[...modal.querySelectorAll("button:not(:disabled),input:not(:disabled),[role=button]:not([aria-disabled=true])")];if(nodes.length&&e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}else if(nodes.length&&!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}}});
window.addEventListener("repay-session-expired",()=>{profile=null;savedCards=null;cardLoadError=false;challenge=null;previewChallenge=false;signupData=null;transferReview=null;transferError=false;approvalDecision=null;go("login",true);toast(t("انتهت الجلسة، سجل الدخول من جديد","Session expired. Please sign in again"));});
render();
if(!preview){(async()=>{try{const r=await RePay.api("/api/session");apiReady=typeof r.csrfToken==="string"&&r.csrfToken.length>0;if(apiReady){try{const p=await RePay.api("/api/profile");if(typeof p.fullName==="string")profile=p}catch{}}}catch{}finally{loading=false;if(page()==="otp"&&!challenge){go("login",true);return}render()}})()}
})();

