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
  await assert.rejects(r.api("/api/wallet/vault/cards/remove",{method:"POST"}));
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
  assert.ok(calls.every(c=>c.origin==="https://mcp.repay.sa"&&c.opts.credentials==="omit"&&c.opts.redirect==="error"&&c.opts.cache==="no-store"));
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
  assert.ok(calls.every(c=>c.url.startsWith("https://mcp.repay.sa/")));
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

test("subscription CRUD and search use only pinned paths and permitted methods",async()=>{
 const calls=[];const r=run(async(url,opts)=>{calls.push([url.pathname,opts.method,opts.body]);if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});return json({})});
 const id="f".repeat(32);await r.api("/api/subscriptions");await r.api("/api/subscriptions",{method:"POST",data:{name:"Fixture",amountMinor:235}});await r.api("/api/subscriptions/"+id,{method:"PATCH",data:{name:"Fixture edited"}});await r.api("/api/subscriptions/"+id,{method:"DELETE"});await r.api("/api/subscriptions/search",{method:"POST",data:{query:"Example"}});
 await assert.rejects(r.api("/api/subscriptions/search?q=private"));await assert.rejects(r.api("/api/subscriptions/search"));await assert.rejects(r.api("/api/subscriptions/"+id));await assert.rejects(r.api("/api/subscriptions/"+id,{method:"POST"}));await assert.rejects(r.api("/api/subscriptions/../profile"));assert.equal(calls.length,6);
});
test("pending deletion OTP token is memory-only and blocks data until explicit restore",async()=>{
 const calls=[],expiry=new Date(Date.now()+30*86400000).toISOString();
 const r=run(async(url,opts)=>{calls.push([url.pathname,opts.headers.Authorization,opts.body]);if(url.pathname==="/api/session")return opts.headers.Authorization?json({csrfToken:C}):json({csrfToken:C,sessionToken:A});if(url.pathname==="/api/auth/otp/verify")return json({status:"deletion_pending",deletionDeadline:expiry,sessionToken:B});if(url.pathname==="/api/auth/deletion/restore")return json({status:"verified",sessionToken:D});if(url.pathname==="/api/profile")return json({fullName:"Fixture"});throw Error("unexpected")});
 const pending=await r.api("/api/auth/otp/verify",{method:"POST",data:{code:"123456",challengeId:C}});
 assert.equal(pending.status,"deletion_pending");assert.equal(pending.deletionDeadline,expiry);assert.equal(r.storage.has("repay-wallet-session"),false);
 await assert.rejects(r.api("/api/profile"));await assert.rejects(r.api("/api/subscriptions"));await assert.rejects(r.api("/api/wallet/test-cards"));assert.equal(calls.length,2);
 await r.api("/api/auth/deletion/restore",{method:"POST",data:{confirmed:true}});
 assert.equal(calls.find(c=>c[0]==="/api/auth/deletion/restore")[1],"Bearer "+B);assert.equal(JSON.parse(r.storage.get("repay-wallet-session")).token,D);
 assert.equal((await r.api("/api/profile")).fullName,"Fixture");assert.equal(calls.at(-1)[1],"Bearer "+D);
});
test("accepted deletion clears normal stored credential but 503 never clears or claims deletion",async()=>{
 const storage=new Map([["repay-wallet-session",JSON.stringify({token:B,expiresAt:Date.now()+1000000})]]);let available=false;
 const r=run(async(url,opts)=>{if(url.pathname==="/api/session")return json({csrfToken:C});if(url.pathname==="/api/profile/deletion")return available?json({status:"deletion_pending",deadline:new Date(Date.now()+30*86400000).toISOString()}):json({status:"service_unavailable"},503);throw Error("unexpected")},storage);
 await assert.rejects(r.api("/api/profile/deletion",{method:"POST",data:{confirmed:true}}));assert.equal(JSON.parse(storage.get("repay-wallet-session")).token,B);
 available=true;assert.equal((await r.api("/api/profile/deletion",{method:"POST",data:{confirmed:true}})).status,"deletion_pending");assert.equal(storage.has("repay-wallet-session"),false);
});

