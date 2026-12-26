"use strict";
(() => {
  const current=document.querySelector('meta[name="repay-release"]')?.content;
  if(!/^[0-9a-f]{24}$/.test(current||"")||location.origin!=="https://wallet.repay.sa")return;
  const marker="_repay_release";
  let interacted=false;
  const keepPage=()=>{interacted=true};
  // Never interrupt a user who has started entering information or a pending auth/payment step.
  for(const event of ["input","change","submit","pointerdown","keydown","compositionstart"])document.addEventListener(event,keepPage,{capture:true,once:true});
  let checking=false;
  async function check(){
    if(checking||interacted)return;checking=true;
    try{
      const response=await fetch("/release.json?check="+Date.now().toString(36),{cache:"no-store",credentials:"omit",redirect:"error",referrerPolicy:"no-referrer",signal:AbortSignal.timeout(4000)});
      if(!response.ok)return;
      const {version}=await response.json();
      if(!/^[0-9a-f]{24}$/.test(version||""))return;
      const url=new URL(location.href);
      if(version===current){
        // Remove only our own known marker, preserving all other URL components.
        if(url.searchParams.get(marker)===current){url.searchParams.delete(marker);history.replaceState(history.state,"",url.href)}
        return;
      }
      // A URL marker is sufficient even with disabled storage or an old CDN
      // response; never retry automatically when already marked.
      if(interacted||url.searchParams.has(marker)||/^\/(?:otp|deletion|approval|summary)(?:\/|\.html|$)/.test(url.pathname))return;
      // Avoid replacing a session that is already being used in a newly mounted form.
      if(document.querySelector('input:focus,textarea:focus,select:focus'))return;
      url.searchParams.set(marker,version);
      location.replace(url.href);
    }catch{/* Network/cache failures should never block the current wallet. */}
    finally{checking=false}
  }
  void check();
  window.addEventListener("pageshow",event=>{if(event.persisted)void check()});
})();
