/* 애창곡 노트: 화면과 서버 연결 */
(function () {
'use strict';
var CFG = window.AECHANG_CONFIG;
var sb = window.supabase.createClient(CFG.url, CFG.key);
var CK = 'aechang.cache.v2';
var NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

/* ---- 상태 ---- */
var S = { user: null, me: null, songs: [], others: [], people: [], loaded: false };
var V = { tab: 'range', open: null, form: null, filter: 'all', q: '', key: {}, wiz: null, del: null, meter: null, up: null };
var RLAB = { easy: '편함', ok: '컨디션 좋으면', hard: '무리', '': '안 불러봄' };

function $(id) { return document.getElementById(id); }
function uuid() {
  if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); });
}
var toastTimer = null;
function toast(msg) { var t = $('toast'); t.textContent = msg; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.textContent = ''; }, 4200); }
function setSync(t) { $('sync').textContent = t; }

function fromRow(r) { return { id: r.id, uid: r.user_id, t: r.title, a: r.artist || '', tj: r.tj || '', ky: r.ky || '', r: r.rating || '', lo: r.lo, hi: r.hi, sus: !!r.sus, k: r.my_key, o: r.my_oct || 0 }; }
function toRow(s) { return { id: s.id, user_id: S.user.id, title: s.t, artist: s.a || '', tj: s.tj || '', ky: s.ky || '', rating: s.r || '', lo: s.lo == null ? null : s.lo, hi: s.hi == null ? null : s.hi, sus: !!s.sus, my_key: s.k == null ? null : s.k, my_oct: s.o || 0, updated_at: new Date().toISOString() }; }
function sortSongs() { S.songs.sort(function (a, b) { return (a.t || '').localeCompare(b.t || '', 'ko'); }); }
function saveCache() { try { localStorage.setItem(CK, JSON.stringify({ uid: S.user.id, me: S.me, songs: S.songs })); } catch (e) {} }
function loadCache() { try { var o = JSON.parse(localStorage.getItem(CK) || 'null'); if (o && o.uid === S.user.id) { S.me = o.me; S.songs = o.songs || []; } } catch (e) {} }
function manualProfile() { var m = S.me; return (m && m.cl != null && m.ch != null && m.ll != null && m.lh != null) ? { cl: m.cl, ch: m.ch, ll: m.ll, lh: m.lh } : null; }
function prof() { return unionProfile(manualProfile(), deriveProfile(S.songs)); }

/* ---- 서버 ---- */
function loadAll() {
  var uid = S.user.id;
  setSync('불러오는 중');
  return Promise.all([
    sb.from('profiles').select('*').eq('id', uid).maybeSingle(),
    sb.from('songs').select('*').eq('user_id', uid),
    sb.from('profiles').select('id,nick,cl,ch,ll,lh').neq('id', uid).eq('is_public', true),
    sb.from('songs').select('user_id,title,artist,tj,ky,rating,lo,hi,sus').neq('user_id', uid).limit(3000)
  ]).then(function (r) {
    if (r[0].error || r[1].error) {
      var e = r[0].error || r[1].error;
      setSync('서버 연결 안 됨');
      toast(/does not exist|schema cache|PGRST205/i.test(e.message || e.code || '') ? '서버에 표가 아직 없습니다. Supabase에서 준비 단계를 마쳐 주세요.' : '서버에서 불러오지 못했습니다. 저장된 기록으로 표시합니다.');
      return;
    }
    S.songs = (r[1].data || []).map(fromRow); sortSongs();
    S.people = r[2].data || [];
    S.others = (r[3].data || []).map(fromRow);
    S.loaded = true;
    if (r[0].data) { S.me = r[0].data; finish(); }
    else {
      var nick = (S.user.email || '').split('@')[0].slice(0, 20);
      return sb.from('profiles').insert({ id: uid, nick: nick }).select().single().then(function (x) { S.me = x.data || { id: uid, nick: nick, is_public: true }; finish(); });
    }
    function finish() { saveCache(); setSync('서버에 저장됨'); if (!V.form && !V.wiz && !V.meter && !V.up) render(); }
  }).catch(function () { setSync('서버 연결 안 됨'); toast('인터넷 연결을 확인해 주세요. 저장된 기록으로 표시합니다.'); });
}
function saveSong(s) {
  var i = S.songs.findIndex(function (x) { return x.id === s.id; });
  if (i < 0) S.songs.push(s); else S.songs[i] = s;
  sortSongs(); saveCache();
  return sb.from('songs').upsert(toRow(s)).then(function (r) { if (r.error) toast('저장하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'); else setSync('서버에 저장됨'); });
}
function removeSong(id) {
  S.songs = S.songs.filter(function (x) { return x.id !== id; }); saveCache();
  return sb.from('songs').delete().eq('id', id).then(function (r) { if (r.error) toast('삭제하지 못했습니다. 다시 시도해 주세요.'); });
}
function saveMe(patch) {
  S.me = Object.assign({}, S.me, patch); saveCache();
  var p = Object.assign({ updated_at: new Date().toISOString() }, patch);
  return sb.from('profiles').update(p).eq('id', S.user.id).then(function (r) { if (r.error) toast('저장하지 못했습니다. 인터넷 연결을 확인해 주세요.'); });
}

/* ---- 로그인 ---- */
function authMsg(m) { $('au-msg').textContent = m || ''; }
function authErr(e) {
  var m = (e && e.message) || '';
  if (/Invalid login/i.test(m)) return '이메일 또는 비밀번호가 맞지 않습니다.';
  if (/already registered/i.test(m)) return '이미 가입된 이메일입니다. 로그인을 눌러 주세요.';
  if (/at least 6|Password should/i.test(m)) return '비밀번호는 6자 이상이어야 합니다.';
  if (/valid email|invalid format/i.test(m)) return '이메일 주소 형식을 확인해 주세요.';
  if (/not confirmed/i.test(m)) return '메일로 받은 확인 링크를 먼저 눌러 주세요.';
  if (/rate limit/i.test(m)) return '요청이 많습니다. 잠시 뒤에 다시 시도해 주세요.';
  return '처리하지 못했습니다. 인터넷 연결을 확인해 주세요.';
}
function creds() {
  var email = $('au-email').value.trim(), pw = $('au-pw').value;
  if (!email || !pw) { authMsg('이메일과 비밀번호를 입력해 주세요.'); return null; }
  return { email: email, password: pw };
}
$('auth-form').addEventListener('submit', function (e) {
  e.preventDefault(); var c = creds(); if (!c) return; authMsg('로그인하는 중입니다.');
  sb.auth.signInWithPassword(c).then(function (r) { authMsg(r.error ? authErr(r.error) : ''); });
});
$('au-up').addEventListener('click', function () {
  var c = creds(); if (!c) return;
  if (c.password.length < 6) { authMsg('비밀번호는 6자 이상이어야 합니다.'); return; }
  authMsg('가입하는 중입니다.');
  sb.auth.signUp(c).then(function (r) {
    if (r.error) authMsg(authErr(r.error));
    else if (!r.data.session) authMsg('확인 메일을 보냈습니다. 메일의 링크를 누른 뒤 로그인해 주세요.');
    else authMsg('');
  });
});
sb.auth.onAuthStateChange(function (ev, session) {
  var u = session && session.user;
  if (u && S.user && S.user.id === u.id) return;
  setTimeout(function () {
    if (u) { S.user = u; S.loaded = false; loadCache(); $('auth').hidden = true; $('shell').hidden = false; route(); loadAll(); }
    else { S.user = null; S.me = null; S.songs = []; S.others = []; S.people = []; stopMeter(); $('shell').hidden = true; $('auth').hidden = false; }
  }, 0);
});

