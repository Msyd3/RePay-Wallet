import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, cp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

test('published wallet uses fresh stable paths and version hashes and exact new artwork at every legacy avatar path', async () => {
  const root = await mkdtemp(join(tmpdir(), 'repay-cache-build-'));
  try {
    const publicDir = join(root, 'public');
    for (const dir of ['js/pages', 'css', 'assets/avatars', 'legal']) await mkdir(join(publicDir, dir), { recursive: true });
    const html = '<meta name="repay-release" content="development"><link rel="stylesheet" href="css/wallet-v2.css"><script defer src="js/pages/wallet-v2.js"></script>';
    const script = '// current wallet';
    const css = 'body{color:#1d1d1f}';
    await writeFile(join(publicDir, 'js/pages/wallet-v2.js'), script);
    await writeFile(join(publicDir, 'css/wallet-v2.css'), css);
    for (const page of ['index.html', 'success.html', 'failure.html', 'expired.html']) await writeFile(join(publicDir, page), html);
    for (let i=1; i<=10; i++) {
      const id = 'remoji-' + String(i).padStart(2, '0');
      await cp(resolve('public/assets/avatars', id + '.png'), join(publicDir, 'assets/avatars', id + '.png'));
      await writeFile(join(publicDir, 'assets/avatars', id + '-still.svg'), '<svg><!-- outdated artwork --></svg>');
    }
    for (const name of ['privacy','terms']) await writeFile(join(publicDir,'legal',name+'.pdf.b64'), Buffer.from('%PDF-test').toString('base64'));
    execFileSync(process.execPath, [resolve('scripts/build.mjs')], { cwd: root });
    const dist = join(root, 'dist');
    const hash = v => createHash('sha256').update(v).digest('hex').slice(0,12);
    const scriptPath = 'js/pages/wallet-v2.current.js';
    const cssPath = 'css/wallet-v2.current.css';
    for (const page of ['index.html', 'profile/index.html', 'profile.html', 'agents/index.html', 'deletion/index.html', 'cards/index.html']) {
      const built = await readFile(join(dist, page),'utf8');
      assert.ok(built.includes('src="' + scriptPath + '?v=' + hash(script) + '"'), page);
      assert.ok(built.includes('href="' + cssPath + '?v=' + hash(css) + '"'), page);
      assert.ok(!built.includes('src="js/pages/wallet-v2.js?v='));
    }
    const release=JSON.parse(await readFile(join(dist,'release.json'),'utf8'));
    assert.match(release.version,/^[0-9a-f]{24}$/);
    assert.ok((await readFile(join(dist,'index.html'),'utf8')).includes('name="repay-release" content="'+release.version+'"'));
    assert.equal(await readFile(join(dist,'js/pages/wallet-v2.current.js'),'utf8'),script);
    assert.equal(await readFile(join(dist, scriptPath),'utf8'),script);
    assert.equal(await readFile(join(dist, cssPath),'utf8'),css);
    assert.equal(await readFile(join(dist, 'js/pages/wallet-v2.js'),'utf8'),script);
    for (let i=1; i<=10; i++) {
      const id = 'remoji-' + String(i).padStart(2, '0');
      const actual = await readFile(join(dist, 'assets/avatars', id + '.png'));
      assert.deepEqual(actual, await readFile(resolve('public/assets/avatars', id + '.png')));
      for (const suffix of ['.svg','-still.svg']) {
        const alias = await readFile(join(dist, 'assets/avatars', id + suffix),'utf8');
        const payload = alias.match(/data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
        assert.ok(payload, id+suffix);
        assert.deepEqual(Buffer.from(payload[1],'base64'),actual);
        assert.ok(!alias.includes('outdated artwork'));
      }
    }
  } finally { await rm(root,{recursive:true,force:true}); }
});
