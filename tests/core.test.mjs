import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFile } from 'node:fs/promises';
const source = await readFile('public/js/core.js', 'utf8');
function runtime(fetch) { const context = { window: {}, URL, Intl, AbortSignal, FormData, location: { origin: 'https://repay.sa' }, fetch, sessionStorage: { removeItem() {} } }; vm.createContext(context); vm.runInContext(source, context); return context.window.RePay; }
test('Arabic and Persian phone digits normalize before validation', () => { const r = runtime(); assert.equal(r.phone('٠٥١٢٣٤٥٦٧٨'), '0512345678'); assert.equal(r.phone('۰۵۱۲۳۴۵۶۷۸'), '0512345678'); for (const p of ['0412345678', '05123', '05123456789']) assert.equal(r.validPhone(p), false); });
test('Money uses integer minor units and rejects unsafe values', () => { const r = runtime(); assert.equal(r.money(4050), '40.50'); for (const v of [-1, 0.5, NaN, Number.MAX_SAFE_INTEGER + 1]) assert.throws(() => r.money(v)); });
test('Receipt must match the transaction and a known status', () => { const r = runtime(); const data = { id: 'txn_1', status: 'paid', currency: 'SAR', amountMinor: 4000 }; assert.equal(r.validateReceipt(data, 'txn_1').status, 'paid'); assert.throws(() => r.validateReceipt(data, 'another')); assert.throws(() => r.validateReceipt({ ...data, status: 'success' }, 'txn_1')); assert.throws(() => r.safeId('../auth')); });
test('API blocks external origins and sends CSRF for mutations', async () => { const calls = []; const r = runtime(async (url, init) => { calls.push({ url: String(url), init }); return { ok: true, status: 200, json: async () => ({ csrfToken: 'test-token' }) }; }); await assert.rejects(r.api('https://other.example/api/wallet')); await r.api('/api/profile', { method: 'PATCH', data: { fullName: 'Example' } }); assert.equal(calls.length, 2); assert.equal(calls[1].init.headers['X-CSRF-Token'], 'test-token'); assert.equal(calls[1].init.credentials, 'same-origin'); assert.equal(calls[1].init.cache, 'no-store'); });
test('Mutations fail closed when CSRF token is absent', async () => { let count = 0; const r = runtime(async () => { count++; return { ok: true, status: 200, json: async () => ({}) }; }); await assert.rejects(r.api('/api/auth/logout', { method: 'POST' })); assert.equal(count, 1); });

test('delegated numeric input normalizes Arabic and Persian digits while preserving selection, decimal and nonnumeric identities',()=>{
 const repay=runtime(async()=>{throw Error('no network')});
 const input=(value,type='text',inputMode='numeric')=>({tagName:'INPUT',type,inputMode,value,selectionStart:2,selectionEnd:4,selectionDirection:'forward',setSelectionRange(s,e,d){this.selectionStart=s;this.selectionEnd=e;this.selectionDirection=d}});
 for(const [before,after] of [['٠١٢٣٤٥٦٧٨٩','0123456789'],['۰۱۲۳۴۵۶۷۸۹','0123456789'],['٠۵١۲٣٤۵۶٧۸','0512345678']]){
  const node=input(before);repay.normalizeNumericInput({target:node});assert.equal(node.value,after);assert.equal(node.selectionStart,2);assert.equal(node.selectionEnd,4);
 }
 const amount=input('١۲٫٣۴','text','decimal');repay.normalizeNumericInput({target:amount});assert.equal(amount.value,'12.34');
 for(const type of ['email','password','date','hidden']){const node=input('١٢٣',type);repay.normalizeNumericInput({target:node});assert.equal(node.value,'١٢٣')}
 const name=input('مقهى ١٢٣','text','text');repay.normalizeNumericInput({target:name});assert.equal(name.value,'مقهى ١٢٣');
 const composing=input('١٢٣');repay.normalizeNumericInput({target:composing,isComposing:true});assert.equal(composing.value,'١٢٣');repay.normalizeNumericInput({target:composing,isComposing:false});assert.equal(composing.value,'123');
});