/* ---- 소리 ---- */
var actx = null;
function tone(m, dur) {
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === 'suspended') actx.resume();
    var o = actx.createOscillator(), g = actx.createGain(), t = actx.currentTime, d = dur || 1.4;
    o.type = 'triangle'; o.frequency.value = 440 * Math.pow(2, (m - 69) / 12);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.28, t + 0.04); g.gain.setValueAtTime(0.28, t + d - 0.15); g.gain.linearRampToValueAtTime(0, t + d);
    o.connect(g); g.connect(actx.destination); o.start(t); o.stop(t + d + 0.02);
  } catch (e) {}
}

/* ---- 화면 도우미 ---- */
function h(tag, attrs) {
  var el = document.createElement(tag), i, k;
  if (attrs) for (k in attrs) {
    var v = attrs[k]; if (v == null || v === false) continue;
    if (k === 'on') { for (var ev in v) el.addEventListener(ev, v[ev]); }
    else if (k === 'text') el.textContent = v;
    else if (k === 'value') el.value = v;
    else if (k === 'checked') el.checked = !!v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (i = 2; i < arguments.length; i++) {
    var c = arguments[i]; if (c == null || c === false) continue;
    if (Array.isArray(c)) c.forEach(function (x) { if (x) el.appendChild(typeof x === 'string' ? document.createTextNode(x) : x); });
    else el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}
function pill(r) { return h('span', { class: 'pill ' + (r || 'none'), text: RLAB[r || ''] }); }
function noteSelect(id, val, allowEmpty) {
  var sel = h('select', { id: id });
  if (allowEmpty) sel.appendChild(h('option', { value: '', text: '모름' }));
  for (var m = 36; m <= 88; m++) sel.appendChild(h('option', { value: String(m), text: noteKo(m) + ' · ' + noteIntl(m) }));
  sel.value = val == null ? '' : String(val);
  return h('div', { class: 'notepick' }, sel, h('button', { class: 'btn sm', type: 'button', 'aria-label': '선택한 음 듣기', text: '▶', on: { click: function () { if (sel.value) tone(+sel.value); } } }));
}
function strip(P, song, shift) {
  var lo = 43, hi = 79, L = null, H = null;
  if (P) { lo = Math.min(lo, P.ll - 2); hi = Math.max(hi, P.lh + 2); }
  if (song && song.lo != null && song.hi != null) { L = song.lo + shift; H = song.hi + shift; lo = Math.min(lo, L - 2); hi = Math.max(hi, H + 2); }
  var span = hi - lo; function pc(m) { return ((m - lo) / span * 100) + '%'; } function w(a, b) { return ((b - a + 1) / span * 100) + '%'; }
  var el = h('div', { class: 'strip', role: 'img', 'aria-label': '음역 비교 그림' });
  var me = h('div', { class: 'lane me' }), sg = h('div', { class: 'lane sg' });
  if (P) {
    me.appendChild(h('div', { class: 'band limit', style: 'left:' + pc(P.ll - .5) + ';width:' + w(P.ll, P.lh) }));
    me.appendChild(h('div', { class: 'band comfort', style: 'left:' + pc(P.cl - .5) + ';width:' + w(P.cl, P.ch) }));
  }
  if (L != null) { var v = P ? fit(P, song.lo, song.hi, shift, song.sus).v : 'none'; sg.appendChild(h('div', { class: 'band s-' + v, style: 'left:' + pc(L - .5) + ';width:' + w(L, H) })); }
  el.appendChild(me); el.appendChild(sg);
  for (var m = Math.ceil(lo / 12) * 12; m <= hi; m += 12) el.appendChild(h('div', { class: 'tick', style: 'left:' + pc(m), text: (Math.floor(m / 12) - 3) + '옥 도' }));
  return el;
}
function legend() {
  return h('div', { class: 'legend' },
    h('span', null, h('i', { style: 'background:var(--accent)' }), '내 편한 음역'),
    h('span', null, h('i', { style: 'background:repeating-linear-gradient(135deg,var(--accent) 0 3px,transparent 3px 6px)' }), '내 한계 음역'),
    h('span', null, h('i', { style: 'background:var(--mute)' }), '곡 음역 (아랫줄)'));
}
function keyStepper(ck, setK, idp) {
  var sel = h('select', { 'aria-label': '옥타브', id: idp, style: 'width:auto', on: { change: function (e) { setK(ck.k, +e.target.value); } } },
    h('option', { value: '0', text: '원래 옥타브' }), h('option', { value: '-12', text: '한 옥타브 낮춰' }), h('option', { value: '12', text: '한 옥타브 높여' }));
  sel.value = String(ck.o);
  return h('div', { class: 'row' },
    h('div', { class: 'stepper' },
      h('button', { class: 'btn', type: 'button', 'aria-label': '키 한 칸 내리기', text: '키 −', on: { click: function () { setK(ck.k - 1, ck.o); } } }),
      h('output', { text: ck.k === 0 ? '원키' : (ck.k > 0 ? '+' : '') + ck.k }),
      h('button', { class: 'btn', type: 'button', 'aria-label': '키 한 칸 올리기', text: '키 +', on: { click: function () { setK(ck.k + 1, ck.o); } } })),
    sel);
}

/* ---- 내 곡 ---- */
function viewSongs() {
  var P = prof(), box = h('div', { class: 'stack' });
  if (V.meter) { box.appendChild(h('h2', { text: '노래하며 재기' })); box.appendChild(meterView()); return box; }
  box.appendChild(h('div', { class: 'row', style: 'margin-top:16px;justify-content:space-between' },
    h('h2', { style: 'margin:0', text: '내 곡 ' + (S.songs.length ? S.songs.length + '곡' : '') }),
    h('button', { class: 'btn pri', text: '곡 추가', on: { click: function () { V.form = {}; render(); } } })));
  if (V.form) { box.appendChild(songForm()); return box; }
  if (!P) box.appendChild(h('div', { class: 'notice' }, '아직 내 음역이 없습니다. ', h('a', { href: '#range', text: '내 음역 탭' }), '에서 내 노래 녹음을 넣으면 곡마다 추천 키가 나옵니다.'));
  var chips = h('div', { class: 'chips' });
  [['all', '전체'], ['easy', '편함'], ['ok', '컨디션 좋으면'], ['hard', '무리'], ['', '부르고 싶은 곡']].forEach(function (c) {
    chips.appendChild(h('button', { class: 'btn sm', 'aria-pressed': String(V.filter === c[0]), text: c[1], on: { click: function () { V.filter = c[0]; render(); } } }));
  });
  box.appendChild(chips);
  var q = h('input', { type: 'search', id: 'q', placeholder: '제목, 가수, 번호로 찾기', value: V.q, 'aria-label': '내 곡에서 찾기', on: { input: function () { V.q = q.value; fill(); } } });
  box.appendChild(q);
  var list = h('div', { class: 'book' }); box.appendChild(list);
  function fill() {
    list.textContent = '';
    var qq = V.q.trim().toLowerCase();
    var arr = S.songs.filter(function (s) {
      if (V.filter !== 'all' && (s.r || '') !== V.filter) return false;
      return !qq || [s.t, s.a, s.tj, s.ky].join(' ').toLowerCase().indexOf(qq) >= 0;
    });
    if (!arr.length) { list.appendChild(h('p', { class: 'mute', style: 'padding:14px;margin:0', text: S.songs.length ? '조건에 맞는 곡이 없습니다.' : (S.loaded ? '아직 곡이 없습니다. 곡 추가를 눌러 첫 곡을 적어 보세요.' : '불러오는 중입니다.') })); return; }
    arr.forEach(function (s) { list.appendChild(songRow(s, P)); });
  }
  fill();
  return box;
}
function curKey(s, P) {
  if (V.key[s.id]) return V.key[s.id];
  if (s.k != null) return { k: s.k, o: s.o || 0 };
  if (P && s.lo != null && s.hi != null) { var b = bestKey(P, s.lo, s.hi, s.sus); return { k: b.k, o: b.o }; }
  return { k: 0, o: 0 };
}
function songRow(s, P) {
  var has = s.lo != null && s.hi != null, b = (P && has) ? bestKey(P, s.lo, s.hi, s.sus) : null;
  var el = h('div', { class: 'song' });
  el.appendChild(h('button', { class: 'song-head', 'aria-expanded': String(V.open === s.id), on: { click: function () { V.open = V.open === s.id ? null : s.id; V.del = null; render(); } } },
    h('div', { class: 'nums' }, h('span', null, h('i', { text: 'TJ' }), s.tj || '-'), h('span', null, h('i', { text: 'KY' }), s.ky || '-')),
    h('div', { class: 'ttl' }, h('strong', { text: s.t }), h('span', { text: s.a || '' })),
    h('div', { class: 'side' }, pill(s.r),
      b ? h('span', { class: 'keytag', text: '추천 ' + (b.k === 0 ? '원키' : (b.k > 0 ? '+' : '') + b.k) + (b.o === -12 ? ' 옥타브↓' : b.o === 12 ? ' 옥타브↑' : '') })
        : (s.k != null ? h('span', { class: 'keytag', text: '내 키 ' + (s.k > 0 ? '+' : '') + s.k }) : null))));
  if (V.open === s.id) el.appendChild(songDetail(s, P, b));
  return el;
}
function songDetail(s, P, b) {
  var d = h('div', { class: 'detail stack' }), has = s.lo != null && s.hi != null, ck = curKey(s, P), shift = ck.k + ck.o;
  function setK(k, o) { V.key[s.id] = { k: Math.max(-6, Math.min(6, k)), o: o }; render(); }
  if (has) {
    d.appendChild(strip(P, s, shift)); d.appendChild(legend());
    d.appendChild(h('p', { class: 'small mute', text: '이 키에서 곡 음역: ' + noteKo(s.lo + shift) + ' ~ ' + noteKo(s.hi + shift) + (s.sus ? ' (고음이 이어지는 곡)' : '') }));
    d.appendChild(keyStepper(ck, setK, 'oct-' + s.id));
    if (P) {
      var f = fit(P, s.lo, s.hi, shift, s.sus), why = '';
      if (f.v === 'easy') why = '내 편한 음역 안에 들어옵니다.';
      else { var parts = []; if (f.hc) parts.push('고음이 편한 음역보다 ' + f.hc + '반음 높음'); if (f.lc) parts.push('저음이 ' + f.lc + '반음 낮음'); why = parts.join(', ') + (f.v === 'ok' ? '. 한계 안이라 컨디션이 좋으면 됩니다.' : '. 한계를 넘습니다.'); }
      d.appendChild(h('p', null, h('span', { class: 'verdict ' + f.v, text: keyLabel(ck.k, ck.o) + ' → ' + RLAB[f.v] }), ' ', h('span', { class: 'small mute', text: why })));
      if (b && (b.k !== ck.k || b.o !== ck.o)) d.appendChild(h('div', { class: 'row' },
        h('span', { class: 'small', text: '추천: ' + keyLabel(b.k, b.o) + ' (' + RLAB[b.v] + ')' }),
        h('button', { class: 'btn sm', text: '추천 키 보기', on: { click: function () { setK(b.k, b.o); } } })));
      if (b && b.v === 'hard') d.appendChild(h('p', { class: 'small mute', text: '이 곡은 음역 폭이 넓어 어느 키로도 한계를 넘습니다. 추천 키가 넘는 폭이 가장 작습니다.' }));
    }
    d.appendChild(h('div', { class: 'row' },
      h('button', { class: 'btn sm', text: '이 키를 내 키로 저장', on: { click: function () { s.k = ck.k; s.o = ck.o; saveSong(s); delete V.key[s.id]; render(); } } }),
      s.k != null ? h('span', { class: 'small mute', text: '저장된 내 키: ' + keyLabel(s.k, s.o || 0) }) : null));
  } else d.appendChild(h('p', { class: 'small mute', text: '곡 음역이 아직 없습니다. 노래방에서 "노래하며 재기"로 부르면 자동으로 채워지고, 수정에서 직접 넣을 수도 있습니다.' }));
  d.appendChild(h('button', { class: 'btn pri', text: '🎤 노래하며 재기', on: { click: function () { V.meter = { id: s.id, k: ck.k, o: ck.o, state: 'ready' }; render(); window.scrollTo(0, 0); } } }));
  var rate = h('div', { class: 'chips' });
  [['easy', '편함'], ['ok', '컨디션 좋으면'], ['hard', '무리'], ['', '안 불러봄']].forEach(function (c) {
    rate.appendChild(h('button', { class: 'btn sm', 'aria-pressed': String((s.r || '') === c[0]), text: c[1], on: { click: function () { s.r = c[0]; saveSong(s); render(); } } }));
  });
  d.appendChild(h('div', null, h('h3', { text: '불러 본 느낌' }), rate));
  d.appendChild(h('div', { class: 'row' },
    h('button', { class: 'btn sm', text: '수정', on: { click: function () { V.form = { id: s.id }; render(); } } }),
    V.del === s.id
      ? h('button', { class: 'btn sm danger', text: '정말 삭제', on: { click: function () { removeSong(s.id); V.open = null; V.del = null; render(); } } })
      : h('button', { class: 'btn sm danger', text: '삭제', on: { click: function () { V.del = s.id; render(); } } })));
  return d;
}
function songForm() {
  var isNew = !V.form.id, s = isNew ? {} : S.songs.find(function (x) { return x.id === V.form.id; }) || {};
  var f = h('form', { class: 'card stack', on: { submit: function (e) {
    e.preventDefault();
    var t = g('f-t').value.trim(); if (!t) { g('f-err').textContent = '제목을 적어 주세요.'; return; }
    var lo = g('f-lo').value, hi = g('f-hi').value;
    if (lo && hi && +lo > +hi) { g('f-err').textContent = '최저음이 최고음보다 높습니다. 두 값을 확인해 주세요.'; return; }
    var o = isNew ? { id: uuid(), k: null, o: 0 } : s;
    o.t = t; o.a = g('f-a').value.trim(); o.tj = g('f-tj').value.trim(); o.ky = g('f-ky').value.trim();
    o.r = g('f-r').value; o.lo = lo ? +lo : null; o.hi = hi ? +hi : null; o.sus = g('f-sus').checked;
    saveSong(o); V.form = null; V.open = o.id; render();
  } } });
  function g(id) { return f.querySelector('#' + id); }
  f.appendChild(h('h3', { text: isNew ? '곡 추가' : '곡 수정' }));
  var sug = h('div', { class: 'suggest' });
  var ti = h('input', { type: 'text', id: 'f-t', value: s.t || '', autocomplete: 'off', on: { input: function () { suggest(); } } });
  f.appendChild(h('div', { class: 'grid2' },
    h('div', { class: 'field' }, h('label', { for: 'f-t', text: '제목' }), ti),
    h('div', { class: 'field' }, h('label', { for: 'f-a', text: '가수' }), h('input', { type: 'text', id: 'f-a', value: s.a || '', autocomplete: 'off' }))));
  f.appendChild(sug);
  function suggest() {
    sug.textContent = ''; if (!isNew) return;
    var q = ti.value.trim().toLowerCase(); if (q.length < 2) return;
    var seen = {}, n = 0;
    S.others.forEach(function (x) {
      var k = normKey(x.t, x.a); if (n >= 5 || seen[k] || (x.t || '').toLowerCase().indexOf(q) < 0) return; seen[k] = 1; n++;
      sug.appendChild(h('button', { class: 'btn sm', type: 'button', text: '가져오기: ' + x.t + (x.a ? ' · ' + x.a : '') + ' (TJ ' + (x.tj || '-') + ' / KY ' + (x.ky || '-') + ')', on: { click: function () {
        ti.value = x.t; g('f-a').value = x.a || ''; g('f-tj').value = x.tj || ''; g('f-ky').value = x.ky || '';
        g('f-lo').value = x.lo == null ? '' : String(x.lo); g('f-hi').value = x.hi == null ? '' : String(x.hi); g('f-sus').checked = !!x.sus; sug.textContent = '';
      } } }));
    });
  }
  f.appendChild(h('div', { class: 'grid2' },
    h('div', { class: 'field' }, h('label', { for: 'f-tj', text: 'TJ(태진) 번호' }), h('input', { type: 'text', id: 'f-tj', inputmode: 'numeric', value: s.tj || '', autocomplete: 'off' })),
    h('div', { class: 'field' }, h('label', { for: 'f-ky', text: 'KY(금영) 번호' }), h('input', { type: 'text', id: 'f-ky', inputmode: 'numeric', value: s.ky || '', autocomplete: 'off' }))));
  var find = h('a', { href: 'https://www.google.com/search?q=' + encodeURIComponent('노래방 번호 TJ 금영'), target: '_blank', rel: 'noopener', text: '번호를 모르면 검색하기' });
  find.addEventListener('click', function () { find.href = 'https://www.google.com/search?q=' + encodeURIComponent(g('f-t').value + ' ' + g('f-a').value + ' 노래방 번호 TJ 금영'); });
  f.appendChild(h('p', { class: 'small mute' }, find, ' (제목과 가수를 적은 뒤 누르면 그 곡으로 검색합니다)'));
  var rs = h('select', { id: 'f-r' }, h('option', { value: '', text: '아직 안 불러봄 (부르고 싶은 곡)' }), h('option', { value: 'easy', text: '편함' }), h('option', { value: 'ok', text: '컨디션 좋으면' }), h('option', { value: 'hard', text: '무리' }));
  rs.value = s.r || '';
  f.appendChild(h('div', { class: 'field' }, h('label', { for: 'f-r', text: '불러 본 느낌' }), rs));
  f.appendChild(h('div', { class: 'grid2' },
    h('div', { class: 'field' }, h('label', { for: 'f-lo', text: '곡 최저음 (원키 기준)' }), noteSelect('f-lo', s.lo, true)),
    h('div', { class: 'field' }, h('label', { for: 'f-hi', text: '곡 최고음 (원키 기준)' }), noteSelect('f-hi', s.hi, true))));
  f.appendChild(h('p', { class: 'small mute', text: '음역은 비워 둬도 됩니다. 저장한 뒤 "노래하며 재기"로 부르면 자동으로 채워집니다.' }));
  f.appendChild(h('label', { class: 'switch' }, h('input', { type: 'checkbox', id: 'f-sus', checked: !!s.sus }), '고음이 계속 이어지는 곡 (판정을 반음 더 엄격하게)'));
  f.appendChild(h('p', { id: 'f-err', class: 'small', style: 'color:var(--bad);margin:0', role: 'alert' }));
  f.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn pri', type: 'submit', text: '저장' }), h('button', { class: 'btn', type: 'button', text: '취소', on: { click: function () { V.form = null; render(); } } })));
  return f;
}

/* ---- 노래하며 재기 ---- */
var MIC = null;
function stopMeter() {
  if (!MIC) return;
  clearInterval(MIC.timer);
  try { MIC.stream.getTracks().forEach(function (t) { t.stop(); }); } catch (e) {}
  try { MIC.ctx.close(); } catch (e) {}
  try { if (MIC.lock) MIC.lock.release(); } catch (e) {}
  MIC = null;
}
function startMeter() {
  var M = V.meter;
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { toast('이 브라우저에서는 마이크를 쓸 수 없습니다.'); return; }
  navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }).then(function (stream) {
    var ctx = new (window.AudioContext || window.webkitAudioContext)();
    var src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser(); an.fftSize = 2048;
    // 목소리 대역(300~3400Hz)만 남겨 반주의 베이스와 높은 잡음을 줄인다
    var hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 300; hp.Q.value = 0.707;
    var lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3400; lp.Q.value = 0.707;
    src.connect(hp); hp.connect(lp); lp.connect(an);
    var buf = new Float32Array(2048), meter = new RangeMeter(), last = performance.now(), t0 = last;
    MIC = { stream: stream, ctx: ctx, meter: meter, lock: null };
    if (navigator.wakeLock) navigator.wakeLock.request('screen').then(function (l) { if (MIC) MIC.lock = l; else l.release(); }).catch(function () {});
    MIC.timer = setInterval(function () {
      var now = performance.now(), dt = Math.min(0.2, (now - last) / 1000); last = now;
      an.getFloatTimeDomainData(buf);
      var p = detectPitch(buf, ctx.sampleRate, 0.97), midi = (p && p.clarity >= 0.8) ? hzToMidi(p.f) : null;
      meter.add(midi, dt);
      var lv = $('m-live'), el = $('m-time');
      if (lv) lv.textContent = midi == null ? '…' : noteKo(Math.round(midi));
      if (el) { var sec = Math.floor((now - t0) / 1000); el.textContent = Math.floor(sec / 60) + ':' + ('0' + sec % 60).slice(-2) + ' · 잡힌 노래 ' + Math.round(meter.total) + '초'; }
    }, 50);
    M.state = 'run'; render();
  }).catch(function () { toast('마이크 사용이 허용되지 않았습니다. 휴대폰 설정에서 마이크 권한을 켜 주세요.'); });
}
function meterView() {
  var M = V.meter, s = S.songs.find(function (x) { return x.id === M.id; }), c = h('div', { class: 'card stack' });
  if (!s) { V.meter = null; return c; }
  c.appendChild(h('h3', { text: s.t + (s.a ? ' · ' + s.a : '') }));
  if (M.state === 'ready') {
    c.appendChild(h('p', { class: 'small', text: '노래방 기계에서 맞춘 키를 아래에 똑같이 맞춰 주세요. 원키로 부르면 그대로 두면 됩니다.' }));
    c.appendChild(keyStepper(M, function (k, o) { M.k = Math.max(-6, Math.min(6, k)); M.o = o; render(); }, 'm-oct'));
    c.appendChild(h('ol', { class: 'steps small' },
      h('li', { text: '시작을 누르고 휴대폰을 입 가까이(한 뼘 안쪽) 둡니다.' }),
      h('li', { text: '평소처럼 한 곡을 부릅니다. 화면은 꺼지지 않습니다.' }),
      h('li', { text: '곡이 끝나면 끝내기를 누릅니다.' })));
    c.appendChild(h('p', { class: 'small mute', text: '소리는 저장하거나 서버로 보내지 않습니다. 휴대폰 안에서 음높이 숫자만 계산합니다.' }));
    c.appendChild(h('div', { class: 'row' },
      h('button', { class: 'btn pri', text: '마이크 켜고 시작', on: { click: startMeter } }),
      h('button', { class: 'btn', text: '취소', on: { click: function () { V.meter = null; render(); } } })));
  } else if (M.state === 'run') {
    c.appendChild(h('div', { class: 'live', id: 'm-live', text: '…' }));
    c.appendChild(h('div', { class: 'elapsed', id: 'm-time', text: '0:00' }));
    c.appendChild(h('p', { class: 'small mute', style: 'text-align:center', text: keyLabel(M.k, M.o) + '로 부르는 중' }));
    c.appendChild(h('button', { class: 'btn pri', text: '끝내기', on: { click: function () { M.res = MIC ? MIC.meter.result() : null; stopMeter(); M.state = 'done'; render(); } } }));
  } else {
    var R = M.res, shift = M.k + M.o;
    if (!R) {
      c.appendChild(h('p', { text: '노래 소리가 충분히 잡히지 않았습니다. 휴대폰을 입에 더 가까이 두고, 한 곡을 끝까지 불러 주세요.' }));
      c.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn pri', text: '다시 재기', on: { click: function () { M.state = 'ready'; render(); } } }), h('button', { class: 'btn', text: '닫기', on: { click: function () { V.meter = null; render(); } } })));
      return c;
    }
    if (M.elo == null) { M.elo = R.lo; M.ehi = R.hi; }
    c.appendChild(strip(prof(), { lo: M.elo, hi: M.ehi }, 0));
    c.appendChild(h('p', null, h('strong', { text: '부른 음역 ' }), noteKo(M.elo) + ' ~ ' + noteKo(M.ehi)));
    var pl = noteSelect('m-lo', M.elo), ph = noteSelect('m-hi', M.ehi);
    pl.firstChild.addEventListener('change', function (e) { M.elo = Math.min(+e.target.value, M.ehi); render(); });
    ph.firstChild.addEventListener('change', function (e) { M.ehi = Math.max(+e.target.value, M.elo); render(); });
    c.appendChild(h('div', { class: 'grid2' },
      h('div', { class: 'field' }, h('label', { for: 'm-lo', text: '부른 최저음 (추정)' }), pl),
      h('div', { class: 'field' }, h('label', { for: 'm-hi', text: '부른 최고음' }), ph)));
    c.appendChild(h('p', { class: 'small mute', text: '최고음은 비교적 정확하지만, 최저음은 반주 소리 때문에 추정값입니다. 다르다고 느끼면 고쳐 주세요. ' + keyLabel(M.k, M.o) + '로 불렀으므로 원키 기준 곡 음역은 ' + noteKo(M.elo - shift) + ' ~ ' + noteKo(M.ehi - shift) + '입니다.' }));
    R = { lo: M.elo, hi: M.ehi, total: R.total };
    var keep = h('input', { type: 'checkbox', id: 'm-keep', checked: s.lo == null || s.hi == null });
    c.appendChild(h('label', { class: 'switch' }, keep, s.lo == null ? '이 값을 곡 음역으로 저장' : '곡 음역을 이 값으로 바꾸기 (지금: ' + noteKo(s.lo) + ' ~ ' + noteKo(s.hi) + ')'));
    c.appendChild(h('h3', { text: '불러 보니 어땠나요?' }));
    var row = h('div', { class: 'row' });
    [['easy', '편함'], ['ok', '컨디션 좋으면'], ['hard', '무리']].forEach(function (x) {
      row.appendChild(h('button', { class: 'btn pri', text: x[1], on: { click: function () {
        s.r = x[0]; s.k = M.k; s.o = M.o;
        if (keep.checked) { s.lo = R.lo - shift; s.hi = R.hi - shift; }
        saveSong(s); V.meter = null; V.open = s.id; delete V.key[s.id]; render(); toast('저장했습니다. 내 음역에도 반영됩니다.');
      } } }));
    });
    c.appendChild(row);
    c.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn sm', text: '다시 재기', on: { click: function () { M.state = 'ready'; M.elo = null; render(); } } }), h('button', { class: 'btn sm', text: '저장하지 않고 닫기', on: { click: function () { V.meter = null; render(); } } })));
  }
  return c;
}

