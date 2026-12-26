import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFile} from 'node:fs/promises';
const ctx={window:{},Intl,Date};vm.createContext(ctx);vm.runInContext(await readFile('public/js/pages/wallet-subscriptions.js','utf8'),ctx);
const s=ctx.window.RePaySubscriptions;
test('subscription currency minor units preserve precise 0/2/3 decimal amounts and prevent excess precision',()=>{
 assert.equal(s.parseAmount('٣٥٫٠٥','SAR'),3505);assert.equal(s.parseAmount('0','USD'),0);assert.equal(s.parseAmount('18.123','KWD'),18123);assert.equal(s.parseAmount('20','JPY'),20);
 assert.equal(s.parseAmount('18.123','SAR'),null);assert.equal(s.parseAmount('10.1','JPY'),null);assert.equal(s.parseAmount('-1','SAR'),null);assert.equal(s.parseAmount('9999999999','SAR'),null);
 assert.equal(s.formatMinor(18123,'KWD'),'18.123');assert.equal(s.formatMinor(12,'JPY'),'12');
 const totals=s.totals([{currency:'SAR',amountMinor:1000},{currency:'USD',amountMinor:500},{currency:'SAR',amountMinor:2000}]);assert.deepEqual(JSON.parse(JSON.stringify(totals)),[['SAR',3000],['USD',500]]);
});
test('monthly end-of-month anchors clamp correctly and do not drift; weekly and yearly recur',()=>{
 const fmt=d=>d.toISOString().slice(0,10);assert.equal(fmt(s.advanceDate('2027-01-31','monthly',1)),'2027-02-28');assert.equal(fmt(s.advanceDate('2027-01-31','monthly',2)),'2027-03-31');assert.equal(fmt(s.advanceDate('2024-02-29','yearly',1)),'2025-02-28');
 const items=s.occurrences({nextPaymentDate:'2027-01-01',interval:'weekly'},new Date('2027-02-01T00:00Z'),new Date('2027-02-28T00:00Z'));assert.deepEqual(JSON.parse(JSON.stringify(items.map(x=>fmt(x.date)))),['2027-02-05','2027-02-12','2027-02-19','2027-02-26']);
});
test('Saudi date follows Riyadh midnight and directory alias search supports Arabic/English; no runtime remote logos',async()=>{
 assert.equal(s.todayISO(new Date('2026-12-25T21:30Z')),'2026-12-26');
 assert.equal(s.findServices('نتفلكس')[0].id,'netflix');assert.equal(s.findServices('جاهز')[0].id,'jahez-prime');assert.equal(s.findServices('Shahid')[0].id,'shahid');
 assert.equal(s.safeSearch('person@example.com'),false);assert.equal(s.safeSearch('0500000000'),false);assert.equal(s.safeSearch('unknown service'),true);
 assert.equal(s.services.length,37);for(const service of s.services.filter(x=>x.logo)){assert.ok(service.logo.startsWith('/assets/'));assert.ok((await readFile('public'+service.logo)).length>20)}
});

test('exact Arabic/English utilities and safe grapheme initials',()=>{
 const identity=ctx.window.RePaySubscriptions.genericIdentity;
 const cases=[['الماء','💧'],['مويه','💧'],['كهرباء','⚡'],['Water','💧'],['Electricity','⚡'],['Gas','🔥'],['Internet','📶'],['شركة المياه','ش'],['Water Works Ltd','W'],['… مَتجر','مَ'],['! E\u0301cole','É']];
 for(const [name,expected] of cases)assert.equal(identity(name).text,expected);
});
