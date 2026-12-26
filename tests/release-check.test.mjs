import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const source=await readFile('public/js/release-check.js','utf8');
const old='a'.repeat(24),newer='b'.repeat(24);
async function runtime({version=newer,path='/subscriptions/?test=1#view',failure=false,dirty=false,focused=false}={}){
 let complete;const calls=[],replaces=[],changes=[],events={};
 const location={origin:'https://wallet.repay.sa',href:'https://wallet.repay.sa'+path,replace(v){replaces.push(v)}};
 const context={location,URL,Date,AbortSignal,history:{state:{},replaceState(...args){changes.push(args[2])}},document:{querySelector(s){if(s.includes('meta'))return {content:old};return focused?{}:null},addEventListener(k,fn){events[k]=fn}},window:{addEventListener(){}},fetch:(url,opts)=>{calls.push([url,opts]);return new Promise((resolve,reject)=>{complete=()=>failure?reject(Error('offline')):resolve({ok:true,json:async()=>({version})})})}};
 vm.createContext(context);vm.runInContext(source,context);if(dirty)events.input();complete();await new Promise(r=>setImmediate(r));return {calls,replaces,changes};
}
test('initial stale version refreshes once using anonymous same-origin manifest, preserving query and hash',async()=>{
 const x=await runtime();assert.equal(x.replaces.length,1);const u=new URL(x.replaces[0]);assert.equal(u.pathname,'/subscriptions/');assert.equal(u.searchParams.get('test'),'1');assert.equal(u.hash,'#view');assert.equal(u.searchParams.get('_repay_release'),newer);
 assert.match(x.calls[0][0],/^\/release\.json\?check=[a-z0-9]+$/);assert.equal(x.calls[0][1].cache,'no-store');assert.equal(x.calls[0][1].credentials,'omit');
 const second=await runtime({path:u.pathname+u.search+u.hash});assert.equal(second.replaces.length,0);
});
test('fresh, failed, already-marked, dirty, focused and pending OTP page do not reload',async()=>{
 for(const opts of [{version:old},{failure:true},{dirty:true},{focused:true},{path:'/otp/'},{path:'/subscriptions/?_repay_release='+newer}])assert.equal((await runtime(opts)).replaces.length,0);
 const fresh=await runtime({version:old,path:'/cards/?_repay_release='+old+'&x=1#y'});assert.equal(fresh.changes[0],'https://wallet.repay.sa/cards/?x=1#y');
});
