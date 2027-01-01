import { cp, mkdir, readFile, writeFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { readdir } from 'node:fs/promises';
const demo = process.argv.includes('--demo');
const output = resolve(demo ? 'dist-demo' : 'dist');
await rm(output, { recursive: true, force: true });
await mkdir(output, { recursive: true });
await cp('public', output, { recursive: true });
// Legal PDFs are stored base64-encoded in the repo (text-only publishing
// path); decode them into real PDFs for the deployed site.
for (const name of ['privacy', 'terms']) {
  const encoded = await readFile(`public/legal/${name}.pdf.b64`, 'utf8');
  await writeFile(`${output}/legal/${name}.pdf`, Buffer.from(encoded.replace(/\s/g, ''), 'base64'));
  await rm(`${output}/legal/${name}.pdf.b64`, { force: true });
}
if (demo) {
  const controllerPath = `${output}/js/pages/wallet-v2.js`;
  const controller = await readFile(controllerPath, 'utf8');
  const demoMarker = 'const internalDemo = false;';
  const otpMarker = 'const demoOtp = null;';
  if (!controller.includes(demoMarker) || !controller.includes(otpMarker)) throw new Error('Missing wallet demo build marker');
  await writeFile(controllerPath, controller.replace(demoMarker, 'const internalDemo = true;').replace(otpMarker, 'const demoOtp = "123456";'));
  const config = await readFile('public/js/config.js', 'utf8');
  const fixture = await readFile('tests/fixtures/demo.json', 'utf8');
  await writeFile(`${output}/js/config.js`, config.replace('demo: false', 'demo: true') + `\nwindow.REPAY_CONFIG = Object.freeze({ ...window.REPAY_CONFIG, onPay: null, onCancel: null, onRequestOtp: null, onResendOtp: null, onVerifyOtp: null, onLogout: null, onSaveProfile: null, onLoadBankAccount: null, onSaveBankAccount: null, onDeleteBankAccount: null });\nwindow.REPAY_DEMO = ${fixture};\n`);
}
// Older cached wallet controllers still request the legacy SVG names.
// Serve the exact approved PNG artwork at those paths too (no external SVG resources).
for (let i = 1; i <= 10; i++) {
  const id = `remoji-${String(i).padStart(2, '0')}`;
  const png = await readFile(`${output}/assets/avatars/${id}.png`);
  const artwork = png.toString('base64');
  const alias = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 512 512" width="512" height="512"><image width="512" height="512" xlink:href="data:image/png;base64,${artwork}"/></svg>\n`;
  for (const suffix of ['.svg', '-still.svg'])
    await writeFile(`${output}/assets/avatars/${id}${suffix}`, alias);
}
// Deterministic release fingerprint includes all source assets/scripts and build logic.
// No account or session data is involved. Demo builds have no release checker.
const releaseHasher=createHash('sha256');
async function hashTree(dir,prefix=''){
  for(const entry of (await readdir(dir,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name,'en'))){
    const path=prefix+entry.name;
    if(entry.isDirectory())await hashTree(`${dir}/${entry.name}`,path+'/');
    else if(entry.isFile())releaseHasher.update(path+'\0').update(await readFile(`${dir}/${entry.name}`)).update('\0');
  }
}
await hashTree('public');releaseHasher.update(await readFile(new URL(import.meta.url)));
const releaseVersion=releaseHasher.digest('hex').slice(0,24);
if(!demo)await writeFile(`${output}/release.json`,JSON.stringify({version:releaseVersion})+'\n');
for (const name of await readdir(output)) {
  if (!name.endsWith('.html')) continue;
  let html = await readFile(`${output}/${name}`, 'utf8');
  if(!demo)html=html.replace('name="repay-release" content="development"',`name="repay-release" content="${releaseVersion}"`);
  // Local demo pages must never contact production, even if loaded without preview=1.
  if (demo) html = html.replace(/<head(?:\s[^>]*)?>/i, match => match + `<meta http-equiv="Content-Security-Policy" content="connect-src 'none'; form-action 'none'">`);
  for (const match of html.matchAll(/(?:src|href)="((?:js|css)\/[^"?]+)"/g)) {
    const contents = await readFile(`${output}/${match[1]}`);
    const hash = createHash('sha256').update(contents).digest('hex').slice(0,12);
    // Switch to a new stable pathname so older CDN/browser cache entries
    // cannot be reused, even if a cache ignores query strings. Retain both
    // paths on future deploys; hash query strings still version each update.
    const versioned = match[1].replace(/(\.[^.]+)$/, '.current$1');
    await writeFile(`${output}/${versioned}`, contents);
    html = html.replaceAll(`"${match[1]}"`, `"${versioned}?v=${hash}"`);
  }
  await writeFile(`${output}/${name}`, html);
}
const cleanRoutes = [
  ['summary', 'index.html'], ['login', 'index.html'], ['register', 'index.html'], ['otp', 'index.html'], ['deletion', 'index.html'],
  ['home', 'index.html'], ['pay', 'index.html'], ['profile', 'index.html'], ['agents', 'index.html'], ['cards', 'index.html'], ['transactions', 'index.html'], ['subscriptions', 'index.html'], ['add-card', 'index.html'], ['cards/add', 'index.html'], ['approval', 'index.html'], ['oauth/consent', 'index.html'], ['handoff', 'index.html'], ['success', 'success.html'],
  ['failure', 'failure.html'], ['expired', 'expired.html']
];
for (const [route, page] of cleanRoutes) {
  const routeDir = resolve(output, route);
  await mkdir(routeDir, { recursive: true });
  await cp(resolve(output, page), resolve(routeDir, 'index.html'));
}
for (const oldPage of ['login.html', 'otp.html', 'home.html', 'profile.html', 'summary.html']) await cp(resolve(output, 'index.html'), resolve(output, oldPage));
console.log(`Built ${demo ? 'demo' : 'production'} frontend in ${output}`);