test("card nickname exact owner-bound route permits PATCH only and rejects unpinned paths",async()=>{
 const calls=[],id="a".repeat(32),r=run(async(url,opts)=>{calls.push([url.pathname,opts.method,opts.body]);if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});return json({nickname:"Daily"})});
 await r.api("/api/wallet/test-cards/"+id+"/name",{method:"PATCH",data:{nickname:"Daily"}});
 await assert.rejects(r.api("/api/wallet/test-cards/"+id+"/name",{method:"POST",data:{nickname:"Wrong"}}));
 await assert.rejects(r.api("/api/wallet/test-cards/name",{method:"POST",data:{id,nickname:"Wrong"}}));
 await assert.rejects(r.api("https://attacker.example/api/wallet/test-cards/"+id+"/name",{method:"PATCH"}));
 assert.deepEqual(calls,[["/api/session","GET",undefined],["/api/wallet/test-cards/"+id+"/name","PATCH",JSON.stringify({nickname:"Daily"})]]);
});

test("vault and approval routes use pinned split auth, Origin, CSRF, and never send CVV",async()=>{
  const calls=[],id="a".repeat(32),pan="4000000000000002";
  const r=run(async(url,opts)=>{
    calls.push({path:url.pathname,method:opts.method,headers:opts.headers,body:opts.body,origin:url.origin});
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/wallet/vault/status")return json({enabled:true,storesCvv:false,mcp:true});
    if(url.pathname==="/api/wallet/vault/cards"&&opts.method==="GET")return json({cards:[{id,brand:"Visa",last4:"0002",expiryMonth:12,expiryYear:2030}]});
    if(url.pathname==="/api/wallet/vault/cards"&&opts.method==="POST")return json({id,brand:"Visa",last4:"0002",expiryMonth:12,expiryYear:2030});
    if(url.pathname==="/api/wallet/vault/cards/"+id&&opts.method==="DELETE")return json({},204);
    if(url.pathname==="/api/wallet/vault/cards/"+id&&opts.method==="PATCH")return json({id,agentEnabled:true});
    if(url.pathname==="/api/wallet/approvals/"+id)return json({id,merchantId:"shop",merchantName:"Test Shop",amountMinor:24900,currency:"SAR",quoteVersion:C,status:"pending",brand:"Visa",last4:"0002"});
    if(url.pathname==="/api/wallet/approvals/"+id+"/decision")return json({id,status:"filled",paymentReference:"pay_1",brand:"Visa",last4:"0002"});
    if(url.pathname==="/api/wallet/approvals/"+id+"/challenge"&&opts.method==="GET")return json({type:"otp",prompt:"Enter the bank code",fields:[]});
    if(url.pathname==="/api/wallet/approvals/"+id+"/challenge"&&opts.method==="POST")return json({id,status:"filled"});
    if(url.pathname==="/api/wallet/approvals/"+id+"/assertion-options"&&opts.method==="POST")return json({challenge:"AQID",rpId:"wallet.repay.sa"});
    if(url.pathname==="/api/wallet/passkeys/register/options"&&opts.method==="POST")return json({challenge:"AQID"});
    if(url.pathname==="/api/wallet/passkeys/register/verify"&&opts.method==="POST")return json({ok:true});
    if(url.pathname==="/api/wallet/passkeys"&&opts.method==="GET")return json([{id:"cred_iphone_1",createdAt:"2026-12-30T12:00:00.000Z",lastUsedAt:null,label:"iPhone"}]);
    if(url.pathname==="/api/wallet/passkeys/cred_iphone_1"&&opts.method==="DELETE")return json({},204);
    if(url.pathname==="/api/wallet/vault/agent-grant")return json({grant:B,expiresInSeconds:43200});
    if(url.pathname==="/api/wallet/payments")return json({payments:[],nextCursor:null});
    if(url.pathname==="/api/wallet/payments/pay_1")return json({id:"pay_1",status:"filled",amountMinor:100,currency:"SAR"});
    if(url.pathname==="/api/wallet/handoff/"+id)return json({id,status:"needs_customer_action",reason:"merchant_login_required",merchantHost:"shop.example",expiresAt:"2026-12-30T18:00:00.000Z",viewport:{width:390,height:844}});
    if(url.pathname==="/api/wallet/handoff/"+id+"/input")return json({ok:true});
    if(url.pathname==="/api/wallet/handoff/"+id+"/complete")return json({status:"pending",approvalUrl:"https://wallet.repay.sa/approval/"+id+"/"});
    throw Error("unexpected "+url.pathname);
  });
  assert.equal((await r.api("/api/wallet/vault/status")).enabled,true);
  assert.equal((await r.api("/api/wallet/vault/cards")).cards[0].last4,"0002");
  const saved=await r.api("/api/wallet/vault/cards",{method:"POST",data:{cardholderName:"Test User",number:pan,expiry:"12/30",cvv:"123",cvc:"999"}});
  assert.equal(saved.last4,"0002");
  const posted=JSON.parse(calls.find(c=>c.path==="/api/wallet/vault/cards"&&c.method==="POST").body);
  assert.deepEqual(posted,{cardholderName:"Test User",number:pan,expiry:"12/30"});
  assert.equal("cvv" in posted,false);
  assert.equal("cvc" in posted,false);
  assert.equal((await r.api("/api/wallet/approvals/"+id)).merchantName,"Test Shop");
  assert.equal((await r.api("/api/wallet/approvals/"+id+"/decision",{method:"POST",data:{merchantId:"shop",amountMinor:24900,currency:"SAR",quoteVersion:C,decision:"approve",cvv:"123"}})).status,"filled");
  assert.equal(JSON.parse(calls.find(c=>c.path==="/api/wallet/approvals/"+id+"/decision").body).cvv,"123");
  assert.equal((await r.api("/api/wallet/approvals/"+id+"/challenge")).type,"otp");
  assert.equal((await r.api("/api/wallet/approvals/"+id+"/challenge",{method:"POST",data:{code:"123456"}})).status,"filled");
  assert.equal((await r.api("/api/wallet/approvals/"+id+"/assertion-options",{method:"POST",data:{}})).rpId,"wallet.repay.sa");
  assert.equal((await r.api("/api/wallet/passkeys/register/options",{method:"POST",data:{}})).challenge,"AQID");
  assert.equal((await r.api("/api/wallet/passkeys/register/verify",{method:"POST",data:{credential:{id:"cred"},replaceExisting:true}})).ok,true);
  assert.equal((await r.api("/api/wallet/passkeys"))[0].label,"iPhone");
  assert.equal(Object.keys(await r.api("/api/wallet/passkeys/cred_iphone_1",{method:"DELETE"})).length,0);
  assert.equal(calls.find(c=>c.path==="/api/wallet/passkeys/cred_iphone_1").headers["X-CSRF-Token"],C);
  await assert.rejects(r.api("/api/wallet/passkeys",{method:"POST",data:{}}));
  await assert.rejects(r.api("/api/wallet/passkeys/../secret",{method:"DELETE"}));
  await assert.rejects(r.api("/api/wallet/approvals/"+id+"/challenge",{method:"DELETE"}));
  await assert.rejects(r.api("/api/wallet/approvals/"+id+"/assertion-options"));
  await assert.rejects(r.api("/api/wallet/passkeys/register/options"));
  await assert.rejects(r.api("/api/wallet/agents/connections",{method:"POST",data:{}}));
  await assert.rejects(r.api("/api/wallet/oauth/requests/req_1/decision"));
  await assert.rejects(r.api("/api/wallet/payments",{method:"POST",data:{}}));
  await assert.rejects(r.api("/api/wallet/payments?limit=99"));
  await assert.rejects(r.api("/api/wallet/payments?cursor=ok&extra=1"));
  await assert.rejects(r.api("/api/profile?limit=20"));
  assert.deepEqual(await r.api("/api/wallet/payments?limit=20&cursor=next_1"),{payments:[],nextCursor:null});
  assert.equal((await r.api("/api/wallet/payments/pay_1")).id,"pay_1");
  assert.equal((await r.api("/api/wallet/handoff/"+id)).merchantHost,"shop.example");
  assert.equal((await r.api("/api/wallet/handoff/"+id+"/input",{method:"POST",data:{type:"tap",x:10,y:20}})).ok,true);
  assert.equal((await r.api("/api/wallet/handoff/"+id+"/complete",{method:"POST",data:{}})).status,"pending");
  assert.equal(calls.find(c=>c.path==="/api/wallet/handoff/"+id+"/complete").headers["X-CSRF-Token"],C);
  await assert.rejects(r.api("/api/wallet/handoff/"+id,{method:"POST",data:{}}));
  await assert.rejects(r.api("/api/wallet/handoff/not-an-id"));
  assert.equal(calls.find(c=>c.path==="/api/wallet/payments").origin,"https://mcp.repay.sa");
  assert.equal((await r.api("/api/wallet/vault/agent-grant",{method:"POST",data:{}})).grant,B);
  await assert.rejects(r.api("/api/wallet/vault/status",{method:"POST"}));
  await assert.rejects(r.api("/api/wallet/vault/cards",{method:"DELETE"}));
  await assert.rejects(r.api("/api/wallet/vault/cards/"+id,{method:"GET"}));
  await assert.rejects(r.api("/api/wallet/vault/cards/"+id,{method:"POST"}));
  await r.api("/api/wallet/vault/cards/"+id,{method:"PATCH",data:{agentEnabled:true,cvv:"123"}});
  const patched=calls.find(c=>c.path==="/api/wallet/vault/cards/"+id&&c.method==="PATCH");
  assert.deepEqual(JSON.parse(patched.body),{agentEnabled:true});
  assert.equal(patched.headers.Authorization,"Bearer "+A);
  assert.equal(patched.headers.Origin,"https://wallet.repay.sa");
  assert.equal(patched.headers["X-CSRF-Token"],C);
  assert.equal(Object.keys(await r.api("/api/wallet/vault/cards/"+id,{method:"DELETE"})).length,0);
  await assert.rejects(r.api("/api/wallet/approvals/"+id,{method:"POST"}));
  await assert.rejects(r.api("/api/wallet/approvals/"+id+"/decision"));
  assert.ok(calls.every(c=>c.origin==="https://mcp.repay.sa"));
  assert.ok(calls.every(c=>c.headers.Origin==="https://wallet.repay.sa"));
  assert.equal(calls.find(c=>c.path==="/api/wallet/vault/status").headers.Authorization,"Bearer "+A);
  assert.equal(calls.find(c=>c.path==="/api/wallet/vault/cards"&&c.method==="POST").headers["X-CSRF-Token"],C);
  const deleted=calls.find(c=>c.path==="/api/wallet/vault/cards/"+id&&c.method==="DELETE");
  assert.equal(deleted.headers.Authorization,"Bearer "+A);
  assert.equal(deleted.headers.Origin,"https://wallet.repay.sa");
  assert.equal(deleted.headers["X-CSRF-Token"],C);
  assert.equal(deleted.body,undefined);
  assert.equal(calls.find(c=>c.path==="/api/wallet/approvals/"+id+"/decision").headers["X-CSRF-Token"],C);
  const challengePost=calls.find(c=>c.path==="/api/wallet/approvals/"+id+"/challenge"&&c.method==="POST");
  assert.equal(challengePost.headers.Authorization,"Bearer "+A);
  assert.equal(challengePost.headers.Origin,"https://wallet.repay.sa");
  assert.equal(challengePost.headers["X-CSRF-Token"],C);
  assert.equal([...r.storage.values()].some(v=>String(v).includes(pan)),false);
  assert.equal([...r.storage.values()].some(v=>String(v).includes("123456")),false);
});

