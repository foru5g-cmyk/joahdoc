// ==UserScript==
// @name         조아닥
// @namespace    joadoc
// @version      0.1.1
// @description  크랙 롤플 버릇·오류를 찾아 주는 조아메모리 짝꿍 · 모델별 고질병 · 방 되살리기
// @match        https://crack.wrtn.ai/*
// @updateURL    https://raw.githubusercontent.com/foru5g-cmyk/joahdoc/refs/heads/main/joadoc.user.js
// @downloadURL  https://raw.githubusercontent.com/foru5g-cmyk/joahdoc/refs/heads/main/joadoc.user.js
// @grant        none
// ==/UserScript==

(() => {
'use strict';
if (window.__joadoc) return; window.__joadoc = 1;

const API = 'https://crack-api.wrtn.ai/crack-gen/v3/chats/';
const LS = {
  get(k, d) { try { const v = localStorage.getItem('joadoc:' + k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
  set(k, v) { try { localStorage.setItem('joadoc:' + k, JSON.stringify(v)); } catch (_) {} },
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };

function chatId() {
  const p = location.pathname;
  const m = p.match(/^\/stories\/[^/]+\/episodes\/([^/?#]+)/) || p.match(/^\/characters\/[^/]+\/chats\/([^/?#]+)/) || p.match(/^\/u\/[^/]+\/c\/([^/?#]+)/);
  return m ? m[1] : null;
}
function token() {
  const c = document.cookie.split(';').map(s => s.trim()).find(s => s.startsWith('access_token='));
  if (!c) throw new Error('크랙 로그인 정보를 못 찾았어요');
  return decodeURIComponent(c.slice(13));
}
async function api(path, opt = {}) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 15000);
  try {
    const r = await fetch(API + path, { ...opt, signal: ac.signal, headers: { Authorization: 'Bearer ' + token(), platform: 'web', Accept: 'application/json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) } });
    if (!r.ok) throw new Error('크랙 응답 ' + r.status);
    return r.status === 204 ? null : await r.json().catch(() => null);
  } finally { clearTimeout(t); }
}
const msgText = m => String(m?.content ?? m?.message ?? '');

/* ---------- 글 다듬기 · 판정 ---------- */
const HIDDEN = [
  /\n*(?:\[\/\/\]: # "|<!--|\[ \]\(# ")MEMO_NOTE v3[^\n]*\n[\s\S]*?\n[ \t]*MEMO_NOTE_END(?:"\)|"|-->)/g,
  /\n*(?:\[\/\/\]: # "|<!--|\[ \]\(# ")MEMO_NOTE_MORE[^\n]*\n[\s\S]*?\n[ \t]*MEMO_NOTE_MORE_END(?:"\)|"|-->)/g,
  /\n*\[\/\/\]: # \(MEMO_NOTE v2[^\n]*\)\n(?:\[\/\/\]: # \([^\n]*\)\n?)*?\[\/\/\]: # \(MEMO_NOTE_END\)/g,
  /\n*<!--[\s\S]*?-->/g, /\[[^\]\n]*\]\(#\s*"[^"\n]*"\)/g, /^\[\/\/\]: # .*$/gm,
];
const clean = t => HIDDEN.reduce((s, re) => s.replace(re, ''), String(t)).replace(/\n{3,}/g, '\n\n').trim();
const body = t => t.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
const sents = t => t.split('\n').flatMap(l => l.split(/(?<=[.!?…~。]["”」』)]?)\s+/)).map(s => s.trim()).filter(s => s.length > 1);
const quotes = t => [...t.matchAll(/["“「『]([^"”」』\n]{1,300})["”」』]/g)].map(m => m[1]);

const CATS = {
  사건: { name: '뜬금 사건', ill: '사건병', color: '#E5675A' },
  질문: { name: '양자택일·질문 끝맺음', ill: '질문병', color: '#E8964A' },
  어미: { name: '어미 붕괴', ill: '말투병', color: '#5B8DEF' },
  반복: { name: '앞 답 되풀이', ill: '반복병', color: '#9B87E8' },
  음침: { name: '음침한 암시', ill: '음침병', color: '#6E6A7C' },
  외국어: { name: '외국어 튐', ill: '외국어병', color: '#2BA39B' },
  시점: { name: '시점 튐', ill: '시점병', color: '#C27BD6' },
  기타: { name: '기타', ill: '기타', color: '#A9A4B5' },
};
const MARK_TAGS = ['사건', '질문', '어미', '반복', '음침', '기타'];
const RE_EVENT = /(갑자기|그때|그 순간|별안간|느닷없이|난데없이|돌연)[^.!?\n]{0,40}(문[을이 ]|노크|초인종|사이렌|비명|총성|총소리|폭발|굉음|습격|쳐들어|들이닥|침입|전쟁|소집|출정|피투성이|쓰러졌|사고|전화가 울|연락이 왔|누군가)/;
const RE_GLOOM = /(불길한|섬뜩|소름이 끼치|서늘한 예감|누군가[^.!?\n]{0,8}(지켜보|노려보|훔쳐보)|그림자가 드리|피 냄새|비릿한 냄새)/;
const RE_FOREIGN = /[一-鿿぀-ヿЀ-ӿ฀-๿؀-ۿ]/;
const RE_HAO = /(?:하오|이오|했소|였소|있소|없소|겠소|하시오|주시오|마시오|구려|하게나|하시게|느니라|하노라|이로다)[.!?…~]*$/;
const RE_PICK = /아니면|뭐가 좋아|어느 (?:쪽|게)|할래\?.*할래|볼래\?.*볼래/;
const RE_FP = /(?:^|[\s,])(?:나는|내가|나를|나의|나에게)(?=\s)/g;
const endsQ = s => /\?["”」』)*_\s]*$/.test(s);
const haoIn = t => quotes(t).some(q => q.split(/(?<=[.!?…~])\s+/).some(p => RE_HAO.test(p.trim())));
const narr = t => t.replace(/["“「『][^"”」』\n]*["”」』]/g, ' ');

function sentCats(s, last) {
  const c = [];
  if (RE_EVENT.test(s)) c.push('사건');
  if (RE_GLOOM.test(s)) c.push('음침');
  if (RE_FOREIGN.test(s)) c.push('외국어');
  if (haoIn(s)) c.push('어미');
  if (last && endsQ(s)) c.push('질문');
  return c;
}
function baseOf(rs) {
  if (rs.length < 8) return null;
  const rate = f => rs.filter(f).length / rs.length;
  return {
    사건: rate(r => r.ss.some(s => RE_EVENT.test(s))), 음침: rate(r => r.ss.some(s => RE_GLOOM.test(s))),
    어미: rate(r => haoIn(r.b)), 외국어: rate(r => RE_FOREIGN.test(r.b)), 질문: rate(r => endsQ(r.ss[r.ss.length - 1] || '')),
    시점: rs.reduce((a, r) => a + (narr(r.b).match(RE_FP) || []).length, 0) / rs.length,
  };
}
function judge(r, prev, prev2, base) {
  const out = [], last = r.ss[r.ss.length - 1] || '';
  if (r.ss.some(s => RE_EVENT.test(s)) && (!base || base.사건 < 0.35)) out.push('사건');
  if (endsQ(last) && (RE_PICK.test(last) || (prev && prev2 && endsQ(prev.ss[prev.ss.length - 1] || '') && endsQ(prev2.ss[prev2.ss.length - 1] || '') && (!base || base.질문 < 0.5)))) out.push('질문');
  if (base && base.어미 < 0.1 && haoIn(r.b)) out.push('어미');
  if (prev) { const a = new Set(prev.ss.filter(s => s.length > 8)), b = r.ss.filter(s => s.length > 8); if (b.length >= 3 && b.filter(s => a.has(s)).length / b.length >= 0.45) out.push('반복'); }
  if (r.ss.some(s => RE_GLOOM.test(s)) && (!base || base.음침 < 0.35)) out.push('음침');
  if (base && base.외국어 < 0.1 && RE_FOREIGN.test(r.b)) out.push('외국어');
  if (base && base.시점 < 0.5 && (narr(r.b).match(RE_FP) || []).length >= 3) out.push('시점');
  return out;
}
const modelName = id => {
  const m = String(id || '').match(/^([a-z]+?)(?:chat)?(?:_(\d+)_(\d+))?$/i);
  const n = { hyper: '하이퍼챗', pro: '프로챗', ultra: '울트라챗', super: '슈퍼챗', power: '파워챗', normal: '일반챗' }[m?.[1]?.toLowerCase()];
  return n ? n + (m[2] ? ' ' + m[2] + '.' + m[3] : '') : String(id || '모름');
};

/* ---------- 방 상태 ---------- */
let S = null;
const room = c => LS.get('c:' + c, { hs: {}, marks: {}, exp: {}, seen: 0, ids: [], undo: null });
const saveRoom = (c, R) => LS.set('c:' + c, R);
const capObj = (o, n) => { const k = Object.keys(o); for (let i = 0; i < k.length - n; i++) delete o[k[i]]; return o; };

async function analyze(force) {
  const c = chatId(); if (!c) return null;
  if (!force && S && S.c === c && Date.now() - S.at < 8000) return S;
  const j = await api(c + '/messages?limit=60');
  const list = (j?.data?.messages || j?.data || []).slice();
  const seenTurn = new Set(), replies = [], rerolled = [];
  for (const m of list) {
    if (m.role !== 'assistant') continue;
    const k = m.parentTurnId || m._id;
    if (seenTurn.has(k)) { rerolled.push(m); continue; }
    seenTurn.add(k); replies.push(m);
  }
  replies.reverse();
  const rs = replies.map(m => { const t = clean(msgText(m)), b = body(t); return { id: m._id, m: m.crackerModel || '', raw: msgText(m), t, b, ss: sents(b) }; });
  const base = baseOf(rs.slice(-35, -5));
  rs.forEach((r, i) => { r.cats = judge(r, rs[i - 1], rs[i - 2], base); });

  const R = room(c), auto = LS.get('auto', {}), user = LS.get('user', {});
  let fresh = 0;
  for (const r of rs) {
    if (!auto[r.id]) { auto[r.id] = { m: r.m, c: r.cats }; fresh++; }
    const now = r.ss.map((s, i) => [hash(s), sentCats(s, i === r.ss.length - 1)]), old = R.hs[r.id];
    if (old) {
      const keep = new Set(now.map(x => x[0])), gone = old.filter(x => !keep.has(x[0]));
      if (gone.length && gone.length < old.length) { const cs = [...new Set(gone.flatMap(x => x[1].length ? x[1] : ['기타']))]; user[r.id] = { m: r.m, c: [...new Set([...(user[r.id]?.c || []), ...cs])], by: 'edit' }; }
    }
    R.hs[r.id] = now;
  }
  for (const m of rerolled) {
    if (user[m._id]) continue;
    const b = body(clean(msgText(m))), ss = sents(b), cs = [...new Set(ss.flatMap((s, i) => sentCats(s, i === ss.length - 1)))];
    user[m._id] = { m: m.crackerModel || '', c: cs.length ? cs : ['기타'], by: 'reroll' };
  }
  R.seen += fresh;
  rs.slice(-3).forEach(r => r.cats.forEach(k => { if (k !== '질문' || !joaHasQ) R.exp[k] = Math.max(R.exp[k] || 0, R.seen + 10); }));
  for (const r of rs.slice(-5)) for (const k of R.marks[r.id]?.t || []) R.exp[k] = Math.max(R.exp[k] || 0, R.seen + 10);
  const live = new Set(rs.map(r => r.id)); for (const id of Object.keys(R.hs)) if (!live.has(id)) delete R.hs[id];
  for (const id of Object.keys(R.marks)) if (!live.has(id)) delete R.marks[id];
  saveRoom(c, R); LS.set('auto', capObj(auto, 4000)); LS.set('user', capObj(user, 3000));
  S = { c, rs, base, R, at: Date.now(), list };
  paintBtn();
  return S;
}

/* ---------- 모델 통계 · 처방 ---------- */
function modelStats() {
  const auto = LS.get('auto', {}), user = LS.get('user', {}), st = {};
  const get = m => st[m] || (st[m] = { n: 0, bad: 0, a: {}, u: 0, uc: {} });
  for (const v of Object.values(auto)) { if (!v.m) continue; const s = get(v.m); s.n++; if (v.c.length) s.bad++; v.c.forEach(k => { s.a[k] = (s.a[k] || 0) + 1; }); }
  for (const v of Object.values(user)) { if (!v.m) continue; const s = get(v.m); s.u++; v.c.forEach(k => { s.uc[k] = (s.uc[k] || 0) + 1; }); }
  return Object.entries(st).map(([m, s]) => ({ m, ...s, ills: Object.keys(CATS).map(k => [k, ((s.a[k] || 0) + 2 * (s.uc[k] || 0)) / Math.max(1, s.n)]).filter(x => x[1] >= 0.12 && x[0] !== '기타').sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.n - a.n);
}
let joaHasQ = false;
function anchor() {
  if (!S) return '';
  for (const r of S.rs.slice(0, -5).reverse()) for (const q of quotes(r.b)) { const x = q.trim(); if (x.length >= 6 && x.length <= 40 && !RE_HAO.test(x) && !RE_FOREIGN.test(x)) return x.replace(/"/g, '”'); }
  return '';
}
const RX_LINE = {
  사건: () => '전개 = 사건은 지금 장면에서 자연스럽게 생길 때만 · 장면 톤 유지',
  음침: () => '분위기 = 지금 장면 톤 유지 · 불길한 암시 되풀이 없이',
  질문: () => '주도 = 캐릭터가 성격대로 먼저 움직임 · 결정은 상대에게 미루지 않음',
  어미: () => { const a = anchor(); return '말투 = 이 방에서 해 온 결' + (a ? ' → “' + a + '”' : '') + ' · 어미·호칭 이 결대로'; },
  반복: () => '진행 = 앞 답을 되풀이하지 않고 장면을 한 걸음 진행',
  외국어: () => '언어 = 지금까지 쓴 언어 그대로',
  시점: () => '시점 = 지금까지 써 온 시점 그대로',
};
function rxLines() {
  if (!S) return [];
  const cur = S.rs[S.rs.length - 1]?.m, ms = modelStats().find(x => x.m === cur), out = new Map();
  if (ms && ms.n >= 10) for (const [k, v] of ms.ills) if (RX_LINE[k] && v >= 0.2 && (ms.uc[k] || 0) >= 2) out.set(k, ['상시', `${modelName(cur)} 답 ${ms.n}개 중 ${ms.a[k] || 0}개 · 내가 싫다고 한 것 ${ms.uc[k]}번`]);
  for (const [k, e] of Object.entries(S.R.exp)) if (e > S.R.seen && RX_LINE[k] && !out.has(k)) {
    const hit = S.rs.slice(-3).filter(r => r.cats.includes(k)).length, mk = S.rs.slice(-5).filter(r => S.R.marks[r.id]?.t?.includes(k)).length;
    out.set(k, ['잠깐', (mk ? `최근 5턴에 내가 찍음 ${mk}번` : hit ? `최근 3턴 중 ${hit}턴에 나옴` : '얼마 전에 나옴') + ` · ${e - S.R.seen}턴 더 지켜보고 빠짐`]);
  }
  return [...out].map(([k, [kind, why]]) => ({ k, kind, why, text: RX_LINE[k]() }));
}
const RX_HEAD = '※ 흐름 점검: 캐릭터 프롬·설정이 최우선 · 아래는 이 방에서 어긋난 것만 · 점검 내용은 출력 안 함';
const rxText = skipQ => { const l = rxLines().filter(x => !(skipQ && x.k === '질문')); return l.length ? [RX_HEAD, ...l.map(x => x.text)].join(' / ').replace(/"/g, '”') : ''; };
let rxOn = LS.get('rx', false);

/* ---------- 보내기에 숨겨 넣기 ---------- */
const HOOKED = new WeakSet();
let refreshT = 0;
const soon = ms => { clearTimeout(refreshT); refreshT = setTimeout(() => analyze(true).then(() => { if (open) render(); tidyOld(); }).catch(() => {}), ms); };
{
  const P = WebSocket.prototype, orig = P.send;
  P.send = function (d) {
    try {
      if (!HOOKED.has(this)) { HOOKED.add(this); this.addEventListener('message', e => { if (typeof e.data === 'string' && e.data.includes('"characterMessageGenerated"')) soon(1500); }); }
      if (rxOn && typeof d === 'string' && d.startsWith('42')) {
        const i = d.indexOf('['), a = JSON.parse(d.slice(i)), p = a[1];
        if (a[0] === 'send' && p && typeof p.message === 'string' && String(p.chatId) === chatId()) {
          const sty = (p.message.match(/MEMO_STY [^"\n]*/) || [''])[0];
          joaHasQ = /질문|양자택일/.test(sty);
          const line = rxText(joaHasQ);
          if (line && p.message.length + line.length < 1900) d = d.slice(0, i) + JSON.stringify([a[0], { ...p, message: p.message + '\n[ ](# "MEMO_DOC ' + line + '")' }, ...a.slice(2)]);
        }
      }
    } catch (_) {}
    return orig.call(this, d);
  };
}
let tidyOff = false;
async function tidyOld() {
  if (tidyOff || !S) return;
  const us = S.list.filter(m => m.role === 'user');
  const old = us.slice(1).find(m => msgText(m).includes('MEMO_DOC '));
  if (!old) return;
  const next = msgText(old).replace(/\n?\[ \]\(# "MEMO_DOC [^"\n]*"\)/g, '');
  try { await api(S.c + '/messages/' + old._id, { method: 'PATCH', body: JSON.stringify({ message: next }) }); } catch (_) { tidyOff = true; }
}

/* ---------- 방 되살리기 ---------- */
function reviveTargets() {
  if (!S) return [];
  return S.rs.slice(-5).map(r => ({ r, s: (S.R.marks[r.id]?.s || []).filter(s => r.raw.includes(s)) })).filter(x => x.s.length);
}
async function revive() {
  const ts = reviveTargets(); if (!ts.length) return toast('지울 문장이 없어요 · 먼저 👎로 찍어 주세요');
  const undo = {}; let ok = 0;
  for (const { r, s } of ts) {
    let next = r.raw; for (const x of s) next = next.replace(x, '');
    next = next.replace(/[ \t]{2,}/g, ' ').replace(/\n[ \t]+\n/g, '\n\n').replace(/\n{3,}/g, '\n\n').trim();
    try {
      await api(S.c + '/messages/' + r.id, { method: 'PATCH', body: JSON.stringify({ message: next }) });
      const back = await api(S.c + '/messages/' + r.id), got = msgText(back?.data || back);
      if (got && got.replace(/\r/g, '') === next) { undo[r.id] = r.raw; delete S.R.marks[r.id]; ok++; }
    } catch (_) {}
  }
  if (ok) { S.R.undo = undo; saveRoom(S.c, S.R); }
  toast(ok ? `답 ${ok}개에서 찍은 문장을 지웠어요 · 새로고침하면 화면에도 보여요` : '못 지웠어요 · 잠시 뒤 다시 해 주세요');
  await analyze(true).catch(() => {}); render();
}
async function undoRevive() {
  const u = S?.R.undo; if (!u) return;
  let ok = 0;
  for (const [id, raw] of Object.entries(u)) { try { await api(S.c + '/messages/' + id, { method: 'PATCH', body: JSON.stringify({ message: raw }) }); ok++; } catch (_) {} }
  S.R.undo = null; saveRoom(S.c, S.R);
  toast(ok ? '되돌렸어요 · 새로고침하면 화면에도 보여요' : '되돌리기에 실패했어요');
  await analyze(true).catch(() => {}); render();
}

/* ---------- 화면 ---------- */
const css = document.createElement('style');
css.textContent = `
#jd-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;flex:none;position:relative;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#jd-btn svg{width:17px;height:17px}#jd-btn.on{background:#221E2E!important;border-color:#221E2E!important;color:#fff!important}
#jd-btn[data-dot]::after{content:"";position:absolute;right:-1px;top:-1px;width:8px;height:8px;border-radius:50%;background:var(--jd-dot);border:1.5px solid #fff}
#jd-pop{position:fixed;z-index:2147483645;background:#fff;color:#221E2E;border:1px solid #E6E1F0;border-radius:20px;box-shadow:0 12px 40px rgba(34,30,46,.14);font:400 14.5px/1.6 "Pretendard Variable",Pretendard,-apple-system,system-ui,sans-serif;letter-spacing:-.2px;display:flex;flex-direction:column;overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
#jd-pop *{box-sizing:border-box}#jd-pop button{all:unset;box-sizing:border-box;cursor:pointer;-webkit-tap-highlight-color:transparent}
#jd-pop .hd{display:flex;align-items:baseline;gap:8px;padding:16px 18px 0}#jd-pop .hd b{font-size:16px;font-weight:800}#jd-pop .hd .x{margin-left:auto;align-self:center;color:#A9A4B5;padding:4px 6px;font-size:20px;line-height:1}
#jd-pop .tabs{display:flex;gap:22px;padding:0 18px;border-bottom:1px solid #EFECF5;margin-top:10px}
#jd-pop .tabs button{padding:9px 0 10px;color:#8C869C;font-weight:700;font-size:14.5px;border-bottom:2px solid transparent}#jd-pop .tabs button.on{color:#221E2E;border-color:#221E2E}
#jd-pop .bd{flex:1;min-height:0;overflow-y:auto;padding:16px 18px 20px;overscroll-behavior:contain;scrollbar-gutter:stable}
#jd-pop .big{font-size:21px;font-weight:800;line-height:1.3}#jd-pop .sm{font-size:13px;color:#6F6981;line-height:1.55}
#jd-pop .h{font-size:13px;font-weight:800;color:#4A4558;margin:22px 0 6px}
#jd-pop .row{display:flex;align-items:flex-start;gap:10px;padding:12px 0;border-top:1px solid #F1EEF6}#jd-pop .row:first-of-type{border-top:0}
#jd-pop .row .l{flex:1;min-width:0;font-weight:600}#jd-pop .row .r{color:#6F6981;font-size:12.5px;white-space:nowrap;padding-top:2px}
#jd-pop .snip{display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;color:#6F6981;font-size:13px;font-weight:400;line-height:1.55;margin-top:2px}
#jd-pop .dot{width:9px;height:9px;border-radius:50%;flex:none;margin-top:8px}
#jd-pop .strip{display:grid;grid-template-columns:repeat(15,1fr);gap:3px;margin-top:6px}#jd-pop .cell{height:20px;border-radius:5px;background:#F1EEF6}#jd-pop .cell.src{outline:2px solid #221E2E;outline-offset:1px}#jd-pop .cell.mk{box-shadow:inset 0 -3px 0 #221E2E}
#jd-pop .axis{display:flex;justify-content:space-between;font-size:12px;color:#8C869C;margin-top:6px}
#jd-pop .note{background:#F6F4FB;border-radius:14px;padding:12px 14px;font-size:13.5px;line-height:1.6;margin-top:12px}
#jd-pop .btns{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}
#jd-pop .b{padding:9px 15px;border-radius:999px;border:1px solid #E6E1F0;font-size:13.5px;font-weight:700;color:#221E2E;background:#fff}#jd-pop .b.go{background:#221E2E;border-color:#221E2E;color:#fff}#jd-pop .b[disabled]{opacity:.4;pointer-events:none}
#jd-pop .sent{display:block;width:100%;padding:10px 12px;border-radius:12px;margin-top:6px;background:#F6F4FB;font-size:14px;line-height:1.6}#jd-pop .sent.on{background:#FDECEA;box-shadow:inset 3px 0 0 #E5675A}
#jd-pop .chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}#jd-pop .chip{padding:6px 13px;border-radius:999px;border:1px solid #E6E1F0;font-size:13px;font-weight:600;color:#565068}#jd-pop .chip.on{background:#221E2E;border-color:#221E2E;color:#fff}
#jd-pop .mc{border:1px solid #EFECF5;border-radius:16px;padding:14px 16px;margin-top:12px}#jd-pop .mc.cur{border-color:#221E2E}
#jd-pop .mt{display:flex;align-items:center;gap:6px;font-size:15px}#jd-pop .mt .r{margin-left:auto;color:#6F6981;font-size:12.5px;white-space:nowrap}
#jd-pop .mrow{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center;margin-top:12px}#jd-pop .mrow b{font-size:17px;min-width:44px;text-align:right}
#jd-pop .bar{height:8px;border-radius:4px;background:#F1EEF6;overflow:hidden}#jd-pop .bar i{display:block;height:100%;background:#E5675A;border-radius:4px}
#jd-pop .ics{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px}#jd-pop .ic{font-size:13px;font-weight:700;border-radius:999px;padding:4px 11px;color:var(--c);background:color-mix(in srgb,var(--c) 13%,#fff)}
#jd-pop .rx{background:#F6F4FB;border-radius:14px;padding:12px 14px;border-left:3px solid #9B87E8}#jd-pop .rx .rh{font-size:12.5px;color:#6F6981;margin-bottom:6px}#jd-pop .rx .rl{font-size:14px;line-height:1.6;padding:3px 0}
#jd-pop .tg{font-size:12px;font-weight:700;border-radius:7px;padding:2px 8px;background:#F1EEF6;color:#6F6981;white-space:nowrap}#jd-pop .tg.k{background:#E6F4EC;color:#2E7D57}#jd-pop .tg.w{background:#FDF1E3;color:#C46A1A}
#jd-pop .sw{position:relative;width:44px;height:26px;border-radius:13px;background:#D9D4E3;flex:none;transition:background .15s;margin-top:2px}#jd-pop .sw::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s}#jd-pop .sw.on{background:#221E2E}#jd-pop .sw.on::after{left:21px}
#jd-toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483647;background:#221E2E;color:#fff;border-radius:14px;padding:10px 16px;font:600 13px/1.4 "Pretendard Variable",Pretendard,-apple-system,system-ui,sans-serif;max-width:calc(100vw - 32px);box-shadow:0 8px 24px rgba(34,30,46,.25)}
`;
(document.head || document.documentElement).appendChild(css);

const btn = document.createElement('button');
btn.type = 'button'; btn.id = 'jd-btn'; btn.setAttribute('aria-label', '조아닥'); btn.title = '조아닥 · 롤플 버릇 진찰';
btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3v5a4 4 0 0 0 8 0V3"/><path d="M10 12v2.5a4.5 4.5 0 0 0 9 0V12"/><circle cx="19" cy="10" r="2"/></svg>';
const pop = document.createElement('div'); pop.id = 'jd-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '조아닥');
let open = false, tab = 'now', mark = null, confirmRevive = false;

function toast(t) {
  document.getElementById('jd-toast')?.remove();
  const d = document.createElement('div'); d.id = 'jd-toast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}
function paintBtn() {
  if (!S) return;
  const bad = S.rs.slice(-5).filter(r => r.cats.length).length;
  if (bad >= 2) { btn.dataset.dot = '1'; btn.style.setProperty('--jd-dot', CATS[S.rs.slice(-5).flatMap(r => r.cats)[0]]?.color || '#E5675A'); } else delete btn.dataset.dot;
}
function place() {
  if (!chatId()) { btn.remove(); if (open) closePop(); return; }
  const group = document.querySelector('button[aria-label="상황 추가"]')?.parentElement; if (!group) return;
  const cam = document.getElementById('jm-cap-btn'), prev = cam && cam.parentElement === group ? cam : null;
  if (btn.parentElement === group && (prev ? btn.previousElementSibling === prev : btn === group.lastElementChild)) return;
  const ref = group.querySelector('button[aria-label="상황 추가"]'), cs = getComputedStyle(ref), r = ref.getBoundingClientRect();
  btn.style.cssText = `width:${r.width}px;height:${r.height}px;border:${cs.borderTopWidth} solid ${cs.borderTopColor};color:${cs.color};background:${cs.backgroundColor}`;
  if (prev) prev.after(btn); else group.appendChild(btn);
}
let lastPath = location.pathname, placeT = 0;
new MutationObserver(ms => {
  if (ms.every(m => pop.contains(m.target) || m.target === btn)) return;
  if (placeT) return;
  placeT = setTimeout(() => {
    placeT = 0;
    if (location.pathname !== lastPath) { lastPath = location.pathname; S = null; mark = null; if (open) closePop(); delete btn.dataset.dot; }
    place();
  }, 400);
}).observe(document.documentElement, { childList: true, subtree: true });

function posPop() {
  const r = btn.getBoundingClientRect(), W = innerWidth, bottom = Math.max(12, innerHeight - r.top + 10);
  const h = Math.max(260, Math.min(520, r.top - 70)) + 'px';
  if (W < 640) Object.assign(pop.style, { left: '10px', right: '10px', width: 'auto', bottom: bottom + 'px', height: h });
  else Object.assign(pop.style, { left: Math.min(Math.max(12, r.left - 20), W - 412) + 'px', right: 'auto', width: '400px', bottom: bottom + 'px', height: h });
}
async function openPop() {
  open = true; btn.classList.add('on'); document.body.appendChild(pop); posPop();
  pop.innerHTML = head() + '<div class="bd"><p class="sm">이 방 답을 읽는 중…</p></div>';
  try { await analyze(); } catch (e) { pop.querySelector('.bd').innerHTML = '<p class="sm">' + esc(e.message || '못 읽었어요') + '</p>'; return; }
  render();
}
function closePop() { open = false; mark = null; confirmRevive = false; btn.classList.remove('on'); pop.remove(); }
const head = () => `<div class="hd"><b>조아닥</b><span class="sm">롤플 버릇 진찰</span><button class="x" data-a="close" aria-label="닫기">×</button></div>
<div class="tabs">${[['now', '지금'], ['model', '모델'], ['rx', '처방']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${l}</button>`).join('')}</div>`;
const ago = i => { const n = S.rs.length - 1 - i; return n ? n + '턴 전' : '방금 답'; };

function nowHtml() {
  const rs = S.rs; if (!rs.length) return '<p class="sm">아직 AI 답이 없어요.</p>';
  if (mark) return markHtml();
  const last5 = rs.slice(-5), bad5 = last5.filter(r => r.cats.length).length;
  const recent = rs.map((r, i) => ({ r, i })).slice(-10).filter(x => x.r.cats.length).reverse();
  let src = -1; for (let i = rs.length - 1; i >= Math.max(0, rs.length - 6); i--) { if (rs[i].cats.length) src = i; else if (src >= 0) break; }
  const strip = rs.slice(-15), off = rs.length - strip.length;
  const tg = reviveTargets(), tgN = tg.reduce((a, x) => a + x.s.length, 0);
  return `<div class="big">${bad5 >= 3 ? '방이 굳는 중' : bad5 ? '살짝 튀는 중' : '괜찮아요'}</div>
<div class="sm">최근 5턴 중 ${bad5}턴에 버릇·오류${S.base ? '' : ' · 이 방 기준은 답이 더 쌓이면 잡혀요'}</div>
<div class="h">최근 10턴에서 찾은 것</div>
${recent.length ? recent.slice(0, 6).map(({ r, i }) => `<div class="row"><span class="dot" style="background:${CATS[r.cats[0]].color}"></span><span class="l">${r.cats.map(k => CATS[k].name).join(' · ')}<span class="snip">${esc((r.ss.find(s => sentCats(s, s === r.ss[r.ss.length - 1]).some(k => r.cats.includes(k))) || r.ss[r.ss.length - 1] || '').slice(0, 60))}</span></span><span class="r">${ago(i)}</span></div>`).join('') : '<p class="sm">없어요 👍</p>'}
<div class="h">번짐 · 최근 ${strip.length}턴</div>
<div class="strip">${strip.map((r, j) => `<div class="cell${off + j === src ? ' src' : ''}${S.R.marks[r.id] ? ' mk' : ''}" style="${r.cats.length ? 'background:' + CATS[r.cats[0]].color + 'B3' : ''}" title="${esc(r.cats.map(k => CATS[k].name).join(', '))}"></div>`).join('')}</div>
<div class="axis"><span>${strip.length}턴 전</span><span>지금</span></div>
${src >= 0 && bad5 >= 2 ? `<div class="note"><b>${ago(src)} 답이 시작점이에요.</b> 그 답만 다시 만들거나, 싫은 문장을 찍어서 지우면 뒤 답들도 같이 풀려요.</div>` : ''}
<div class="btns"><button class="b" data-a="mark">👎 싫은 문장 찍기</button>${tgN ? `<button class="b${confirmRevive ? ' go' : ''}" data-a="revive">🧹 ${confirmRevive ? `정말 ${tgN}문장 지우기` : `방 되살리기 · ${tgN}문장`}</button>` : ''}${S.R.undo ? '<button class="b" data-a="undo">되돌리기</button>' : ''}</div>
${confirmRevive ? `<div class="note">${tg.map(x => x.s.map(s => '· ' + esc(s.slice(0, 70))).join('<br>')).join('<br>')}<br><span class="sm">최근 5턴 답에서 이 문장만 지워요 · 원래 글은 되돌리기로 살릴 수 있어요</span></div>` : ''}`;
}
function markHtml() {
  const r = S.rs[S.rs.length - 1 - mark.back], sel = mark.sel;
  return `<div class="row" style="padding-top:0"><span class="l"><b>${ago(S.rs.length - 1 - mark.back)}</b> <span class="sm">· ${esc(modelName(r.m))}</span></span>
<button class="b" data-a="mback" ${mark.back >= Math.min(4, S.rs.length - 1) ? 'disabled' : ''}>‹ 이전</button><button class="b" data-a="mfwd" ${mark.back ? '' : 'disabled'}>다음 ›</button></div>
<p class="sm" style="margin:4px 0 2px">싫은 문장을 톡 눌러 주세요</p>
${r.ss.map((s, i) => `<button class="sent${sel.has(i) ? ' on' : ''}" data-a="sent" data-v="${i}">${esc(s)}</button>`).join('')}
<div class="h">어떤 게 싫었어요? <span style="font-weight:400">(안 골라도 돼요)</span></div>
<div class="chips">${MARK_TAGS.map(k => `<button class="chip${mark.tags.has(k) ? ' on' : ''}" data-a="tag" data-v="${k}">${k === '어미' ? '말투' : k}</button>`).join('')}</div>
<div class="btns"><button class="b go" data-a="msave" ${sel.size ? '' : 'disabled'}>저장</button><button class="b" data-a="mcancel">취소</button></div>`;
}
function modelHtml() {
  const st = modelStats(); if (!st.length) return '<p class="sm">아직 기록이 없어요. 방을 몇 개 열어 보면 쌓여요.</p>';
  const cur = S.rs[S.rs.length - 1]?.m, list = [...st.filter(s => s.m === cur), ...st.filter(s => s.m !== cur)].slice(0, 6);
  return `<div class="sm">내 방들 전체 · 답마다 붙은 크랙 모델 이름 그대로</div>
${list.map(s => { const p = Math.round(100 * s.bad / Math.max(1, s.n)); return `<div class="mc${s.m === cur ? ' cur' : ''}">
<div class="mt"><b>${esc(modelName(s.m))}</b>${s.m === cur ? '<span class="tg k">지금</span>' : ''}<span class="r">답 ${s.n}${s.u ? ` · 내가 찍음 ${s.u}` : ''}</span></div>
<div class="mrow"><span class="bar"><i style="width:${Math.min(100, p)}%"></i></span><b>${p}%</b></div>
<div class="sm" style="margin-top:2px">버릇·오류가 나온 답</div>
<div class="ics">${s.n < 10 ? `<span class="sm">기록 쌓는 중 · ${s.n}/10</span>` : s.ills.length ? s.ills.slice(0, 3).map(([k, v]) => `<span class="ic" style="--c:${CATS[k].color}">${CATS[k].ill} ${Math.round(v * 100)}%</span>`).join('') : '<span class="sm">눈에 띄는 고질병 없음 👍</span>'}</div></div>`; }).join('')}
<div class="note">찍은 문장·고친 답·리롤은 두 배로 쳐요 · 내가 싫어한 걸 기준으로 고질병이 잡혀요</div>`;
}
function rxHtml() {
  const ls = rxLines(), txt = rxText(joaHasQ);
  return `<div class="row" style="padding-top:0"><span class="l"><b>다음 답에 숨겨 넣기</b><span class="snip">내 메시지 맨 아래에 안 보이게 붙어요 · 보낸 뒤엔 앞 메시지에서 떼요</span></span><button class="sw${rxOn ? ' on' : ''}" data-a="rx" role="switch" aria-checked="${rxOn}" aria-label="숨겨 넣기"></button></div>
<div class="h">지금 들어가는 줄 ${ls.length ? ls.length + '개' : ''}</div>
${ls.length ? ls.map(x => `<div class="row"><span class="dot" style="background:${CATS[x.k].color}"></span><span class="l">${CATS[x.k].name}<span class="snip" style="white-space:normal">${esc(x.why)}</span></span><span class="tg ${x.kind === '상시' ? 'w' : 'k'}">${x.kind}</span></div>`).join('') : '<p class="sm">넣을 게 없어요 · 문제가 생기면 그 줄만 들어가요</p>'}
${txt ? `<div class="h">실제로 들어가는 글</div><div class="rx"><div class="rh">${esc(RX_HEAD)}</div>${txt.split(' / ').slice(1).map(l => `<div class="rl">${esc(l)}</div>`).join('')}</div>` : ''}
${joaHasQ ? '<div class="note">질문 끝맺음은 조아 문체 보정이 이미 넣고 있어서 빼요</div>' : ''}`;
}
function render() {
  if (!open || !S) return;
  const y = pop.querySelector('.bd')?.scrollTop || 0;
  pop.innerHTML = head() + '<div class="bd">' + (tab === 'now' ? nowHtml() : tab === 'model' ? modelHtml() : rxHtml()) + '</div>';
  pop.querySelector('.bd').scrollTop = y; posPop();
}

btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); open ? closePop() : openPop(); });
document.addEventListener('pointerdown', e => { if (open && !pop.contains(e.target) && !btn.contains(e.target)) closePop(); }, true);
document.addEventListener('keydown', e => { if (open && e.key === 'Escape') closePop(); });
addEventListener('resize', () => { if (open) posPop(); });
pop.addEventListener('click', async e => {
  const t = e.target.closest('[data-a]'); if (!t) return;
  const a = t.dataset.a, v = t.dataset.v;
  if (a !== 'revive') confirmRevive = false;
  if (a === 'close') return closePop();
  if (a === 'tab') { tab = v; mark = null; pop.querySelector('.bd').scrollTop = 0; }
  else if (a === 'mark') { const r = S.rs[S.rs.length - 1], old = S.R.marks[r.id]; mark = { back: 0, sel: new Set(old ? r.ss.map((s, i) => old.s.includes(s) ? i : -1).filter(i => i >= 0) : []), tags: new Set(old?.t || []) }; }
  else if (a === 'mback' || a === 'mfwd') { mark.back += a === 'mback' ? 1 : -1; const r = S.rs[S.rs.length - 1 - mark.back], old = S.R.marks[r.id]; mark.sel = new Set(old ? r.ss.map((s, i) => old.s.includes(s) ? i : -1).filter(i => i >= 0) : []); mark.tags = new Set(old?.t || []); }
  else if (a === 'sent') { const i = +v; mark.sel.has(i) ? mark.sel.delete(i) : mark.sel.add(i); }
  else if (a === 'tag') { mark.tags.has(v) ? mark.tags.delete(v) : mark.tags.add(v); }
  else if (a === 'mcancel') mark = null;
  else if (a === 'msave') {
    const r = S.rs[S.rs.length - 1 - mark.back], ss = [...mark.sel].sort((x, y) => x - y).map(i => r.ss[i]);
    const cs = mark.tags.size ? [...mark.tags] : [...new Set(ss.flatMap(s => sentCats(s, s === r.ss[r.ss.length - 1])))];
    S.R.marks[r.id] = { s: ss, t: cs.length ? cs : ['기타'] };
    for (const k of S.R.marks[r.id].t) S.R.exp[k] = Math.max(S.R.exp[k] || 0, S.R.seen + 10);
    saveRoom(S.c, S.R);
    const user = LS.get('user', {}); user[r.id] = { m: r.m, c: S.R.marks[r.id].t, by: 'mark' }; LS.set('user', capObj(user, 3000));
    mark = null; toast('기록했어요 · ' + S.R.marks[r.id].t.map(k => CATS[k].name).join(', '));
  }
  else if (a === 'revive') { if (!confirmRevive) confirmRevive = true; else { confirmRevive = false; t.setAttribute('disabled', ''); return revive(); } }
  else if (a === 'undo') return undoRevive();
  else if (a === 'rx') { rxOn = !rxOn; LS.set('rx', rxOn); toast(rxOn ? '다음 메시지부터 숨겨 넣어요' : '숨겨 넣기를 껐어요'); }
  render();
});
})();
