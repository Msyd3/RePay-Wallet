import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";
const source=await readFile("public/js/core.js","utf8");
const A="a".repeat(64), B="b".repeat(64), C="c".repeat(64), D="d".repeat(64);
function run(fetch,storage=new Map()){
  const events=[];
  const failStorage=()=>{throw Error("session storage forbidden")};
  const context={window:{dispatchEvent:e=>events.push(e.type)},Event,URL,Intl,AbortSignal,FormData,
    location:{origin:"https://wallet.repay.sa"},fetch,
    localStorage:{getItem:k=>storage.has(k)?storage.get(k):null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    sessionStorage:{getItem:failStorage,setItem:failStorage,removeItem:failStorage}};
  vm.createContext(context);vm.runInContext(source,context);return {api:context.window.RePay.api,events,storage};
}
const json=(data,status=200)=>({ok:status<400,status,json:async()=>data});
test("Pages sends only explicit tokens to pinned API; rotates after OTP, persists one month and revokes on logout",async()=>{
  const calls=[];
  const r=run(async(url,opts)=>{
    calls.push({path:url.pathname,origin:url.origin,opts});
    switch(url.pathname){
      case "/api/session":return opts.headers.Authorization?json({csrfToken:D}):json({csrfToken:C,sessionToken:A});
      case "/api/auth/otp/request":return json({status:"sent",challengeId:C});
      case "/api/auth/otp/verify":return json({status:"verified",sessionToken:B});
      case "/api/profile":return json({publicId:"A7B29F104C",fullName:"Example User"});
      case "/api/auth/logout":return json({},204);
      default:throw Error("unexpected");
    }
  });
  await assert.rejects(r.api("https://attacker.example/api/session"));
  await assert.rejects(r.api("/api/wallet/approvals/"+A.slice(0,32)));
  await r.api("/api/session");
  await r.api("/api/auth/otp/request",{method:"POST",data:{phone:"0500000000"}});
  await r.api("/api/auth/otp/verify",{method:"POST",data:{challengeId:C,code:"123456"}});
  const saved=JSON.parse(r.storage.get("repay-wallet-session"));
  assert.equal(saved.token,B);
  assert.ok(saved.expiresAt>Date.now()+29*24*60*60*1000&&saved.expiresAt<=Date.now()+30*24*60*60*1000);
  assert.equal((await r.api("/api/profile")).publicId,"A7B29F104C");
  // A fresh page load restores the month-long login without a new OTP.
  const restoredCalls=[];
  const restored=run(async(url,opts)=>{
    restoredCalls.push({path:url.pathname,opts});
    if(url.pathname==="/api/session")return json({csrfToken:D});
    if(url.pathname==="/api/profile")return json({publicId:"A7B29F104C",fullName:"Example User"});
    throw Error("unexpected");
  },r.storage);
  assert.equal((await restored.api("/api/profile")).publicId,"A7B29F104C");
  assert.equal(restoredCalls.find(c=>c.path==="/api/profile").opts.headers.Authorization,"Bearer "+B);
  await r.api("/api/auth/logout",{method:"POST"});
  assert.equal(r.storage.has("repay-wallet-session"),false);
  await r.api("/api/session");
  assert.equal(calls[0].opts.headers.Authorization,undefined);
  assert.equal(calls.find(c=>c.path.endsWith("/request")).opts.headers.Authorization,"Bearer "+A);
  assert.equal(calls.find(c=>c.path.endsWith("/request")).opts.headers["X-CSRF-Token"],C);
  assert.equal(calls.find(c=>c.path==="/api/profile").opts.headers.Authorization,"Bearer "+B);
  assert.equal(calls.find(c=>c.path.endsWith("/logout")).opts.headers["X-CSRF-Token"],D);
  assert.equal(calls.at(-1).opts.headers.Authorization,undefined);
  assert.ok(calls.every(c=>c.origin==="https://repay-whatsapp-gateway-xtnyng.tarout.app"&&c.opts.credentials==="omit"&&c.opts.redirect==="error"&&c.opts.cache==="no-store"));
});
test("Missing initial credential fails closed before any OTP request",async()=>{
  let count=0;const r=run(async()=>{count++;return json({csrfToken:C})});
  await assert.rejects(r.api("/api/auth/otp/request",{method:"POST",data:{phone:"0500000000"}}));
  assert.equal(count,1);
});

test("synthetic vault preferences use the pinned wallet API, not the vault directly",async()=>{
  const calls=[];const r=run(async(url,opts)=>{
    calls.push({url:String(url),opts});
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    return json({},204);
  });
  await r.api("/api/wallet/test-cards",{method:"POST",data:{fixture:"visa"}});
  await r.api("/api/wallet/test-cards/primary",{method:"POST",data:{id:"a".repeat(32)}});
  await r.api("/api/wallet/test-cards/agent",{method:"POST",data:{id:"a".repeat(32),enabled:false}});
  await assert.rejects(r.api("https://repay-vault-sandbox-xafzm7.tarout.app/internal/sandbox/v1/cards",{method:"POST"}));
  assert.equal(calls.length,4);
  assert.ok(calls.every(c=>c.url.startsWith("https://repay-whatsapp-gateway-xtnyng.tarout.app/")));
  assert.equal(calls[3].opts.headers["X-CSRF-Token"],C);
  assert.equal(calls[1].opts.body,JSON.stringify({fixture:"visa"}));
});

test("preview verification route is not allowlisted",async()=>{
  const calls=[];
  const r=run(async(url,opts)=>{
    calls.push(url.pathname);
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    throw Error("unexpected");
  });
  await assert.rejects(r.api("/api/auth/otp/preview-verify",{method:"POST",data:{challengeId:C,code:"123456"}}));
  assert.ok(!calls.includes("/api/auth/otp/preview-verify"));
});

test("expired stored session is cleared and not restored",async()=>{
  const storage=new Map([["repay-wallet-session",JSON.stringify({token:B,expiresAt:Date.now()-1000})]]);
  const calls=[];
  const r=run(async(url,opts)=>{
    calls.push({path:url.pathname,opts});
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/profile")return json({error:"unauthorized"},401);
    throw Error("unexpected");
  },storage);
  assert.equal(storage.has("repay-wallet-session"),false);
  await assert.rejects(r.api("/api/profile"));
  assert.equal(calls.find(c=>c.path==="/api/profile").opts.headers.Authorization,"Bearer "+A);
});

test("phone linking routes are allowlisted on the pinned API, neighbours are not",async()=>{
  const calls=[];
  const r=run(async(url,opts)=>{
    calls.push(url.pathname);
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/profile/phone/request")return json({status:"sent",challengeId:C});
    if(url.pathname==="/api/profile/phone/verify")return json({status:"verified",profile:{phone:"+966512345678"}});
    throw Error("unexpected");
  });
  assert.equal((await r.api("/api/profile/phone/request",{method:"POST",data:{phone:"+966512345678"}})).status,"sent");
  assert.equal((await r.api("/api/profile/phone/verify",{method:"POST",data:{challengeId:C,code:"123456"}})).status,"verified");
  await assert.rejects(r.api("/api/profile/phone/delete",{method:"POST"}));
  await assert.rejects(r.api("/api/profile/phone",{method:"POST"}));
  assert.deepEqual(calls,["/api/session","/api/profile/phone/request","/api/profile/phone/verify"]);
});