test("approval and card toggle contract errors expose card_not_allowed, invalid_cvv, and invalid_agent_enabled",async()=>{
  const id="a".repeat(32);
  const r=run(async(url,opts)=>{
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/wallet/vault/cards/"+id&&opts.method==="PATCH")return json({error:"invalid_agent_enabled"},400);
    if(url.pathname==="/api/wallet/approvals/"+id+"/decision")return json({status:"invalid_cvv"},400);
    if(url.pathname==="/api/wallet/approvals/"+id+"/assertion-options")return json({error:"card_not_allowed"},400);
    throw Error("unexpected "+url.pathname);
  });
  await assert.rejects(r.api("/api/wallet/vault/cards/"+id,{method:"PATCH",data:{agentEnabled:true}}),e=>e.status===400&&e.code==="invalid_agent_enabled");
  await assert.rejects(r.api("/api/wallet/approvals/"+id+"/decision",{method:"POST",data:{decision:"approve"}}),e=>e.status===400&&e.code==="invalid_cvv");
  await assert.rejects(r.api("/api/wallet/approvals/"+id+"/assertion-options",{method:"POST",data:{}}),e=>e.status===400&&e.code==="card_not_allowed");
});

test("duplicate vault card 409 error field is exposed as card_already_registered",async()=>{
  const id="a".repeat(32);
  const r=run(async(url,opts)=>{
    if(url.pathname==="/api/session")return json({csrfToken:C,sessionToken:A});
    if(url.pathname==="/api/wallet/vault/cards"&&opts.method==="POST")return json({error:"card_already_registered"},409);
    throw Error("unexpected "+url.pathname);
  });
  await assert.rejects(r.api("/api/wallet/vault/cards",{method:"POST",data:{cardholderName:"Test User",number:"4000000000000002",expiry:"12/30"}}),e=>e.status===409&&e.code==="card_already_registered");
  assert.equal(id.length,32);
});

