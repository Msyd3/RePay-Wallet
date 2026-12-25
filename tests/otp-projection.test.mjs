import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';

const source=await readFile('public/js/pages/wallet-figma.js','utf8');
const hook='window.RePayPixel={frame,project,projectSheet};';
assert.ok(source.includes(hook));
function projected(readOnly=false){
  let focused=null;
  class Node {
    constructor(){this.children=[];this.handlers={};this.textContent='0';this.classList={add(){}};this.attrs={}}
    querySelector(){return null}
    replaceChildren(...children){this.children=children}
    setAttribute(key,value){this.attrs[key]=String(value)}
    addEventListener(name,fn){this.handlers[name]=fn}
    select(){}
    focus(){focused=this;this.handlers.focus?.()}
  }
  const ctx={window:{},document:{createElement:()=>new Node()},RePay:{digits:v=>String(v).replace(/[٠-٩]/g,d=>String(d.charCodeAt(0)-0x660))}};
  vm.createContext(ctx);
  vm.runInContext(source.replace(hook,'window.testBindOtpFields=bindOtpFields;'+hook),ctx);
  const group={children:Array.from({length:6},()=>new Node())},src={value:'',readOnly};
  ctx.window.testBindOtpFields(group,src,'ar');
  const inputs=group.children.map(b=>b.children[0]);
  return {src,inputs,focused:()=>focused};
}
test('projected iOS OTP suggestion can fill all six digits without maxLength truncation',()=>{
  const {src,inputs,focused}=projected();const first=inputs[0];
  assert.equal(first.maxLength,6);assert.equal(first.autocomplete,'one-time-code');assert.equal(first.inputMode,'numeric');
  first.value='١٢٣٤٥٦';first.handlers.input();
  assert.equal(src.value,'123456');assert.deepEqual(inputs.map(x=>x.value),['1','2','3','4','5','6']);assert.equal(focused(),inputs[5]);
});
test('projected OTP supports ordinary individual typing, full paste and backspace',()=>{
  const {src,inputs,focused}=projected();
  for(let i=0;i<6;i++){inputs[i].value=String(i+1);inputs[i].handlers.input()}
  assert.equal(src.value,'123456');
  inputs[3].handlers.paste({preventDefault(){},clipboardData:{getData:()=> '94 ٨ ٧ ٦ ٥'}});
  assert.equal(src.value,'948765');
  inputs[5].value='';inputs[5].handlers.input();inputs[5].handlers.keydown({key:'Backspace'});
  assert.equal(src.value,'94876');assert.equal(focused(),inputs[4]);
});
test('expired projected OTP keeps read-only fields and rejects paste',()=>{
  const {src,inputs}=projected(true);
  assert.ok(inputs.every(x=>x.readOnly));
  inputs[0].handlers.paste({preventDefault(){},clipboardData:{getData:()=> '123456'}});
  assert.equal(src.value,'');assert.ok(inputs.every(x=>x.value===''));
});
