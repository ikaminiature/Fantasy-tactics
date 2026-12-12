import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';
import { isNewerVersion, updateUrl, VERSION } from '../src/version.js';

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('更新通知のためにバージョン番号を数値として比較する', () => {
  assert.equal(isNewerVersion('0.10', '0.09'), true);
  assert.equal(isNewerVersion('1.0', '0.99'), true);
  assert.equal(isNewerVersion('0.04.2', '0.04'), true);
  assert.equal(isNewerVersion('0.04.1', '0.04'), true);
  assert.equal(isNewerVersion('0.03.0', '0.03'), false);
  assert.equal(isNewerVersion('0.03.1', '0.03'), true);
  assert.equal(isNewerVersion('0.02', '0.03'), false);
  assert.equal(isNewerVersion('<invalid>', '0.03'), false);
});

test('更新URLはPagesのサブパスとテストモードを維持する', () => {
  const old = 'https://example.github.io/Fantasy-tactics/?mode=test&_refresh=10#map';
  assert.equal(updateUrl(old, 20).href,
    'https://example.github.io/Fantasy-tactics/?mode=test&_refresh=20#map');
});

test('HTML、マニフェスト、静的アセットの版を揃える', () => {
  assert.equal(JSON.parse(read('version.json')).version, VERSION);
  assert.ok(read('index.html').includes(`Ver.${VERSION}`));
  assert.ok(read('index.html').includes(`./src/app.js?v=${VERSION}`));
  assert.ok(read('index.html').includes(`./src/style.css?v=${VERSION}`));
  for (const file of readdirSync(new URL('../src', import.meta.url)).filter(name => name.endsWith('.js'))) {
    for (const [, version] of read(`src/${file}`).matchAll(/from '\.\/[\w-]+\.js(?:\?v=([\d.]+)(?:&rev=\d+)?)?';/g)) {
      assert.equal(version, VERSION, file);
    }
  }
});
