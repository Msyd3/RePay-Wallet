import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source=await readFile('public/js/pages/wallet-v2.js','utf8');

// Minimal DOM surface to exercise the native settings controller without a browser.
function runtime(locale='en',initial='/'){
  const document={activeElement:null};
  const nodes=new Set();
  class Element{
    constructor(tag){this.tagName=tag;this.children=[];this.dataset={};this.attrs={};this.handlers={};this.className='';this._text='';this.type='';this.disabled=false;this.parent=null;this.value='';nodes.add(this);
      this.classList={contains:x=>this.className.split(/\s+/).includes(x),add:(...xs)=>this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...xs])].join(' '),remove:(...xs)=>this.className=this.className.split(/\s+/).filter(x=>!xs.includes(x)).join(' '),toggle:(x,on)=>{const set=on??!this.classList.contains(x);set?this.classList.add(x):this.classList.remove(x);return set}};
    }
    set textContent(v){this._text=String(v);this.children=[]} get textContent(){return this._text+this.children.map(x=>x.textContent).join('')}
    get childNodes(){return this.children} get firstChild(){return this.children[0]} get parentElement(){return this.parent}
    append(...children){for(const node of children){if(node.parent)node.parent.children=node.parent.children.filter(x=>x!==node);node.parent=this;this.children.push(node)}}
    prepend(...children){for(const node of children.reverse()){if(node.parent)node.parent.children=node.parent.children.filter(x=>x!==node);node.parent=this;this.children.unshift(node)}}
    replaceChildren(...children){for(const x of this.children)x.parent=null;this.children=[];this._text='';this.append(...children)}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(x=>x!==this);this.parent=null}
    setAttribute(k,v){this.attrs[k]=String(v)}getAttribute(k){return this.attrs[k]??null}
    addEventListener(k,fn){(this.handlers[k]??=[]).push(fn)}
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
  document.createElement=t=>new Element(t);document.getElementById=id=>id==='wallet'?root:overlay;document.documentElement=new Element('html');document.body=body;document.querySelector=s=>body.querySelector(s);document.addEventListener=()=>{};
  const location={pathname:initial,search:'?preview=1',get href(){return 'https://wallet.example'+this.pathname+this.search}};
  const listeners={},stack=[{state:{},url:location.href}];let i=0;
  const history={get state(){return stack[i].state},pushState(state,_,url){stack.splice(++i);stack.push({state,url:new URL(url,location.href).href});sync()},replaceState(state,_,url){stack[i]={state,url:new URL(url,location.href).href};sync()},back(){if(i>0){i--;sync();listeners.popstate?.()}}};
  function sync(){const u=new URL(stack[i].url);location.pathname=u.pathname;location.search=u.search}
  const context={document,location,history,URLSearchParams,localStorage:{getItem:()=>locale,setItem(){}},matchMedia:()=>({addEventListener(){}}),window:{scrollTo(){},addEventListener:(k,fn)=>listeners[k]=fn},setTimeout(){},console};
  vm.createContext(context);vm.runInContext(source,context);
  return {root,overlay,history,document};
}
for(const lang of ['ar','en']){
  test(lang+' profile avatar preview and save',()=>{
    const {root,overlay}=runtime(lang);
    root.querySelector('.identity').click();
    const selected=overlay.querySelectorAll('.avatar-option')[5];selected.click();
    assert.match(overlay.querySelector('.avatar-preview').children[0].src,/remoji-06/);
    assert.equal(selected.getAttribute('aria-pressed'),'true');
    overlay.querySelector('.primary').click();
    assert.match(root.querySelector('.identity').children[0].src,/remoji-06/);
    assert.ok(root.querySelector('.account-delete'));
  });
  test(lang+' detail switches, back, confirm and remove card',()=>{
    const {root,overlay,history}=runtime(lang,'/cards/');
    root.querySelector('.card-list-row').click();
    assert.equal(root.querySelectorAll('[role="switch"]').length,2);
    assert.equal(root.querySelectorAll('[role="switch"]')[0].getAttribute('aria-checked'),'true');
    root.querySelectorAll('[role="switch"]')[0].click();
    assert.equal(root.querySelectorAll('[role="switch"]')[0].getAttribute('aria-checked'),'false');
    root.querySelectorAll('[role="switch"]')[0].click();
    root.querySelectorAll('[role="switch"]')[1].click();
    assert.equal(root.querySelectorAll('[role="switch"]')[1].getAttribute('aria-checked'),'true');
    history.back();root.querySelector('.card-list-row').click();
    assert.equal(root.querySelectorAll('[role="switch"]')[1].getAttribute('aria-checked'),'true');
    root.querySelector('.card-remove').click();overlay.querySelector('.sheet').querySelectorAll('button').at(-1).click();
    assert.equal(root.querySelectorAll('[role="switch"]')[1].getAttribute('aria-checked'),'true');
    root.querySelector('.card-remove').click();overlay.querySelector('.danger').click();
    assert.equal(root.querySelectorAll('.card-list-row').length,0);
    assert.ok(root.querySelector('.empty'));
  });
}
