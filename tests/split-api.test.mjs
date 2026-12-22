import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFile} from "node:fs/promises";
const source=await readFile("public/js/core.js","utf8");
const A="a".repeat(64), B="b".repeat(64), C="c".repeat(64), D="d".repeat(64);
function run(fetch){
  const events=[];
  const failStorage=()=>{throw Error("credential storage forbidden")};
  const context={window:{dispatchEvent:e=>events.push(e.type)},Event,URL,Intl,AbortSignal,FormData,
    location:{origin:"https://wallet.repay.sa"},fetch,
    localStorage:{getItem:failStorage,setItem:failStorage}, sessionStorage:{getItem:failStorage,setItem:failStorage,removeItem:failStorage}};
  vm.createContext(context);vm.runInContext(source,context);return {api:context.window.RePay.api,events};
}
const json=(data,status=200)=>({ok:status<400,status,json:async()=>data});
test("Pages sends only explicit ephemeral tokens to pinned API; rotates after OTP and revokes on logout",async()=>{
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
  assert.equal((await r.api("/api/profile")).publicId,"A7B29F104C");
  await r.api("/api/auth/logout",{method:"POST"});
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
  await r.api("/api/wallet/test-cards/primary",{method:"POST",data:{id:"a".repeat(32)}});
  await r.api("/api/wallet/test-cards/agent",{method:"POST",data:{id:"a".repeat(32),enabled:false}});
  await assert.rejects(r.api("https://repay-vault-sandbox-xafzm7.tarout.app/internal/sandbox/v1/cards",{method:"POST"}));
  assert.equal(calls.length,3);
  assert.ok(calls.every(c=>c.url.startsWith("https://repay-whatsapp-gateway-xtnyng.tarout.app/")));
  assert.equal(calls[2].opts.headers["X-CSRF-Token"],C);
});

test("preview verification never rotates credentials or authenticates",async()=>{
  const calls=[];
  const r=run(async(url,opts)=>{
    calls.push({path:url.pathname,auth:opts.headers.Authorization});
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/auth/otp/preview-verify")return json({status:"preview_verified"});
    if(url.pathname==="/api/profile")return json({},401);
    throw Error("unexpected");
  });
  const verified=await r.api("/api/auth/otp/preview-verify",{method:"POST",data:{challengeId:C,code:"123456"}});
  assert.equal(verified.status,"preview_verified");
  await assert.rejects(r.api("/api/profile"));
  assert.equal(calls.at(-1).auth,"Bearer "+A);
});