/* ---- 추천 ---- */
function friendLists() {
  var by = {};
  S.others.forEach(function (s) { (by[s.uid] = by[s.uid] || []).push(s); });
  return S.people.map(function (p) { return { id: p.id, nick: p.nick || '이름 없음', p: p.cl != null ? { cl: p.cl, ch: p.ch, ll: p.ll, lh: p.lh } : deriveProfile(by[p.id] || []), songs: by[p.id] || [] }; });
}
function addFromOther(s) {
  saveSong({ id: uuid(), t: s.t, a: s.a || '', tj: s.tj || '', ky: s.ky || '', r: '', lo: s.lo, hi: s.hi, sus: !!s.sus, k: null, o: 0 });
  render(); toast('내 곡에 담았습니다.');
}
function viewReco() {
  var P = prof(), box = h('div', { class: 'stack' });
  box.appendChild(h('h2', { text: '내 음역으로 부를 수 있는 곡' }));
  if (!P) { box.appendChild(h('div', { class: 'notice' }, '추천은 내 음역이 있어야 나옵니다. ', h('a', { href: '#range', text: '내 음역 탭' }), '에서 내 노래 녹음을 넣어 주세요.')); return box; }
  var mine = {}, pool = [], seen = {};
  // 가수를 안 적은 내 곡은 제목만으로도 같은 곡으로 본다. 이미 부른 곡(부른 키가 있는 곡)은 추천 후보에서 뺀다.
  S.songs.forEach(function (s) { mine[normKey(s.t, s.a)] = 1; if (!s.a) mine['T:' + normKey(s.t, '')] = 1; if (!s.r && s.k == null) pool.push({ s: s, who: null }); });
  friendLists().forEach(function (f) { f.songs.forEach(function (s) {
    var k = normKey(s.t, s.a); if (!s.t || mine[k] || mine['T:' + normKey(s.t, '')]) return;
    if (seen[k]) { if (seen[k].who.indexOf(f.nick) < 0) seen[k].who.push(f.nick); if (seen[k].s.lo == null && s.lo != null) seen[k].s = s; return; }
    seen[k] = { s: s, who: [f.nick] }; pool.push(seen[k]);
  }); });
  (window.AECHANG_CATALOG || []).forEach(function (cs) {
    var k = normKey(cs.t, cs.a); if (mine[k] || mine['T:' + normKey(cs.t, '')]) return;
    if (seen[k]) { if (seen[k].s.lo != null) return; }
    var e = { s: { t: cs.t, a: cs.a, tj: '', ky: '', lo: cs.hi - 15, hi: cs.hi, sus: false }, who: seen[k] ? seen[k].who : null, cat: true };
    if (seen[k]) pool[pool.indexOf(seen[k])] = e; else pool.push(e); seen[k] = e;
  });
  var G = { easy: [], ok: [], hard: [], none: [] };
  pool.forEach(function (p) { var s = p.s; if (s.lo == null || s.hi == null) { G.none.push(p); return; } p.b = bestKey(P, s.lo, s.hi, s.sus); G[p.b.v].push(p); });
  ['easy', 'ok', 'hard'].forEach(function (v) { G[v].sort(function (a, b) { return a.b.cost - b.b.cost; }); });
  if (!pool.length) { box.appendChild(h('p', { class: 'mute', text: '추천할 후보가 아직 없습니다. 부르고 싶은 곡을 "안 불러봄"으로 추가하거나, 지인이 가입해 곡을 넣으면 여기에 나옵니다.' })); return box; }
  [['easy', '편하게 부를 수 있는 곡'], ['ok', '컨디션 좋으면 되는 곡'], ['hard', '키를 바꿔도 무리인 곡'], ['none', '음역 정보가 없어 판단하지 못한 곡']].forEach(function (sec) {
    var arr = G[sec[0]]; if (!arr.length) return;
    box.appendChild(h('h3', { style: 'margin-top:8px', text: sec[1] + ' ' + arr.length }));
    var list = h('div', { class: 'book' });
    arr.slice(0, 100).forEach(function (p) {
      var s = p.s;
      list.appendChild(h('div', { class: 'song' }, h('div', { class: 'song-head', style: 'cursor:default' },
        h('div', { class: 'nums' }, h('span', null, h('i', { text: 'TJ' }), s.tj || '-'), h('span', null, h('i', { text: 'KY' }), s.ky || '-')),
        h('div', { class: 'ttl' }, h('strong', { text: s.t }), h('span', { text: (s.a || '') + (p.who ? ' · ' + p.who.join(', ') + '님 리스트' : '') + (p.cat ? ' · 최고음 ' + noteKo(s.hi) : '') }), p.cat ? h('span', { class: 'tagc', text: '기본 목록 · 조사값' }) : null),
        h('div', { class: 'side' },
          p.b ? h('span', { class: 'pill ' + p.b.v, text: keyLabel(p.b.k, p.b.o) }) : h('span', { class: 'pill none', text: '음역 모름' }),
          (p.who || p.cat) ? h('button', { class: 'btn sm', text: '내 곡에 담기', on: { click: function () { addFromOther(s); } } })
                : h('button', { class: 'btn sm', text: '열기', on: { click: function () { V.open = s.id; V.filter = 'all'; V.q = ''; location.hash = '#songs'; } } })))));
    });
    box.appendChild(list);
  });
  box.appendChild(h('p', { class: 'small mute', text: '판정은 곡의 최저음·최고음과 내 음역을 비교한 결과입니다. 호흡, 빠르기, 가성 여부는 아직 반영하지 않습니다.' }));
  if (window.AECHANG_CATALOG_SOURCE) box.appendChild(h('p', { class: 'small mute', text: window.AECHANG_CATALOG_SOURCE }));
  return box;
}

