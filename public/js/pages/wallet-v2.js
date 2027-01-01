"use strict";
(() => {
const root=document.getElementById("wallet"), overlay=document.getElementById("overlay");
const params=new URLSearchParams(location.search);
if(params.has("preview")){params.delete("preview");const query=params.toString();history.replaceState(history.state,"",location.pathname+(query?"?"+query:""));}
const reviewId=value=>/^[a-f0-9]{32}$/.test(value||"")?value:null;
const pathReview=location.pathname.match(/^\/approval\/([a-f0-9]{32})\/?$/)?.[1]||null;
const pathVerify=location.pathname.match(/^\/approval\/([a-f0-9]{32})\/verify\/?$/)?.[1]||null;
let pendingTransfer=pathVerify||pathReview||reviewId(params.get("id"));
function syncApprovalId(){const query=new URLSearchParams(location.search);const pathId=location.pathname.match(/^\/approval\/([a-f0-9]{32})(?:\/verify)?\/?$/)?.[1]||null;pendingTransfer=pathId||reviewId(query.get("id"))||pendingTransfer}
const verifyRequested=!!pathVerify||params.get("verify")==="1";
if(pendingTransfer && (location.pathname==="/" || location.pathname==="/index.html" || location.pathname.replace(/\/$/,"")==="/summary" || location.pathname==="/summary.html" || pathReview)){
  const cardId=params.get("cardId");
  location.replace("/approval/?id="+pendingTransfer+(/^[a-f0-9]{32}$/.test(cardId||"")?"&cardId="+cardId:""));return;
}
const readLocale=()=>{try{const saved=localStorage.getItem("repay-wallet-language");if(saved==="ar"||saved==="en")return saved}catch{}const device=(typeof navigator!=="undefined"&&(navigator.languages?.[0]||navigator.language))||"ar";return String(device).toLowerCase().startsWith("ar")?"ar":"en"};
let transferReview=null,transferError=false,transferLoading=false;
let deletionPending=null,deletionBusy=false;
let lang=readLocale(), profile=null, apiReady=false, loading=true, modal=null, lastFocus=null, savedCards=null, cardLoading=false, cardLoadError=false, challenge=null, maskedOtpPhone=null, maskedOtpEmail=null, emailChange=null, approvalDecision=null;
let paymentItems=null,paymentCursor=null,paymentLoading=false,paymentMissing=false,paymentError=false,paymentOpened=null;
// The exact version must match the approved PDF pair and the server.
const legalVersion = "1.0";
const legalFiles={privacy:"/legal/privacy.pdf",terms:"/legal/terms.pdf"};
let signupData=null,signupPrefill=null,authOrigin="login",authBusy=false,phoneLink=null;
let cardBackend="legacy", cardSaving=false;
let vaultEnabled=false, vaultStatusLoaded=false, vaultStatusPromise=null;
let vaultPayment=null, vaultPaymentError=false, vaultPaymentLoading=false, vaultPaymentTimer=null, vaultPollTimer=null;
let vaultChallenge=null, vaultChallengeError=false, vaultChallengeLoading=false, vaultChallengeCode="";
let vaultApprovalCvv="", vaultApprovalCvvError="", vaultApprovalPasskeyNote="", vaultApprovalCardError="", vaultApprovalBusy=false;
let approvalBiometricNote=false,approvalReturnTimer=null;
let oauthConsent=null,oauthConsentError="",oauthConsentLoading=false,oauthConsentBusy=false;
let passkeys=null,passkeysLoading=false,passkeysError=false,passkeyBusy=false;
let handoff=null,handoffError="",handoffLoading=false,handoffBusy=false,handoffPaused=false,handoffFrame="",handoffStream=null,handoffTyped="";
let walletRequestCount=0,walletRequestIndicator=null,profileMutation=null,startupFailure=false;
// One-minute resend countdown, matching the server cooldown. The
// deadline (and minimal OTP context) persist in sessionStorage so a
// page reload keeps counting instead of allowing an instant resend.
const RESEND_COOLDOWN_MS=60000;
let resendDeadline=0,resendTimer=null;
function persistOtp(){try{sessionStorage.setItem("repay-otp-challenge",challenge||"");sessionStorage.setItem("repay-otp-deadline",String(resendDeadline));sessionStorage.setItem("repay-otp-context",JSON.stringify({maskedOtpPhone,maskedOtpEmail,authOrigin,phoneLink,emailChange}))}catch{}}
function clearPersistedOtp(){resendDeadline=0;try{for(const k of ["repay-otp-challenge","repay-otp-deadline","repay-otp-context"])sessionStorage.removeItem(k)}catch{}}
function setChallenge(id,force=false){const next=RePay.safeId(id);if(force||next!==challenge||!resendDeadline)resendDeadline=Date.now()+RESEND_COOLDOWN_MS;challenge=next;persistOtp()}
try{const savedChallenge=RePay.safeId(sessionStorage.getItem("repay-otp-challenge"));if(savedChallenge){challenge=savedChallenge;resendDeadline=Number(sessionStorage.getItem("repay-otp-deadline"))||0;const ctx=JSON.parse(sessionStorage.getItem("repay-otp-context")||"null");if(ctx){maskedOtpPhone=ctx.maskedOtpPhone||null;maskedOtpEmail=ctx.maskedOtpEmail||null;authOrigin=ctx.authOrigin||authOrigin;phoneLink=ctx.phoneLink||null;emailChange=ctx.emailChange||null}}}catch{}
const t=(ar,en)=>lang==="ar"?ar:en;
const routes=["pay","profile","agents","cards","transactions","subscriptions","add-card","approval","login","register","otp","deletion","oauth-consent","handoff"];
const page=()=>{const p=location.pathname.replace(/^\/|\/$/g,"").replace(/\.html$/,"");if(p==="cards/add")return "add-card";if(p==="cards"&&history.state?.cardDetailId)return "card-detail";if(p==="summary")return "approval";if(p==="oauth/consent")return "oauth-consent";if(p==="handoff"||/^handoff\/[a-f0-9]{32}$/.test(p))return "handoff";if(/^approval\/[a-f0-9]{32}\/verify$/.test(p)||p==="approval"&&verifyRequested&&pendingTransfer)return "approval-verify";if(/^approval\/[a-f0-9]{32}$/.test(p))return "approval";if(/^transactions\/[A-Za-z0-9_-]{1,160}$/.test(p))return "transactions";return routes.includes(p)?p:"profile"};
const oauthRequestId=()=>{const id=new URLSearchParams(location.search).get("request");return /^[A-Za-z0-9_-]{1,160}$/.test(id||"")?id:null};
function el(tag, cls="", value=""){const x=document.createElement(tag);if(cls)x.className=cls;if(value)x.textContent=value;return x}
function append(parent,...children){for(const child of children)if(child)parent.append(child);return parent}
function btn(label,fn,cls=""){const b=el("button",cls,label);b.type="button";b.addEventListener("click",fn);return b}
function image(src,cls="",alt=""){const i=el("img",cls);i.src=src;i.alt=alt;return i}
const assets="/assets/wallet-v2/";
const title=(label)=>el("h1","",label), muted=(label)=>el("p","muted",label), spacer=()=>el("div","spacer");
// Page content / empty states only; notifications use the shared toast.
function note(label){return el("p","empty",label)}
function toast(label){RePay.toast(label)}
// Every notification states the exact cause and the next step, in the
// user's language. The server sends a machine-readable reason; network
// failures (no HTTP status) and timeouts are distinguished too.
function apiErrorMessage(e){
  const wait=e?.retryAfterSeconds;
  switch(e?.code){
    case "not_registered":return t("هذا الحساب غير مسجل","This account is not registered");
    case "already_registered":return e.field==="phone"?t("رقم الجوال مسجل من قبل","This mobile number is already registered"):t("البريد الإلكتروني مسجل من قبل","This email is already registered");
    case "card_already_registered":return t("البطاقة مسجلة مسبقاً","This card is already registered");
    case "invalid_code":return t("رمز التحقق غير صحيح","Incorrect verification code");
    case "invalid_cvv":return t("رمز الأمان غير صحيح","Incorrect CVV");
    case "card_not_allowed":return t("فعّل الشراء عبر الوكيل لهذه البطاقة ثم حاول مرة ثانية","Enable agent purchases for this card, then try again");
    case "last_passkey":return t("لا يمكن حذف آخر بصمة طالما الموافقة تتطلب البصمة","The last passkey cannot be deleted while approvals require it");
    case "invalid_agent_enabled":return t("تعذر تحديث شراء الوكيل، حاول من جديد","Could not update agent purchases, try again");
    case "expired":return t("انتهت صلاحية الرمز، اطلب رمزًا جديدًا","Code expired, request a new one");
    case "too_many_attempts":return t("محاولات كثيرة، اطلب رمزًا جديدًا","Too many attempts, request a new code");
    case "invalid_challenge":return t("طلب التحقق لم يعد صالحًا، اطلب رمزًا جديدًا","Verification request expired, request a new code");
    case "cooldown":return wait?t(`انتظر ${wait} ثانية قبل طلب رمز جديد`,`Wait ${wait} seconds before requesting a new code`):t("انتظر دقيقة قبل طلب رمز جديد","Wait a minute before requesting a new code");
    case "rate_limited":return t("طلبات رموز كثيرة، انتظر قليلًا","Too many code requests, wait a while");
    case "phone_required":return t("أدخل رقم الجوال","Enter your mobile number");
    case "phone_verification_required":return t("سجّل الدخول ببريدك الموثّق، ثم فعّل رقم جوالك من الملف الشخصي","Sign in with your verified email, then activate your mobile number in Profile");
    case "email_verified":return t("البريد موثّق ولا يمكن تغييره","Verified email cannot be changed");
    case "phone_verified":return t("رقم الجوال موثّق ولا يمكن تغييره","Verified mobile number cannot be changed");
    case "invalid_format":return e.field==="email"?t("صيغة البريد غير صحيحة","Invalid email format"):e.field==="code"?t("الرمز يجب أن يكون ٦ أرقام","Code must be 6 digits"):t("صيغة رقم الجوال غير صحيحة","Invalid mobile number format");
    case "email_mismatch":return t("البريد لا يطابق البريد المتحقق منه","Email does not match the verified email");
    case "email_verification_required":return t("تحقق من بريدك الإلكتروني أولًا","Verify your email first");
    case "email_reverification_required":return t("سجّل الدخول برقم جوالك الأصلي، ثم وثّق بريدك من الملف الشخصي. إذا ما تقدر تدخل، تواصل معنا","Sign in with your original mobile number, then verify your email in Profile. Contact support if you cannot access it.");
    case "phone_verification_unavailable":return t("ربط الرقم غير متاح حاليا","Mobile linking is not available for this number yet");
    case "deletion_expired":return t("انتهت مهلة استعادة الحساب","The account recovery period has ended");
    case "reauthentication_required":return t("يلزم تسجيل الدخول من جديد للتحقق","Sign in again to verify your identity");
    case "session_expired":return t("انتهت جلستك، سجل الدخول من جديد","Session expired, sign in again");
    case "send_failed":return t("تعذر إرسال الرمز، حاول بعد قليل","Could not send the code, try again shortly");
    case "service_unavailable":return t("خدمة التحقق غير متاحة مؤقتًا","Verification service is temporarily unavailable");
  }
  if(!e?.status)return t("تعذر الاتصال بالخادم، تحقق من الإنترنت","Could not reach the server, check your connection");
  if(e.status===429)return t("طلبات كثيرة، انتظر قليلًا","Too many requests, wait a while");
  if(e.status===401)return t("انتهت جلستك، سجل الدخول من جديد","Session expired, sign in again");
  if(e.status===403)return t("انتهت صلاحية الصفحة، حدّثها وحاول من جديد","Page expired, refresh and try again");
  if(e.status>=500)return t("مشكلة في الخادم، حاول بعد قليل","Server problem, try again shortly");
  return t("تعذر إكمال الطلب، حاول من جديد","Could not complete the request, try again");
}
function applyLanguage(){document.documentElement.lang=lang;document.documentElement.dir=lang==="ar"?"rtl":"ltr"}
function persistLanguage(){try{localStorage.setItem("repay-wallet-language",lang)}catch{}}
function go(p,replace=false){closeSheet(false);if(p!=="otp")clearPersistedOtp();if(p==="profile"){emailChange=null;phoneLink=null;challenge=null;maskedOtpEmail=null;maskedOtpPhone=null}if(p==="login"||p==="register"){challenge=null;maskedOtpPhone=null;maskedOtpEmail=null;emailChange=null;phoneLink=null;if(!(p==="register"&&profile?.registrationRequired))signupData=null;authOrigin=p;}const path=p==="profile"?"/":p==="add-card"?"/cards/add/":p==="oauth-consent"?"/oauth/consent/":p==="handoff"?"/handoff/":"/"+p+"/";const oauthId=p==="oauth-consent"?(oauthRequestId()||savedOauthReturn()):null;if(p==="oauth-consent")clearOauthReturn();const handoffReturn=p==="handoff"?(handoffId()||savedHandoffReturn()):null;if(p==="handoff")clearHandoffReturn();const query=pendingTransfer&&["login","register","otp","approval"].includes(p)?"?id="+pendingTransfer:oauthId?"?request="+encodeURIComponent(oauthId):handoffReturn?"?id="+handoffReturn:"";history[replace?"replaceState":"pushState"]({}, "",path+query);render();window.scrollTo(0,0)}
function savedOauthReturn(){try{const id=sessionStorage.getItem("repay-oauth-return");return /^[A-Za-z0-9_-]{1,160}$/.test(id||"")?id:null}catch{return null}}
function rememberOauthReturn(){const id=oauthRequestId();if(id)try{sessionStorage.setItem("repay-oauth-return",id)}catch{}}
function clearOauthReturn(){try{sessionStorage.removeItem("repay-oauth-return")}catch{}}
function handoffId(){const path=location.pathname.match(/^\/handoff\/([a-f0-9]{32})\/?$/);return path?path[1]:reviewId(new URLSearchParams(location.search).get("id"))}
function savedHandoffReturn(){try{const id=sessionStorage.getItem("repay-handoff-return");return reviewId(id)}catch{return null}}
function rememberHandoffReturn(){const id=handoffId();if(id)try{sessionStorage.setItem("repay-handoff-return",id)}catch{}}
function clearHandoffReturn(){try{sessionStorage.removeItem("repay-handoff-return")}catch{}}
function afterLoginPage(){if(savedHandoffReturn())return "handoff";if(savedOauthReturn())return "oauth-consent";if(pendingTransfer)return "approval";try{if(sessionStorage.getItem("repay-pay-return")==="1"){sessionStorage.removeItem("repay-pay-return");return "pay"}}catch{}return "profile"}
function group(...rows){return append(el("section","group"),...rows)}
function row(label,value,action){const content=action?btn("",action,"row"):el("div","row");const val=el("div","value");if(value)append(val,el("span","",value));return append(content,el("strong","",label),val)}
function avatar(id="",small=false){return /^remoji-(0[1-9]|10)$/.test(id)?image("/assets/avatars/"+id+".png","avatar",t("الصورة الشخصية","Avatar")):el("span","avatar avatar-default")}
function nav(back="profile",plus=null,profileShortcut=false,backAction=()=>go(back)){const b=btn("",backAction,"icon-btn back");b.setAttribute("aria-label",t("رجوع","Back"));const i=image(assets+"3e656b89c8f7d76e.svg");b.append(i);const a=el("div","nav");a.append(b);if(plus){const add=btn("",plus,"icon-btn");add.setAttribute("aria-label",t("إضافة بطاقة","Add card"));add.append(image(assets+"77237a52356b1cc8.svg"));a.append(add)}if(profileShortcut){const profileBtn=btn("",()=>go("profile"),"icon-btn profile-shortcut");profileBtn.setAttribute("aria-label",t("الملف الشخصي","Profile"));profileBtn.append(avatar(profile?.avatar?.id));a.append(profileBtn)}return a}
function actions(...items){return append(el("div","actions"),...items)}
function primary(label,fn){return btn(label,fn,"pill primary")}
function secondary(label,fn){return btn(label,fn,"pill")}
function field(label,placeholder="",type="text",value="",readonly=false){const l=el("label","field",label),i=el("input","input");i.type=type;i.placeholder=placeholder;i.value=value;i.readOnly=readonly;i.autocomplete="off";l.append(i);return {l,i}}
function money(amount,ink=false){const a=el("span","amount");return append(a,image(ink?"/assets/sar-ink.svg":"/assets/sar.svg","",t("ريال","SAR")),el("span","",amount))}
function closeSheet(restore=true){const opened=paymentOpened;modal=null;overlay.replaceChildren();if(restore)lastFocus?.focus();lastFocus=null;if(opened&&transactionPathId()){paymentOpened=null;history.replaceState({},"","/transactions/");render()}}
function sheet(heading,description,content,{avatarPicker=false,native=false}={}){lastFocus=document.activeElement;const shade=el("div","overlay"), panel=el("section","sheet");panel.setAttribute("role","dialog");panel.setAttribute("aria-modal","true");panel.setAttribute("aria-label",heading);if(avatarPicker){
  shade.classList.add("avatar-overlay");panel.classList.add("avatar-sheet");
  const close=btn("",()=>closeSheet(),"icon-btn sheet-close");close.setAttribute("aria-label",t("إغلاق","Close"));close.append(el("span","close-mark","×"));
  append(panel,append(el("header","sheet-header"),el("h2","",heading),close),...content);
}else append(panel,el("div","handle"),el("h2","",heading),description?muted(description):null,...content);shade.append(panel);shade.addEventListener("click",e=>{if(e.target===shade)closeSheet()});overlay.replaceChildren(shade);modal=panel;const idx=({ "Choose your avatar":5,"اختر صورتك الشخصية":5,"Edit name":6,"تعديل الاسم":6,"Edit email":7,"تعديل البريد الإلكتروني":7,"Sign out":10,"تسجيل الخروج":10,"Delete account":11,"حذف الحساب":11,"Delete card?":12,"حذف البطاقة؟":12,"Language":13,"اللغة":13})[heading];if(!avatarPicker&&!native&&idx!=null&&window.RePayPixel){const projected=RePayPixel.projectSheet(root,overlay,panel,lang,idx);if(projected){shade.hidden=true;modal=projected;}}modal.querySelector("[role=button],button,input")?.focus()}
function confirm(heading,description,label,fn,options){const accept=btn(label,async()=>{if(accept.disabled)return;accept.disabled=true;try{await fn()}finally{accept.disabled=false}},"pill danger");sheet(heading,description,[accept,secondary(t("إلغاء","Cancel"),()=>closeSheet())],options)}
function available(){return !!profile}
function noService(){toast(t("هذه الخدمة غير متاحة بعد","This service is not available yet"))}
function showLanguage(){let selected=lang;const list=group();for(const [code,label] of [["ar","العربية"],["en","English"]]){const b=btn("",()=>{selected=code;for(const c of list.children)c.querySelector("span").textContent=c.dataset.code===selected?"✓":""},"lang-choice");b.dataset.code=code;append(b,el("strong","",label),el("span","selected-label",code===selected?"✓":""));list.append(b)}sheet(t("اللغة","Language"),"",[list,primary(t("تم","Done"),()=>{lang=selected;persistLanguage();applyLanguage();closeSheet(false);render()})])}
function beginProfileMutation(){
  if(!profile)return null;
  if(profileMutation?.account===profile){toast(t("انتظر اكتمال التحديث الحالي","Wait for the current update"));return null}
  const token={account:profile};profileMutation=token;
  return ()=>{if(profileMutation===token)profileMutation=null};
}
function chooseAvatar(){
  if(!available()){go("login");return}
  let chosen=profile?.avatar?.id||"remoji-01";
  const previewAvatar=append(el("div","avatar-preview"),avatar(chosen)),grid=el("div","avatar-grid");
  for(let i=1;i<=10;i++){
    const id="remoji-"+String(i).padStart(2,"0"),b=btn("",()=>{
      chosen=id;previewAvatar.replaceChildren(avatar(chosen));
      for(const c of grid.children){c.classList.toggle("selected",c.dataset.id===chosen);c.setAttribute("aria-pressed",String(c.dataset.id===chosen))}
    },"avatar-option"+(id===chosen?" selected":""));
    b.dataset.id=id;b.setAttribute("aria-label",t("الصورة","Avatar")+" "+i);b.setAttribute("aria-pressed",String(id===chosen));b.append(avatar(id));grid.append(b)
  }
  const save=primary(t("تأكيد","Confirm"),async()=>{
    if(save.disabled||!profile)return;
    const account=profile,panel=modal,done=beginProfileMutation();if(!done)return;save.disabled=true;
    try{
      const updated=await walletRequest("/api/profile",{method:"PATCH",data:{avatar:{id:chosen}}});
      if(profile!==account)return;profile=updated;
      if(modal===panel)closeSheet();if(page()==="profile")render();
    }catch{if(profile===account)noService()}
    finally{done();save.disabled=false}
  });
  sheet(t("اختر صورتك الشخصية","Choose your avatar"),"",[previewAvatar,grid,save],{avatarPicker:true});
}
function editName(){
  if(!available()){go("login");return}
  const f=field(t("الاسم","Name"),t("اسم تجريبي","Example name"),"text",profile.fullName||"");f.i.maxLength=80;
  const save=primary(t("حفظ","Save"),async()=>{
    if(save.disabled||!profile)return;
    const value=f.i.value.trim(),account=profile,panel=modal;
    if(value.length<2){toast(t("أدخل اسمًا صالحًا","Enter a valid name"));return}
    const done=beginProfileMutation();if(!done)return;save.disabled=true;
    try{const updated=await walletRequest("/api/profile",{method:"PATCH",data:{fullName:value}});if(profile!==account)return;profile=updated;if(modal===panel)closeSheet();if(page()==="profile")render()}
    catch{if(profile===account)toast(t("تعذر حفظ الاسم","Could not save name"))}
    finally{done();save.disabled=false}
  });
  sheet(t("تعديل الاسم","Edit name"),"",[f.l,append(el("div","sheet-actions"),save,secondary(t("إلغاء","Cancel"),()=>closeSheet()))],{native:true});
}
function editEmail(){
  if(!available()){go("login");return}
  if(profile.emailVerified){toast(t("البريد موثّق ولا يمكن تغييره","Verified email cannot be changed"));return}
  const current=profile.email||"";
  const f=field(t("البريد الإلكتروني","Email"),"name@example.com","email",current);
  f.i.dir="ltr";f.i.autocomplete="email";f.i.maxLength=254;
  const send=primary(t("متابعة","Continue"),async()=>{
    if(send.disabled)return;
    const email=normalizedEmail(f.i.value);
    if(!email){toast(t("صيغة البريد غير صحيحة","Invalid email format"));return}
    // An existing contact is not necessarily an authenticated credential.
    // The verified-email guard above still prevents changes; an unverified
    // historical contact may prove the exact same address.
    const account=profile,done=beginProfileMutation();if(!done)return;send.disabled=true;
    try{
      const result=await walletRequest("/api/profile/email/request",{method:"POST",data:{email,language:lang}});if(profile!==account)return;
      if(result.status==="already_registered"){toast(t("البريد مستخدم في حساب آخر","Email is used by another account"));return}
      if(result.status==="email_verified"){toast(t("البريد موثّق ولا يمكن تغييره","Verified email cannot be changed"));return}
      if(result.status!=="sent")throw Error();
      setChallenge(result.challengeId);emailChange={email};maskedOtpEmail=maskedEmail(email);maskedOtpPhone=null;authOrigin="profile";
      closeSheet();go("otp");
    }catch(e){if(profile!==account)return;toast(apiErrorMessage(e));if(e.code==="session_expired"){closeSheet();profile=null;go("login",true)}}
    finally{done();send.disabled=false}
  });
  sheet(current?t("تعديل البريد الإلكتروني","Edit email"):t("إضافة البريد الإلكتروني","Add email"),"",[f.l,append(el("div","sheet-actions"),send,secondary(t("إلغاء","Cancel"),()=>closeSheet()))],{native:true});
}
function legalLink(type){
  const a=el("a","legal-link",type==="privacy"?t("سياسة الخصوصية","Privacy policy"):t("الشروط والأحكام","Terms and conditions"));
  if(legalVersion){a.href=legalFiles[type];a.target="_blank";a.rel="noopener noreferrer";}
  else{a.setAttribute("aria-disabled","true");}
  // Links sit inside the consent label: opening a document must never
  // toggle the checkbox the user has to tap themselves.
  a.addEventListener("click",e=>{e.stopPropagation();if(!legalVersion){e.preventDefault();legal(type)}});
  return a;
}
function legal(type){
  const heading=type==="privacy"?t("سياسة الخصوصية","Privacy policy"):t("الشروط والأحكام","Terms & conditions");
  sheet(heading,legalVersion?"":t("سيتم إتاحة النص المعتمد قبل التسجيل","The approved document will be available before registration"),[legalVersion?legalLink(type):null,secondary(t("إغلاق","Close"),()=>closeSheet())],{native:true})
}
// Row icons recreated from the uploaded icon set (thick rounded stroke),
// one consistent 22px size. Built as real SVG DOM nodes: CSS mask
// data-URIs are blocked by the page CSP (img-src 'self'), which kept the
// new icons from rendering live.
const settingsIconPaths={
  person:[["circle",{cx:12,cy:7.5,r:4}],["path",{d:"M4 21c.6-4.2 3.8-6.5 8-6.5s7.4 2.3 8 6.5"}]],
  mail:[["rect",{x:2.5,y:5,width:19,height:14,rx:3.5}],["path",{d:"M4 7.5l8 6 8-6"}]],
  phone:[["rect",{x:7,y:2.5,width:10,height:19,rx:2.8}],["path",{d:"M10.3 5.8h3.4"}],["circle",{cx:12,cy:18,r:.6,fill:"currentColor",stroke:"none"}]],
  agents:[["path",{d:"M12 2.5l1.6 5 5 1.6-5 1.6-1.6 5-1.6-5-5-1.6 5-1.6zM19 14l.8 2.7L22.5 17.5l-2.7.9-.8 2.6-.9-2.6-2.6-.9 2.6-.8zM5 15l.7 2.3L8 18l-2.3.7L5 21l-.7-2.3L2 18l2.3-.7z"}]],
  card:[["rect",{x:2.5,y:5,width:19,height:14,rx:3}],["path",{d:"M2.5 10h19M15.5 15.5h3.5"}]],
  list:[["path",{d:"M4 7h13M14 3.8L17.2 7 14 10.2M20 17H7M10 13.8L6.8 17 10 20.2"}]],
  subscription:[["path",{d:"M4 17.5L3 7l6 4.2L12 4.5l3 6.7L21 7l-1 10.5z"}],["path",{d:"M5 21h14"}]],
  globe:[["circle",{cx:12,cy:12,r:9}],["path",{d:"M12 3c2.6 2.6 3.9 5.7 3.9 9s-1.3 6.4-3.9 9c-2.6-2.6-3.9-5.7-3.9-9S9.4 5.6 12 3zM3.6 9h16.8M3.6 15h16.8"}]],
  lock:[["rect",{x:5,y:11,width:14,height:9.5,rx:2.8}],["path",{d:"M8 11V8a4 4 0 0 1 8 0v3"}],["circle",{cx:12,cy:15,r:1.3}],["path",{d:"M12 16.3v2"}]],
  passkey:[["path",{d:"M3.5 10.5a8.5 8.5 0 0 1 17 0c0 3.5-.6 6.2-1.7 8.5"}],["path",{d:"M6 14c.4-1.2.5-2.2.5-3.5a5.5 5.5 0 0 1 11 0c0 4.1-.9 7.2-3 10"}],["path",{d:"M3.7 17.5c.6-1 1-2.1 1.1-3.1"}],["path",{d:"M9.5 10.5a2.5 2.5 0 0 1 5 0c0 3.8-1.1 6.9-3.5 9.7"}],["path",{d:"M12 10.5c0 3.1-.8 5.6-2.7 7.8"}]],
  document:[["path",{d:"M6.5 3H14l4 4v14H6.5z"}],["path",{d:"M14 3v4h4M9.8 12h4.7M9.8 15.8h4.7M9.8 19.4h2.8"}]]
};
function settingsIcon(name){
  const span=el("span","settings-icon icon-"+name);span.dataset.icon=name;
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  for(const [tag,attrs] of settingsIconPaths[name]||[]){
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    svg.append(node);
  }
  span.append(svg);return span;
}
function strokeIcon(paths,cls=""){
  const span=el("span",cls);span.setAttribute("aria-hidden","true");
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  for(const [tag,attrs] of paths){
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    svg.append(node);
  }
  span.append(svg);return span;
}
function settingsRow(label,value,action,icon,verified=false){
  const r=row(label,value,action);r.classList.add("settings-row");
  const labelBox=append(el("div","settings-label"),settingsIcon(icon),r.querySelector("strong"));
  r.prepend(labelBox);
  labelBox.firstChild.setAttribute("aria-hidden","true");
  // Verified email/phone: blue check badge instead of the chevron.
  if(verified){const badge=el("span","verified-check","✓");badge.setAttribute("aria-label",t("موثّق","Verified"));append(r,badge)}
  else if(action)append(r,el("span","row-chevron"));
  return r;
}
function passkeyId(value){return /^[A-Za-z0-9_=-]{8,1024}$/.test(value||"")?value:null}
function parsePasskey(item){
  if(!item||typeof item!=="object")return null;
  const id=passkeyId(item.id);
  if(!id||typeof item.createdAt!=="string"||!Number.isFinite(Date.parse(item.createdAt)))return null;
  return {id,createdAt:item.createdAt,lastUsedAt:typeof item.lastUsedAt==="string"&&Number.isFinite(Date.parse(item.lastUsedAt))?item.lastUsedAt:"",label:typeof item.label==="string"?item.label.trim():""};
}
function passkeySetting(){
  const label=t("التحقق بالجهاز","Device verification");
  const row=settingsRow(label,"",null,"passkey");
  row.classList.add("passkey-setting");
  const known=Array.isArray(passkeys),enabled=known&&passkeys.length>0;
  const toggle=btn("",()=>{
    if(!known||passkeyBusy)return;
    // The switch reflects whether the account has a verified passkey. An
    // additional device can enroll directly even when another key exists.
    // Payment verification is mandatory: never toggle it off locally.
    void registerPasskey();
  },"card-switch");
  toggle.setAttribute("role","switch");toggle.setAttribute("aria-label",label);
  toggle.setAttribute("aria-checked",String(enabled));toggle.disabled=!known||passkeyBusy;
  toggle.setAttribute("aria-description",enabled?t("اضغط لإضافة جهاز آخر؛ التحقق مطلوب للموافقة على الدفع","Press to add another device; payment verification is required"):t("فعّل التحقق بوسيلة الأمان المتاحة على جهازك","Set up verification using your device’s available security method"));
  toggle.append(el("span","switch-knob"));
  if(enabled){
    const manage=btn(t("الأجهزة","Devices"),showPasskeys,"passkey-manage");
    manage.setAttribute("aria-label",t("إدارة أجهزة التحقق","Manage verification devices"));
    manage.disabled=passkeyBusy;
    row.querySelector(".value").append(manage);
  }
  row.append(toggle);
  return row;
}
function loadPasskeys(force=false){
  if(!profile||passkeysLoading||(!force&&(passkeys!==null||passkeysError)))return;
  const account=profile;
  passkeysLoading=true;
  walletRequest("/api/wallet/passkeys").then(payload=>{
    if(profile!==account)return;
    if(!Array.isArray(payload)||payload.length>20)throw Error();
    const next=payload.map(parsePasskey);
    if(next.some(item=>!item))throw Error();
    passkeys=next;passkeysError=false;
  }).catch(()=>{if(profile===account){passkeys=null;passkeysError=true}}).finally(()=>{passkeysLoading=false;if(profile===account&&page()==="profile")render()});
}
function showPasskeys(){
  if(!passkeys&&!passkeysError)loadPasskeys();
  const rows=(passkeys||[]).map(item=>{
    const line=row(item.label||t("هذا الجهاز","This device"),paymentWhen(item.createdAt));
    line.classList.add("passkey-row");
    if((passkeys||[]).length>1){
      const remove=btn("",()=>deletePasskey(item),"icon-btn passkey-delete");
      remove.setAttribute("aria-label",t("حذف جهاز التحقق","Remove verification device"));
      remove.append(strokeIcon([["path",{d:"M5 7h14"}],["path",{d:"M9 7V5h6v2"}],["path",{d:"M8 7l.8 12h6.4L16 7"}]],"passkey-delete-icon"));
      line.append(remove);
    }
    return line;
  });
  const list=rows.length?group(...rows):el("p","muted",t("لا توجد أجهزة مسجّلة","No verification devices registered"));
  sheet(t("أجهزة التحقق","Verification devices"),passkeys?.length?t("التحقق بالجهاز مطلوب للموافقة على الدفع","Device verification is required for payment approval"):"",[list],{native:true});
  modal?.querySelector("h2")?.setAttribute("dir",lang==="ar"?"rtl":"ltr");
}
async function registerPasskey(){
  if(passkeyBusy)return;
  const credentials=navigator.credentials;
  if(typeof credentials?.create!=="function"){toast(t("التحقق بالجهاز غير متاح في هذا المتصفح. جرّب متصفحًا أو جهازًا يدعم مفاتيح المرور","Device verification is unavailable in this browser. Try a browser or device that supports passkeys"));return}
  passkeyBusy=true;
  const account=profile;if(page()==="profile"&&!modal)render();
  try{
    // Add a credential without replacing any earlier device. The server requires
    // user verification and supplies the exclude list and challenge.
    const options=await walletRequest("/api/wallet/passkeys/register/options",{method:"POST",data:{}});
    if(profile!==account||page()!=="profile")return;
    let created;
    try{created=await credentials.create({publicKey:decodeCreationOptions(options)})}
    catch(error){
      if(profile!==account)return;
      if(error?.name==="InvalidStateError"){toast(t("وسيلة التحقق المختارة مسجّلة مسبقًا. استخدم جهازًا آخر إذا رغبت بإضافته","The selected verification method is already registered. Use another device if you want to add it"));return}
      if(approvalWebAuthnCancel(error)){toast(t("لم يتم التحقق، حاول مرة ثانية","Verification failed, try again"));return}
      if(error?.name==="NotSupportedError"||error?.name==="SecurityError"){toast(t("لا يدعم هذا المتصفح التحقق بالجهاز. جرّب متصفحًا آخر","This browser does not support device verification. Try another browser"));return}
      throw error
    }
    if(!created||profile!==account){if(profile===account)toast(t("لم يتم التحقق، حاول مرة ثانية","Verification failed, try again"));return}
    const verified=await walletRequest("/api/wallet/passkeys/register/verify",{method:"POST",data:{credential:credentialJson(created)}});
    if(profile!==account)return;
    if(verified?.ok!==true)throw Error();
    toast(t("تم تفعيل التحقق بالجهاز","Device verification enabled"));
    passkeys=null;passkeysError=false;loadPasskeys(true);
  }catch(error){
    toast(error?.code||error?.status?apiErrorMessage(error):t("تعذر تفعيل التحقق بالجهاز، حاول من جديد","Could not enable device verification, try again"));
  }finally{passkeyBusy=false;if(profile===account&&page()==="profile"&&!modal)render()}
}
async function deletePasskey(item){
  if(passkeyBusy||!passkeys||passkeys.length<2)return;
  passkeyBusy=true;const account=profile;
  try{
    await walletRequest("/api/wallet/passkeys/"+encodeURIComponent(item.id),{method:"DELETE"});
    if(profile!==account)return;
    passkeys=passkeys.filter(entry=>entry.id!==item.id);
    passkeyBusy=false;closeSheet(false);render();showPasskeys();
  }catch(error){toast(error?.code||error?.status?apiErrorMessage(error):t("تعذر حذف البصمة، حاول من جديد","Could not delete the passkey, try again"))}
  finally{passkeyBusy=false}
}
function profileScreen(){
  if(!profile){if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}go("login",true);return}
  const fullName=profile?.fullName||"—";
  const email=profile?.email||t("إضافة بريد إلكتروني","Add email");
  const pendingPhone=profile?.pendingPhone||null;
  const phoneVerified=profile?.phoneVerified===true;
  const phoneDisplay=pendingPhone?(pendingPhone.startsWith("+966")?"0"+pendingPhone.slice(4):pendingPhone):profile?.phone?String(profile.phone).replace(/^\+?966\s*/, "0"):t("غير مربوط","Not linked");
  const phoneRow=settingsRow(t("رقم الجوال","Phone"),"\u2066"+phoneDisplay+"\u2069",phoneVerified?()=>toast(t("رقم الجوال موثّق ولا يمكن تغييره","Verified mobile number cannot be changed")):!pendingPhone||!pendingPhone.startsWith("+966")?addPhone:null,"phone",phoneVerified&&!pendingPhone);
  phoneRow.classList.add("phone-row");
  const phoneValue=phoneRow.querySelector(".value");
  const phoneDescription=el("small","phone-description",pendingPhone?.startsWith("+966")?t("بانتظار التفعيل","Awaiting activation"):phoneVerified?t("مفعّل","Active"):"");
  if(phoneDescription.textContent)phoneValue.append(phoneDescription);
  if(pendingPhone&&pendingPhone.startsWith("+966")){
    const activate=btn(t("تفعيل","Activate"),()=>startPhoneLink(pendingPhone),"phone-activate");
    activate.setAttribute("aria-label",t("تفعيل رقم الجوال","Activate mobile number"));
    phoneValue.append(activate);
  }
  const pic=btn("",chooseAvatar,"identity");pic.setAttribute("aria-label",t("تغيير الصورة الشخصية","Change profile avatar"));pic.append(avatar(profile?.avatar?.id),el("span","avatar-edit","⋯"));
  const heading=append(el("header","profile-header"),pic);heading.setAttribute("aria-label",t("الملف الشخصي","Profile"));
  root.append(heading);
  loadPasskeys();
  root.append(
    group(settingsRow(t("الاسم","Name"),fullName,editName,"person"),settingsRow(t("البريد الإلكتروني","Email"),"\u2066"+email+"\u2069",editEmail,"mail",profile?.emailVerified===true),phoneRow),
    group(settingsRow(t("وكلاء الذكاء الاصطناعي","AI Agents"),"",()=>go("agents"),"agents"),settingsRow(t("البطاقات","Cards"),"",()=>go("cards"),"card"),settingsRow(t("العمليات","Transactions"),"",()=>go("transactions"),"list"),settingsRow(t("الاشتراكات","Subscriptions"),"",()=>go("subscriptions"),"subscription")),
    group(passkeySetting(),settingsRow(t("اللغة","Language"),t("العربية","English"),showLanguage,"globe"),settingsRow(t("سياسة الخصوصية","Privacy policy"),"",()=>legal("privacy"),"lock"),settingsRow(t("الشروط والأحكام","Terms & conditions"),"",()=>legal("terms"),"document")),
    spacer());
  if(!available())return;
  root.append(actions(secondary(t("تسجيل الخروج","Sign out"),()=>sheet(t("تسجيل الخروج","Sign out"),t("هل أنت متأكد من تسجيل الخروج؟","Are you sure you want to sign out?"),[primary(t("تسجيل الخروج","Sign out"),async()=>{try{await walletRequest("/api/auth/logout",{method:"POST"});clearAccountState();go("login")}catch{noService()}}),secondary(t("إلغاء","Cancel"),()=>closeSheet())])),btn(t("حذف الحساب","Delete account"),()=>requestAccountDeletion(),"text-danger account-delete")))
}
const mcpUrl="https://mcp.repay.sa/mcp";
const agentCatalog=[
  ["ChatGPT","openai","https://chatgpt.com/plugins"],
  ["Claude","claude-color","https://claude.ai/customize/connectors"],
  ["Muse","muse-color","https://muse.ai/"],
  ["Gemini","gemini-color","https://gemini.google.com/customize/connectors"],
  ["Grok","grok","https://grok.com/connectors"],
  ["Other",null,null]
];
let agentConnections=null,agentConnectionsLoaded=false,agentConnectionsMissing=false,agentConnectionsLoading=false;
function agentNameKey(value){return String(value||"").trim().toLowerCase()}
function catalogAgentName(clientName){const key=agentNameKey(clientName);return agentCatalog.find(([name])=>name!=="Other"&&agentNameKey(name)===key)?.[0]||null}
const agentMarkPaths={
  link:[["path",{d:"M10 13a5 5 0 0 0 7.1.1l1.8-1.8a5 5 0 0 0-7.1-7.1L10.5 5.5"}],["path",{d:"M14 11a5 5 0 0 0-7.1-.1L5.1 12.7a5 5 0 0 0 7.1 7.1L13.5 18.5"}]],
  linked:[["path",{d:"M5 12.5l4.2 4.2L19 7"}]],
  unlink:[["path",{d:"M9 15l-2.2 2.2a3.6 3.6 0 0 1-5.1-5.1L4 10"}],["path",{d:"M15 9l2.2-2.2a3.6 3.6 0 0 1 5.1 5.1L20 14"}],["path",{d:"M4 4l16 16"}]]
};
function agentMark(kind){
  const span=el("span","agent-mark agent-mark-"+kind);span.setAttribute("aria-hidden","true");
  const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
  svg.setAttribute("viewBox","0 0 24 24");svg.setAttribute("aria-hidden","true");
  for(const [tag,attrs] of agentMarkPaths[kind]||[]){
    const node=document.createElementNS(ns,tag);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    svg.append(node);
  }
  span.append(svg);return span;
}
async function copyMcpUrl(announce=true){
  try{
    if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(mcpUrl);
    else throw Error("clipboard");
    if(announce)toast(t("تم نسخ الرابط","Link copied"));
    return true;
  }catch{
    toast(t("تعذر نسخ الرابط","Could not copy the link"));
    return false;
  }
}
function openAgentLinkSheet(name,home){
  const heading=t("ربط "+name,"Link "+name);
  const line=home
    ?t("نسخنا الرابط، الصقه في "+name+" واضغط سماح","We copied the link. Paste it in "+name+" and tap Allow")
    :t("نسخنا الرابط، الصقه في الموصّل واضغط سماح","We copied the link. Paste it in the connector and tap Allow");
  const url=el("p","agent-link-url",mcpUrl);
  url.dir="ltr";
  const copy=btn(t("نسخ","Copy"),()=>copyMcpUrl(),"link-button agent-link-copy");
  const content=[el("p","agent-link-line",line),url,copy];
  if(home)content.push(primary(t("افتح "+name,"Open "+name),()=>window.open(home,"_blank","noopener")));
  sheet(heading,null,content,{native:true});
  copyMcpUrl(false);
}
function disconnectAgent(connection){
  confirm(t("فصل الوكيل؟","Disconnect agent?"),String(connection.clientName||""),t("فصل","Disconnect"),async()=>{
    try{
      await walletRequest("/api/wallet/agents/connections/"+encodeURIComponent(connection.id),{method:"DELETE"});
      agentConnections=(agentConnections||[]).filter(item=>item.id!==connection.id);
      closeSheet(false);render();toast(t("تم فصل الوكيل","Agent disconnected"));
    }catch(e){toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر فصل الوكيل","Could not disconnect the agent"))}
  },{native:true});
}
function loadAgentConnections(){
  if(agentConnectionsLoaded||agentConnectionsLoading||!profile)return;
  agentConnectionsLoading=true;
  walletRequest("/api/wallet/agents/connections").then(rows=>{
    if(!Array.isArray(rows)||rows.some(row=>!row||typeof row.id!=="string"||typeof row.clientName!=="string"))throw Error();
    agentConnections=rows;agentConnectionsMissing=false;
  }).catch(e=>{
    agentConnections=[];agentConnectionsMissing=e?.status===404;
  }).finally(()=>{agentConnectionsLoaded=true;agentConnectionsLoading=false;if(page()==="agents")render()});
}
function agentsScreen(){
  if(!profile){go("login",true);return}
  loadAgentConnections();
  root.append(nav("profile"),title(t("وكلاء الذكاء الاصطناعي","AI Agents")));
  const grid=el("section","agent-grid");
  const connections=agentConnectionsMissing?[]:agentConnections||[];
  for(const [name,icon,home] of agentCatalog){
    const linked=name==="Other"?connections.some(item=>!catalogAgentName(item.clientName)):connections.some(item=>agentNameKey(item.clientName)===agentNameKey(name));
    const tile=btn("",()=>openAgentLinkSheet(name,home),"agent-tile");
    const status=linked?t("مربوط","Connected"):t("ربط","Link");
    tile.setAttribute("aria-label",name+" "+status);
    const art=icon?image("/assets/agents/"+icon+".svg","agent-logo"):el("span","agent-new-icon","+");
    if(!icon)art.setAttribute("aria-hidden","true");
    const label=el("span","agent-name",name);label.dir="ltr";label.setAttribute("lang","en");
    const mark=agentMark(linked?"linked":"link");mark.classList.add(linked?"agent-linked":"agent-unlinked");
    append(tile,art,label,mark);
    grid.append(tile);
  }
  root.append(grid);
  if(!agentConnectionsMissing&&connections.length){
    const list=el("section","agent-connections");
    for(const connection of connections){
      const row=el("div","agent-connection");
      const copy=append(el("div","stack"),el("strong","",connection.clientName));
      const disconnect=btn("",()=>disconnectAgent(connection),"icon-btn agent-disconnect");
      disconnect.setAttribute("aria-label",t("فصل","Disconnect"));
      disconnect.append(agentMark("unlink"));
      append(row,copy,disconnect);list.append(row);
    }
    root.append(list);
  }
}
const consentAgentLogos={chatgpt:"openai",openai:"openai",claude:"claude-color","claude-color":"claude-color",gemini:"gemini-color","gemini-color":"gemini-color",grok:"grok",muse:"muse-color","muse-color":"muse-color"};
const consentPointIcons={
  card:[["rect",{x:2.5,y:5,width:19,height:14,rx:3}],["path",{d:"M2.5 10h19M15.5 15.5h3.5"}]],
  approve:[["path",{d:"M5 12.5l4.2 4.2L19 7"}]],
  shield:[["path",{d:"M12 3.2l7.2 2.6v5.4c0 4.4-2.9 7.5-7.2 9.1-4.3-1.6-7.2-4.7-7.2-9.1V5.8z"}]],
  lock:[["rect",{x:5,y:11,width:14,height:9.5,rx:2.8}],["path",{d:"M8 11V8a4 4 0 0 1 8 0v3"}]],
  check:[["circle",{cx:12,cy:12,r:8.2}],["path",{d:"M8.4 12.2l2.4 2.4 4.8-5"}]],
  ban:[["circle",{cx:12,cy:12,r:8.2}],["path",{d:"M7.4 7.4l9.2 9.2"}]]
};
function consentAgentLogo(request){
  if(!request||request.agentVerified===false)return null;
  const key=String(request.agentKey||request.clientName||"").trim().toLowerCase();
  return consentAgentLogos[key]||null;
}
function oauthConsentLogos(request){
  const row=el("div","oauth-consent-logos");
  const repay=append(el("span","oauth-consent-logo"),image("/assets/repay-logo.png","","RePay"));
  const link=strokeIcon([["path",{d:"M10 13a5 5 0 0 0 7.1.1l1.8-1.8a5 5 0 0 0-7.1-7.1L10.5 5.5"}],["path",{d:"M14 11a5 5 0 0 0-7.1-.1L5.1 12.7a5 5 0 0 0 7.1 7.1L13.5 18.5"}]],"oauth-consent-link");
  const logo=consentAgentLogo(request);
  const agent=el("span","oauth-consent-logo"+(logo?"":" oauth-consent-logo-generic"));
  if(logo)agent.append(image("/assets/agents/"+logo+".svg","",request.clientName||""));
  else agent.append(strokeIcon([["circle",{cx:12,cy:8,r:3.2}],["path",{d:"M5.5 19c.8-3.4 3.3-5.2 6.5-5.2s5.7 1.8 6.5 5.2"}],["path",{d:"M16.8 4.8h2.4M18 3.6v2.4"}]],"oauth-consent-generic"));
  append(row,repay,link,agent);
  return row;
}
function oauthConsentPoints(){
  const points=[
    ["card",t("يشوف نوع بطاقاتك وآخر 4 أرقام فقط","Sees only your card type and last 4 digits")],
    ["approve",t("يطلب دفع وتوافق عليه أنت كل مرة","Requests a payment that you approve each time")],
    ["shield",t("نعالج بيانات البطاقات البنكية وفقًا لمعيار أمان بيانات صناعة بطاقات الدفع (PCI DSS)","We process bank card data according to the Payment Card Industry Data Security Standard (PCI DSS)")],
    ["lock",t("معلومات البطاقة آمنة، ولن يتم مشاركتها مع أي طرف","Card information is secure and will not be shared with any party")],
    ["check",t("جميع البيانات محمية","All data is protected")],
    ["ban",t("نؤكد على عدم بيع معلومات بطاقتك","We confirm that your card information is never sold")]
  ];
  const list=el("section","oauth-consent-points");
  for(const [icon,label] of points){
    const card=append(el("article","oauth-consent-point"),strokeIcon(consentPointIcons[icon],"oauth-consent-point-icon"),el("p","",label));
    list.append(card);
  }
  return list;
}
function oauthConsentScreen(){
  const requestId=oauthRequestId();
  if(!requestId){root.append(nav("profile"),title(t("طلب الربط","Connection request")),note(t("انتهت صلاحية الطلب أو لم يعد متاحًا","This request expired or is unavailable")));return}
  if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}
  if(!profile){rememberOauthReturn();go("login",true);return}
  if(!oauthConsent&&!oauthConsentError&&!oauthConsentLoading){
    oauthConsentLoading=true;
    walletRequest("/api/wallet/oauth/requests/"+encodeURIComponent(requestId)).then(r=>{
      if(!r||r.requestId!==requestId||typeof r.clientName!=="string"||typeof r.redirectHost!=="string"||!Array.isArray(r.scopes))throw Error();
      if(r.expiresAt&&Date.parse(r.expiresAt)<=Date.now()){oauthConsentError="expired";return}
      oauthConsent=r;
    }).catch(e=>{oauthConsentError=e?.status===404||e?.status===410||e?.code==="expired"?"expired":"error"}).finally(()=>{oauthConsentLoading=false;if(page()==="oauth-consent")render()});
  }
  const panel=el("div","oauth-consent");
  const scroll=el("div","oauth-consent-scroll");
  panel.append(scroll);
  root.append(panel);
  if(!oauthConsent){
    scroll.append(note(oauthConsentError==="expired"?t("انتهت صلاحية الطلب أو لم يعد متاحًا","This request expired or is unavailable"):oauthConsentError?t("تعذر تحميل طلب الربط، حاول من جديد","Could not load this connection request, try again"):t("جارٍ تحميل طلب الربط…","Loading connection request…")));
    return;
  }
  const name=oauthConsent.clientName;
  scroll.append(oauthConsentLogos(oauthConsent),title(t(name+" يطلب الربط بمحفظتك",name+" wants to connect to your wallet")));
  const details=append(el("section","oauth-consent-details"),
    append(el("div","oauth-consent-row"),el("strong","",t("الوكيل","Agent")),el("span","",name)),
    append(el("div","oauth-consent-row"),el("strong","",t("الموقع","Site")),el("span","",oauthConsent.redirectHost)));
  const decide=async decision=>{
    if(oauthConsentBusy)return;
    oauthConsentBusy=true;
    try{
      const result=await walletRequest("/api/wallet/oauth/requests/"+encodeURIComponent(requestId)+"/decision",{method:"POST",data:{decision}});
      if(typeof result?.redirectUrl!=="string"||!/^https:\/\//i.test(result.redirectUrl))throw Error();
      location.assign(result.redirectUrl);
    }catch(e){
      if(e?.status===404||e?.status===410||e?.code==="expired"){oauthConsent=null;oauthConsentError="expired";render();return}
      toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تسجيل القرار","Unable to record decision"));
    }finally{oauthConsentBusy=false}
  };
  scroll.append(details,oauthConsentPoints());
  panel.append(append(el("div","approval-actions oauth-consent-actions"),secondary(t("رفض","Deny"),()=>decide("deny")),primary(t("سماح","Allow"),()=>decide("allow"))));
}
const fixtures=[{id:"visa",brand:"Visa",last4:"4242"},{id:"mada",brand:"mada",last4:"0002"},{id:"mastercard",brand:"Mastercard",last4:"4444"}];
// Only these published test PANs may be added. The PAN itself never
// leaves the device: the backend receives only the fixture id, so no
// real card number, expiry, or CVV is ever sent or stored. The mada
// number is the published Amazon Payment Services mada test card
// (Luhn-valid, last4 matches the mada fixture); 9682081000000002 was
// rejected because it fails Luhn.
function cardTile(card){const logo=image("/assets/networks/"+card.brand.toLowerCase()+".svg","network-logo",card.brand);return append(el("div","card-tile"),logo,el("small","",("XXXX "+card.last4)))}
function ensureVaultStatus(){
  if(vaultStatusLoaded)return Promise.resolve(vaultEnabled);
  if(!vaultStatusPromise){
    vaultStatusPromise=walletRequest("/api/wallet/vault/status").then(r=>{vaultEnabled=r?.enabled===true}).catch(()=>{vaultEnabled=false}).finally(()=>{vaultStatusLoaded=true;vaultStatusPromise=null});
  }
  return vaultStatusPromise;
}
function parseVaultCards(r){
  if(!r||!Array.isArray(r.cards)||r.cards.length>8)throw Error();
  const cards=r.cards.map(c=>{
    if(!c||!/^[a-f0-9]{32}$/.test(c.id)||!/^[0-9]{4}$/.test(String(c.last4||"")))throw Error();
    if("number" in c||"pan" in c||"cvv" in c||"cvc" in c)throw Error();
    if("agentEnabled" in c&&typeof c.agentEnabled!=="boolean")throw Error();
    return {id:c.id,brand:typeof c.brand==="string"?c.brand:"",last4:String(c.last4),expiryMonth:c.expiryMonth,expiryYear:c.expiryYear,isPrimary:false,agentEnabled:c.agentEnabled===true,isTest:false,nickname:null,vault:true};
  });
  if(new Set(cards.map(c=>c.id)).size!==cards.length)throw Error();
  if(cards[0])cards[0].isPrimary=true;
  return cards;
}
function leaveApproval(path){
  const target=path+"?lang="+encodeURIComponent(lang);
  if(typeof location.replace==="function")location.replace(target);
  else location.href=target;
}
function clearVaultPayment(){
  vaultPayment=null;vaultPaymentError=false;vaultPaymentLoading=false;
  vaultChallenge=null;vaultChallengeError=false;vaultChallengeLoading=false;vaultChallengeCode="";
  vaultApprovalCvv="";vaultApprovalCvvError="";vaultApprovalPasskeyNote="";vaultApprovalCardError="";vaultApprovalBusy=false;
  if(vaultPaymentTimer!==null){clearTimeout(vaultPaymentTimer);vaultPaymentTimer=null}
  if(vaultPollTimer!==null){clearTimeout(vaultPollTimer);vaultPollTimer=null}
  if(approvalReturnTimer!==null){clearTimeout(approvalReturnTimer);approvalReturnTimer=null}
  approvalBiometricNote=false;
}
function approvalVerifyPath(id){return "/approval/"+id+"/verify/"}
function needsCustomerAction(payment){return payment?.status==="needs_customer_action"}
function approvalOpen(payment){return payment?.status==="pending"||payment?.status==="needs_cvv"}
function approvalCvvRequired(){return true}
function approvalPayBrand(){return selectedApprovalCard()?.brand||vaultPayment?.brand||""}
function approvalCardDisabled(){
  const chosen=selectedApprovalCard();
  if(chosen)return chosen.agentEnabled!==true;
  if(approvalCardId())return false;
  if(vaultPayment&&typeof vaultPayment.agentEnabled==="boolean")return vaultPayment.agentEnabled!==true;
  const bound=validCardId(vaultPayment?.cardId);
  const card=bound&&savedCards?savedCards.find(item=>item.id===bound):null;
  return card?card.agentEnabled!==true:false;
}
function approvalCvvLength(brand){return String(brand||"").toLowerCase()==="amex"?4:3}
function approvalCvvDigits(value){return RePay.digits(value).replace(/\D/g,"").slice(0,4)}
function validApprovalCvv(value,brand){const digits=approvalCvvDigits(value);return digits.length===approvalCvvLength(brand)}
function approvalCvvMessage(brand){return approvalCvvLength(brand)===4?t("أدخل رمز الأمان المكوّن من ٤ أرقام","Enter the 4-digit CVV"):t("أدخل رمز الأمان المكوّن من ٣ أرقام","Enter the 3-digit CVV")}
function paintApprovalCvvNote(){const note=document.querySelector("[data-approval-note='1']");if(!note)return;if(!note.dataset.approvalNoteDefault)note.dataset.approvalNoteDefault=note.textContent;note.textContent=vaultApprovalCvvError||vaultApprovalCardError||vaultApprovalPasskeyNote||note.dataset.approvalNoteDefault}
function validCardId(id){return /^[a-f0-9]{32}$/.test(id||"")?id:null}
function approvalCardId(){return validCardId(new URLSearchParams(location.search).get("cardId"))}
function approvalBoundCardId(){return approvalCardId()||validCardId(vaultPayment?.cardId)}
function cardPickerMode(){return page()==="cards"&&new URLSearchParams(location.search).get("select")==="1"}
function cardPickerReturnId(){const ret=new URLSearchParams(location.search).get("return")||"";const path=ret.match(/^\/approval\/([a-f0-9]{32})\/?$/);if(path)return path[1];try{const url=new URL(ret,"https://wallet.example");if(url.pathname.replace(/\/$/,"")==="/approval"){const id=url.searchParams.get("id");if(/^[a-f0-9]{32}$/.test(id||""))return id}}catch{}return null}
function selectedApprovalCard(){const id=approvalCardId();return id&&savedCards?savedCards.find(card=>card.id===id)||null:null}
function approvalBrandLabel(brand){const key=String(brand||"");if(key==="Visa")return lang==="ar"?"فيزا":"Visa";if(key==="Mastercard")return "Mastercard";if(key==="mada")return lang==="ar"?"مدى":"mada";return key||t("بطاقة","Card")}
function unknownDecisionField(error){const code=String(error?.code||"").toLowerCase();return error?.status===400&&(code==="unknown_field"||code==="unknown field"||/unknown field/.test(code)||error?.field==="cardId"&&code!=="card_not_allowed")}
function showApprovalPasskeyNote(text){vaultApprovalPasskeyNote=text||"";const message=document.querySelector(".approval-passkey-message");if(message){message.hidden=!vaultApprovalPasskeyNote;message.textContent=vaultApprovalPasskeyNote}paintApprovalCvvNote()}
function approvalText(value){if(value==null)return null;const text=String(value).trim();return text||null}
function approvalWebAuthnFail(){const error=Error("webauthn");error.webauthn=true;return error}
function approvalWebAuthnCancel(error){return error?.name==="NotAllowedError"||error?.name==="AbortError"}
function approvalBackendMissing(error){return error?.status===404}
function b64urlToBuffer(value){const text=String(value||"").replace(/-/g,"+").replace(/_/g,"/");const padded=text+"=".repeat((4-text.length%4)%4);const binary=atob(padded);const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);return bytes.buffer}
function bufferToB64url(value){const bytes=value instanceof ArrayBuffer||Object.prototype.toString.call(value)==="[object ArrayBuffer]"?new Uint8Array(value):ArrayBuffer.isView(value)?new Uint8Array(value.buffer,value.byteOffset,value.byteLength):new Uint8Array(value||[]);let binary="";for(const byte of bytes)binary+=String.fromCharCode(byte);return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/g,"")}
function publicKeyCredentialApi(){return typeof PublicKeyCredential!=="undefined"?PublicKeyCredential:window.PublicKeyCredential}
function decodeCreationOptions(json){const source=json?.publicKey||json||{};const api=publicKeyCredentialApi();if(typeof api?.parseCreationOptionsFromJSON==="function")return api.parseCreationOptionsFromJSON(source);const options={...source,challenge:b64urlToBuffer(source.challenge),user:{...source.user,id:b64urlToBuffer(source.user?.id)}};if(Array.isArray(source.excludeCredentials))options.excludeCredentials=source.excludeCredentials.map(item=>({...item,id:b64urlToBuffer(item.id)}));return options}
function decodeRequestOptions(json){const source=json?.publicKey||json||{};const api=publicKeyCredentialApi();if(typeof api?.parseRequestOptionsFromJSON==="function")return api.parseRequestOptionsFromJSON(source);const options={...source,challenge:b64urlToBuffer(source.challenge)};if(Array.isArray(source.allowCredentials))options.allowCredentials=source.allowCredentials.map(item=>({...item,id:b64urlToBuffer(item.id)}));return options}
function credentialJson(credential){if(typeof credential?.toJSON==="function")return credential.toJSON();const json={id:credential.id,rawId:bufferToB64url(credential.rawId),type:credential.type,authenticatorAttachment:credential.authenticatorAttachment||null,clientExtensionResults:credential.getClientExtensionResults?.()||{}};if(credential.response?.attestationObject)json.response={clientDataJSON:bufferToB64url(credential.response.clientDataJSON),attestationObject:bufferToB64url(credential.response.attestationObject),transports:credential.response.getTransports?.()||[]};else json.response={clientDataJSON:bufferToB64url(credential.response.clientDataJSON),authenticatorData:bufferToB64url(credential.response.authenticatorData),signature:bufferToB64url(credential.response.signature),userHandle:credential.response.userHandle?bufferToB64url(credential.response.userHandle):null};return json}
async function approvalWebAuthn(){
  const credentials=navigator.credentials;
  if(vaultPayment?.passkeyRegistered!==true){
    showApprovalPasskeyNote(t("فعّل التحقق بالوجه أو البصمة لأول مرة","Turn on face or fingerprint verification for the first time"));
    let options;
    try{options=await walletRequest("/api/wallet/passkeys/register/options",{method:"POST",data:{}})}
    catch(error){if(approvalBackendMissing(error)){showApprovalPasskeyNote(t("التحقق بالبصمة غير متاح الآن، حاول مرة ثانية","Fingerprint verification is unavailable, try again"));throw approvalWebAuthnFail()}throw error}
    if(typeof credentials?.create!=="function")throw approvalWebAuthnFail();
    let created;
    try{created=await credentials.create({publicKey:decodeCreationOptions(options)})}
    catch(error){throw approvalWebAuthnFail()}
    if(!created)throw approvalWebAuthnFail();
    let verified;
    try{verified=await walletRequest("/api/wallet/passkeys/register/verify",{method:"POST",data:{credential:credentialJson(created)}})}
    catch(error){if(error?.status===400&&(error.code==="webauthn_required"||error.code==="webauthn_invalid"))throw approvalWebAuthnFail();throw error}
    if(verified&&verified.ok===false)throw approvalWebAuthnFail();
    vaultPayment.passkeyRegistered=true;
  }
  let request;
  const cardId=approvalBoundCardId();
  try{request=await walletRequest("/api/wallet/approvals/"+pendingTransfer+"/assertion-options",{method:"POST",data:cardId?{cardId}:{}})}
  catch(error){if(approvalBackendMissing(error)){showApprovalPasskeyNote(t("التحقق بالبصمة غير متاح الآن، حاول مرة ثانية","Fingerprint verification is unavailable, try again"));throw approvalWebAuthnFail()}throw error}
  if(typeof credentials?.get!=="function")throw approvalWebAuthnFail();
  let assertion;
  try{assertion=await credentials.get({publicKey:decodeRequestOptions(request)})}
  catch(error){throw approvalWebAuthnFail()}
  if(!assertion)throw approvalWebAuthnFail();
  return credentialJson(assertion);
}
function openCustomerAction(payment){
  const id=pendingTransfer;
  if(!id)return;
  const action=typeof payment?.actionUrl==="string"?payment.actionUrl.trim():"";
  if(/^https?:\/\//i.test(action)||action.startsWith("/")){location.replace(action);return}
  location.replace(approvalVerifyPath(id));
}
function pollVaultPayment(){
  if(vaultPollTimer!==null){clearTimeout(vaultPollTimer);vaultPollTimer=null}
  if(!pendingTransfer||page()!=="approval")return;
  vaultPollTimer=setTimeout(()=>{
    vaultPollTimer=null;
    if(page()!=="approval"||!pendingTransfer)return;
    walletRequest("/api/wallet/approvals/"+pendingTransfer).then(r=>{
      if(approvalDecision){
        if(r&&vaultPayment&&r.status&&r.status!=="pending")vaultPayment=Object.assign({},vaultPayment,r);
        if(approvalDecision==="approve"&&!["filled","failed","denied","expired","needs_customer_action"].includes(vaultPayment?.status))pollVaultPayment();
        if(page()==="approval")render();
        return;
      }
      if(r?.status==="expired"){leaveApproval("/expired/");return}
      if(r?.status==="failed"){leaveApproval("/failure/");return}
      if(needsCustomerAction(r)){openCustomerAction(r);return}
      if(r&&vaultPayment)vaultPayment=Object.assign({},vaultPayment,r);
      if(approvalOpen(r)||needsCustomerAction(r))pollVaultPayment();
      else if(page()==="approval")render();
    }).catch(()=>{if(page()==="approval")pollVaultPayment()});
  },2000);
}
// Nicknames are display-only metadata, never payment credentials.
function normalizeCardNickname(value){
  if(value===null||value===undefined)return null;
  if(typeof value!=="string")throw Error("Invalid nickname");
  const name=value.trim();
  if(name.length>40||!/^[\p{L}\p{M}\p{N} ._()'’\-]*$/u.test(name)||(name.match(/\p{Nd}/gu)||[]).length>=7)throw Error("Invalid nickname");
  return name||null;
}
function fetchCards(force=false){
  if(!profile||cardLoading)return;
  if(!force&&(savedCards!==null||cardLoadError))return;
  const account=profile;cardLoading=true;cardLoadError=false;
  ensureVaultStatus().then(()=>{
    if(profile!==account)return;
    return walletRequest(vaultEnabled?"/api/wallet/vault/cards":"/api/wallet/test-cards").then(r=>{
      if(profile!==account)return;
      if(vaultEnabled){
        savedCards=parseVaultCards(r);cardBackend="vault";return;
      }
      if(!r||!Array.isArray(r.cards)||r.cards.length>3||r.cards.some(c=>!c||!fixtures.some(f=>f.brand===c.brand&&f.last4===c.last4)||!/^[a-f0-9]{32}$/.test(c.id)))throw Error();
      // Both backends (vault and legacy) now return isPrimary,
      // agentEnabled, and isTest; when present they must be booleans.
      if(r.cards.some(c=>["isPrimary","agentEnabled","isTest"].some(k=>k in c&&typeof c[k]!=="boolean")))throw Error();
      if(new Set(r.cards.map(c=>c.id)).size!==r.cards.length||new Set(r.cards.map(c=>c.brand)).size!==r.cards.length)throw Error();
      if(r.cards.filter(c=>c.isPrimary).length>1)throw Error();
      cardBackend=r.backend==="vault"?"vault":"legacy";
      savedCards=r.cards.map(c=>({id:c.id,brand:c.brand,last4:c.last4,isPrimary:c.isPrimary===true,agentEnabled:c.agentEnabled===true,isTest:c.isTest!==false,nickname:normalizeCardNickname(c.nickname)}));
    });
  }).catch(e=>{
    if(profile!==account)return;
    cardLoadError=true;
    toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تحميل البطاقات، حاول من جديد","Could not load your cards, try again"));
  }).finally(()=>{cardLoading=false;if(["cards","card-detail","approval"].includes(page()))render()})
}
function cardMutating(){return cardSaving||cardLoading}
async function updateCard(c,operation,enabled){
  if(!profile||cardMutating())return;
  if(c.vault){
    if(operation!=="agent"){
      savedCards=(savedCards||[]).map(card=>operation==="primary"?{...card,isPrimary:card.id===c.id}:card);
      render();return;
    }
    const account=profile;cardSaving=true;render();
    try{
      await walletRequest("/api/wallet/vault/cards/"+c.id,{method:"PATCH",data:{agentEnabled:enabled===true}});
      if(profile!==account)return;
      savedCards=null;cardLoadError=false;
    }catch(e){if(profile===account)toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تحديث البطاقة، حاول من جديد","Could not update the card, try again"))}
    finally{cardSaving=false;if(profile===account&&["cards","card-detail","approval"].includes(page()))render()}
    return;
  }
  const account=profile;cardSaving=true;render();
  try{
    await walletRequest("/api/wallet/test-cards/"+operation,{method:"POST",data:operation==="agent"?{id:c.id,enabled}:{id:c.id}});
    if(profile!==account)return;
    savedCards=null;cardLoadError=false;
  }catch(e){if(profile===account)toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تحديث البطاقة، حاول من جديد","Could not update the card, try again"))}
  finally{cardSaving=false;if(profile===account&&["cards","card-detail"].includes(page()))render()}
}
function beginCardDetails(card){
  history.pushState({cardDetailId:card.id},"",location.href);
  render();window.scrollTo(0,0)
}
function knownCardBrand(brand){return brand==="Visa"||brand==="Mastercard"||brand==="mada"}
function cardName(card){if(!knownCardBrand(card.brand))return card.brand||"";return card.brand==="mada"?t("مدى","mada"):card.brand}
function cardDisplayName(card){return card.nickname||cardName(card)}
function editCardNickname(card){
  if(!profile||cardMutating())return;
  const account=profile,f=field(t("اسم البطاقة","Card name"),"","text",card.nickname||"");
  f.i.maxLength=40;f.i.autocomplete="off";f.i.setAttribute("aria-label",t("اسم البطاقة","Card name"));
  const save=primary(t("حفظ","Save"),async()=>{
    if(cardSaving||profile!==account)return;
    let nickname;
    try{nickname=normalizeCardNickname(f.i.value)}catch{toast(t("اختر اسمًا قصيرًا بلا بيانات بطاقة أو رقم هاتف","Use a short name without card or phone numbers"));return}
    cardSaving=true;save.disabled=true;
    try{
      if(card.vault){
        savedCards=(savedCards||[]).map(c=>c.id===card.id?{...c,nickname}:c);
        cardSaving=false;closeSheet(false);render();toast(t("تم تحديث اسم البطاقة","Card name updated"));return;
      }
      const result=await walletRequest("/api/wallet/test-cards/"+card.id+"/name",{method:"PATCH",data:{nickname}});
      if(profile!==account)return;
      if(!result||!("nickname" in result))throw Error("Invalid nickname response");
      const saved=normalizeCardNickname(result.nickname);
      if(saved!==nickname)throw Error("Invalid nickname response");
      savedCards=(savedCards||[]).map(c=>c.id===card.id?{...c,nickname:saved}:c);
      cardSaving=false;closeSheet(false);render();toast(t("تم تحديث اسم البطاقة","Card name updated"));
    }catch(e){if(profile===account)toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تحديث اسم البطاقة","Could not update card name"))}
    finally{cardSaving=false;save.disabled=false}
  });
  sheet(t("تعديل اسم البطاقة","Edit card name"),t("اسم تعريفي فقط، لا تدخل بيانات بطاقتك أو رقم هاتفك","A label only. Do not enter card details or your phone number"),[f.l,append(el("div","sheet-actions"),save,secondary(t("إلغاء","Cancel"),()=>closeSheet()))],{native:true});
}
function cardListStatus(){
  if(!available()){root.append(note(t("سجل الدخول لعرض بطاقاتك","Sign in to see your cards")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return false}
  if(savedCards!==null)return true;
  if(cardLoadError){
    const retry=secondary(t("إعادة المحاولة","Try again"),()=>{fetchCards(true);render()});
    retry.classList.add("card-retry");
    root.append(el("div","empty card-error",t("تعذر تحميل البطاقات","Could not load your cards")),retry);
    return false;
  }
  fetchCards();
  const loadingState=el("div","empty card-loading",t("جارٍ تحميل البطاقات…","Loading cards…"));
  loadingState.setAttribute("role","status");
  root.append(loadingState);
  return false;
}
function networkLogo(brand){
  const key=String(brand||"").toLowerCase();
  if(["visa","mastercard","mada"].includes(key))return image("/assets/networks/"+key+".svg","network-logo","");
  return image("/assets/wallet-figma/fc1017414bca29e4.svg","network-logo card-brand-fallback","");
}
function approvalAddCardReturn(){const id=cardPickerReturnId()||(/^\/approval\/([a-f0-9]{32})\/?$/.exec(new URLSearchParams(location.search).get("return")||"")||[])[1]||null;return id}
function cardListRow(c){
  const picker=cardPickerMode(),blocked=picker&&c.agentEnabled!==true;
  const b=btn("",()=>{
    if(picker){
      if(blocked)return;
      const approvalId=cardPickerReturnId();
      if(approvalId){history.pushState({},"","/approval/?id="+approvalId+"&cardId="+c.id);render();window.scrollTo(0,0)}
      return;
    }
    beginCardDetails(c);
  },"card-list-row"+(blocked?" card-list-disabled":""));
  b.dataset.cardId=c.id;b.dataset.brand=c.brand;b.dataset.last4=c.last4;
  b.disabled=blocked;
  b.setAttribute("aria-label",cardDisplayName(c)+(c.nickname?" · "+cardName(c):"")+" •••• "+c.last4);
  const art=append(el("span","card-brand-icon"),networkLogo(c.brand));
  const text=append(el("div","stack card-list-copy"),el("strong","",cardDisplayName(c)),c.nickname?el("small","card-network-label",cardName(c)):null,el("small","masked-card","•••• "+c.last4),blocked?el("small","card-agent-hint",t("فعّل الشراء عبر الوكيل لاستخدام هذه البطاقة","Enable agent purchases to use this card")):null);
  append(b,art,text,c.isPrimary?el("span","primary-tag",t("أساسية","Primary")):null,c.isTest?el("span","test-tag",t("تجريبية","Test")):null,blocked?null:el("span","row-chevron"));
  return b;
}
function cardsScreen(){
  const picker=cardPickerMode(),approvalId=picker?cardPickerReturnId():null;
  const addCard=picker&&approvalId&&available()?()=>{history.pushState({},"","/cards/add/?return="+encodeURIComponent("/approval/"+approvalId+"/"));render();window.scrollTo(0,0)}:!picker&&available()?()=>go("add-card"):null;
  root.append(nav("profile",addCard,false,picker&&approvalId?()=>{history.pushState({},"","/approval/?id="+approvalId+(approvalCardId()?"&cardId="+approvalCardId():""));render()}:()=>go("profile")),title(picker?t("اختر بطاقة","Choose a card"):t("البطاقات","Cards")));
  if(!cardListStatus())return;
  const list=savedCards||[];
  if(list.length)root.append(group(...list.map(cardListRow)));
  else root.append(el("div","empty",t("لا توجد بطاقات بعد","No cards yet")));
}
function removeCard(c){
  confirm(t("حذف البطاقة؟","Delete card?"),cardDisplayName(c)+" •••• "+c.last4,t("حذف البطاقة","Delete card"),async()=>{
    try{
      {
        if(cardSaving)return;const account=profile;cardSaving=true;
        try{
          if(c.vault){
            await walletRequest("/api/wallet/vault/cards/"+c.id,{method:"DELETE"});
            if(profile!==account)return;
            savedCards=(savedCards||[]).filter(x=>x.id!==c.id);cardLoadError=false;
          }else{
            await walletRequest("/api/wallet/test-cards/remove",{method:"POST",data:{id:c.id}});
            if(profile!==account)return;savedCards=null;cardLoadError=false;
          }
        }
        finally{cardSaving=false}
      }
      closeSheet(false);go("cards",true);toast(t("تم حذف البطاقة","Card removed"));
    }catch(e){toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر حذف البطاقة، حاول من جديد","Could not remove the card, try again"))}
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
function paymentCardArt(card){
  const brand=card.brand.toLowerCase(),known=["visa","mastercard","mada"].includes(brand),asset="/assets/card-art/"+brand;
  const art=append(el("div","payment-card-art"),
    append(el("div","payment-card-header"),known?image(asset+"-mark.svg","payment-card-logo","RePay"):image("/assets/repay-logo.png","payment-card-logo card-brand-fallback","RePay")),
    append(el("div","payment-card-footer"),el("span","payment-card-number","•••• "+card.last4),known?image(asset+"-network.svg","payment-card-network",card.brand):image("/assets/wallet-figma/fc1017414bca29e4.svg","payment-card-network card-brand-fallback","")));
  art.dataset.brand=known?brand:"card";art.dir="ltr";return art;
}
function cardDetailScreen(){
  root.append(nav("cards",null,false,()=>history.back()),title(t("تفاصيل البطاقة","Card details")));
  if(!cardListStatus())return;
  const list=savedCards||[],c=list.find(x=>x.id===history.state?.cardDetailId);
  if(!c){root.append(el("div","empty",t("البطاقة غير متاحة","Card unavailable")),secondary(t("العودة للبطاقات","Back to cards"),()=>go("cards",true)));return}
  const art=paymentCardArt(c);
  const isPrimary=c.isPrimary===true;
  const summary=append(el("div","card-detail-hero"),art,el("h2","",cardDisplayName(c)),c.nickname?el("p","muted card-network-label",cardName(c)):null,isPrimary?el("span","primary-tag",t("البطاقة الأساسية","Primary card")):null,c.isTest?el("span","test-tag",t("تجريبية","Test")):null);
  const remove=btn(t("حذف البطاقة","Remove card"),()=>removeCard(c),"card-remove");remove.append(el("span","row-chevron"));remove.disabled=cardMutating();
  const primarySetting=toggleRow(t("البطاقة الأساسية","Primary card"),t("البطاقة المفضلة عند الدفع","Preferred payment card"),isPrimary,value=>{if(value)updateCard(c,"primary")},isPrimary||cardMutating());
  const agentSetting=toggleRow(t("تفعيل الشراء عبر الوكيل","Enable agent purchases"),t("يسمح للوكلاء المرتبطين بطلب الدفع بهذه البطاقة، وكل عملية تحتاج موافقتك بالبصمة","Lets linked agents request payment with this card. Every payment still needs your fingerprint approval"),c.agentEnabled===true,value=>updateCard(c,"agent",value),cardMutating());
  const nameSetting=settingsRow(t("اسم البطاقة","Card name"),c.nickname||"",()=>editCardNickname(c),"card");
  nameSetting.classList.add("card-name-setting");nameSetting.disabled=cardMutating();
  root.append(summary,group(nameSetting,primarySetting,agentSetting,remove));
}
const paymentId=value=>/^[A-Za-z0-9_-]{1,160}$/.test(value||"")?value:null;
const transactionPathId=()=>paymentId(location.pathname.match(/^\/transactions\/([A-Za-z0-9_-]{1,160})\/?$/)?.[1]||"");
function resetPayments(){paymentItems=null;paymentCursor=null;paymentLoading=false;paymentMissing=false;paymentError=false;paymentOpened=null}
const paymentStatuses=["pending","needs_cvv","needs_customer_action","filled","failed","denied","expired"];
function paymentStatus(value){return paymentStatuses.includes(value)?value:null}
function paymentTone(status){if(status==="filled")return "success";if(status==="failed"||status==="denied"||status==="expired")return "failed";return "pending"}
function paymentOpen(payment){return payment.approvalUrl&&(payment.status==="pending"||payment.status==="needs_cvv")}
function parsePayment(item){
  if(!item||typeof item!=="object"||Array.isArray(item))return null;
  const id=paymentId(item.id),status=paymentStatus(item.status);
  if(!id||!status||!Number.isSafeInteger(item.amountMinor)||item.amountMinor<0)return null;
  if(item.currency&&item.currency!=="SAR")return null;
  const createdAt=typeof item.createdAt==="string"?item.createdAt:typeof item.updatedAt==="string"?item.updatedAt:"";
  if(createdAt&&!Number.isFinite(Date.parse(createdAt)))return null;
  const last4=typeof item.cardLast4==="string"&&/^\d{4}$/.test(item.cardLast4)?item.cardLast4:"";
  const label=item.failureReasonLabel&&typeof item.failureReasonLabel==="object"?item.failureReasonLabel:null;
  return {id,status,amountMinor:item.amountMinor,createdAt,updatedAt:typeof item.updatedAt==="string"?item.updatedAt:"",failureReason:typeof item.failureReason==="string"?item.failureReason:"",failureReasonLabel:label,agentName:typeof item.agentName==="string"?item.agentName:"",agentVerified:item.agentVerified!==false,merchantName:typeof item.merchantName==="string"?item.merchantName:"",merchantHost:typeof item.merchantHost==="string"?item.merchantHost:"",productName:typeof item.productName==="string"?item.productName:"",brand:typeof item.cardBrand==="string"?item.cardBrand:"",last4,paymentReference:typeof item.paymentReference==="string"?item.paymentReference:"",approvalUrl:typeof item.approvalUrl==="string"?item.approvalUrl:""};
}
function handoffReasonLabel(reason){return {merchant_login_required:t("يلزم تسجيل الدخول إلى المتجر","Store sign-in is required"),merchant_signup_required:t("يلزم إنشاء حساب في المتجر","A store account is required"),merchant_verification_required:t("يلزم إكمال تحقق المتجر","Store verification must be completed"),merchant_details_required:t("يلزم إدخال بيانات التوصيل في المتجر","Delivery details must be entered in the store")}[reason]||""}
function paymentFailure(payment){const label=payment.failureReasonLabel;const fromApi=label&&typeof label[lang]==="string"?label[lang].trim():"";return fromApi||handoffReasonLabel(payment.failureReason)}
function paymentHandoff(payment){return payment?.status==="needs_customer_action"}
function paymentWhen(value){if(!value)return "";try{return new Intl.DateTimeFormat(lang==="ar"?"ar-SA-u-ca-gregory":"en-GB",{day:"numeric",month:"long",hour:"numeric",minute:"2-digit",hour12:true,timeZone:"Asia/Riyadh"}).format(new Date(value))}catch{return ""}}
function paymentStatusLabel(status){return {pending:t("قيد الانتظار","Pending"),needs_cvv:t("بانتظار الرمز","Needs code"),needs_customer_action:t("بانتظار التحقق","Needs verification"),filled:t("ناجحة","Successful"),failed:t("فاشلة","Failed"),denied:t("مرفوضة","Denied"),expired:t("منتهية","Expired")}[status]||status}
function paymentMerchant(payment){return payment.merchantName||payment.merchantHost}
function paymentCard(payment){const brand=approvalBrandLabel(payment.brand);return payment.last4?brand+" •••• "+payment.last4:brand}
function paymentTime(payment){return Date.parse(payment.createdAt||payment.updatedAt||"")||0}
function sortPayments(rows){return rows.slice().sort((a,b)=>paymentTime(b)-paymentTime(a)||b.id.localeCompare(a.id))}
function paymentApprovalId(payment){
  let raw=payment.approvalUrl||"";
  if(!raw)return null;
  const origin=typeof location.origin==="string"?location.origin:"";
  if(raw.startsWith("https://wallet.repay.sa/"))raw=raw.slice("https://wallet.repay.sa".length);
  else if(origin&&raw.startsWith(origin+"/"))raw=raw.slice(origin.length);
  else if(!raw.startsWith("/"))return null;
  const path=raw.split("#")[0];
  const pathId=path.match(/^\/approval\/([a-f0-9]{32})\/?$/)?.[1];
  if(pathId)return pathId;
  const query=path.match(/^\/approval\/?\?([^#]*)$/);
  return query?reviewId(new URLSearchParams(query[1]).get("id")):null;
}
function paymentsQuery(cursor){const query=new URLSearchParams({limit:"20"});if(cursor)query.set("cursor",cursor);return "/api/wallet/payments?"+query.toString()}
function loadPayments(more=false){
  if(!profile||paymentLoading||paymentMissing)return;
  if(!more&&(paymentItems!==null||paymentError))return;
  if(more&&!paymentCursor)return;
  const account=profile,cursor=more?paymentCursor:null;
  paymentLoading=true;if(!more)paymentError=false;
  walletRequest(paymentsQuery(cursor)).then(payload=>{
    if(profile!==account)return;
    if(!payload||!Array.isArray(payload.payments)||payload.payments.length>100)throw Error();
    const next=payload.payments.map(parsePayment);
    if(next.some(item=>!item))throw Error();
    const seen=new Set((more?paymentItems||[]:[]).map(item=>item.id));
    paymentItems=sortPayments([...(more?paymentItems||[]:[]),...next.filter(item=>!seen.has(item.id))]);
    paymentCursor=paymentId(payload.nextCursor)||null;
    paymentMissing=false;paymentError=false;
  }).catch(error=>{
    if(profile!==account)return;
    if(!more&&error?.status===404){paymentItems=[];paymentCursor=null;paymentMissing=true;paymentError=false;return}
    if(!more){paymentItems=null;paymentError=true}
    toast(t("تعذر تحميل العمليات، حاول من جديد","Could not load transactions, try again"));
  }).finally(()=>{paymentLoading=false;if(profile===account&&page()==="transactions")render()});
}
function openPaymentApproval(payment){
  const id=paymentApprovalId(payment);
  if(!id)return false;
  pendingTransfer=id;closeSheet(false);history.pushState({},"","/approval/?id="+id);render();window.scrollTo(0,0);return true;
}
function closePaymentDetails(){paymentOpened=null;closeSheet(false);if(transactionPathId()){history.replaceState({},"","/transactions/");render()}}
function showPaymentDetails(payment){
  paymentOpened=payment.id;
  if(transactionPathId()!==payment.id)history.pushState({},"","/transactions/"+payment.id+"/");
  const rows=[];
  if(payment.agentName)rows.push(row(t("الوكيل","Agent"),payment.agentName+(payment.agentVerified?"":" · "+t("غير موثّق","Unverified"))));
  if(paymentMerchant(payment))rows.push(row(t("المتجر","Merchant"),paymentMerchant(payment)));
  if(payment.productName)rows.push(row(t("المنتج","Product"),payment.productName));
  rows.push(row(t("المبلغ","Amount"),RePay.money(payment.amountMinor)+" "+t("ريال","SAR")));
  if(payment.brand||payment.last4){const cardRow=row(t("البطاقة","Card"),paymentCard(payment));const cardValue=cardRow.querySelector(".value span");if(cardValue){cardValue.dir="ltr";cardValue.classList.add("masked-card")}rows.push(cardRow)}
  if(payment.createdAt)rows.push(row(t("الوقت","Time"),paymentWhen(payment.createdAt)));
  rows.push(row(t("الحالة","Status"),paymentStatusLabel(payment.status)));
  if(paymentFailure(payment))rows.push(row(t("السبب","Reason"),paymentFailure(payment)));
  if(payment.paymentReference)rows.push(row(t("المرجع","Reference"),payment.paymentReference));
  const actions=[group(...rows)];
  if(paymentOpen(payment)&&paymentApprovalId(payment))actions.push(primary(t("فتح طلب الموافقة","Open approval request"),()=>openPaymentApproval(payment)));
  actions.push(secondary(t("إغلاق","Close"),closePaymentDetails));
  sheet(t("تفاصيل العملية","Payment details"),"",actions,{native:true});
}
function openPaymentHandoff(payment){
  if(!paymentHandoff(payment)||!reviewId(payment.id))return false;
  closeSheet(false);history.pushState({},"","/handoff/?id="+payment.id);render();window.scrollTo(0,0);return true;
}
function openPayment(payment){
  if(paymentHandoff(payment)&&openPaymentHandoff(payment))return;
  if(paymentOpen(payment)&&openPaymentApproval(payment))return;
  showPaymentDetails(payment);
  walletRequest("/api/wallet/payments/"+encodeURIComponent(payment.id)).then(payload=>{
    const fresh=parsePayment(payload);if(!fresh||paymentOpened!==payment.id)return;
    const index=(paymentItems||[]).findIndex(item=>item.id===fresh.id);if(index>=0)paymentItems[index]=fresh;
    if(modal)showPaymentDetails(fresh);
  }).catch(()=>{});
}
function paymentRow(payment){
  const button=btn("",()=>openPayment(payment),"txn");
  button.setAttribute("aria-label",[payment.agentName,paymentMerchant(payment),payment.productName,paymentStatusLabel(payment.status)].filter(Boolean).join(" · "));
  const mark=networkLogo(payment.brand);mark.classList.add("txn-logo");
  const head=el("div","txn-head");
  if(payment.agentName)head.append(el("strong","",payment.agentName));
  if(!payment.agentVerified)head.append(el("span","test-tag txn-unverified",t("غير موثّق","Unverified")));
  head.append(el("span","txn-status "+paymentTone(payment.status),paymentStatusLabel(payment.status)));
  const copy=append(el("div","stack"),head);
  const merchant=paymentMerchant(payment),meta=[merchant,payment.productName].filter(Boolean).join(" · ");
  if(meta)copy.append(el("small","",meta));
  if(payment.brand||payment.last4){const card=el("small","masked-card",paymentCard(payment));card.dir="ltr";copy.append(card)}
  if(payment.createdAt)copy.append(el("small","",paymentWhen(payment.createdAt)));
  if(payment.status!=="filled"&&paymentFailure(payment))copy.append(el("small","txn-fail",paymentFailure(payment)));
  return append(button,mark,copy,money(RePay.money(payment.amountMinor),true));
}
function transactionScreen(){
  root.append(nav(),title(t("العمليات","Transactions")));
  if(!profile){root.append(note(t("سجل الدخول لعرض عملياتك","Sign in to see your transactions")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}
  loadPayments();
  if(paymentMissing){root.append(note(t("سجل عمليات الدفع غير متاح حاليًا","Payment history is not available yet")));return}
  if(paymentError&&!paymentItems){root.append(note(t("تعذر تحميل العمليات","Could not load transactions")),primary(t("إعادة المحاولة","Retry"),()=>{paymentError=false;loadPayments()}));return}
  if(!paymentItems){root.append(note(t("جارٍ تحميل العمليات…","Loading transactions…")));return}
  if(!paymentItems.length){root.append(note(t("لا توجد عمليات حاليًا لعرضها","No activity to display yet")));return}
  const list=el("section","txn-list");
  for(const payment of paymentItems)list.append(paymentRow(payment));
  root.append(list);
  if(paymentCursor)root.append(secondary(paymentLoading?t("جارٍ التحميل…","Loading…"):t("المزيد","More"),()=>loadPayments(true)));
  const detailId=transactionPathId();
  if(detailId&&!modal&&paymentOpened!==detailId){
    const found=paymentItems.find(item=>item.id===detailId);
    if(found){if(paymentHandoff(found))openPaymentHandoff(found);else if(paymentOpen(found)&&paymentApprovalId(found))openPaymentApproval(found);else showPaymentDetails(found)}
    else walletRequest("/api/wallet/payments/"+encodeURIComponent(detailId)).then(payload=>{const fresh=parsePayment(payload);if(!fresh||transactionPathId()!==detailId)return;if(paymentHandoff(fresh))openPaymentHandoff(fresh);else if(paymentOpen(fresh)&&paymentApprovalId(fresh))openPaymentApproval(fresh);else showPaymentDetails(fresh)}).catch(()=>{});
  }
}
const subscriptionController=window.RePaySubscriptions.createController({root,overlay,el,append,btn,image,title,muted,money,nav,primary,secondary,sheet,closeSheet,toast,t,go,renderWallet:render,getProfile:()=>profile,getLang:()=>lang,currentPage:page,api:(...args)=>walletRequest(...args)});
function subscriptionScreen(){subscriptionController.render()}
function vaultExpiry(value){
  const digits=RePay.digits(value).replace(/[^0-9]/g,"");
  if(digits.length!==4)return null;
  const month=Number(digits.slice(0,2)),year=2000+Number(digits.slice(2));
  if(month<1||month>12)return null;
  return String(month).padStart(2,"0")+"/"+digits.slice(2);
}
function formatCardExpiry(value,deleting=false){
  let digits=RePay.digits(value).replace(/\D/g,"").slice(0,4);
  if(!digits)return "";
  if(digits[0]>"1")digits=("0"+digits).slice(0,4);
  if(digits.length>=2){
    const month=Number(digits.slice(0,2));
    if(month===0||month>12)digits=digits.slice(0,1);
  }
  if(digits.length<2)return digits;
  if(digits.length===2)return deleting?digits:digits+"/";
  return digits.slice(0,2)+"/"+digits.slice(2);
}
function bindCardExpiry(input){
  let previous=input.value||"";
  const apply=event=>{
    const deleting=String(event?.inputType||"").startsWith("delete")||String(input.value||"").length<previous.length;
    input.value=formatCardExpiry(input.value,deleting);
    previous=input.value;
  };
  input.addEventListener("input",apply);
  input.addEventListener("paste",()=>{setTimeout(()=>apply({inputType:"insertFromPaste"}),0)});
}
function vaultPan(value){
  const digits=RePay.digits(value).replace(/[^0-9]/g,"");
  return digits.length>=13&&digits.length<=19?digits:null;
}
function addVaultCard(){
  const name=field("","", "text");
  const number=field("","","text");
  const expiry=field("","","text");
  const cvv=field("","","password");
  name.i.autocomplete="cc-name";name.i.maxLength=80;name.i.hidden=true;
  number.i.autocomplete="off";number.i.inputMode="numeric";number.i.maxLength=19;number.i.dir="ltr";number.i.hidden=true;
  expiry.i.autocomplete="off";expiry.i.inputMode="numeric";expiry.i.maxLength=7;expiry.i.dir="ltr";expiry.i.hidden=true;expiry.i.dataset.expiry="1";
  bindCardExpiry(expiry.i);
  cvv.i.autocomplete="off";cvv.i.inputMode="numeric";cvv.i.maxLength=4;cvv.i.dir="ltr";cvv.i.hidden=true;cvv.i.dataset.cvv="1";
  cvv.i.addEventListener("input",()=>{cvv.i.value=RePay.digits(cvv.i.value).replace(/\D/g,"").slice(0,4)});
  let saving=false;
  const save=primary("",async()=>{
    if(saving)return;
    const cardholderName=name.i.value.trim(),pan=vaultPan(number.i.value),exp=vaultExpiry(expiry.i.value),code=RePay.digits(cvv.i.value).replace(/\D/g,"");
    if(!cardholderName||!pan||!exp||!/^[0-9]{3,4}$/.test(code))return;
    const account=profile;saving=true;save.disabled=true;
    try{
      const result=await walletRequest("/api/wallet/vault/cards",{method:"POST",data:{cardholderName,number:pan,expiry:exp}});
      number.i.value="";expiry.i.value="";name.i.value="";cvv.i.value="";
      if(profile!==account)return;
      if(!result||!/^[a-f0-9]{32}$/.test(result.id)||!/^[0-9]{4}$/.test(String(result.last4||""))||typeof result.brand!=="string")throw Error("Invalid card response");
      savedCards=null;cardLoadError=false;
      const back=approvalAddCardReturn();
      if(back){history.replaceState({},"","/approval/?id="+back+"&cardId="+result.id);render();window.scrollTo(0,0)}
      else go("cards",true);
    }catch(e){
      number.i.value="";cvv.i.value="";
      if(profile!==account)return;
      const message=e?.code==="card_already_registered"||e?.status===409&&e?.code==="card_already_registered"?apiErrorMessage({code:"card_already_registered"}):(e?.code||e?.status?apiErrorMessage(e):t("تعذر حفظ البطاقة، حاول من جديد","Could not save the card, try again"));
      toast(message);
    }finally{saving=false;save.disabled=false}
  });
  save.classList.add("add-card-save","vault-card-source");
  const lockNote=append(el("p","add-card-lock-note"),settingsIcon("lock"),el("span","",t("بيانات بطاقتك محمية ومشفرة، لا يمكن الاطلاع عليها من أي طرف","Your card details are protected and encrypted and cannot be viewed by anyone.")));
  lockNote.dir=lang==="ar"?"rtl":"ltr";
  root.append(name.i,number.i,expiry.i,cvv.i,lockNote,save);
}
function addCard(){
  const back=approvalAddCardReturn();
  root.append(nav("cards",null,false,back?()=>{history.pushState({},"","/cards/?select=1&return="+encodeURIComponent("/approval/"+back+"/"));render()}:()=>go("cards")),title(t("إضافة بطاقة","Add card")));
  if(!available()){root.append(note(t("سجل الدخول لإضافة بطاقة","Sign in to add a card")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}
  if(!vaultStatusLoaded){ensureVaultStatus().then(()=>{if(page()==="add-card")render()});return}
  if(vaultEnabled){addVaultCard();return}
  // Public beta: never create editable card-number, expiry, name or CVV
  // fields. No OS card autofill, raw credential input or PAN in the DOM.
  // The only accepted input is a predefined synthetic fixture identifier.
  const options=el("div","test-card-picker");
  let saving=false,selected=null;
  const save=primary(t("إضافة بطاقة تجريبية","Add test card"),async()=>{
    if(saving||!selected)return;
    const fixture=fixtures.find(f=>f.id===selected);
    if(!fixture)return;
    if(savedCards?.some(c=>c.brand===fixture.brand)){toast(t("هذه البطاقة مضافة من قبل","This card is already added"));return}
    const account=profile;
    saving=true;save.disabled=true;choices.forEach(b=>b.disabled=true);
    try{
      const result=await walletRequest("/api/wallet/test-cards",{method:"POST",data:{fixture:fixture.id}});
      if(profile!==account)return;
      if(["duplicate","already_exists","already_added","card_exists"].includes(result?.status)){toast(t("هذه البطاقة مضافة من قبل","This card is already added"));return}
      savedCards=null;cardLoadError=false;
      const back=approvalAddCardReturn();
      if(back){history.replaceState({},"","/approval/?id="+back+(result?.id?"&cardId="+result.id:""));render();window.scrollTo(0,0)}
      else go("cards",true);
      toast(t("تمت إضافة البطاقة التجريبية","Test card added"));
    }catch(e){
      if(profile!==account)return;
      if(e?.status===409||["duplicate","already_exists","already_added","card_exists"].includes(e?.code))toast(t("هذه البطاقة مضافة من قبل","This card is already added"));
      else toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر إضافة البطاقة، حاول من جديد","Could not add the card, try again"));
    }finally{saving=false;save.disabled=!selected;choices.forEach(b=>b.disabled=false)}
  });
  save.classList.add("add-card-save");save.disabled=true;
  const choices=fixtures.map(f=>{
    const b=btn("",()=>{
      if(saving)return;selected=f.id;
      choices.forEach(c=>c.setAttribute("aria-pressed",String(c===b)));
      save.disabled=false;
    },"card-list-row fixture-choice");
    b.dataset.fixture=f.id;b.setAttribute("aria-pressed","false");
    b.setAttribute("aria-label",cardName(f)+" •••• "+f.last4);
    const art=append(el("span","card-brand-icon"),image("/assets/networks/"+f.brand.toLowerCase()+".svg","network-logo",""));
    append(b,art,append(el("div","stack card-list-copy"),el("strong","",cardName(f)),el("small","masked-card","•••• "+f.last4)),el("span","test-tag",t("تجريبية","Test")));
    return b;
  });
  options.append(...choices);
  const warning=append(el("p","add-card-note"),settingsIcon("lock"),el("span","",t("بطاقات تجريبية فقط. لا تدخل بيانات بطاقة حقيقية. هذه تجربة فقط. اختر بطاقة جاهزة للتجربة، لا يتم خصم أي مبلغ. يتم تطوير بيئة إضافة بطاقات الدفع مع مزودي خدمة معتمدين وتقنيات ري باي المالية","Test cards only. Do not enter real card details. This is only a test. Choose a preset test card; no amount will be charged. We are developing the payment-card enrollment environment with approved service providers and RePay financial technologies")));
  // Retain direction when the Figma projection moves this node into its LTR frame.
  warning.dir=lang==="ar"?"rtl":"ltr";
  root.append(append(el("div","add-card-form"),warning,options,save));
}
function legacyApproval(){root.append(nav("profile"),title(t("الموافقة على التحويل","Transfer approval")));if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}if(!profile){root.append(note(t("سجّل الدخول للاستعراض الآمن لطلب التحويل","Sign in to securely view your transfer request")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}if(!transferReview&&!transferError&&!transferLoading){transferLoading=true;walletRequest("/api/wallet/transfer-reviews/"+pendingTransfer).then(r=>{if(r.id!==pendingTransfer||r.currency!=="SAR"||r.demo!==true||!Number.isSafeInteger(r.amountMinor)||r.amountMinor<=0)throw Error();transferReview=r}).catch(()=>transferError=true).finally(()=>{transferLoading=false;render()})}if(!transferReview){root.append(note(transferError?t("انتهت صلاحية الطلب أو لم يعد متاحًا. اطلب تحويلًا جديدًا من المحادثة","This request expired or is unavailable. Request a new transfer in chat"):t("جارٍ تحميل تفاصيل الطلب…","Loading request…")));return}root.append(append(el("div","hero"),append(el("div","card-icon"),image(assets+"fc1017414bca29e4.svg")),money(RePay.money(transferReview.amountMinor)),muted(t("إلى ","To ")+String(transferReview.recipient||""))),note(t("عملية تجريبية فقط — لا يتم تحويل أو خصم الأموال","Pilot preview only — no funds are sent or charged")),group(append(el("div","detail"),el("strong","",t("تفاصيل العملية","Transaction details")),muted(transferReview.note||t("تحويل من ري باي","RePay transfer")))),spacer());if(approvalDecision)root.append(note(approvalDecision==="approve"?t("تم تسجيل إشعار التجربة فقط، لم يتم تحويل الأموال","Demo acknowledged only; no money was transferred"):t("تم رفض الطلب التجريبي","Demo request denied")),primary(t("العودة للبروفايل","Back to profile"),()=>go("profile")));else {const confirmButton=primary(t("تأكيد تجريبي","Demo confirm"),async()=>{confirmButton.disabled=true;try{await walletRequest("/api/wallet/transfer-reviews/"+pendingTransfer+"/acknowledge",{method:"POST"});approvalDecision="approve";render()}catch{confirmButton.disabled=false;toast(t("تعذر تسجيل التجربة","Unable to acknowledge demo"))}});root.append(append(el("div","approval-actions"),secondary(t("رفض","Deny"),()=>{approvalDecision="deny";render()}),confirmButton))}}
function vaultApproval(){
  if(loading||!profile||!pendingTransfer){root.append(nav("profile"),title(t("الموافقة على الدفع","Payment approval")),note(!profile?t("سجّل الدخول للموافقة على الدفع","Sign in to approve this payment"):t("لا يوجد طلب دفع موثّق من الخادم. لا يمكن تنفيذ أي عملية","No verified payment request from the server. No transaction can be executed")));if(!profile)root.append(primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}
  if(!vaultPayment&&!vaultPaymentError&&!vaultPaymentLoading){
    vaultPaymentLoading=true;
    walletRequest("/api/wallet/approvals/"+pendingTransfer).then(r=>{
      if(r.id!==pendingTransfer||r.currency!=="SAR"||!Number.isSafeInteger(r.amountMinor)||r.amountMinor<=0||typeof r.merchantId!=="string"||typeof r.quoteVersion!=="string")throw Error();
      if(r.status==="expired"){leaveApproval("/expired/");return}
      if(r.status==="failed"){leaveApproval("/failure/");return}
      if(needsCustomerAction(r)){openCustomerAction(r);return}
      vaultPayment=r;
      const expires=Date.parse(r.expiresAt);
      const remaining=Number.isFinite(expires)?expires-Date.now():5*60*1000;
      if(remaining<=0&&approvalOpen(r)){leaveApproval("/expired/");return}
      if(approvalOpen(r)){vaultPaymentTimer=setTimeout(()=>leaveApproval("/expired/"),Math.min(Math.max(remaining,0),5*60*1000));pollVaultPayment()}
    }).catch(e=>{
      if(e?.status===404||e?.status===410){leaveApproval("/expired/");return}
      vaultPaymentError=true;
    }).finally(()=>{vaultPaymentLoading=false;if(page()==="approval")render()});
  }
  if(!vaultPayment){root.append(nav("profile"),title(t("الموافقة على الدفع","Payment approval")),note(vaultPaymentError?t("تعذر تحميل طلب الدفع، حاول من جديد","Could not load this payment request, try again"):t("جارٍ تحميل تفاصيل الطلب…","Loading request…")));return}
  if(vaultPayment.status==="expired"){leaveApproval("/expired/");return}
  if(vaultPayment.status==="failed"&&approvalDecision!=="approve"){leaveApproval("/failure/");return}
  if(needsCustomerAction(vaultPayment)){openCustomerAction(vaultPayment);return}
  if(approvalCardId()&&savedCards===null&&!cardLoadError&&!cardLoading)fetchCards();
  const chosen=selectedApprovalCard();
  const source=el("div","vault-approval-source");
  source.dataset.amount=RePay.money(vaultPayment.amountMinor);
  source.dataset.merchant=approvalText(vaultPayment.merchantName||vaultPayment.merchant)||"";
  source.dataset.agent=approvalText(vaultPayment.agentName)||"";
  source.dataset.product=approvalText(vaultPayment.productName)||"";
  source.dataset.brand=String(chosen?.brand||vaultPayment.brand||"");
  source.dataset.brandLabel=approvalBrandLabel(source.dataset.brand);
  source.dataset.last4=String(chosen?.last4||vaultPayment.last4||"");
  if(chosen)source.dataset.cardId=chosen.id;
  source.dataset.requiresCvv="1";
  source.dataset.passkeyRegistered=vaultPayment.passkeyRegistered===true?"1":"0";
  const cvv=field("","","password");
  cvv.i.autocomplete="off";cvv.i.inputMode="numeric";cvv.i.maxLength=approvalCvvLength(approvalPayBrand());cvv.i.dir="ltr";cvv.i.hidden=true;cvv.i.dataset.cvv="1";
  cvv.i.value=vaultApprovalCvv;cvv.i.setAttribute("aria-label",t("رمز الأمان","CVV"));
  cvv.i.addEventListener("input",()=>{cvv.i.value=approvalCvvDigits(cvv.i.value).slice(0,cvv.i.maxLength);vaultApprovalCvv=cvv.i.value;if(vaultApprovalCvvError){vaultApprovalCvvError="";message.hidden=true;message.textContent="";paintApprovalCvvNote()}});
  const message=el("p","approval-cvv-message",vaultApprovalCvvError);message.hidden=!vaultApprovalCvvError;
  const passkeyMessage=el("p","approval-passkey-message",vaultApprovalPasskeyNote);passkeyMessage.hidden=!vaultApprovalPasskeyNote;
  const cardBlocked=approvalOpen(vaultPayment)&&!approvalDecision&&approvalCardDisabled();
  if(!cardBlocked&&vaultApprovalCardError===apiErrorMessage({code:"card_not_allowed"}))vaultApprovalCardError="";
  const cardErrorText=vaultApprovalCardError||(cardBlocked?apiErrorMessage({code:"card_not_allowed"}):"");
  const cardMessage=el("p","approval-card-message",cardErrorText);cardMessage.hidden=!cardErrorText;
  const changeCard=btn("",()=>{history.pushState({},"","/cards/?select=1&return="+encodeURIComponent("/approval/"+pendingTransfer+"/"));render();window.scrollTo(0,0)},"approval-change-card");
  changeCard.setAttribute("aria-label",t("تغيير البطاقة","Change card"));
  changeCard.append(strokeIcon([["path",{d:"M7 7h11"}],["path",{d:"M15 4l3 3-3 3"}],["path",{d:"M17 17H6"}],["path",{d:"M9 14l-3 3 3 3"}]],"approval-change-icon"));
  const clearCvv=()=>{vaultApprovalCvv="";cvv.i.value=""};
  const showCvvError=text=>{vaultApprovalCvvError=text;message.hidden=false;message.textContent=text;paintApprovalCvvNote()};
  const showPasskeyError=()=>{showApprovalPasskeyNote(t("لم يتم التحقق، حاول مرة ثانية","Verification failed, try again"))};
  const decide=async decision=>{
    if(approvalDecision||vaultApprovalBusy)return;
    const code=approvalCvvDigits(cvv.i.value).slice(0,cvv.i.maxLength);
    if(decision==="approve"&&approvalCardDisabled()){vaultApprovalCardError=apiErrorMessage({code:"card_not_allowed"});cardMessage.hidden=false;cardMessage.textContent=vaultApprovalCardError;paintApprovalCvvNote();return}
    if(decision==="approve"&&!validApprovalCvv(code,approvalPayBrand())){showCvvError(approvalCvvMessage(approvalPayBrand()));return}
    vaultApprovalBusy=true;
    try{
      let webauthn=null;
      if(decision==="approve"){
        try{webauthn=await approvalWebAuthn()}
        catch(e){
          if(e?.webauthn||approvalWebAuthnCancel(e)||e?.status===400&&(e?.code==="webauthn_required"||e?.code==="webauthn_invalid")){showPasskeyError();return}
          throw e;
        }
      }
      const data={merchantId:vaultPayment.merchantId,amountMinor:vaultPayment.amountMinor,currency:vaultPayment.currency,quoteVersion:vaultPayment.quoteVersion,decision};
      if(decision==="approve")data.cvv=code;
      if(decision==="approve")data.webauthn=webauthn;
      const cardId=decision==="approve"?approvalBoundCardId():null;
      if(cardId)data.cardId=cardId;
      clearCvv();
      let result;
      try{result=await walletRequest("/api/wallet/approvals/"+pendingTransfer+"/decision",{method:"POST",data})}
      catch(error){
        if(cardId&&unknownDecisionField(error)){delete data.cardId;result=await walletRequest("/api/wallet/approvals/"+pendingTransfer+"/decision",{method:"POST",data})}
        else throw error;
      }
      vaultPayment=Object.assign({},vaultPayment,result);
      if(result?.status==="expired"&&decision!=="approve"){leaveApproval("/expired/");return}
      if(result?.status==="needs_cvv"){vaultPayment.requiresCvv=true;approvalDecision=null;vaultApprovalCvvError=approvalCvvMessage(approvalPayBrand());render();return}
      approvalDecision=decision;
      approvalBiometricNote=decision==="approve";
      try{navigator.vibrate?.(30)}catch{}
      if(decision==="approve"&&!['filled','failed','denied','expired','needs_customer_action'].includes(vaultPayment.status))pollVaultPayment();
      scheduleAgentReturn();
      render();
    }catch(e){
      if(e?.status===404||e?.status===410||e?.code==="expired"){leaveApproval("/expired/");return}
      if(e?.status===400&&(e?.code==="invalid_cvv"||e?.field==="cvv")){clearCvv();showCvvError(apiErrorMessage({code:"invalid_cvv"}));return}
      if(e?.status===400&&e?.code==="card_not_allowed"){vaultApprovalCardError=apiErrorMessage({code:"card_not_allowed"});cardMessage.hidden=false;cardMessage.textContent=vaultApprovalCardError;paintApprovalCvvNote();return}
      if(e?.status===400&&(e?.code==="webauthn_required"||e?.code==="webauthn_invalid")){showPasskeyError();return}
      if(e?.status===409){leaveApproval("/failure/");return}
      toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر تسجيل القرار","Unable to record decision"));
    }finally{vaultApprovalBusy=false;if(approvalDecision)clearCvv()}
  };
  if(approvalOpen(vaultPayment)&&!approvalDecision){
    const approve=primary(t("موافقة","Approve"),()=>decide("approve"));
    approve.disabled=!validApprovalCvv(vaultApprovalCvv,approvalPayBrand());
    cvv.i.addEventListener("input",()=>{approve.disabled=!validApprovalCvv(cvv.i.value,approvalPayBrand());const projected=document.querySelector('[data-name="Approve"]');if(projected){projected.setAttribute("aria-disabled",String(approve.disabled));projected.tabIndex=approve.disabled?-1:0}});
    append(source,cvv.i,message,passkeyMessage,cardMessage,changeCard,append(el("div","approval-actions"),secondary(t("رفض","Deny"),()=>decide("deny")),approve));
    root.append(source);
    return;
  }
  source.dataset.decided="1";
  root.append(source,approvalResult(),approvalReturn());
}
function approvalFailureText(payment){
  const label=payment?.failureReasonLabel;
  const localized=label&&typeof label[lang]==="string"?label[lang].trim():"";
  return localized||handoffReasonLabel(payment?.failureReason)||"";
}
function approvalAgentKey(payment){
  const key=String(payment?.agentKey||"").trim().toLowerCase();
  if(key)return key;
  const name=String(payment?.agentName||"").trim().toLowerCase();
  if(name==="claude")return "claude";
  if(name==="chatgpt"||name==="openai")return "chatgpt";
  return "";
}
function approvalAgentLink(payment){
  const key=approvalAgentKey(payment);
  if(key==="claude")return "https://claude.ai/";
  if(key==="chatgpt")return "https://chatgpt.com/";
  return "";
}
function approvalCanGoBack(){
  const referrer=typeof document.referrer==="string"?document.referrer.trim():"";
  return !!referrer||(typeof history.length==="number"&&history.length>1);
}
function returnToAgent(){
  try{window.close?.()}catch{}
  if(window.closed)return;
  if(approvalCanGoBack()){history.back();return}
  const link=approvalAgentLink(vaultPayment);
  if(link)location.assign(link);
}
function scheduleAgentReturn(){
  if(approvalReturnTimer!==null)clearTimeout(approvalReturnTimer);
  approvalReturnTimer=setTimeout(()=>{approvalReturnTimer=null;if(page()==="approval"&&approvalDecision)returnToAgent()},1200);
}
function approvalActionHref(payment){
  const action=typeof payment?.actionUrl==="string"?payment.actionUrl.trim():"";
  if(/^https:\/\/wallet\.repay\.sa\//.test(action)||action.startsWith("/"))return action;
  if(payment?.id&&/^[a-f0-9]{32}$/.test(payment.id)&&(/^merchant_/.test(payment.failureReason||"")||payment.status==="needs_customer_action"))return "/handoff/?id="+payment.id;
  return "";
}
function approvalResult(){
  const status=vaultPayment?.status||"";
  const denied=approvalDecision==="deny"||status==="denied";
  const failed=status==="failed"||status==="expired";
  const paid=status==="filled";
  const action=status==="needs_customer_action";
  const box=el("div","approval-result"+(denied||failed?" denied":"")+(paid?" paid":"")+(action?" action":""));
  box.dataset.approvalResult="1";
  if(approvalBiometricNote&&approvalDecision==="approve"&&!denied&&!failed)box.append(el("p","approval-biometric-note",t("تمت الموافقة بالبصمة","Approved with fingerprint")));
  if(paid)append(box,el("span","approval-result-mark","✓"),el("strong","",t("تم الدفع","Paid")));
  else if(denied)append(box,el("span","approval-result-mark","!"),el("strong","",t("تم الرفض","Payment denied")));
  else if(failed){
    append(box,el("span","approval-result-mark","!"),el("strong","",t("تعذر إكمال الدفع","Payment could not be completed")));
    const reason=approvalFailureText(vaultPayment);
    if(reason)box.append(el("p","muted approval-result-status",reason));
    if(status==="failed"&&!vaultPayment?.paymentReference)box.append(el("p","muted approval-result-note",t("لم يتم خصم أي مبلغ","No amount was charged")));
  }else if(action){
    const reason=approvalFailureText(vaultPayment)||t("يلزم إكمال خطوة في المتجر","A store step still needs to be completed");
    append(box,el("strong","",reason));
    const href=approvalActionHref(vaultPayment);
    if(href)box.append(primary(t("متابعة","Continue"),()=>location.assign(href)));
  }else{
    const spin=loadingLogo();
    spin.classList.add("approval-result-spinner");
    append(box,spin,el("strong","",t("جارٍ إكمال الدفع","Completing payment")));
  }
  return box;
}
function approvalReturn(){
  const wrap=el("div","approval-return");
  const name=approvalText(vaultPayment?.agentName)||t("الوكيل","the agent");
  const link=approvalAgentLink(vaultPayment);
  if(approvalCanGoBack()||link){const back=primary(t("الرجوع إلى "+name,"Return to "+name),returnToAgent);back.dir=lang==="ar"?"rtl":"ltr";wrap.append(back)}
  else{const note=el("p","approval-return-note",t("ارجع للمحادثة مع الوكيل","Return to the conversation with the agent"));note.dir=lang==="ar"?"rtl":"ltr";wrap.append(note)}
  return wrap;
}
function approval(){
  if(pendingTransfer){
    if(!vaultStatusLoaded){ensureVaultStatus().then(()=>{if(page()==="approval")render()});return}
    if(vaultEnabled){vaultApproval();return}
    legacyApproval();
    return;
  }
  root.append(nav("profile"),title(t("الموافقة على الدفع","Payment approval")),note(t("لا يوجد طلب دفع موثّق من الخادم. لا يمكن تنفيذ أي عملية","No verified payment request from the server. No transaction can be executed")));
}
function approvalVerify(){
  if(loading){root.append(authHeading(t("رمز التحقق","Verification code"),t("جارٍ التحقق من الجلسة…","Checking session…")));return}
  if(!profile){root.append(authHeading(t("رمز التحقق","Verification code"),t("سجّل الدخول لإكمال التحقق","Sign in to finish verification")),primary(t("تسجيل الدخول","Sign in"),()=>go("login")));return}
  if(!pendingTransfer){root.append(authHeading(t("رمز التحقق","Verification code"),t("لا يوجد طلب دفع موثّق من الخادم. لا يمكن تنفيذ أي عملية","No verified payment request from the server. No transaction can be executed")));return}
  if(!vaultStatusLoaded){ensureVaultStatus().then(()=>{if(page()==="approval-verify")render()});return}
  if(!vaultEnabled){approval();return}
  if(!vaultChallenge&&!vaultChallengeError&&!vaultChallengeLoading){
    vaultChallengeLoading=true;
    walletRequest("/api/wallet/approvals/"+pendingTransfer+"/challenge").then(r=>{
      if(!r||typeof r.type!=="string"||typeof r.prompt!=="string"||!Array.isArray(r.fields))throw Error();
      vaultChallenge=r;
    }).catch(e=>{
      if(e?.status===404||e?.status===410){leaveApproval("/expired/");return}
      vaultChallengeError=true;
    }).finally(()=>{vaultChallengeLoading=false;if(page()==="approval-verify")render()});
  }
  const prompt=vaultChallenge?.prompt||(vaultChallengeError?t("تعذر تحميل طلب التحقق، حاول من جديد","Could not load this verification request, try again"):t("جارٍ تحميل تفاصيل الطلب…","Loading request…"));
  root.append(nav("approval",null,false,()=>go("approval")),authHeading(t("رمز التحقق","Verification code"),prompt));
  if(!vaultChallenge)return;
  const f=field(t("رمز التحقق","Verification code"),"000000","text");
  f.i.classList.add("otp");numericField(f,6);f.i.autocomplete="one-time-code";f.i.name="one-time-code";f.i.setAttribute("pattern","[0-9]{6}");f.i.value="";
  f.i.addEventListener("input",()=>{vaultChallengeCode=""});
  root.append(f.l);
  const verify=primary(t("تحقق","Verify"),async()=>{
    const code=RePay.digits(f.i.value).replace(/\D/g,"");
    vaultChallengeCode="";f.i.value="";
    if(!/^\d{6}$/.test(code)){toast(t("الرمز يجب أن يكون ٦ أرقام","Code must be 6 digits"));return}
    verify.disabled=true;
    try{
      const fields=vaultChallenge.fields;
      const data=fields.length?{fields:Object.fromEntries(fields.map(item=>{const name=typeof item==="string"?item:item?.name;return [name,code]}).filter(([name])=>typeof name==="string"&&name))}:{code};
      if(data.fields&&!Object.keys(data.fields).length)throw Error();
      const result=await walletRequest("/api/wallet/approvals/"+pendingTransfer+"/challenge",{method:"POST",data});
      vaultChallenge=null;
      if(result?.status==="failed"){leaveApproval("/failure/");return}
      if(result?.status==="expired"){leaveApproval("/expired/");return}
      if(needsCustomerAction(result)){openCustomerAction(result);return}
      vaultPayment=null;approvalDecision="approve";
      location.replace("/approval/?id="+pendingTransfer);
    }catch(e){
      if(e?.status===404||e?.status===410||e?.code==="expired"){leaveApproval("/expired/");return}
      if(e?.status===409){leaveApproval("/failure/");return}
      toast(e?.code||e?.status?apiErrorMessage(e):t("تعذر إكمال التحقق","Unable to complete verification"));
    }finally{verify.disabled=false;vaultChallengeCode="";f.i.value=""}
  });
  root.append(verify);
}
function otpDescription(){
  const phone=maskedOtpPhone;
  if(phoneLink&&phone)return t("تم إرسال رمز التحقق إلى جوالك ","Verification code sent to your mobile ")+"\u2066"+phone+"\u2069";
  if(maskedOtpEmail)return t("تم إرسال رمز التحقق إلى بريدك الإلكتروني ","Verification code sent to your email ")+"\u2066"+maskedOtpEmail+"\u2069";
  if(phone)return t("تم إرسال رمز التحقق إلى جوالك ","Verification code sent to your mobile ")+"\u2066"+phone+"\u2069";
  return t("أدخل رمز التحقق المرسل إلى بريدك الإلكتروني","Enter the verification code sent to your email");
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
  return null;
}

function rememberedLogin(){try{return localStorage.getItem("repay-login-identifier")||""}catch{return ""}}
function rememberLogin(value){try{localStorage.setItem("repay-login-identifier",value)}catch{}}
function maskedEmail(email){
  const [local,domain]=email.split("@");
  return local.slice(0,1)+"•••@"+domain;
}
function maskedPhone(phone){
  return (phone.startsWith("+966")?"05":phone.slice(0,phone.length-8))+"•".repeat(6)+phone.slice(-2);
}
// Some endpoints report a reason in a 200 body instead of an HTTP error;
// normalize it so apiErrorMessage explains it exactly like a thrown error.
function reasonError(result){
  const e=new Error("Request rejected");e.code=result?.status;e.field=result?.field;e.retryAfterSeconds=result?.retryAfterSeconds;e.status=400;return e;
}
// Debounced duplicate check whose responses can arrive out of order: every
// schedule/invalidate bumps a sequence number, and only the latest key's
// response may reach onResult (null when the request failed).
function createDuplicateChecker({request,onResult,delay=600}){
  let seq=0,timer=null,checkedKey="",currentKey="";
  return {
    schedule(key,data){
      if(key===checkedKey)return;
      const mine=++seq;currentKey=key;clearTimeout(timer);
      timer=setTimeout(async()=>{
        if(mine!==seq||key!==currentKey)return;
        checkedKey=key;
        let result=null;
        try{result=await request(data)}catch{result=null}
        if(mine!==seq||key!==currentKey)return;
        onResult(result,data);
      },delay);
    },
    invalidate(){seq++;currentKey="";checkedKey="";clearTimeout(timer)}
  };
}
function numericField(f,max){
  const normalize=e=>{if(e?.isComposing)return;RePay.normalizeField(f.i,v=>RePay.digits(v).replace(/[^0-9]/g,"").slice(0,f.i.maxLength>0?f.i.maxLength:max))};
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
// The existing mark and reduced-motion animation, shown once for overlapping
// real wallet requests. Authentication and background typeahead own their UI.
function syncWalletBusy(){
  const show=walletRequestCount>0&&!loading&&!authBusy;
  if(show&&!walletRequestIndicator){
    walletRequestIndicator=append(el("div","wallet-action-loading"),loadingLogo());
    document.body.append(walletRequestIndicator);
  }else if(!show&&walletRequestIndicator){
    walletRequestIndicator.remove();walletRequestIndicator=null;
  }
  if(walletRequestIndicator)walletRequestIndicator.querySelector(".repay-loading")?.setAttribute("aria-label",t("جارٍ التحميل","Loading"));
  root.setAttribute("aria-busy",String(loading||authBusy||walletRequestCount>0));
  overlay.setAttribute("aria-busy",String(authBusy||walletRequestCount>0));
}
async function walletRequest(path,options){
  const invoke=()=>options===undefined?RePay.api(path):RePay.api(path,options);
  if(loading||authBusy||path==="/api/auth/check"||path==="/api/subscriptions/search")return invoke();
  walletRequestCount++;syncWalletBusy();
  try{return await invoke()}
  finally{walletRequestCount--;syncWalletBusy()}
}
function beginAuthBusy(){
  if(authBusy)return null;
  authBusy=true;syncWalletBusy();
  const indicator=append(el("div","auth-loading-overlay"),loadingLogo());
  document.body.append(indicator);
  return ()=>{authBusy=false;indicator.remove();syncWalletBusy()};
}
function signupConsent(){
  const consent=el("input","consent-checkbox");consent.type="checkbox";consent.checked=false;consent.required=true;consent.disabled=false;consent.setAttribute("aria-label",t("أوافق على سياسة الخصوصية والشروط والأحكام","I accept the privacy policy and terms and conditions"));
  const copy=append(el("label","consent-copy"),el("span","",t("أوافق على ","I agree to the ")),legalLink("privacy"),el("span","",t(" و"," and ")),legalLink("terms"));
  consent.id="wallet-consent";copy.setAttribute("for","wallet-consent");
  const row=append(el("div","consent-row"),consent,copy);
  return {row,consent};
}
function addPhone(){
  if(!available()){go("login");return}
  const f=field(t("رقم الجوال","Mobile number"),"","tel","");
  f.i.autocomplete="tel-national";numericField(f,10);
  const countryCode=el("span","auth-country-code","🇸🇦 +966");
  countryCode.setAttribute("aria-label",t("السعودية، رمز الدولة +966","Saudi Arabia, country code +966"));
  const phoneRow=append(el("div","auth-phone-row"),countryCode,f.i);phoneRow.dir="ltr";
  const phoneField=append(el("div","add-phone-field"),el("span","add-phone-label",t("رقم الجوال","Mobile number")),phoneRow);
  const send=primary(t("متابعة","Continue"),async()=>{
    if(send.disabled)return;
    const local=normalizedSaudiMobile(f.i.value);
    const phone=local?"+966"+local.slice(1):null;
    if(!phone){toast(t("صيغة رقم الجوال غير صحيحة","Invalid mobile number format"));return}
    const account=profile,done=beginProfileMutation();if(!done)return;send.disabled=true;
    try{
      const result=await walletRequest("/api/profile/phone/request",{method:"POST",data:{phone}});if(profile!==account)return;
      if(result.status==="already_registered"){toast(t("رقم الجوال مسجل من قبل","This mobile number is already registered"));return}
      if(result.status==="pending_saved"){
        const updated=await walletRequest("/api/profile");if(profile!==account)return;profile=updated;closeSheet();render();
        toast(t("ربط الرقم غير متاح حاليا","Mobile linking is not available for this number yet"));return;
      }
      if(result.status==="already_linked"){const updated=await walletRequest("/api/profile");if(profile!==account)return;profile=updated;closeSheet();render();return}
      if(result.status!=="sent")throw reasonError(result);
      setChallenge(result.challengeId);
      phoneLink={phone};emailChange=null;maskedOtpEmail=null;maskedOtpPhone=maskedPhone(phone);authOrigin="phone-link";
      closeSheet(false);go("otp");
    }catch(e){if(profile!==account)return;toast(apiErrorMessage(e));if(e.code==="session_expired"){closeSheet();profile=null;go("login",true)}}
    finally{done();send.disabled=false}
  });
  sheet(t("إضافة رقم جوال","Add mobile number"),"",[phoneField,append(el("div","sheet-actions"),send,secondary(t("إلغاء","Cancel"),()=>closeSheet()))],{native:true});
}
function authForm(signup=false,verified=false){
  root.classList.add("auth-native");
  const brand=append(el("header","auth-brand"),image(assets+"b9233c54be36e33e.png","auth-brand-logo","RePay"));
  const panel=append(el("section","auth-panel"),authHeading(signup?t("إنشاء حساب جديد","Create an account"):t("تسجيل الدخول","Sign in"),signup?t("أنشئ حسابك في ري باي","Create your RePay account"):t("أدخل رقم جوالك أو بريدك الإلكتروني للمتابعة","Enter your mobile number or email to continue"),false));
  const fields=el("div","auth-fields");panel.append(fields);
  root.append(brand,panel,authFooter());
  let name=null,email=null,consent=null;
  // Once the signup code is sent, the email is verified and fixed: the
  // completion form shows it locked and registration sends exactly it.
  const lockedEmail=verified?(signupData?.email||profile?.email||null):null;
  if(signup){name=authField(t("الاسم الثنائي","Full name"),"","text",signupData?.fullName||signupPrefill?.fullName||"");name.i.autocomplete="name";name.i.maxLength=80;name.i.required=true;fields.append(name.l);
    email=authField(t("البريد الإلكتروني","Email address"),"","email",lockedEmail||signupData?.email||signupPrefill?.email||"");email.i.autocomplete="email";email.i.maxLength=254;email.i.dir="ltr";email.i.required=true;if(verified){email.i.readOnly=true;email.i.setAttribute("aria-readonly","true")}fields.append(email.l)}
  let phone=null;
  if(!signup){
    const phoneLabel=t("رقم الجوال أو البريد الإلكتروني","Mobile number or email");
    phone=authField(phoneLabel,"","text",rememberedLogin());
    phone.i.setAttribute("aria-label",phoneLabel);phone.i.autocomplete="username";phone.i.required=true;phone.i.readOnly=!apiReady;
    phone.i.addEventListener("input",e=>{if(!e?.isComposing&&/^[+\p{Nd}\s()-]*$/u.test(phone.i.value))RePay.normalizeField(phone.i)});
    phone.i.dir="ltr";phone.i.classList.add("phone-bidi");fields.append(phone.l);
  }
  if(signup){const c=signupConsent();consent=c.consent;fields.append(c.row)}
  let alreadyRegistered=false;
  const identifier=()=>signup?null:loginIdentifier(phone.i.value);
  const valid=()=>{
    if(verified)return apiReady;
    if(!apiReady)return false;
    if(signup)return !!normalizedName(name.i.value)&&!!normalizedEmail(email.i.value);
    return !!identifier();
  };
  const send=primary(t("متابعة","Continue"),async()=>{
    if(authBusy)return;
    const fullName=signup?normalizedName(name.i.value):null;
    const contactEmail=signup?(verified?lockedEmail:normalizedEmail(email.i.value)):null;
    if(signup&&!fullName){toast(t("أدخل الاسم الأول والأخير","Enter your first and last name"));return}
    if(signup&&!contactEmail){toast(t("صيغة البريد غير صحيحة","Invalid email format"));return}
    if(signup&&!consent.checked){toast(t("وافق على الخصوصية والشروط للمتابعة","Accept the privacy policy and terms to continue"));return}
    if(signup&&!legalVersion){toast(t("نص السياسة والشروط غير متاح بعد","The policy and terms are not available yet"));return}
    if(signup&&!verified&&alreadyRegistered){rememberLogin(contactEmail);go("login");return}
    const id=identifier(),local=id?.phone||null;
    if(!verified&&!signup&&!id){const raw=phone.i.value.trim();toast(raw.includes("@")?t("صيغة البريد غير صحيحة","Invalid email format"):t("صيغة رقم الجوال غير صحيحة","Invalid mobile number format"));return}
    const done=beginAuthBusy();if(!done)return;
    send.disabled=true;
    try{
      // Registration proves email only. Mobile linking is a separate profile action.
      if(signup)signupData={fullName,email:contactEmail,acceptedTerms:true,legalVersion};
      if(verified){await finishRegistration();return}
      challenge=null;maskedOtpPhone=null;maskedOtpEmail=null;authOrigin=signup?"register":"login";
      const data=signup?{email:contactEmail,signup:true,language:lang}:id.email?{email:id.email,language:lang}:{phone:local,language:lang};
      const result=await walletRequest("/api/auth/otp/request",{method:"POST",data});
      if(result.status==="not_registered"){
        // No code was sent and no account exists: go straight to signup,
        // prefilled with what they typed, with no notification.
        signupPrefill=id?.email?{email:id.email}:null;
        go("register");return}
      if(result.status==="already_registered"){rememberLogin(result.field==="phone"&&local?local:contactEmail);go("login");return}
      else if(result.status!=="sent")throw Error("Unconfirmed challenge");
      setChallenge(result.challengeId);
      if(signup||id.email)maskedOtpEmail=maskedEmail(signup?contactEmail:id.email);
      if(local&&!signup)maskedOtpPhone=maskedPhone(local);
      if(!signup)rememberLogin(id.email||local);
      go("otp");
    }catch(e){toast(verified&&!e.code&&e.status?t("تعذر إنشاء الحساب، تأكد من بياناتك","Could not create the account, check your details"):apiErrorMessage(e));}
    finally{send.disabled=!valid();done()}
  });
  const updateSend=()=>{send.disabled=!valid()};
  const duplicateChecker=createDuplicateChecker({
    request:data=>walletRequest("/api/auth/check",{method:"POST",data}),
    onResult:(result,data)=>{
      alreadyRegistered=!!result&&(result.registered===true||result.available===false);
      updateSend();
    }
  });
  const scheduleCheck=()=>{
    if(!signup||verified||!apiReady)return;
    const contactEmail=normalizedEmail(email.i.value);
    if(!contactEmail){duplicateChecker.invalidate();alreadyRegistered=false;updateSend();return}
    duplicateChecker.schedule(contactEmail,{email:contactEmail});
  };
  for(const f of [name,email,phone].filter(Boolean))f.i.addEventListener("input",()=>{alreadyRegistered=false;duplicateChecker.invalidate();updateSend();scheduleCheck()});
  if(consent)consent.addEventListener("change",updateSend);
  panel.append(send);
  updateSend();
  if(!apiReady)toast(t("تسجيل الدخول غير متاح حاليًا","Sign-in is currently unavailable"));
  if(verified){
    panel.append(btn(t("العودة لتسجيل الدخول","Back to sign in"),async()=>{if(authBusy)return;try{await walletRequest("/api/auth/logout",{method:"POST"});profile=null;signupData=null;go("login",true)}catch{noService()}}, "auth-switch link-button"));
  }else{
    const switchRow=append(el("div","auth-switch-row"),el("span","",signup?t("مسجل من قبل؟","Already registered?"):t("ما عندك حساب؟","New to RePay?")),btn(signup?t("تسجيل الدخول","Sign in"):t("حساب جديد","Create an account"),()=>go(signup?"login":"register"),"auth-switch link-button"));
    panel.append(switchRow)
  }
}
function login(){authForm(false)}
function register(){authForm(true)}
async function finishRegistration(){
  if(!signupData?.acceptedTerms||signupData.legalVersion!==legalVersion||!legalVersion)throw Error("Consent required");
  const result=await walletRequest("/api/auth/register",{method:"POST",data:{fullName:signupData.fullName,email:signupData.email,acceptedTerms:true,legalVersion}});
  if(result.registrationRequired)throw Error("Registration incomplete");
  profile=result;signupData=null;savedCards=null;cardLoadError=false;
  go(afterLoginPage(),true);
}

async function startPhoneLink(phone,destination="profile"){
  try{
    const link=await walletRequest("/api/profile/phone/request",{method:"POST",data:{phone}});
    if(link.status==="already_linked"){profile=await walletRequest("/api/profile");go(destination,true);return}
    if(link.status==="pending_saved"){profile=await walletRequest("/api/profile");go(destination,true);toast(t("ربط الرقم غير متاح حاليا","Mobile linking is not available for this number yet"));return}
    if(link.status!=="sent")throw reasonError(link);
    setChallenge(link.challengeId);
    phoneLink={phone};emailChange=null;maskedOtpEmail=null;maskedOtpPhone=maskedPhone(phone);authOrigin="phone-link";
    go("otp");
  }catch(e){
    phoneLink=null;challenge=null;maskedOtpPhone=null;
    go(destination,true);toast(apiErrorMessage(e));
  }
}
function deferPhoneLink(){
  phoneLink=null;challenge=null;maskedOtpPhone=null;authOrigin="profile";
  go(afterLoginPage(),true);
  toast(t("يمكنك ربط جوالك لاحقًا","You can link your mobile later"));
}
function otp(){
  persistOtp();
  root.append(nav(authOrigin,null,false,phoneLink?deferPhoneLink:()=>go(authOrigin)),authHeading(t("رمز التحقق","Verification code"),otpDescription()));
  const f=field(t("رمز التحقق","Verification code"),"000000","text");f.i.classList.add("otp");numericField(f,6);f.i.autocomplete="one-time-code";f.i.name="one-time-code";f.i.setAttribute("pattern","[0-9]{6}");f.i.readOnly=!challenge;f.i.value="";root.append(f.l);
  const resend=btn(t("إعادة إرسال الرمز","Resend code"),async()=>{
    if(!challenge||authBusy||Date.now()<resendDeadline)return;const done=beginAuthBusy();if(!done)return;resend.disabled=true;
    try{
      const r=phoneLink?await walletRequest("/api/profile/phone/request",{method:"POST",data:{phone:phoneLink.phone}})
        :emailChange?await walletRequest("/api/profile/email/request",{method:"POST",data:{email:emailChange.email,language:lang}})
        :await walletRequest("/api/auth/otp/resend",{method:"POST",data:{challengeId:challenge,language:lang}});
      if(r.status==="already_registered"&&!phoneLink){toast(t("البريد مستخدم في حساب آخر","Email is used by another account"));return}
      if(r.status!=="sent")throw reasonError(r);
      setChallenge(r.challengeId,true);
      toast(maskedOtpEmail?t(`تم إرسال رمز جديد إلى ${maskedOtpEmail}`,`A new code was sent to ${maskedOtpEmail}`):t("تم إرسال رمز جديد إلى جوالك","A new code was sent to your mobile"));
    }catch(e){
      if(e.code==="cooldown"&&e.retryAfterSeconds){resendDeadline=Date.now()+e.retryAfterSeconds*1000;persistOtp()}
      toast(apiErrorMessage(e));
      if(e.code==="session_expired"){profile=null;phoneLink=null;emailChange=null;go("login",true)}
      else if(phoneLink&&(e.code==="already_registered"||e.code==="phone_verification_unavailable")){phoneLink=null;challenge=null;maskedOtpPhone=null;go(afterLoginPage(),true)}
      else if(!phoneLink&&(e.code==="expired"||e.code==="invalid_challenge")){challenge=null;go(authOrigin==="profile"?"profile":authOrigin,true)}
    }finally{done();updateResend()}
  },"link-button");root.append(resend);
  const updateResend=()=>{
    const remain=Math.max(0,Math.ceil((resendDeadline-Date.now())/1000));
    let label,disabled;
    if(remain>0){disabled=true;const clock=Math.floor(remain/60)+":"+String(remain%60).padStart(2,"0");label=t("إعادة الإرسال بعد "+clock,"Resend in "+clock)}
    else{disabled=!challenge||authBusy;label=t("إعادة إرسال الرمز","Resend code");if(resendTimer){clearInterval(resendTimer);resendTimer=null}}
    resend.disabled=disabled;resend.textContent=label;
    // The Figma projection replaces this button with its own Resend node
    // (copying the label once and removing the source), so keep the
    // projected node in sync on every tick or it freezes at 1:00.
    const projected=root.querySelector('[data-name="Resend"]');
    if(projected){const node=projected.querySelector("p")||projected;node.textContent=label;projected.setAttribute("aria-disabled",String(disabled));projected.tabIndex=disabled?-1:0}
    // (Re)start ticking whenever a countdown is showing without a timer:
    // on page open and again after a resend, whose previous timer had
    // already stopped at zero. Do not stop when the source button is
    // disconnected: projection removes it while its replacement stays on
    // screen. render() clears this timer before re-render/navigation.
    if(remain>0&&!resendTimer){resendTimer=setInterval(updateResend,250);resendTimer?.unref?.()}
  };
  updateResend();
  const verify=primary(t("تحقق","Verify"),async()=>{
    const code=RePay.digits(f.i.value);
    if(!challenge){toast(t("طلب التحقق لم يعد صالحًا، اطلب رمزًا جديدًا","Verification request expired, request a new code"));return}if(!/^\d{6}$/.test(code)){toast(t("الرمز يجب أن يكون ٦ أرقام","Code must be 6 digits"));return}
    const done=beginAuthBusy();if(!done)return;verify.disabled=true;
    try{
      if(phoneLink){
        const r=await walletRequest("/api/profile/phone/verify",{method:"POST",data:{challengeId:challenge,code}});
        if(r.status!=="verified")throw reasonError(r);
        profile=r.profile||{...profile,phone:phoneLink.phone};
        phoneLink=null;challenge=null;maskedOtpPhone=null;authOrigin="profile";savedCards=null;cardLoadError=false;
        toast(t("تم ربط رقم جوالك","Your mobile number is linked"));go(afterLoginPage(),true);return;
      }
      if(emailChange){
        const r=await walletRequest("/api/profile/email/verify",{method:"POST",data:{challengeId:challenge,code}});
        if(r.status==="already_registered"){toast(t("البريد صار مستخدمًا في حساب آخر","Email is now used by another account"));return}
        if(r.status!=="verified")throw Error();
        profile=r.profile||await walletRequest("/api/profile");challenge=null;emailChange=null;maskedOtpEmail=null;
        toast(t("تم حفظ بريدك الإلكتروني","Your email has been saved"));go("profile",true);return;
      }
      const r=await walletRequest("/api/auth/otp/verify",{method:"POST",data:{challengeId:challenge,code}});
      if(r.status==="deletion_pending"&&validDeadline(r.deletionDeadline)){clearAccountState(false);deletionPending=r.deletionDeadline;go("deletion",true);return}
      if(r.status!=="verified")throw reasonError(r);
      profile=await walletRequest("/api/profile");challenge=null;maskedOtpPhone=null;savedCards=null;cardLoadError=false;
      if(profile.registrationRequired){
        if(authOrigin==="register"&&signupData){
          try{await finishRegistration()}catch(e){go("register",true);toast(e.code||!e.status?apiErrorMessage(e):t("تم التحقق، أكمل بياناتك لإنهاء التسجيل","Verified, complete your details to finish signup"))}
        }else{go("register",true);toast(t("أكمل إنشاء حسابك للمتابعة","Complete creating your account to continue"))}
      }else{signupData=null;go(afterLoginPage(),true)}
    }catch(e){
      toast(apiErrorMessage(e));
      if(e.code==="session_expired"||e.code==="deletion_expired"||e.code==="email_reverification_required"||e.code==="phone_verification_required"){clearAccountState();go("login",true)}
      else if(phoneLink&&(e.code==="already_registered"||e.code==="phone_verification_unavailable")){phoneLink=null;challenge=null;maskedOtpPhone=null;go(afterLoginPage(),true)}
    }
    finally{verify.disabled=false;done()}
  });verify.disabled=!challenge;root.append(verify);
}
function validDeadline(value){return typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)>Date.now()}
function deadlineLabel(value){try{return new Intl.DateTimeFormat(lang==="ar"?"ar-SA-u-ca-gregory":"en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"Asia/Riyadh"}).format(new Date(value))}catch{return ""}}
function clearAccountState(clearCredential=true){
  if(clearCredential)RePay.clearSession?.();
  profile=null;savedCards=null;cardLoadError=false;challenge=null;signupData=null;signupPrefill=null;phoneLink=null;emailChange=null;maskedOtpPhone=null;maskedOtpEmail=null;transferReview=null;transferError=false;approvalDecision=null;deletionPending=null;vaultEnabled=false;vaultStatusLoaded=false;  clearVaultPayment();
  oauthConsent=null;oauthConsentError="";oauthConsentLoading=false;oauthConsentBusy=false;passkeys=null;passkeysLoading=false;passkeysError=false;passkeyBusy=false;agentConnections=null;agentConnectionsLoaded=false;agentConnectionsMissing=false;resetPayments();stopHandoff();
  clearPersistedOtp();subscriptionController.reset();
}
async function signOutForDeletion(){
  if(deletionBusy)return;
  deletionBusy=true;
  try{await walletRequest("/api/auth/logout",{method:"POST"})}catch{}
  finally{clearAccountState();deletionBusy=false;closeSheet(false);go("login",true)}
}
function requestAccountDeletion(){
  if(!profile)return;
  const current=profile;
  const confirmBtn=btn(t("تأكيد طلب الحذف","Confirm deletion request"),async()=>{
    if(deletionBusy||profile!==current)return;deletionBusy=true;confirmBtn.disabled=true;
    try{
      const result=await walletRequest("/api/profile/deletion",{method:"POST",data:{confirmed:true}});
      if(result?.status!=="deletion_pending"||!validDeadline(result.deadline))throw reasonError(result);
      clearAccountState();try{localStorage.removeItem("repay-login-identifier")}catch{}closeSheet(false);go("login",true);
      toast(t("تم طلب حذف الحساب. يمكنك استعادته حتى "+deadlineLabel(result.deadline),"Deletion requested. You can restore your account until "+deadlineLabel(result.deadline)));
    }catch(e){
      if(e.code==="reauthentication_required"){
        closeSheet(false);sheet(t("تحقق من هويتك","Verify your identity"),t("سجّل دخولك من جديد ثم افتح حذف الحساب وأكّد الطلب بنفسك. لم يُطلب الحذف بعد.","Sign in again, then open Delete account and confirm yourself. No deletion has been requested."),[primary(t("تسجيل الدخول من جديد","Sign in again"),signOutForDeletion),secondary(t("إلغاء","Cancel"),()=>closeSheet())],{native:true});
      }else toast(e.status===503||e.code==="service_unavailable"?t("حذف الحساب غير متاح مؤقتًا. لم يتم طلب الحذف","Account deletion is temporarily unavailable. No deletion was requested"):apiErrorMessage(e));
    }finally{deletionBusy=false;confirmBtn.disabled=false}
  },"pill danger");
  sheet(t("حذف الحساب","Delete account"),t("سيتم تسجيل خروجك فور تأكيد الطلب. لديك 30 يومًا لإلغاء طلب الحذف بعد تسجيل الدخول والتحقق من هويتك. بعد انتهاء المهلة لن تتمكن من استعادة حسابك عبر ري باي. لا يُلغي هذا اشتراكاتك لدى مزوديها، وقد نحتفظ ببعض البيانات عندما يقتضي النظام ذلك.","You will be signed out when you confirm. You have 30 days to cancel the deletion request after signing in and verifying your identity. After that period, you cannot restore the account through RePay. This does not cancel subscriptions with their providers. Some data may be retained where legally required."),[confirmBtn,secondary(t("إلغاء","Cancel"),()=>closeSheet())],{native:true});
}
function deletionScreen(){
  if(!validDeadline(deletionPending)){clearAccountState();go("login",true);return}
  const deadline=deletionPending;
  const restore=primary(t("استعادة الحساب وإلغاء الحذف","Restore account and cancel deletion"),async()=>{
    if(deletionBusy||deletionPending!==deadline)return;deletionBusy=true;restore.disabled=true;keep.disabled=true;
    try{
      const result=await walletRequest("/api/auth/deletion/restore",{method:"POST",data:{confirmed:true}});
      if(result?.status!=="verified")throw reasonError(result);
      deletionPending=null;
      profile=await walletRequest("/api/profile");go("profile",true);toast(t("تم إلغاء طلب حذف الحساب","Account deletion request cancelled"));
    }catch(e){
      if(e.code==="deletion_expired"||e.code==="session_expired"||!deletionPending){clearAccountState();go("login",true)}
      toast(apiErrorMessage(e));
    }finally{deletionBusy=false;restore.disabled=false;keep.disabled=false}
  });
  const keep=secondary(t("الإبقاء على طلب الحذف وتسجيل الخروج","Keep deletion request and sign out"),signOutForDeletion);
  root.append(authHeading(t("حذف الحساب قيد الانتظار","Account deletion is pending"),t("طلب حذف حسابك ما زال قائمًا حتى "+deadlineLabel(deadline)+". لن تُلغيه عملية التحقق وحدها. اختر استعادة الحساب إذا أردت إلغاء الطلب.","Your deletion request is pending until "+deadlineLabel(deadline)+". Verification alone does not cancel it. Choose Restore account to cancel the request.")),restore,keep);
}
function completeRegistration(){
  root.classList.remove("fig-shell");root.classList.add("registration-form");authForm(true,true);
}
function stopHandoff(){handoffStream?.close();handoffStream=null;if(handoffFrame.startsWith("blob:")&&typeof URL.revokeObjectURL==="function")try{URL.revokeObjectURL(handoffFrame)}catch{}handoffFrame="";handoffTyped=""}
function handoffViewport(){const view=handoff?.viewport;return {width:Number(view?.width)===390?390:390,height:Number(view?.height)===844?844:844}}
function handoffPoint(event,node){const rect=node.getBoundingClientRect(),view=handoffViewport();const x=Math.max(0,Math.min(view.width,(event.clientX-rect.left)*view.width/Math.max(rect.width,1)));const y=Math.max(0,Math.min(view.height,(event.clientY-rect.top)*view.height/Math.max(rect.height,1)));return {x:Math.round(x),y:Math.round(y)}}
function sendHandoff(input){if(!handoffStream||handoffPaused||handoffError)return;handoffStream.send(input)}
function showHandoffFrame(data,mime){
  if(typeof data!=="string"||!data||data.length>2_000_000)return;
  const clean=data.replace(/\s/g,"");
  if(!/^[A-Za-z0-9+/=]+$/.test(clean))return;
  try{
    const bytes=Uint8Array.from(atob(clean),c=>c.charCodeAt(0));
    const url=typeof URL.createObjectURL==="function"?URL.createObjectURL(new Blob([bytes],{type:"image/jpeg"})):"data:image/jpeg;base64,"+clean;
    if(handoffFrame&&handoffFrame.startsWith("blob:")&&typeof URL.revokeObjectURL==="function")URL.revokeObjectURL(handoffFrame);
    handoffFrame=url;
    const image=root.querySelector(".handoff-frame");
    if(image){image.src=url;image.hidden=false}
    root.querySelector(".handoff-loading")?.remove();
  }catch{}
}
function onHandoffMessage(message){
  if(!message||typeof message!=="object"||page()!=="handoff")return;
  if(message.type==="paused"){handoffPaused=true;render();return}
  if(message.type==="frame"){handoffPaused=false;showHandoffFrame(message.data,message.mime);return}
  if(message.type==="error"){handoffError=message.error?.status===404||message.error?.status===410?"expired":"error";render()}
}
function handoffApprovalUrl(value){
  if(typeof value!=="string"||!value)return null;
  let raw=value;
  if(raw.startsWith("https://wallet.repay.sa/"))raw=raw.slice("https://wallet.repay.sa".length);
  else if(raw.startsWith(location.origin+"/"))raw=raw.slice(location.origin.length);
  const id=raw.match(/^\/approval\/([a-f0-9]{32})\/?$/)?.[1]||(raw.match(/^\/approval\/?\?([^#]*)$/)?reviewId(new URLSearchParams(raw.split("?")[1]||"").get("id")):null);
  return id?"/approval/?id="+id:null;
}
function parseHandoffDemoStep(value){return ["sign_in","verify","delivery"].includes(value)?value:null}
function parseHandoffDemoFields(step,values){
  const allowed={sign_in:["email","phone"],verify:["verification"],delivery:["street","city","postal_code"]}[step]||[];
  return Array.isArray(values)?[...new Set(values.filter(value=>allowed.includes(value)))]:[];
}
function safeHandoffMerchantSite(raw,host){
  try{
    if(typeof raw!=="string"||typeof host!=="string")return null;
    const url=new URL(raw);
    return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&url.hostname===host&&url.pathname==="/"&&!url.search&&!url.hash&&!host.endsWith(".test")?url.href:null;
  }catch{return null}
}
function appendMerchantSignupLink(container){
  const url=safeHandoffMerchantSite(handoff?.merchantSiteUrl,handoff?.merchantHost);
  if(url){
    const link=el("a","handoff-merchant-link",t("ما عندك حساب؟ سجّل في موقع المتجر","No account? Register on the merchant site"));
    link.href=url;link.target="_blank";link.rel="noopener noreferrer";container.append(link);
  }
}
function renderHandoffDemo(id){
  // Only the server's isolated merchant fixture may opt into these demo sheets.
  // No editable credentials, OTP, or real personal information are collected.
  const step=handoff.demoStep;
  const panel=el("section","handoff-demo");
  const title={sign_in:t("تسجيل الدخول","Sign in"),verify:t("التحقق","Verification"),delivery:t("بيانات التوصيل","Delivery details")}[step];
  panel.append(el("div","handoff-demo-tag",t("تجربة آمنة · Sandbox","Secure demo · Sandbox")),el("h1","handoff-demo-title",title),
    el("p","handoff-demo-note",t("بيانات تجريبية فقط لهذه العملية، لا تدخل بيانات حقيقية","Test data for this purchase only. Do not enter real information")));
  const catalog={
    email:[t("البريد الإلكتروني","Email"),"demo@example.test"],
    phone:[t("رقم الجوال","Phone number"),"050 000 0000"],
    verification:[t("التحقق التجريبي","Demo verification"),t("لا يتطلب رمزًا حقيقيًا","No real code required")],
    street:[t("العنوان","Street address"),"1 Demo Street"],
    city:[t("المدينة","City"),"Demo City"],
    postal_code:[t("الرمز البريدي","Postal code"),"00000"]
  };
  const fields=handoff.demoFields.map(key=>catalog[key]);
  for(const [label,value] of fields){
    const item=el("div","handoff-demo-field");
    item.append(el("span","handoff-demo-label",label),el("div","handoff-demo-value",value));panel.append(item);
  }
  const advance=async(action)=>{
    if(handoffBusy)return;handoffBusy=true;render();
    try{
      const result=await walletRequest("/api/wallet/handoff/"+id+"/complete",{method:"POST",data:{demoStep:action}});
      if(result?.status==="needs_customer_action"&&parseHandoffDemoStep(result.demoStep)){
        handoff={...handoff,status:result.status,reason:typeof result.reason==="string"?result.reason:handoff.reason,demoStep:parseHandoffDemoStep(result.demoStep),demoFields:parseHandoffDemoFields(result.demoStep,result.demoFields)};handoffBusy=false;render();return;
      }
      const next=result?.status==="pending"?handoffApprovalUrl(result.approvalUrl):null;
      if(next){stopHandoff();location.assign(next);return}
      handoffBusy=false;toast(t("تعذر إكمال الخطوة التجريبية","Could not complete demo step"));render();
    }catch(error){handoffBusy=false;if(error?.status===404||error?.status===410)handoffError="expired";else toast(t("تعذر إكمال الخطوة التجريبية","Could not complete demo step"));render()}
  };
  const submit=primary(handoffBusy?t("جارٍ المتابعة…","Continuing…"):({sign_in:t("متابعة بحساب تجريبي","Continue with demo account"),verify:t("تحقق تجريبي","Verify demo"),delivery:t("تأكيد العنوان التجريبي","Confirm demo address")}[step]),()=>advance(step));
  submit.classList.add("handoff-demo-submit");submit.disabled=handoffBusy;
  panel.append(el("p","handoff-privacy-caption",t("تُستخدم البيانات لإكمال هذه العملية فقط، ولا تُحفظ كلمات المرور أو رموز التحقق لدى ري باي","Information is used only for this purchase. RePay does not store passwords or verification codes")),submit);
  if(step==="sign_in"){
    panel.append(el("p","handoff-demo-note",t("إذا ما عندك حساب، سجّل في موقع المتجر ثم ارجع هنا","New to the store? Register on its website, then return here")));
  }
  root.append(panel);
}
function handoffScreen(){
  const id=handoffId();
  root.classList.remove("fig-shell");
  if(loading){root.append(note(t("جارٍ التحقق من الجلسة…","Checking session…")));return}
  if(!profile){rememberHandoffReturn();go("login",true);return}
  if(!id){root.append(note(t("جلسة المتجر غير متاحة","This store session is unavailable")));return}
  if(handoff&&handoff.id!==id){stopHandoff();handoff=null;handoffError="";handoffPaused=false}
  if(!handoff&&!handoffError&&!handoffLoading){
    handoffLoading=true;
    walletRequest("/api/wallet/handoff/"+id).then(payload=>{
      if(payload?.id!==id||typeof payload.status!=="string")throw Error();
      handoff={id,status:payload.status,reason:typeof payload.reason==="string"?payload.reason:"",merchantHost:typeof payload.merchantHost==="string"?payload.merchantHost:"",expiresAt:typeof payload.expiresAt==="string"?payload.expiresAt:"",viewport:payload.viewport,demoStep:parseHandoffDemoStep(payload.demoStep),demoFields:parseHandoffDemoFields(payload.demoStep,payload.demoFields),merchantSiteUrl:typeof payload.merchantSiteUrl==="string"?payload.merchantSiteUrl:""};
      if(payload.status==="expired"||(handoff.expiresAt&&Date.parse(handoff.expiresAt)<=Date.now()))handoffError="expired";
    }).catch(error=>{handoff=null;handoffError=error?.status===404||error?.status===410?"expired":"error"}).finally(()=>{handoffLoading=false;if(page()==="handoff"&&handoffId()===id)render()});
  }
  const header=el("header","handoff-header");
  header.append(image("/assets/repay-logo.png","handoff-logo","RePay"));
  const copy=el("div","handoff-copy");
  copy.append(el("strong","handoff-host",handoff?.merchantHost||""));
  copy.append(el("span","handoff-reason",handoffReasonLabel(handoff?.reason)||""));
  header.append(copy);
  root.append(header);
  if(handoffLoading||!handoff&&!handoffError){root.append(note(t("جارٍ تحميل المتجر…","Loading the store…")));return}
  if(handoffError==="expired"){root.append(note(t("انتهت صلاحية جلسة المتجر","This store session has expired")));return}
  if(handoffError){root.append(note(t("تعذر فتح جلسة المتجر","Could not open the store session")),primary(t("إعادة المحاولة","Retry"),()=>{handoffError="";handoff=null;render()}));return}
  if(handoff.demoStep){stopHandoff();renderHandoffDemo(id);return}
  const stage=el("div","handoff-stage");
  const frame=image(handoffFrame||"","handoff-frame",handoff.merchantHost||t("المتجر","Store"));
  frame.hidden=!handoffFrame;
  if(!handoffFrame&&!handoffPaused)stage.append(el("p","handoff-loading",t("جارٍ تحميل المتجر…","Loading the store…")));
  stage.append(frame);
  if(handoffPaused)stage.append(el("p","handoff-paused",t("جارٍ إكمال الدفع بأمان","Completing payment securely")));
  let dragY=null,moved=false;
  stage.addEventListener("pointerdown",event=>{dragY=event.clientY;moved=false});
  stage.addEventListener("pointermove",event=>{if(dragY==null)return;const delta=dragY-event.clientY;if(Math.abs(delta)>2){moved=true;sendHandoff({type:"scroll",deltaY:Math.round(delta)});dragY=event.clientY}});
  stage.addEventListener("pointerup",event=>{if(!moved)sendHandoff({type:"tap",...handoffPoint(event,frame.hidden?stage:frame)});dragY=null});
  stage.addEventListener("wheel",event=>{event.preventDefault();sendHandoff({type:"scroll",deltaY:Math.round(event.deltaY)})},{passive:false});
  root.append(stage);
  const field=el("input","input handoff-text");
  field.type="text";field.autocomplete="off";field.placeholder=t("اكتب هنا","Type here");field.setAttribute("aria-label",t("اكتب في المتجر","Type in the store"));
  field.addEventListener("input",()=>{const next=field.value;if(next.startsWith(handoffTyped)){const added=next.slice(handoffTyped.length);if(added)sendHandoff({type:"text",text:added})}handoffTyped=next});
  field.addEventListener("keydown",event=>{if(event.key==="Enter"){event.preventDefault();sendHandoff({type:"text",text:"\n"})}});
  root.append(field);
  const done=primary(handoffBusy?t("جارٍ المتابعة…","Continuing…"):t("تم، كمّل","Done, continue"),async()=>{
    if(handoffBusy)return;handoffBusy=true;render();
    try{
      const result=await walletRequest("/api/wallet/handoff/"+id+"/complete",{method:"POST",data:{}});
      if(result?.status==="needs_customer_action"){handoff={...handoff,status:result.status,reason:typeof result.reason==="string"?result.reason:handoff.reason,merchantSiteUrl:typeof result.merchantSiteUrl==="string"?result.merchantSiteUrl:handoff.merchantSiteUrl};handoffBusy=false;render();return}
      const next=result?.status==="pending"?handoffApprovalUrl(result.approvalUrl):null;
      if(next){stopHandoff();location.assign(next);return}
      handoffBusy=false;toast(t("تعذر إكمال خطوة المتجر","Could not finish the store step"));render();
    }catch(error){handoffBusy=false;if(error?.status===404||error?.status===410){handoffError="expired";render();return}toast(t("تعذر إكمال خطوة المتجر","Could not finish the store step"));render()}
  });
  done.classList.add("handoff-done");
  if(["merchant_login_required","merchant_signup_required"].includes(handoff.reason))appendMerchantSignupLink(root);
  root.append(done);
  if(!handoffStream&&typeof RePay.openHandoff==="function")handoffStream=RePay.openHandoff(id,onHandoffMessage);
}

function directPaymentScreen(){
  root.append(nav("profile"),title(t("الدفع عبر ري باي","Pay with RePay")));
  if(!profile){
    root.append(muted(t("سجّل الدخول لاستخدام بطاقتك المحفوظة.","Sign in to use your saved card.")),
      primary(t("تسجيل الدخول","Sign in"),()=>{try{sessionStorage.setItem("repay-pay-return","1")}catch{}go("login")}));
    return;
  }
  // A transferable checkout link may contain a merchant's session secret.
  // Accept only an HTTPS URL supplied by the user; never put it in history, storage or logs.
  const checkout=field(t("رابط صفحة الدفع الجاهزة","Prepared checkout link"),"","url");
  checkout.i.setAttribute("maxlength","500");checkout.i.setAttribute("spellcheck","false");
  const amount=field(t("الإجمالي النهائي (ريال سعودي)","Final total (SAR)"),"","text");
  amount.i.inputMode="decimal";
  root.append(muted(t("جهّز السلة والتوصيل في المتجر أولًا، ثم أدخل رابط الدفع والإجمالي النهائي.","Prepare your cart and delivery on the merchant first, then enter the checkout link and final total.")),checkout.l,amount.l);
  let busy=false;
  const submit=primary(t("متابعة إلى التأكيد","Continue to approval"),async()=>{
    if(busy)return;
    let link;
    try{link=new URL(checkout.i.value.trim());if(link.protocol!=="https:"||link.username||link.password||link.hash||link.port||link.href.length>500)throw Error()}catch{toast(t("أدخل رابط دفع HTTPS صالحًا","Enter a valid HTTPS checkout link"));return}
    const raw=RePay.digits(amount.i.value.trim()).replace(/٫/g,".");
    if(!/^\d+(?:\.\d{1,2})?$/.test(raw)){toast(t("أدخل إجماليًا صحيحًا بالريال","Enter a valid SAR total"));return}
    const [whole,fraction=""]=raw.split(".");
    const minor=Number(whole)*100+Number(fraction.padEnd(2,"0"));
    if(!Number.isSafeInteger(minor)||minor<=0){toast(t("أدخل إجماليًا صحيحًا بالريال","Enter a valid SAR total"));return}
    busy=true;submit.disabled=true;checkout.i.disabled=true;amount.i.disabled=true;
    try{
      const response=await walletRequest("/api/wallet/payments/prepare",{method:"POST",data:{checkoutUrl:link.href,amountMinor:minor,currency:"SAR"}});
      if(!root.contains?.(submit)&&!submit.isConnected)return;
      if(response?.status==="no_saved_card"){checkout.i.value="";go("add-card");return}
      const next=response?.status==="pending"&&response.amountMinor===minor&&response.currency==="SAR"?handoffApprovalUrl(response.approvalUrl):null;
      if(next){checkout.i.value="";location.assign(next);return}
      toast(t("تعذر تجهيز طلب الدفع، لم تُنفّذ أي عملية","Payment could not be prepared; no payment was submitted"));
    }catch(error){
      const code=error?.code;
      toast(code==="merchant_integration_required"?t("تكامل الدفع لهذا المتجر غير معتمد بعد","This merchant integration is not ready"):
        code==="amount_mismatch"?t("تغيّر المبلغ النهائي. راجع الإجمالي لدى المتجر","The final total changed. Review it on the merchant"):
        code==="agent_purchase_disabled"||code==="card_selection_required"?t("راجع البطاقة الأساسية وتفعيل الشراء عبر الوكيل","Review your default card and agent purchase setting"):
        code==="agent_checkout_unavailable"||code==="checkout_form_not_found"?t("جلسة الدفع غير قابلة للنقل أو نموذج البطاقة غير متاح","Checkout cannot be transferred or the card form is unavailable"):
        error?.status===404?t("الدفع المباشر غير متاح حاليًا","Direct payment is not available yet"):
        t("تعذر الاتصال. تحقق من العمليات قبل إعادة المحاولة","Unable to connect. Check your payments before retrying"));
    }finally{busy=false;submit.disabled=false;checkout.i.disabled=false;amount.i.disabled=false}
  });
  root.append(actions(submit));
}

function render(){syncApprovalId();syncWalletBusy();if(resendTimer){clearInterval(resendTimer);resendTimer=null}if(page()!=="handoff")stopHandoff();applyLanguage();root.replaceChildren();root.classList.remove("registration-form","auth-native","fig-shell");root.dataset.screen=page();if(loading){root.append(loadingLogo());return}if(startupFailure){sessionUnavailable();return}if(deletionPending&&page()!=="deletion"){go("deletion",true);return}if(profile?.registrationRequired){completeRegistration();return}if(!loading&&!profile&&page()==="profile"){go("login",true);return}const screens={pay:directPaymentScreen,profile:profileScreen,agents:agentsScreen,cards:cardsScreen,"card-detail":cardDetailScreen,transactions:transactionScreen,subscriptions:subscriptionScreen,"add-card":addCard,approval,"approval-verify":approvalVerify,"oauth-consent":oauthConsentScreen,handoff:handoffScreen,login,register,otp,deletion:deletionScreen};screens[page()]();if(!["login","register","pay"].includes(page()))window.RePayPixel?.project(root,page()==="approval-verify"&&root.querySelector("input")?"otp":page(),lang,false,approvalDecision);}
matchMedia("(min-width:600px)").addEventListener("change",()=>{closeSheet(false);render()});window.addEventListener("popstate",()=>{closeSheet(false);render()});document.addEventListener("keydown",e=>{if(e.key==="Escape"&&modal)closeSheet();if(e.key==="Tab"&&modal){const nodes=[...modal.querySelectorAll("button:not(:disabled),input:not(:disabled),[role=button]:not([aria-disabled=true])")];if(nodes.length&&e.shiftKey&&document.activeElement===nodes[0]){e.preventDefault();nodes.at(-1).focus()}else if(nodes.length&&!e.shiftKey&&document.activeElement===nodes.at(-1)){e.preventDefault();nodes[0].focus()}}});
window.addEventListener("repay-session-expired",()=>{deletionPending=null;subscriptionController.reset();profile=null;savedCards=null;cardLoadError=false;challenge=null;signupData=null;phoneLink=null;emailChange=null;maskedOtpPhone=null;maskedOtpEmail=null;transferReview=null;transferError=false;approvalDecision=null;vaultEnabled=false;vaultStatusLoaded=false;clearVaultPayment();resetPayments();go("login",true);toast(t("انتهت جلستك، سجل الدخول من جديد","Session expired, sign in again"));});
// A transport outage is not an authentication verdict. Never enter login
// or clear stored credentials just because either startup GET temporarily
// fails. Only a real 401 is anonymous/expired; split core still invalidates
// a verified token on 401 or its real 30-day expiry.
function sessionUnavailable(){
  root.append(authHeading(t("تعذر الاتصال مؤقتًا","Temporarily unable to connect"),t("تحقق من اتصالك ثم حاول من جديد","Check your connection and try again")),primary(t("إعادة المحاولة","Retry"),()=>{if(!loading)void initializeSession()}),authFooter());
}
async function initializeSession(){
  loading=true;startupFailure=false;apiReady=false;vaultEnabled=false;vaultStatusLoaded=false;render();
  const bootstrap=async()=>{
    const result=await walletRequest("/api/session");
    if(typeof result?.csrfToken!=="string"||!result.csrfToken)throw Error("Invalid session response");
  };
  try{
    try{await bootstrap()}
    catch(e){
      if(e?.status!==401)throw e;
      RePay.clearSession?.();await bootstrap();
    }
    try{
      const p=await walletRequest("/api/profile");
      if(typeof p?.fullName!=="string")throw Error("Invalid profile response");
      profile=p;
    }catch(e){
      if(e?.status!==401)throw e;
      profile=null;
      // Verified 401 in split core may have reset access/CSRF. Bootstrap a
      // fresh anonymous session before enabling the sign-in form. Existing
      // anonymous bootstrap is reused by core without another HTTP call.
      await bootstrap();
    }
    apiReady=true;
  }catch{
    startupFailure=true;
  }finally{
    loading=false;
    if(!startupFailure&&page()==="otp"&&!challenge){go("login",true);return}
    render();
  }
}
void initializeSession();
})();