test("temporary session/bootstrap/profile failures preserve original token and expiry; genuine 401 clears",async()=>{
  const original=JSON.stringify({token:B,expiresAt:Date.now()+20*86400000});
  const storage=new Map([["repay-wallet-session",original]]);
  let phase=0;const calls=[];
  const r=run(async(url,opts)=>{
    calls.push([url.pathname,opts.headers.Authorization]);
    if(url.pathname==="/api/session")return phase===0?json({status:"service_unavailable"},503):json({csrfToken:C});
    if(url.pathname==="/api/profile"){
      if(phase===1)throw Error("network unavailable");
      if(phase===2)return json({status:"service_unavailable"},503);
      if(phase===4)return json({error:"unauthorized"},401);
      return json({fullName:"Synthetic User"});
    }
    throw Error("unexpected route");
  },storage);
  await assert.rejects(r.api("/api/session"));
  assert.equal(storage.get("repay-wallet-session"),original);
  phase=1;await assert.rejects(r.api("/api/profile"));assert.equal(storage.get("repay-wallet-session"),original);
  phase=2;await assert.rejects(r.api("/api/profile"));assert.equal(storage.get("repay-wallet-session"),original);
  phase=3;assert.equal((await r.api("/api/profile")).fullName,"Synthetic User");assert.equal(storage.get("repay-wallet-session"),original);
  assert.deepEqual(r.events,[]);assert.ok(calls.every(([path,authorization])=>["/api/session","/api/profile"].includes(path)&&authorization==="Bearer "+B));
  phase=4;await assert.rejects(r.api("/api/profile"));assert.equal(storage.has("repay-wallet-session"),false);
  assert.deepEqual(r.events,["repay-session-expired"]);
});
