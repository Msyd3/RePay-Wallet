"use strict";
(() => {
const services=[
 ["shahid","Shahid","video","شاهد شاهد في آي بي mbc shahid vip"],["watch-it","WATCH IT","video","واتش ات واتش إت واتشيت watchit"],["stc-tv","stc tv","video","اس تي سي تي في اس تي سي تلفزيون stctv"],["osn-plus","OSN+","video","او اس ان أو إس إن osn plus"],["jahez-prime","Jahez Prime","delivery","جاهز برايم جاهز"],["anghami","Anghami","music","أنغامي انغامي بلس"],
 ["netflix","Netflix","video","نتفلكس نتفليكس"],["spotify","Spotify","music","سبوتيفاي سبوتفاي"],["youtube-premium","YouTube Premium","video","يوتيوب بريميوم يوتيوب"],["icloud","iCloud+","storage","اي كلاود آي كلاود ابل كلاود"],["disney-plus","Disney+","video","ديزني ديزني بلس"],["chatgpt","ChatGPT","ai","شات جي بي تي تشات جي بي تي اوبن اي اي"],["amazon-prime","Amazon Prime","shopping","أمازون أمازون برايم امازون"],["apple-music","Apple Music","music","أبل ميوزك ابل ميوزك"],["google-one","Google One","storage","جوجل ون قوقل ون غوغل ون"],["adobe","Adobe Creative Cloud","software","أدوبي ادوبي كريتيف كلاود"],["playstation-plus","PlayStation Plus","games","بلايستيشن بلس بلاي ستيشن"],
 ["prime-video","Prime Video","video","برايم فيديو امازون فيديو"],["noon-one","noon one","shopping","نون ون نون"],["claude","Claude","ai","كلود انثروبيك"],["gemini","Gemini","ai","جيميني جيميناي جوجل"],["notion","Notion","productivity","نوشن"],["dropbox","Dropbox","storage","دروب بوكس"],["onepassword","1Password","utility","ون باسورد 1 باسورد"],["canva","Canva","software","كانفا"],["duolingo","Duolingo","education","دولينجو دولينغو"],["microsoft-365","Microsoft 365","productivity","مايكروسوفت اوفيس 365"],["telegram-premium","Telegram Premium","social","تيليجرام تلغرام بريميوم"],["snapchat-plus","Snapchat+","social","سناب شات بلس سناب"],["soundcloud","SoundCloud","music","ساوند كلاود"],["youtube-music","YouTube Music","music","يوتيوب ميوزك"],["x-premium","X Premium","social","اكس بريميوم تويتر"],["perplexity","Perplexity","ai","بيربليكسيتي"],["grok","Grok","ai","جروك غروك"],["headspace","Headspace","health","هيدسبيس"],["strava","Strava","health","سترافا"],["linkedin-premium","LinkedIn Premium","productivity","لينكدن لينكد إن"]
].map(([id,name,category,aliases])=>({id,name,category,aliases,logo:["perplexity","grok"].includes(id)?"/assets/agents/"+(id==="perplexity"?"perplexity-color":id)+".svg":["headspace","strava","linkedin-premium","microsoft-365"].includes(id)?null:"/assets/subscriptions/"+id+(["icloud","adobe","amazon-prime"].includes(id)?".svg":".png")}));
const byId=new Map(services.map(s=>[s.id,s]));
const categories={video:["ترفيه","Entertainment"],music:["موسيقى","Music"],delivery:["توصيل","Delivery"],storage:["تخزين سحابي","Cloud storage"],ai:["ذكاء اصطناعي","AI"],shopping:["تسوق","Shopping"],software:["برامج","Software"],games:["ألعاب","Gaming"],productivity:["إنتاجية","Productivity"],utility:["أدوات","Utilities"],education:["تعليم","Education"],social:["تواصل اجتماعي","Social"],health:["صحة","Health"],other:["أخرى","Other"]};
const currencies=["SAR","USD","EUR","GBP","AED","KWD","BHD","OMR","QAR","JPY","CAD","AUD","CHF","INR","CNY","EGP","JOD"],intervals=["daily","weekly","monthly","yearly"];
const currencySymbols={SAR:"",USD:"$",EUR:"€",GBP:"£",AED:"د.إ",KWD:"د.ك",BHD:"د.ب",OMR:"ر.ع.",QAR:"ر.ق",JPY:"¥",CAD:"C$",AUD:"A$",CHF:"Fr",INR:"₹",CNY:"CN¥",EGP:"ج.م",JOD:"د.أ"};
const digitsFor=c=>["KWD","BHD","OMR","JOD"].includes(c)?3:c==="JPY"?0:2;
const plainDigits=s=>String(s??"").replace(/[٠-٩۰-۹]/g,d=>String(d.charCodeAt(0)-(d>="۰"?0x6f0:0x660)));
function parseAmount(input,currency){
 if(!currencies.includes(currency))return null;
 let s=plainDigits(input).trim().replace(/٫/g,".");if(!s.includes(".")&&s.includes(","))s=s.replace(",",".");
 const d=digitsFor(currency),m=s.match(/^(\d{1,10})(?:\.(\d{0,3}))?$/);
 if(!m||(m[2]||"").length>d||(d===0&&s.includes(".")))return null;
 const n=Number(m[1])*10**d+Number((m[2]||"").padEnd(d,"0")||"0");
 return Number.isSafeInteger(n)&&n>=0&&n<=999999999?n:null;
}
const formatMinor=(n,c)=>new Intl.NumberFormat("en-US",{minimumFractionDigits:digitsFor(c),maximumFractionDigits:digitsFor(c)}).format(n/10**digitsFor(c));
const iso=d=>d.toISOString().slice(0,10);
function dateOnly(v){if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;const d=new Date(v+"T00:00:00Z");return Number.isNaN(d.getTime())||iso(d)!==v?null:d}
function todayISO(now=new Date()){const p=new Intl.DateTimeFormat("en-CA",{timeZone:"Asia/Riyadh",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(now);return ["year","month","day"].map(k=>p.find(x=>x.type===k).value).join("-")}
function advanceDate(anchor,interval,index){
 const d=dateOnly(anchor);if(!d)return null;
 if(interval==="daily"||interval==="weekly"){d.setUTCDate(d.getUTCDate()+index*(interval==="weekly"?7:1));return d}
 const y=d.getUTCFullYear(),m=d.getUTCMonth()+index*(interval==="yearly"?12:1);
 return new Date(Date.UTC(y,m,Math.min(d.getUTCDate(),new Date(Date.UTC(y,m+1,0)).getUTCDate())));
}
function occurrences(r,start,end){
 const a=dateOnly(r.nextPaymentDate);if(!a||a>end)return [];
 const interval=r.interval,delta=(start-a)/86400000;let i=interval==="daily"||interval==="weekly"?Math.max(0,Math.ceil(delta/(interval==="weekly"?7:1))):Math.max(0,Math.floor(((start.getUTCFullYear()-a.getUTCFullYear())*12+start.getUTCMonth()-a.getUTCMonth())/(interval==="yearly"?12:1))-1);
 const out=[];for(let guard=0;guard<40;guard++,i++){const date=advanceDate(r.nextPaymentDate,interval,i);if(!date||date>end)break;if(date>=start)out.push({...r,date,day:date.getUTCDate()})}return out;
}
const totals=items=>{const m=new Map();for(const x of items)m.set(x.currency,(m.get(x.currency)||0)+x.amountMinor);return [...m]};
function normalizeRecord(r){
 if(!r||typeof r.id!=="string"||!/^[a-f0-9]{32}$/.test(r.id)||typeof r.name!=="string"||!r.name.trim()||r.name.length>100||!currencies.includes(r.currency)||!intervals.includes(r.interval)||!Number.isSafeInteger(r.amountMinor)||r.amountMinor<0||r.amountMinor>999999999||!dateOnly(r.nextPaymentDate)||!dateOnly(r.startedDate||r.nextPaymentDate)||r.trialEndDate!=null&&!dateOnly(r.trialEndDate))return null;
 return {id:r.id,name:r.name.trim(),serviceId:typeof r.serviceId==="string"&&/^[a-z0-9][a-z0-9-]{0,63}$/.test(r.serviceId)?r.serviceId:null,amountMinor:r.amountMinor,currency:r.currency,interval:r.interval,nextPaymentDate:r.nextPaymentDate,startedDate:r.startedDate||r.nextPaymentDate,trialEndDate:r.trialEndDate||null,agentAuthorized:false};
}
const normalizeSearch=s=>String(s??"").normalize("NFKD").replace(/[\u064b-\u065f\u0670]/g,"").replace(/[أإآ]/g,"ا").replace(/[^\p{L}\p{N}]+/gu," ").toLowerCase().trim();
const findServices=q=>{const words=normalizeSearch(q).split(" ").filter(Boolean);return services.filter(s=>words.every(w=>normalizeSearch(s.name+" "+s.aliases+" "+s.id).includes(w)))};
const safeSearch=q=>q.length>=2&&q.length<=80&&!/@|https?:|www\.|\d{7}|[\u0000-\u001f\u007f]/i.test(q);
// Exact generic names only: avoid treating e.g. "Water Works Ltd" as a utility bill.
const utilityAliases=[
 ["💧",["water","water bill","water utility","water utilities","ماء","الماء","مياه","المياه","مويه","المويه","فاتورة الماء","فاتوره الماء","فاتورة المياه","فاتوره المياه","فاتورة مويه"]],
 ["⚡",["electricity","electricity bill","electric bill","power bill","كهرباء","الكهرباء","فاتورة الكهرباء","فاتوره الكهرباء","فاتورة كهرباء"]],
 ["🔥",["gas","gas bill","natural gas","غاز","الغاز","فاتورة الغاز","فاتوره الغاز"]],
 ["📶",["internet","internet bill","wifi","wi fi","broadband","انترنت","الانترنت","نت","النت","فاتورة الانترنت","فاتورة النت"]]
].flatMap(([emoji,aliases])=>aliases.map(alias=>[normalizeSearch(alias),emoji]));
const utilityMap=new Map(utilityAliases);
function genericIdentity(name){
 const value=String(name??"").trim().normalize("NFC"),utility=utilityMap.get(normalizeSearch(value));
 if(utility)return {text:utility,utility:true};
 // Segment a user's name as graphemes so Arabic combining marks and accent marks stay together.
 const segments=typeof Intl.Segmenter==="function"?Array.from(new Intl.Segmenter(undefined,{granularity:"grapheme"}).segment(value),x=>x.segment):Array.from(value);
 const first=segments.find(x=>/[\p{L}\p{N}]/u.test(x));
 return {text:first||"·",utility:false};
}
function createController(D){
 const {root,overlay,el,append,btn,image,title,muted,money,nav,primary,secondary,sheet,closeSheet,toast,t,go,renderWallet,getProfile,getLang,currentPage,api}=D;
 let account=null,records=null,loading=false,failed=false,monthOffset=0,flip=0,expanded=new Set(),seq=0,mutation=false;
 const active=p=>getProfile()===p&&currentPage()==="subscriptions";
 function reset(){account=null;records=null;loading=false;failed=false;monthOffset=0;flip=0;expanded=new Set();seq++;mutation=false}
 function ensureAccount(){const p=getProfile();if(account!==p){reset();account=p}return p}
 function icon(s,cls="subs-icon"){
  const mark=genericIdentity(s.name),logo=mark.utility?null:byId.get(s.serviceId||s.id)?.logo||s.logo||null;
  const wrap=el("span",cls+(logo?" subs-brand-icon":" subs-generic-icon"));wrap.setAttribute("aria-hidden","true");
  wrap.append(logo?image(logo,"",""):el("span","subs-generic-mark"+(mark.utility?" subs-utility-mark":""),mark.text));return wrap;
 }
 function stacked(items,cls="subs-stack-icon"){const wrap=el("span",cls+(items.length>1?" stacked":""));wrap.setAttribute("aria-hidden","true");for(const item of items.slice(0,3).reverse())wrap.append(icon(item,"subs-stack-item"));return wrap}
 function currencyMark(c){return c==="SAR"?image("/assets/sar-ink.svg","subs-sar-symbol",""):el("span","subs-currency-glyph",currencySymbols[c]||c)}
 function amount(n,c){const formatted=formatMinor(n,c),node=append(el("span","amount subs-currency-amount"),currencyMark(c),el("span","",formatted));node.dir="ltr";node.setAttribute("aria-label",formatted+" "+c);return node}
 function amounts(items,zero=false){const wrap=el("span","subs-totals"),sums=totals(items);if(!sums.length&&zero)sums.push(["SAR",0]);for(const [c,n] of sums)wrap.append(amount(n,c));if(!sums.length)wrap.append(el("span","amount","—"));return wrap}
 async function load(force=false){
  const p=ensureAccount();if(!p||loading||(!force&&(records!==null||failed)))return;
  const stamp=++seq;loading=true;failed=false;
  try{const r=await api("/api/subscriptions");if(stamp!==seq||getProfile()!==p)return;
   if(!Array.isArray(r?.subscriptions)||r.subscriptions.length>250)throw Error();const valid=r.subscriptions.map(normalizeRecord);if(valid.some(x=>!x))throw Error();records=valid;failed=false;
  }catch{if(stamp===seq&&getProfile()===p){failed=true;records=null}}
  finally{if(stamp===seq&&getProfile()===p){loading=false;if(active(p))renderWallet()}}
 }
 function subscriptionSheet(heading,content){
  const dismiss=btn("×",()=>closeSheet(),"icon-btn subs-sheet-close");dismiss.dir="ltr";dismiss.setAttribute("aria-label",t("إغلاق","Close"));
  sheet(heading,"",[dismiss,...content],{native:true});
  overlay.querySelector(".sheet")?.classList.add("subscription-sheet");
 }
 const addedCount=s=>records?.filter(r=>s.id&&r.serviceId===s.id).length||0;
 const added=s=>{const n=addedCount(s);return n===1?t("مضاف","Added"):n>1?t("مضاف ("+n+")","Added ("+n+")"):""};
 const intervalLabels={daily:["يوميًا","per day"],weekly:["أسبوعيًا","per week"],monthly:["شهريًا","per month"],yearly:["سنويًا","per year"]};
 function select(options,value,cls,label){const s=el("select",cls);s.setAttribute("aria-label",label);for(const [v,l] of options){const o=el("option","",l);o.value=v;s.append(o)}s.value=value;return s}
 function dateInput(label,value){const i=el("input","subs-date-input");i.type="date";i.dir="ltr";i.value=value;i.setAttribute("aria-label",label);return i}
 const formRow=(label,control)=>append(el("div","subs-form-row"),el("span","subs-row-label",label),control);
 function openForm(service=null,record=null){
  const p=ensureAccount();if(!p)return go("login");if(mutation){toast(t("انتظر اكتمال التحديث الحالي","Wait for the current update"));return}
  const now=todayISO(),next=dateInput(t("الدفعة التالية","Next payment"),record?.nextPaymentDate||now);
  const currency=select(currencies.map(c=>[c,c+(currencySymbols[c]?" · "+currencySymbols[c]:"")]),record?.currency||"SAR","subs-currency-select",t("العملة","Currency"));currency.dir="ltr";
  const symbol=el("span","subs-currency-symbol");symbol.setAttribute("aria-hidden","true");
  const currencyControl=append(el("span","subs-currency-control"),symbol,currency);
  const syncCurrency=()=>symbol.replaceChildren(currencyMark(currency.value));syncCurrency();
  const value=el("input","subs-amount-input");value.type="text";value.dir="ltr";value.inputMode="decimal";value.autocomplete="off";value.placeholder="0";value.maxLength=14;value.setAttribute("aria-label",t("قيمة الاشتراك","Subscription amount"));value.value=record?(record.amountMinor/10**digitsFor(record.currency)).toFixed(digitsFor(record.currency)):"";
  const recurrence=select(intervals.map(i=>[i,t(...intervalLabels[i])]),record?.interval||"monthly","subs-interval-select",t("التكرار","Recurrence"));
  const name=el("input","subs-name-input subs-search");name.type="text";name.dir="auto";name.autocomplete="off";name.maxLength=100;name.placeholder=t("اكتب اسم الاشتراك","Enter subscription name");name.setAttribute("aria-label",name.placeholder);name.value=record?.name||service?.name||"";
  const originalName=name.value.trim(),originalServiceId=record?.serviceId||service?.id||null;
  let selected=originalServiceId?{...(byId.get(originalServiceId)||service||{}),id:originalServiceId}:null;
  const brand=el("span","subs-name-brand");const refreshBrand=()=>brand.replaceChildren(icon({...selected,name:name.value},"subs-name-icon"));refreshBrand();
  const suggestions=el("div","subs-suggestions subs-directory-list");
  suggestions.setAttribute("aria-live","polite");
  // Text mirrors size the editable fields to their actual contents without
  // inline styles or relying on browser-specific field-sizing support.
  const fittedInput=input=>{
   const mirror=el("span","subs-field-mirror");mirror.setAttribute("aria-hidden","true");
   const sync=()=>{mirror.textContent=input.value||input.placeholder||" "};
   const wrap=append(el("span","subs-fitted-input"),mirror,input);sync();
   input.addEventListener("input",sync);return {wrap,sync};
  };
  const fittedName=fittedInput(name),fittedAmount=fittedInput(value);
  const nameControl=append(el("div","subs-name-control"),brand,fittedName.wrap);
  const nameRow=formRow(t("الاسم","Name"),nameControl);
  const amountControl=append(el("div","subs-amount-entry"),currencyControl,fittedAmount.wrap);amountControl.dir="ltr";
  const fields=append(el("section","subs-form-fields subs-compact-fields"),nameRow,suggestions,formRow(t("المبلغ","Amount"),amountControl),formRow(t("التكرار","Recurrence"),recurrence),formRow(t("الدفعة التالية","Next payment"),next));
  const status=muted(t("سجل للمتابعة فقط. لا يفعّل هذا اشتراكًا أو خصمًا أو صلاحية دفع","Tracking only. This does not activate a subscription, charge you, or authorize payment"));
  let querySeq=0,timer=null,removeButton=null;
  const values=()=>{
   const displayName=name.value.trim(),amt=parseAmount(value.value,currency.value),nextDate=next.value,startDate=record?.startedDate||(nextDate<now?nextDate:now);
   if(!displayName||displayName.length>100||/[\u0000-\u001f\u007f]/.test(displayName)||amt===null||!dateOnly(startDate)||!dateOnly(nextDate)||startDate>nextDate||!intervals.includes(recurrence.value))return null;
   return {serviceId:selected?.id||null,name:displayName,amountMinor:amt,currency:currency.value,interval:recurrence.value,startedDate:startDate,nextPaymentDate:nextDate,trialEndDate:record?.trialEndDate?(nextDate===record.nextPaymentDate?record.trialEndDate:nextDate):null};
  };
  const save=primary(record?t("حفظ التعديلات","Save changes"):t("إضافة الاشتراك","Add subscription"),async()=>{
   if(mutation||!active(p))return;const data=values();if(!data){toast(t("أكمل الاسم والمبلغ والتاريخ بشكل صحيح","Enter a valid name, amount and date"));return}
   mutation=true;seq++;loading=false;syncSave();
   try{const r=await api(record?"/api/subscriptions/"+record.id:"/api/subscriptions",{method:record?"PATCH":"POST",data});if(getProfile()!==p)return;const saved=normalizeRecord(r?.subscription);if(!saved)throw Error();
    records=record?(records||[]).map(x=>x.id===record.id?saved:x):[...(records||[]),saved];failed=false;
    if(active(p)){closeSheet(false);renderWallet();toast(record?t("تم تحديث الاشتراك","Subscription updated"):t("تمت إضافة الاشتراك","Subscription added"))}await load(true);
   }catch{if(active(p))toast(t("تعذر حفظ الاشتراك، حاول من جديد","Could not save the subscription, try again"))}
   finally{if(getProfile()===p){mutation=false;syncSave()}}
  });save.classList.add("subs-save");
  const syncSave=()=>{save.disabled=mutation||!values();for(const field of [name,value,currency,recurrence,next])field.disabled=mutation;if(removeButton)removeButton.disabled=mutation};
  function pick(s){querySeq++;clearTimeout(timer);selected=s.id?s:null;name.value=s.name;fittedName.sync();refreshBrand();suggestions.replaceChildren();syncSave()}
  const listItem=(s,found=false)=>append(btn("",()=>pick(s),"subs-service-row"),icon(s,"subs-list-logo"),append(el("span","stack"),el("strong","",s.name),el("small","",found?s.domain:t(...(categories[s.category]||categories.other)))),addedCount(s)?el("small","subs-added",added(s)):null,el("span","row-chevron"));
  function updateName(){
   const stamp=++querySeq;clearTimeout(timer);const q=name.value.trim().slice(0,100),matches=findServices(q);
   // Keep the saved service on unchanged name; otherwise an exact brand name
   // or an explicit choice is required before displaying a brand mark.
   selected=q===originalName&&originalServiceId?{...(byId.get(originalServiceId)||service||{}),id:originalServiceId}:matches.find(s=>normalizeSearch(s.name)===normalizeSearch(q))||null;
   refreshBrand();suggestions.replaceChildren();syncSave();if(!q)return;
   for(const s of matches.slice(0,5))suggestions.append(listItem(s));
   suggestions.append(append(btn("",()=>pick({id:null,name:q}),"subs-custom-btn"),icon({name:q},"subs-list-logo"),el("span","",t("استخدام اسم مخصص: "+q,"Use custom name: "+q))));
   if(matches.length===0){
    const hint=el("p","muted subs-search-status",safeSearch(q)?t("جارٍ البحث عن الخدمة…","Searching for the service…"):t("أدخل اسم الخدمة فقط، أو أضفها يدويًا","Enter just the service name, or add it manually"));suggestions.append(hint);
    if(safeSearch(q))timer=setTimeout(async()=>{if(stamp!==querySeq||!name.isConnected||!active(p))return;try{
     const r=await api("/api/subscriptions/search",{method:"POST",data:{query:q}});if(stamp!==querySeq||!name.isConnected||!active(p))return;
     const found=Array.isArray(r?.results)?r.results.filter(x=>typeof x?.name==="string"&&x.name.trim()&&x.name.length<=100&&typeof x.domain==="string"&&x.domain.length<=253).slice(0,5):[];
     if(!found.length){hint.textContent=t("لم نجد خدمة مطابقة، أضفها يدويًا","No matching service, add it manually");return}
     hint.textContent=t("نتائج البحث، تحقق من اسم الخدمة قبل إضافتها","Search results, check the service name before adding");for(const s of found)suggestions.append(listItem({id:null,name:s.name.trim(),domain:s.domain,category:"other"},true));
    }catch{if(stamp===querySeq&&name.isConnected)hint.textContent=t("البحث الخارجي غير متاح، أضفها يدويًا","External search unavailable, add it manually")}},350);
   }
  }
  name.addEventListener("input",updateName);
  value.addEventListener("input",syncSave);currency.addEventListener("change",()=>{syncCurrency();syncSave()});recurrence.addEventListener("change",syncSave);next.addEventListener("input",syncSave);next.addEventListener("change",syncSave);
  if(record)removeButton=btn(t("حذف","Delete"),()=>{if(!mutation)confirmRemoval(record,service)},"pill subs-remove");
  const actions=record?append(el("div","subs-edit-actions"),save,removeButton):save;
  subscriptionSheet(record?t("تعديل الاشتراك","Edit subscription"):t("اشتراك جديد","New subscription"),[fields,status,actions]);
  syncSave();
 }
 function confirmRemoval(record,service){
  const p=getProfile();const remove=primary(t("حذف من القائمة","Remove from list"),async()=>{
   if(mutation||!active(p))return;mutation=true;seq++;loading=false;remove.disabled=true;
   try{const r=await api("/api/subscriptions/"+record.id,{method:"DELETE"});if(getProfile()!==p)return;if(r?.deleted!==true)throw Error();records=(records||[]).filter(s=>s.id!==record.id);
    if(active(p)){closeSheet(false);renderWallet();toast(t("تم حذف الاشتراك من القائمة","Subscription removed from list"))}await load(true);
   }catch{if(active(p))toast(t("تعذر حذف الاشتراك","Could not remove subscription"))}
   finally{if(getProfile()===p){mutation=false;remove.disabled=false}}
  });remove.classList.add("danger");subscriptionSheet(t("حذف الاشتراك","Remove subscription"),[muted(t("سيُحذف من متابعتك في ري باي فقط. لن يلغي اشتراكك لدى مقدم الخدمة","This only removes it from RePay tracking. It does not cancel your subscription with the provider")),remove,secondary(t("إلغاء","Cancel"),()=>openForm(service,record))]);
 }
 const detail=r=>openForm(byId.get(r.serviceId)||{id:null,name:r.name,category:"other"},r);
 function render(){
  const p=ensureAccount();if(!p){go("login",true);return}const bar=nav("profile",()=>openForm());bar.children[bar.children.length-1]?.setAttribute("aria-label",t("إضافة اشتراك","Add subscription"));root.append(bar,title(t("الاشتراكات","Subscriptions")));
  if(records===null&&!loading&&!failed)load();
  const today=dateOnly(todayISO()),shown=new Date(Date.UTC(today.getUTCFullYear(),today.getUTCMonth()+monthOffset,1)),y=shown.getUTCFullYear(),m=shown.getUTCMonth(),end=new Date(Date.UTC(y,m+1,0));
  const dated=(records||[]).flatMap(item=>occurrences(item,shown,end)).sort((a,b)=>a.day-b.day||a.name.localeCompare(b.name)),groups=new Map();for(const item of dated){const k=iso(item.date);if(!groups.has(k))groups.set(k,[]);groups.get(k).push(item)}
  const upcoming=dated.filter(x=>x.date>=today),locale=getLang()==="ar"?"ar-SA-u-ca-gregory":"en-GB",monthName=new Intl.DateTimeFormat(locale,{month:"long",timeZone:"UTC"}).format(shown);
  const caption=monthOffset===0?t("المتبقي هذا الشهر","Remaining this month"):monthOffset>0?t("المستحق في هذا الشهر","Due this month"):t("المجدول في هذا الشهر","Scheduled in this month");
  root.append(append(el("section","subs-hero"),records===null?amounts([]):amounts(monthOffset<0?dated:upcoming,true),el("p","muted",caption)));
  const rings=el("div","subs-rings");rings.setAttribute("aria-hidden","true");for(let i=0;i<9;i++)rings.append(el("span"));
  const arrow=point=>{const c=el("span","subs-chevron point-"+point);c.setAttribute("aria-hidden","true");return c};
  const prev=btn("",()=>{if(monthOffset>-120){monthOffset--;flip=-1;renderWallet()}},"icon-btn subs-prev");prev.append(arrow("left"));prev.setAttribute("aria-label",t("الشهر السابق","Previous month"));
  const next=btn("",()=>{if(monthOffset<120){monthOffset++;flip=1;renderWallet()}},"icon-btn subs-next");next.append(arrow("right"));next.setAttribute("aria-label",t("الشهر التالي","Next month"));
  const head=append(el("div","subs-cal-head"),append(el("h2","subs-month"),el("span","subs-month-name",monthName+" "),el("span","subs-year",String(y))),append(el("div","subs-cal-nav"),prev,next));
  const weekdays=getLang()==="ar"?["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"]:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  const grid=el("div","subs-grid");for(const day of weekdays)grid.append(el("span","subs-weekday",day));
  for(let cell=0;cell<42;cell++){const date=new Date(Date.UTC(y,m,cell-shown.getUTCDay()+1)),inMonth=date.getUTCMonth()===m,key=iso(date),items=inMonth?groups.get(key):null;
   const box=el("div","subs-day"+(inMonth?"":" outside")+(key===iso(today)?" today":""));
   if(items?.length){box.append(stacked(items,"subs-marker"),el("span","subs-badge",String(date.getUTCDate())));if(items.length>1)box.append(el("span","subs-count",String(items.length)));box.setAttribute("aria-label",date.getUTCDate()+" "+monthName+" · "+items.length+" "+t("اشتراك","subscriptions"))}
   else box.append(el("span","subs-date",String(date.getUTCDate())));grid.append(box);
  }
  const pageFlip=flip>0?" flip-next":flip<0?" flip-prev":"";flip=0;
  root.append(append(el("section","subs-calendar"),rings,append(el("div","subs-page"+pageFlip),head,grid)),append(el("div","subs-upcoming-head"),el("h2","",t("القادمة","Upcoming"))));
  if(loading&&records===null){root.append(el("p","empty",t("جارٍ تحميل الاشتراكات…","Loading subscriptions…")));return}
  if(failed&&records===null){root.append(el("p","empty",t("تعذر تحميل الاشتراكات","Could not load subscriptions")),secondary(t("إعادة المحاولة","Try again"),()=>{load(true);renderWallet()}));return}
  if(!upcoming.length)root.append(el("div","empty",t("لا توجد اشتراكات قادمة","No upcoming subscriptions")));
  for(const [key,items] of groups){if(items[0].date<today)continue;const date=items[0].date,diff=Math.round((date-today)/86400000),when=diff===0?t("اليوم","Today"):diff===1?t("غدًا","Tomorrow"):new Intl.DateTimeFormat(locale,{weekday:"long",day:"numeric",month:"long",timeZone:"UTC"}).format(date);
   const multi=items.length>1,opened=expanded.has(key),row=btn("",()=>{if(multi){opened?expanded.delete(key):expanded.add(key);renderWallet()}else detail(items[0])},"subs-row"+(multi?" subs-group-row":""));
   if(multi)row.setAttribute("aria-expanded",String(opened));
   row.append(multi?stacked(items):icon(items[0]),append(el("div","stack"),el("strong","",multi?items.length+" "+t("اشتراكات","subscriptions"):items[0].name),el("small","",when)),amounts(items),el("span","row-chevron"+(opened?" expanded":"")));root.append(row);
   if(multi&&opened){const list=el("section","subs-expanded");for(const item of items)list.append(append(btn("",()=>detail(item),"subs-expanded-row"),icon(item,"subs-list-logo"),el("strong","",item.name),amount(item.amountMinor,item.currency)));root.append(list)}
  }
  const other=(records||[]).filter(x=>!upcoming.some(y=>y.id===x.id));if(other.length){root.append(append(el("div","subs-upcoming-head"),el("h2","",t("اشتراكات أخرى","Other subscriptions"))));for(const item of other)root.append(append(btn("",()=>detail(item),"subs-row subs-other"),icon(item),el("strong","",item.name),amount(item.amountMinor,item.currency),el("span","row-chevron")))}
 }
 return {render,reset};
}
window.RePaySubscriptions={createController,services,currencies,normalizeRecord,parseAmount,formatMinor,advanceDate,occurrences,totals,findServices,safeSearch,todayISO,genericIdentity};
})();