/* ---- 내 음역 ---- */
/* ---- 녹음 파일 분석 ---- */
function cleanTitle(name) { return String(name).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/^\d{1,3}[_\-\s]+/, '').replace(/[_\-\s]+\d{1,3}$/, '').replace(/_/g, ' ').trim() || '제목 없음'; }
function decodeAudio(buf) {
  var AC = window.AudioContext || window.webkitAudioContext, ctx = new AC();
  return new Promise(function (res, rej) {
    var done = function (ab) { try { ctx.close(); } catch (e) {} res(ab); }, fail = function (e) { try { ctx.close(); } catch (x) {} rej(e); };
    var p = ctx.decodeAudioData(buf, done, fail); if (p && p.catch) p.catch(fail);
  });
}
function analyzeItem(it) {
  it.status = 'run'; it.pct = 0; paintItem(it);
  return it.file.arrayBuffer().then(decodeAudio).then(function (ab) {
    var n = ab.length, x = new Float32Array(n), c, ch = ab.numberOfChannels;
    for (c = 0; c < ch; c++) { var d = ab.getChannelData(c); for (var i = 0; i < n; i++) x[i] += d[i] / ch; }
    var A = new RecAnalyzer(x, ab.sampleRate);
    return new Promise(function (res) {
      (function tick() { var fin = A.step(120); it.pct = Math.round(A.progress() * 100); paintItem(it); if (fin) res(A.result()); else setTimeout(tick, 0); })();
    });
  }).then(function (R) { it.res = R; it.status = R ? 'done' : 'none'; it.file = null; }, function () { it.status = 'fail'; it.file = null; });
}
function paintItem(it) {
  var st = $('up-st-' + it.i), bar = $('up-bar-' + it.i);
  if (st) st.textContent = '분석 중 ' + it.pct + '%'; if (bar) bar.style.width = it.pct + '%';
}
function startUpload(files) {
  var arr = Array.prototype.slice.call(files, 0, 20); if (!arr.length) return;
  V.up = { items: arr.map(function (f, i) { return { i: i, file: f, title: cleanTitle(f.name), status: 'wait', pct: 0, res: null, k: 0, use: true }; }), busy: true };
  render();
  var seq = Promise.resolve();
  V.up.items.forEach(function (it) { seq = seq.then(function () { return analyzeItem(it); }).then(function () { if (V.tab === 'range' && V.up) render(); }); });
  seq.then(function () { if (V.up) { V.up.busy = false; if (V.tab === 'range') render(); } });
}
function uploadCard() {
  var c = h('div', { class: 'card stack' }), U = V.up;
  c.appendChild(h('h3', { text: '내 노래 녹음 넣기' }));
  if (!U) {
    var inp = h('input', { type: 'file', id: 'up-files', accept: 'audio/*,.m4a,.mp3,.wav,.aac,.ogg', multiple: true, style: 'display:none', on: { change: function () { startUpload(inp.files); } } });
    c.appendChild(h('div', { class: 'drop stack' },
      h('p', { style: 'margin:0', text: '노래방에서 녹음한 파일을 여러 개 골라 주세요. 많을수록 정확합니다.' }),
      h('div', null, h('button', { class: 'btn pri', type: 'button', text: '녹음 파일 고르기', on: { click: function () { inp.click(); } } })), inp));
    c.appendChild(h('p', { class: 'small mute', text: '파일은 휴대폰 안에서만 분석하고 어디에도 올리지 않습니다. 음높이 숫자만 저장합니다. 한 곡에 10~30초쯤 걸립니다.' }));
    return c;
  }
  U.items.forEach(function (it) {
    var row = h('div', { class: 'uprow' });
    if (it.status === 'done') {
      var ti = h('input', { type: 'text', id: 'up-t-' + it.i, value: it.title, 'aria-label': '곡 제목', on: { change: function () { it.title = ti.value.trim() || it.title; } } });
      var ks = h('select', { id: 'up-k-' + it.i, 'aria-label': '부른 키', on: { change: function () { it.k = +ks.value; } } });
      for (var k = 6; k >= -6; k--) ks.appendChild(h('option', { value: String(k), text: k === 0 ? '원키' : '키 ' + (k > 0 ? '+' : '') + k }));
      ks.value = String(it.k);
      row.appendChild(ti); row.appendChild(ks);
      row.appendChild(h('div', { class: 'st' }, '부른 음역 ', h('strong', { text: noteKo(it.res.lo) + ' ~ ' + noteKo(it.res.hi) }), '  ',
        h('label', { class: 'switch', style: 'display:inline-flex;margin-left:8px' }, h('input', { type: 'checkbox', id: 'up-u-' + it.i, checked: it.use, on: { change: function (e) { it.use = e.target.checked; } } }), '저장')));
    } else {
      row.appendChild(h('strong', { text: it.title })); row.appendChild(h('span'));
      var msg = it.status === 'wait' ? '기다리는 중' : it.status === 'run' ? '분석 중 ' + it.pct + '%' : it.status === 'none' ? '노래 소리가 충분히 잡히지 않았습니다. 더 길게, 휴대폰을 가까이 두고 녹음해 주세요.' : '이 파일은 읽지 못했습니다. m4a, mp3, wav 파일로 다시 시도해 주세요.';
      row.appendChild(h('div', { class: 'st', id: 'up-st-' + it.i, text: msg }));
      if (it.status === 'run' || it.status === 'wait') row.appendChild(h('div', { class: 'bar' }, h('i', { id: 'up-bar-' + it.i, style: 'width:' + it.pct + '%' })));
    }
    c.appendChild(row);
  });
  if (!U.busy) {
    var ok = U.items.filter(function (x) { return x.status === 'done'; });
    c.appendChild(h('p', { class: 'small mute', text: '제목을 맞게 고치고, 키를 바꿔 불렀다면 부른 키를 골라 주세요. 최고음은 비교적 정확하고 최저음은 추정값입니다.' }));
    c.appendChild(h('div', { class: 'row' },
      ok.length ? h('button', { class: 'btn pri', text: '내 기록으로 저장', on: { click: function () {
        var n = 0;
        ok.forEach(function (it) {
          if (!it.use) return;
          var ex = S.songs.find(function (s) { return normKey(s.t, '') === normKey(it.title, ''); });
          var o = ex || { id: uuid(), t: it.title, a: '', tj: '', ky: '', r: '', sus: false };
          o.k = it.k; o.o = 0; o.lo = it.res.lo - it.k; o.hi = it.res.hi - it.k; saveSong(o); n++;
        });
        V.up = null; render(); toast(n + '곡을 저장했습니다. 내 음역에 반영됐습니다.');
      } } }) : null,
      h('button', { class: 'btn', text: ok.length ? '저장하지 않고 닫기' : '닫기', on: { click: function () { V.up = null; render(); } } })));
  }
  return c;
}

