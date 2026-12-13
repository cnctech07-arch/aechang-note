global.btoa = s => Buffer.from(s, 'binary').toString('base64');
global.atob = s => Buffer.from(s, 'base64').toString('binary');
const c = require('../www/core.js'); const assert = require('assert');
const P = { cl: 45, ch: 64, ll: 43, lh: 67 };
assert.strictEqual(c.noteKo(60), '2옥타브 도');
assert.strictEqual(c.fit(P, 48, 64, 0).v, 'easy'); assert.strictEqual(c.fit(P, 48, 66, 0).v, 'ok'); assert.strictEqual(c.fit(P, 48, 69, 0).v, 'hard');
let b = c.bestKey(P, 50, 69); assert.deepStrictEqual([b.k, b.o, b.v], [-5, 0, 'easy']);
b = c.bestKey(P, 57, 76); assert.strictEqual(b.o, -12); assert.strictEqual(b.v, 'easy');
assert.deepStrictEqual(c.deriveProfile([{ r: 'easy', lo: 48, hi: 64, k: -2 }, { r: 'ok', lo: 50, hi: 69, k: -3 }]), { cl: 46, ch: 62, ll: 46, lh: 66 });
assert.deepStrictEqual(c.unionProfile({ cl: 45, ch: 60, ll: 43, lh: 62 }, { cl: 46, ch: 62, ll: 46, lh: 66 }), { cl: 45, ch: 62, ll: 43, lh: 66 });
assert.strictEqual(c.unionProfile(null, null), null);
const o = { nick: '민수', songs: [{ t: '곡', a: '가수' }] }; assert.deepStrictEqual(c.decodeShare(c.encodeShare(o)), o);
// 음높이 감지: 배음이 섞인 목소리 비슷한 신호
function tone(f, sr, n, noise) { const a = new Float32Array(n); for (let i = 0; i < n; i++) { const t = i / sr; a[i] = 0.3 * Math.sin(2 * Math.PI * f * t) + 0.2 * Math.sin(4 * Math.PI * f * t + 1) + 0.1 * Math.sin(6 * Math.PI * f * t + 2) + (noise || 0) * (Math.random() - 0.5); } return a; }
for (const sr of [44100, 48000]) for (const m of [40, 45, 52, 57, 64, 69, 72, 76, 81]) {
  const f = 440 * Math.pow(2, (m - 69) / 12); const p = c.detectPitch(tone(f, sr, 2048, 0.05), sr);
  assert.ok(p, 'no pitch at ' + m); assert.strictEqual(Math.round(c.hzToMidi(p.f)), m, 'midi ' + m + ' got ' + c.hzToMidi(p.f));
}
assert.strictEqual(c.detectPitch(new Float32Array(2048), 48000), null);
const nz = new Float32Array(2048).map(() => (Math.random() - 0.5) * 0.4); const pn = c.detectPitch(nz, 48000); assert.ok(!pn || pn.clarity < 0.9);
// 음역 집계: 50~62를 오래, 70을 아주 잠깐(잡음) → 50~62
const M = new c.RangeMeter();
for (let rep = 0; rep < 3; rep++) for (let m = 50; m <= 62; m++) for (let i = 0; i < 8; i++) M.add(m + 0.1, 0.05);
M.add(70, 0.05); M.add(70, 0.05); M.add(null, 0.05);
const R = M.result(); assert.deepStrictEqual([R.lo, R.hi], [50, 62]);
assert.strictEqual(new c.RangeMeter().result(), null);
// 실제 노래방 녹음에서 나온 모양: 본 음역(50~67) + 반주 베이스(39~44) + 한 옥타브 위 헛값(74~78)
const K = new c.RangeMeter();
function put(m, sec) { for (let i = 0; i < Math.round(sec / 0.05); i++) K.add(m, 0.05); K.add(null, 0.05); }
for (let m = 50; m <= 67; m++) put(m, m >= 62 ? 5 : 2);
[39, 40, 43, 44].forEach(m => put(m, 6)); [74, 76, 78].forEach(m => put(m, 1.5));
const KR = K.result(); assert.deepStrictEqual([KR.lo, KR.hi], [50, 67]);
console.log('core tests OK');