/* ---- 내 음역 ---- */
function sungSongs() { return S.songs.filter(function (s) { return s.lo != null && s.hi != null && s.r !== 'hard' && (s.k != null || s.r === 'easy' || s.r === 'ok'); }); }
function viewRange() {
  var box = h('div', { class: 'stack' }), P = manualProfile(), D = deriveProfile(S.songs), E = prof(), n = sungSongs().length;
  box.appendChild(h('h2', { text: '내 음역' }));
  if (V.wiz) { box.appendChild(wizard()); return box; }
  var card = h('div', { class: 'card stack' });
  if (E) {
    card.appendChild(strip(E, null, 0)); card.appendChild(legend());
    card.appendChild(h('p', null, h('strong', { text: '편한 음역 ' }), noteKo(E.cl) + ' ~ ' + noteKo(E.ch)));
    card.appendChild(h('p', null, h('strong', { text: '한계 음역 ' }), noteKo(E.ll) + ' ~ ' + noteKo(E.lh)));
    card.appendChild(h('p', { class: 'small mute', text: '부른 기록 ' + n + '곡에서 계산했습니다. 곡들의 가운데 값을 편한 음역으로, 가장 낮은 음과 높은 음을 한계로 봅니다. 내 곡에서 "편함"이나 "무리"를 표시하면 더 정확해집니다.' }));
    card.appendChild(h('div', null, h('a', { class: 'btn pri', href: '#reco', style: 'display:inline-block;text-decoration:none', text: '내 음역에 맞는 곡 보기' })));
  } else card.appendChild(h('p', { class: 'mute', text: '아직 음역이 없습니다. 아래에 내 노래 녹음을 넣으면 자동으로 계산합니다.' }));
  box.appendChild(card);
  box.appendChild(uploadCard());

  var more = h('details', { class: 'card' });
  more.appendChild(h('summary', null, h('strong', { text: '녹음 없이 직접 재기 · 고치기' })));
  var inner = h('div', { class: 'stack', style: 'margin-top:12px' });
  inner.appendChild(h('div', { class: 'row' },
    h('button', { class: 'btn', text: '낮은 목소리로 재기', on: { click: function () { startWiz(52); } } }),
    h('button', { class: 'btn', text: '높은 목소리로 재기', on: { click: function () { startWiz(64); } } })));
  inner.appendChild(h('p', { class: 'small mute', text: '소리를 듣고 따라 불러 본 뒤 편한지 눌러 주는 방식입니다.' }));
  var man = h('form', { class: 'stack', on: { submit: function (e) {
    e.preventDefault();
    var v = ['m-ll', 'm-cl', 'm-ch', 'm-lh'].map(function (id) { return +man.querySelector('#' + id).value; });
    if (!(v[0] <= v[1] && v[1] <= v[2] && v[2] <= v[3])) { man.querySelector('#m-err').textContent = '낮은 순서대로(한계 최저 ≤ 편한 최저 ≤ 편한 최고 ≤ 한계 최고) 골라 주세요.'; return; }
    saveMe({ ll: v[0], cl: v[1], ch: v[2], lh: v[3] }); render(); toast('저장했습니다.');
  } } });
  var B = P || E || { ll: 45, cl: 48, ch: 62, lh: 66 };
  man.appendChild(h('div', { class: 'grid2' },
    h('div', { class: 'field' }, h('label', { for: 'm-cl', text: '편한 최저음' }), noteSelect('m-cl', B.cl)),
    h('div', { class: 'field' }, h('label', { for: 'm-ch', text: '편한 최고음' }), noteSelect('m-ch', B.ch)),
    h('div', { class: 'field' }, h('label', { for: 'm-ll', text: '한계 최저음' }), noteSelect('m-ll', B.ll)),
    h('div', { class: 'field' }, h('label', { for: 'm-lh', text: '한계 최고음' }), noteSelect('m-lh', B.lh))));
  man.appendChild(h('p', { id: 'm-err', class: 'small', style: 'color:var(--bad);margin:0', role: 'alert' }));
  man.appendChild(h('div', { class: 'row' }, h('button', { class: 'btn', type: 'submit', text: '이 값으로 저장' }),
    P ? h('button', { class: 'btn', type: 'button', text: '직접 넣은 값 지우기', on: { click: function () { saveMe({ ll: null, cl: null, ch: null, lh: null }); render(); } } }) : null));
  inner.appendChild(man);
  if (P && D) inner.appendChild(h('p', { class: 'small mute', text: '직접 넣은 값과 부른 기록 중 넓은 쪽을 씁니다. 부른 기록만으로는 편한 음역 ' + noteKo(D.cl) + ' ~ ' + noteKo(D.ch) + '입니다.' }));
  more.appendChild(inner); box.appendChild(more);
  return box;
}
function startWiz(start) { V.wiz = { start: start, phase: 'up', cur: start, easy: null, ok: null, gotOk: false, res: {} }; tone(start); render(); }
function wizard() {
  var W = V.wiz, c = h('div', { class: 'card stack' });
  c.appendChild(h('h3', { text: W.phase === 'up' ? '1단계: 높은 쪽 재기' : '2단계: 낮은 쪽 재기' }));
  c.appendChild(h('div', { class: 'bigtone', text: noteKo(W.cur) }));
  c.appendChild(h('p', { class: 'small mute', text: '소리를 듣고 "아" 하고 같은 높이로 2~3초 내 보세요. 한 옥타브 다르게 내면 결과가 틀어지니 들리는 높이 그대로 맞춰 주세요.' }));
  c.appendChild(h('button', { class: 'btn', text: '▶ 다시 듣기', on: { click: function () { tone(W.cur); } } }));
  function step(kind) {
    if (kind === 'easy' && !W.gotOk) W.easy = W.cur; else if (kind !== 'no') { W.ok = W.cur; W.gotOk = true; }
    if (kind === 'no' || W.cur <= 36 || W.cur >= 88) {
      var e = W.easy == null ? W.start : W.easy, o = W.ok == null ? e : W.ok;
      if (W.phase === 'up') { W.res.ch = e; W.res.lh = Math.max(e, o); W.phase = 'down'; W.cur = W.start - 1; W.easy = null; W.ok = null; W.gotOk = false; tone(W.cur); render(); return; }
      W.res.cl = e; W.res.ll = Math.min(e, o);
      if (W.res.cl > W.res.ch) W.res.cl = W.res.ch; if (W.res.ll > W.res.cl) W.res.ll = W.res.cl;
      saveMe(W.res); V.wiz = null; render(); toast('내 음역을 저장했습니다.'); return;
    }
    W.cur += W.phase === 'up' ? 1 : -1; tone(W.cur); render();
  }
  c.appendChild(h('div', { class: 'row' },
    h('button', { class: 'btn pri', text: '편하게 남', on: { click: function () { step('easy'); } } }),
    h('button', { class: 'btn', text: '겨우 남', on: { click: function () { step('ok'); } } }),
    h('button', { class: 'btn', text: '안 남', on: { click: function () { step('no'); } } })));
  c.appendChild(h('button', { class: 'btn sm', text: '그만두기', on: { click: function () { V.wiz = null; render(); } } }));
  return c;
}

/* ---- 지인 ---- */
function viewFriends() {
  var box = h('div', { class: 'stack' }), P = prof(), fl = friendLists();
  box.appendChild(h('h2', { text: '지인 리스트 ' + (fl.length || '') }));
  if (!fl.length) box.appendChild(h('p', { class: 'mute', text: '아직 다른 사람이 없습니다. 지인에게 앱 주소를 보내 가입하게 하면 여기에 리스트가 나옵니다.' }));
  var mine = {}; S.songs.forEach(function (s) { mine[normKey(s.t, s.a)] = 1; });
  fl.forEach(function (f) {
    var both = f.songs.filter(function (s) { return mine[normKey(s.t, s.a)]; }).length, ov = rangeOverlap(P, f.p);
    var c = h('details', { class: 'card' });
    c.appendChild(h('summary', null, h('strong', { text: f.nick }), h('span', { class: 'small mute', text: '  ' + f.songs.length + '곡 · 겹치는 곡 ' + both + (ov == null ? '' : ' · 편한 음역 겹침 ' + ov + '%') })));
    var list = h('div', { class: 'stack', style: 'margin-top:10px' });
    f.songs.slice(0, 300).forEach(function (s) {
      var b = (P && s.lo != null && s.hi != null) ? bestKey(P, s.lo, s.hi, s.sus) : null, have = mine[normKey(s.t, s.a)];
      list.appendChild(h('div', { class: 'row', style: 'justify-content:space-between;border-top:1px solid var(--line);padding-top:6px' },
        h('div', { style: 'min-width:0;flex:1' }, h('strong', { text: s.t }), h('div', { class: 'small mute', text: (s.a || '') + ' · TJ ' + (s.tj || '-') + ' · KY ' + (s.ky || '-') })),
        h('div', { class: 'side' }, h('span', { class: 'small mute', text: f.nick + ': ' + RLAB[s.r || ''] }),
          b ? h('span', { class: 'pill ' + b.v, text: '나는 ' + keyLabel(b.k, b.o) }) : null,
          have ? null : h('button', { class: 'btn sm', text: '내 곡에 담기', on: { click: function () { addFromOther(s); } } }))));
    });
    if (!f.songs.length) list.appendChild(h('p', { class: 'small mute', text: '아직 곡이 없습니다.' }));
    c.appendChild(list); box.appendChild(c);
  });
  box.appendChild(h('p', { class: 'small mute', text: '내 리스트를 보이지 않게 하려면 내 정보에서 공개를 끄면 됩니다.' }));
  return box;
}

/* ---- 내 정보 ---- */
function viewMe() {
  var box = h('div', { class: 'stack' }), me = S.me || {};
  box.appendChild(h('h2', { text: '내 정보' }));
  var c = h('div', { class: 'card stack' });
  var nick = h('input', { type: 'text', id: 'nick', value: me.nick || '', maxlength: '20', on: { change: function () { saveMe({ nick: nick.value.trim() }); toast('닉네임을 저장했습니다.'); } } });
  c.appendChild(h('div', { class: 'field' }, h('label', { for: 'nick', text: '닉네임 (지인에게 보이는 이름)' }), nick));
  var pub = h('input', { type: 'checkbox', id: 'pub', checked: me.is_public !== false, on: { change: function () { saveMe({ is_public: pub.checked }); } } });
  c.appendChild(h('label', { class: 'switch' }, pub, '내 곡 리스트와 음역을 가입한 사람들에게 공개'));
  c.appendChild(h('p', { class: 'small mute', text: '로그인: ' + (S.user.email || '') }));
  c.appendChild(h('button', { class: 'btn', text: '로그아웃', on: { click: function () { sb.auth.signOut(); } } }));
  box.appendChild(c);

  if (!NATIVE) {
    var ins = h('div', { class: 'card stack' });
    ins.appendChild(h('h3', { text: '휴대폰에 앱처럼 설치하기' }));
    ins.appendChild(h('ol', { class: 'steps small' },
      h('li', { text: '아이폰: Safari에서 이 주소를 열고 공유 버튼 → "홈 화면에 추가".' }),
      h('li', { text: '안드로이드: Chrome에서 이 주소를 열고 ⋮ 메뉴 → "홈 화면에 추가" 또는 "앱 설치".' })));
    ins.appendChild(h('p', { class: 'small' }, '안드로이드는 설치 파일로도 받을 수 있습니다. ', h('a', { href: CFG.apk, target: '_blank', rel: 'noopener', text: 'APK 내려받기' })));
    box.appendChild(ins);
  }

  var imp = h('div', { class: 'card stack' });
  var ti = h('textarea', { id: 'code-in', placeholder: 'AC1. 로 시작하는 코드를 붙여 넣으세요', 'aria-label': '이전 버전 공유 코드' });
  var err = h('p', { class: 'small', style: 'color:var(--bad);margin:0', role: 'alert' });
  imp.appendChild(h('h3', { text: '이전 버전에서 곡 가져오기' })); imp.appendChild(ti); imp.appendChild(err);
  imp.appendChild(h('button', { class: 'btn', text: '내 곡으로 합치기', on: { click: function () {
    var o = decodeShare(ti.value);
    if (!o) { err.textContent = '코드를 읽지 못했습니다. AC1. 로 시작하는 전체 코드를 붙여 넣었는지 확인해 주세요.'; return; }
    var have = {}, n = 0; S.songs.forEach(function (s) { have[normKey(s.t, s.a)] = 1; });
    var rows = [];
    o.songs.slice(0, 500).forEach(function (s) {
      if (!s || !s.t || have[normKey(s.t, s.a)]) return; have[normKey(s.t, s.a)] = 1;
      var x = { id: uuid(), t: String(s.t), a: String(s.a || ''), tj: String(s.tj || ''), ky: String(s.ky || ''), r: ['easy', 'ok', 'hard'].indexOf(s.r) >= 0 ? s.r : '', lo: typeof s.lo === 'number' ? s.lo : null, hi: typeof s.hi === 'number' ? s.hi : null, sus: !!s.sus, k: typeof s.k === 'number' ? s.k : null, o: s.o === 12 || s.o === -12 ? s.o : 0 };
      S.songs.push(x); rows.push(toRow(x)); n++;
    });
    if (!n) { err.textContent = '새로 가져올 곡이 없습니다.'; return; }
    sortSongs(); saveCache();
    sb.from('songs').insert(rows).then(function (r) { toast(r.error ? '서버에 저장하지 못했습니다. 다시 시도해 주세요.' : n + '곡을 가져왔습니다.'); });
    location.hash = '#songs';
  } } }));
  box.appendChild(imp);
  return box;
}

/* ---- 그리기 ---- */
function render() {
  if (!S.user) return;
  var app = $('app'); app.textContent = '';
  var t = V.tab;
  app.appendChild(t === 'reco' ? viewReco() : t === 'range' ? viewRange() : t === 'friends' ? viewFriends() : t === 'me' ? viewMe() : viewSongs());
  Array.prototype.forEach.call(document.querySelectorAll('#tabs a'), function (a) {
    if (a.getAttribute('href') === '#' + t) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  $('who').textContent = (S.me && S.me.nick) ? S.me.nick + ' · 내 정보' : '내 정보';
}
function route() {
  var x = (location.hash || '').slice(1);
  V.tab = ['songs', 'reco', 'range', 'friends', 'me'].indexOf(x) >= 0 ? x : 'range';
  if (V.tab !== 'songs') { V.form = null; if (V.meter) { stopMeter(); V.meter = null; } }
  if (V.tab !== 'range') V.wiz = null;
  render();
}
window.addEventListener('hashchange', route);
document.addEventListener('visibilitychange', function () { if (document.hidden && V.meter && V.meter.state === 'run' && MIC) { V.meter.res = MIC.meter.result(); stopMeter(); V.meter.state = 'done'; render(); } });

sb.auth.getSession().then(function (r) { if (!r.data.session) { $('auth').hidden = false; } });
if ('serviceWorker' in navigator && !NATIVE && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(function () {});
})();
