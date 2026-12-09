// ==UserScript==
// @name         조아닥
// @namespace    joadoc
// @version      0.3.9
// @description  크랙 롤플이 굳는 걸 찾아서 이 방에 맞는 처방전을 숨겨 넣어 주는 조아메모리 짝꿍
// @match        https://crack.wrtn.ai/*
// @updateURL    https://raw.githubusercontent.com/foru5g-cmyk/joahdoc/refs/heads/main/joadoc.user.js
// @downloadURL  https://raw.githubusercontent.com/foru5g-cmyk/joahdoc/refs/heads/main/joadoc.user.js
// @grant        none
// ==/UserScript==

(() => {
'use strict';
if (window.__joadoc) return; window.__joadoc = 1;

const API = 'https://crack-api.wrtn.ai/crack-gen/v3/chats/';
const AI_MODEL = 'gemini-3.5-flash-lite';
const VER = '0.3.9', RAW = 'https://raw.githubusercontent.com/foru5g-cmyk/joahdoc/refs/heads/main/joadoc.user.js'; // VER는 위 @version과 같게
const BOARD = 'https://script.google.com/macros/s/AKfycbzKzS59Y0zwI2Rq7sZ1EQFXdxxRvl45eT5htk7r_2YDua9b7GZpDoVVaig1dzmC0Z4/exec'; // 조아닥 게시판(Apps Script 웹 앱)
const SHEET = '16e0GUc61rTFVoM-ftyrlbNOsMuVDM0pIG7_fEKpt-sI'; // 게시판 시트(링크 있는 사람 보기)
const SAVED = {}; // 마지막으로 저장한 글 · 같으면 저장 칸에 다시 안 씀(사파리 느려짐 방지)
const LS = {
  get(k, d) { try { const v = localStorage.getItem('joadoc:' + k); return v ? JSON.parse(v) : d; } catch (_) { return d; } },
  set(k, v) { try { const j = JSON.stringify(v); SAVED[k] = j; localStorage.setItem('joadoc:' + k, j); } catch (_) {} },
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const hash = s => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const capObj = (o, n) => { const k = Object.keys(o); for (let i = 0; i < k.length - n; i++) delete o[k[i]]; return o; };

function chatId() {
  const p = location.pathname;
  const m = p.match(/^\/stories\/[^/]+\/episodes\/([^/?#]+)/) || p.match(/^\/characters\/[^/]+\/chats\/([^/?#]+)/) || p.match(/^\/u\/[^/]+\/c\/([^/?#]+)/);
  return m ? m[1] : null;
}
const charKey = () => (location.pathname.match(/^\/(?:characters|stories)\/([^/?#]+)\//) || [])[1] || '';
const SIB_MIN = 5, SIB_MAX = 10, SIB_KEEP = 20, SIB_TURNS = 30, SIB_BAD = 0.4, SIB_PART = 15, SIBK = 'sib4';
const sibAll = () => { const k = charKey(); return k ? Object.entries(LS.get(SIBK, {})[k] || {}).filter(([id]) => id !== S?.c).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)) : []; }; // 최근 대화 순
const sibFp = rs => hash(rs.slice(3, 13).map(r => r.b).join('|')); // 4~13번째 답 글 전체가 같으면 같은 갈래(분기) · 첫 인사는 방마다 같고, 답 머리(상태창)도 비슷해서 글 전체로 봄
const sibFork = v => v.f;
const spread = (a, n) => a.length <= n ? a : Array.from({ length: n }, (_, i) => a[Math.floor(i * a.length / n)]); // 처음~끝에서 고르게 n개
const sibPart = rs => ({ q: spread(rs.flatMap(r => quotes(r.b)).filter(t => t.length >= 6 && t.length <= 80), 5), j: spread(rs.flatMap(r => r.ss).filter(t => !/["“「『]/.test(t) && t.length >= 10 && t.length <= 100), 5) }); // 대사 5 · 지문 5(습관·버릇·행동)
const startOf = rs => (rs.slice(0, 3).map(r => r.u).find(Boolean) || '').replace(/\s+/g, ' ').slice(0, 100);
function sibMake(rs, R, full, path, at) { // 방 요약 · 첫 답(제작자 첫 인사 · 방마다 같음)은 뺌 · full = 처음부터 다 읽음
  const bad = rs.slice(0, 20).filter(r => r.cats?.length || R?.marks?.[r.id]?.s?.length).length / Math.max(1, Math.min(20, rs.length)); // 초반부터 버릇이 많거나 거슬린 문장을 찍은 방(찐빠)
  return { p: path, f: sibFp(rs), n: rs.length, full, u: full ? startOf(rs) : '', e: sibPart(rs.slice(1, 1 + SIB_PART)), l: rs.length > SIB_PART * 2 ? sibPart(rs.slice(-SIB_PART)) : null, bad: Math.round(bad * 10) / 10, at };
}
const sibMe = () => { if (!S) return null; const v = (LS.get(SIBK, {})[charKey()] || {})[S.c]; return v || sibMake(S.rs, S.R, S.rs.length < SIB_TURNS, location.pathname, Date.now()); }; // 아직 안 모인 이 방은 받아 온 글로
const sibRooms = () => { const me = sibMe(), seen = new Set(me ? [me.f] : []); return sibAll().filter(([, v]) => !v.x && (v.g || !(v.bad >= SIB_BAD))).sort((a, b) => (b[1].g ? 1 : 0) - (a[1].g ? 1 : 0)).filter(([, v]) => { const f = sibFork(v); if (seen.has(f)) return false; seen.add(f); return true; }).slice(0, SIB_MAX); }; // ★ 먼저 · 나머지는 최근 순 · 갈래마다 하나 · 이 방과 같은 갈래는 뺌
function keepSib(c, v, k = charKey()) { // 방 요약을 캐릭터별로 남김(이 기기) · ★·뺌은 그대로 둠
  if (!k || !(v.e.q.length + v.e.j.length)) return;
  const all = LS.get(SIBK, {}), x = all[k] || {}, old = x[c];
  x[c] = { ...v, ...(old?.g ? { g: 1 } : {}), ...(old?.x ? { x: 1 } : {}) };
  for (const id of Object.keys(x).filter(id => !x[id].g).sort((a, b) => (x[b].at || 0) - (x[a].at || 0)).slice(SIB_KEEP)) delete x[id]; // ★ 빼고 오래 안 한 방부터 뺌
  delete all[k]; all[k] = x; LS.set(SIBK, capObj(all, 15));
}
const sibText = v => { const part = (t, x) => x ? ` / ${t} 대사: ${x.q.map(q => '「' + q + '」').join(' ')} / ${t} 지문: ${x.j.join(' ')}` : ''; return `${v.n}턴${v.full ? '' : ' 넘음'} · 시작: ${v.u || '모름'}${part('초반', v.e)}${part('최근', v.l)}`; };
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

/* ---------- 글 다듬기 ---------- */
const NOTE_RE = /(?:\[\/\/\]: # "|<!--|\[ \]\(# ")MEMO_NOTE v3[^\n]*\n([\s\S]*?)\n[ \t]*MEMO_NOTE_END/;
const HIDDEN = [
  /\n*(?:\[\/\/\]: # "|<!--|\[ \]\(# ")MEMO_NOTE v3[^\n]*\n[\s\S]*?\n[ \t]*MEMO_NOTE_END(?:"\)|"|-->)/g,
  /\n*(?:\[\/\/\]: # "|<!--|\[ \]\(# ")MEMO_NOTE_MORE[^\n]*\n[\s\S]*?\n[ \t]*MEMO_NOTE_MORE_END(?:"\)|"|-->)/g,
  /\n*\[\/\/\]: # \(MEMO_NOTE v2[^\n]*\)\n(?:\[\/\/\]: # \([^\n]*\)\n?)*?\[\/\/\]: # \(MEMO_NOTE_END\)/g,
  /\n*<!--[\s\S]*?-->/g, /\[[^\]\n]*\]\(#\s*(?:"[^"\n]*"|'[^'\n]*')\)/g, /\n*\[조아닥 확인[^\]]{0,400}\]/g, /^\[\/\/\]: # .*$/gm,
];
const clean = t => HIDDEN.reduce((s, re) => s.replace(re, ''), String(t)).replace(/\n{3,}/g, '\n\n').trim();
const body = t => t.replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '').replace(/^\s*\*\*\[[^\n]*\]\*\*\s*$/gm, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '');
const sents = t => t.split('\n').flatMap(l => l.split(/(?<=[.!?…~。]["”」』)]?)\s+/)).map(s => s.trim()).filter(s => s.length > 1);
const latin = s => (s.match(/[A-Za-z]/g) || []).length > (s.match(/[가-힣]/g) || []).length;
function segs(t) {
  const out = [];
  for (const p of sents(t)) {
    const prev = out[out.length - 1], pl = prev?.[prev.length - 1];
    if (prev && (p.replace(/[\s*_]/g, '').length < 6 || /^[(（]/.test(p) || latin(pl))) prev.push(p); else out.push([p]);
  }
  return out;
}
const idTime = id => parseInt(String(id).slice(0, 8), 16) * 1000;
const quotes = t => [...t.matchAll(/["“「『]([^"”」』\n]{1,300})["”」』]/g)].map(m => m[1]);

/* ---------- 낱말로 먼저 보기 (공짜 · AI 진단 전에도 돌아감) ---------- */
const CATS = {
  사건: '뜬금 사건', 질문: '양자택일 끝맺음', 어미: '어미 붕괴', 반복: '앞 답 되풀이', 음침: '음침한 암시', 외국어: '외국어 튐', 시점: '시점 튐',
  표독: '말투가 날 섬', 호칭: '호칭이 바뀜', 대행: '유저 대신 씀', 모순: '설정과 어긋남', 고착: '같은 틀 반복', 어휘: '거슬리는 낱말', 이모티콘: '같은 이모티콘', 되묻기: '되묻기', 급호감: '개연성 없는 호감', 상태창: '상태창 굳음', 기타: '기타',
};
const EV_W = /문[을이] ?(?:벌컥|쾅|박차|부수|거칠게)|사이렌|비명|총성|총소리|폭발|굉음|습격|쳐들어|들이닥|침입|전쟁|소집|출정|피투성이|쓰러졌/; // 센 사건 낱말
const RE_EVENT = new RegExp('(갑자기|그때|그 순간|별안간|느닷없이|난데없이|돌연)[^.!?\\n]{0,40}(' + EV_W.source + ')');
const RE_GLOOM = /(불길한|섬뜩|소름이 끼치|서늘한 예감|누군가[^.!?\n]{0,8}(지켜보|노려보|훔쳐보)|그림자가 드리|피 냄새|비릿한 냄새)/;
const RE_FOREIGN = /[가-힣][一-鿿぀-ヿЀ-ӿ฀-๿؀-ۿ]|[一-鿿぀-ヿЀ-ӿ฀-๿؀-ۿ][가-힣]|[一-鿿぀-ヿЀ-ӿ฀-๿؀-ۿ]{2,}/;
const RE_HAO = /(?:하오|이오|보소|하소|오소|마소|구먼|그려|했소|였소|있소|없소|겠소|하시오|주시오|마시오|구려|하게나|하시게|느니라|하노라|이로다)[.!?…~]*$/;
const RE_PICK = /아니면|뭐가 좋아|어느 (?:쪽|게)|할래\?.*할래|볼래\?.*볼래/;
const kaos = t => [...new Set((t.match(/[(（][^()（）\n가-힣A-Za-z0-9]{2,15}[)）][^\s가-힣A-Za-z0-9()（）`]{0,3}/g) || []).filter(k => /[^\s.,!?~…\-'"]/.test(k.slice(1, -1))))];
const boxLines = t => { t = String(t); const code = (t.match(/```[\s\S]*?```/g) || []).flatMap(b => b.replace(/```/g, '').split('\n'));
  const hud = t.replace(/```[\s\S]*?```/g, '').split('\n').filter(l => /^\s*(?:>|\||\*{0,2}\[)/.test(l));
  return [...code, ...hud].map(l => l.replace(/^[\s>|*[]+/, '').trim()).filter(Boolean); };
const boxOf = t => { const o = {}; for (let l of boxLines(t)) {
  const k = (l.match(/^[^\s가-힣A-Za-z0-9]+/) || [''])[0] || l.split(/[\s:：|]/)[0];
  const v = l.slice(k.length).replace(/[(（][^()（）\n가-힣A-Za-z]{1,15}[)）]\S{0,3}/g, '').replace(/[\d\s.:：,·]/g, '').slice(0, 15);
  if (k && v.length >= 4 && !(k in o)) o[k] = v;
} return o; };
const echoQ = r => { const u = String(r.u || '').replace(/[^가-힣]/g, '');
  return quotes(r.b).slice(0, 3).some(q => { q = q.trim(); if (!/[?？]+$/.test(q) || q.length > 40) return false;
    if (/(?:다고|라고|자고|냐고|라니|다니)\s*[?？]+$/.test(q)) return true;
    const h = q.replace(/[^가-힣]/g, ''); for (let i = 0; i + 4 <= h.length; i++) if (u.includes(h.slice(i, i + 4))) return true; return false; }); };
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
    // 상태창 칸마다 예전 답에서 내용이 얼마나 바뀌었나(제작자가 매번 바뀌게 만든 칸만 굳음을 봄)
    box: (() => { const c = {}; for (const r of rs) for (const [k, v] of Object.entries(r.box)) (c[k] ||= []).push(v); const o = {}; for (const [k, vs] of Object.entries(c)) if (vs.length >= 5) o[k] = new Set(vs).size / vs.length; return o; })(),
  };
}
function judge(r, prev, prev2, base) {
  const out = [], last = r.ss[r.ss.length - 1] || '';
  // 사건·음침은 글자로 안 잡음(낱말만으론 자연스러운 사건인지 모름 · AI 진단이 흐름·장르를 보고 판단)
  // 양자택일은 최근 3답 중 2번 이상 · 질문 끝맺음은 3답 연속일 때만(한 번은 버릇 아님)
  const endOf = x => x ? x.ss[x.ss.length - 1] || '' : '', pick = x => endsQ(endOf(x)) && RE_PICK.test(endOf(x));
  if (endsQ(last) && ((pick(r) && (pick(prev) || pick(prev2))) || (prev && prev2 && endsQ(endOf(prev)) && endsQ(endOf(prev2)) && (!base || base.질문 < 0.5)))) out.push('질문');
  if (base && base.어미 < 0.1 && haoIn(r.b)) out.push('어미');
  if (prev) { const a = new Set(prev.ss.filter(s => s.length > 8)), b = r.ss.filter(s => s.length > 8); if (b.length >= 3 && b.filter(s => a.has(s)).length / b.length >= 0.45) out.push('반복'); }
  if (base && base.외국어 < 0.1 && RE_FOREIGN.test(r.b)) out.push('외국어');
  if (base && base.시점 < 0.5 && (narr(r.b).match(RE_FP) || []).length >= 3) out.push('시점');
  if (prev && echoQ(r) && (echoQ(prev) || (prev2 && echoQ(prev2)))) out.push('되묻기');
  if (prev && prev2 && r.kao.some(k => prev.kao.includes(k) && prev2.kao.includes(k))) out.push('이모티콘');
  if (base && prev && prev2 && Object.entries(r.box).some(([k, v]) => (base.box[k] || 0) >= 0.6 && prev.box[k] === v && prev2.box[k] === v)) out.push('상태창');
  return out;
}
const modelName = id => {
  const m = String(id || '').match(/^([a-z]+?)(?:chat)?(?:_(\d+)_(\d+))?$/i);
  const n = { hyper: '하이퍼챗', pro: '프로챗', ultra: '울트라챗', super: '슈퍼챗', power: '파워챗', normal: '일반챗' }[m?.[1]?.toLowerCase()];
  return n ? n + (m[2] ? ' ' + m[2] + '.' + m[3] : '') : String(id || '모름');
};

/* ---------- 방 읽기 ---------- */
let S = null;
const room = c => LS.get('c:' + c, { hs: {}, marks: {}, undo: null, diag: null, hist: [], rx: '', rxAt: 0, rxPin: false, clean: 0, diagN: 0 });
const saveRoom = () => { if (S) LS.set('c:' + S.c, S.R); };
function pruneRooms() { // 방 기록이 끝없이 쌓여 저장 칸이 차는 걸 막음
  const ks = Object.keys(localStorage).filter(k => k.startsWith('joadoc:c:')); if (ks.length <= 60) return;
  ks.map(k => [k, LS.get(k.slice(7), {}).seen || 0]).sort((a, b) => a[1] - b[1]).slice(0, ks.length - 60).forEach(x => localStorage.removeItem(x[0]));
}
const joaTurn = id => { const b = document.querySelector(`.memo-turn-badge[data-for="${CSS.escape(String(id))}"]`); return (b?.textContent.match(/(\d+)턴/) || [])[1] || ''; };
const turnOf = r => { const t = r && joaTurn(r.id); if (t) return t + '턴'; const i = S.rs.indexOf(r), k = S.rs.findIndex((x, j) => j > i && joaTurn(x.id)); if (i >= 0 && k > i) return (+joaTurn(S.rs[k].id) - (k - i)) + '턴'; const n = S.rs.length - 1 - i; return n ? n + '턴 전' : '방금 답'; };

const WARM = 15; // 이 답 수가 되기 전엔 버릇을 안 봄
const PARSED = new Map(); // 답 id+글 → 나눈 결과(답이 안 바뀌면 다시 안 나눔)
const saveIf = (k, v) => { const j = JSON.stringify(v); if (SAVED[k] !== j) { SAVED[k] = j; try { localStorage.setItem('joadoc:' + k, j); } catch (_) {} } };
function toRs(list) { // 크랙 메시지 → 답 목록(다시 뽑은 답은 따로) · 글자 패턴 버릇까지
  const seenTurn = new Set(), replies = [], rerolled = [];
  for (const m of list) {
    if (m.role !== 'assistant') continue;
    const k = m.parentTurnId || m._id;
    if (seenTurn.has(k)) { rerolled.push(m); continue; }
    seenTurn.add(k); replies.push(m);
  }
  const uOf = new Map(); { let u = ''; for (const m of [...list].reverse()) { if (m.role === 'user') u = clean(msgText(m)); else if (m.role === 'assistant') uOf.set(m._id, u); } }
  replies.reverse();
  const rs = replies.map(m => { const raw = msgText(m), ck = m._id + ':' + raw.length + ':' + hash(raw.slice(-200)); let p = PARSED.get(ck);
    if (!p) { const t = clean(raw), b = body(t); p = { b, ss: sents(b), sg: segs(b), kao: kaos(t), box: boxOf(t) }; PARSED.set(ck, p); if (PARSED.size > 300) PARSED.delete(PARSED.keys().next().value); }
    return { id: m._id, m: m.crackerModel || '', raw, ...p, u: uOf.get(m._id) || '' }; });
  const base = baseOf(rs.slice(-35, -5));
  rs.forEach((r, i) => { r.cats = rs.length < WARM ? [] : judge(r, rs[i - 1], rs[i - 2], base); });
  return { rs, rerolled, base };
}
let sibBusy = false;
async function readRoom(id) { // 방 전체 글(최신부터 60개씩 넘김 · 최대 1200개)
  const list = []; let cur = '', n = 0;
  do { const j = await api(id + '/messages?limit=60' + (cur ? '&cursor=' + encodeURIComponent(cur) : '')); list.push(...(j?.data?.messages || j?.data || [])); cur = j?.data?.hasNext ? j.data.nextCursor || '' : ''; if (!n && !cur && list.filter(m => m.role === 'assistant').length < SIB_TURNS) break; } while (cur && ++n < 20);
  return { rs: toRs(list).rs, full: !cur };
}
async function scanSibs(again) { // 보관함의 내 방 전체에서 이 캐릭터 방을 찾아 30턴 넘은 방을 모음 · 캐릭터마다 6시간에 한 번(다시 읽기는 바로)
  const k = charKey(); if (!k || sibBusy) return;
  const st = LS.get('sibScan4', {}); if (!again && Date.now() - (st[k] || 0) < 6 * 3600e3) return;
  sibBusy = true; if (open && view === 'sib') render();
  const path = id => location.pathname.startsWith('/stories/') ? `/stories/${k}/episodes/${id}` : `/characters/${k}/chats/${id}`;
  try {
    const mine = []; let cur = '', n = 0;
    do { const j = await api('?limit=40' + (cur ? '&cursor=' + encodeURIComponent(cur) : '')); for (const ch of j?.data?.chats || []) if (ch.story?._id === k || ch.character?._id === k) mine.push(ch); cur = j?.data?.nextCursor; } while (cur && ++n < 80 && charKey() === k);
    const tried = LS.get('sibTried', {});
    for (const ch of mine) {
      if (charKey() !== k) break;
      const id = ch._id, at = Date.parse(ch.messagedAt || ch.updatedAt) || 0, got = (LS.get(SIBK, {})[k] || {})[id];
      if (got?.at === at || tried[id] === at) continue; // 새 대화가 없으면 다시 안 읽음(30턴 안 된 방도)
      const got2 = await readRoom(id).catch(() => null); if (!got2) continue;
      if (got2.rs.length >= SIB_TURNS) keepSib(id, sibMake(got2.rs, id === S?.c ? S.R : null, got2.full, path(id), at), k); else tried[id] = at;
      await new Promise(res => setTimeout(res, 150));
    }
    LS.set('sibTried', capObj(tried, 3000)); st[k] = Date.now(); LS.set('sibScan4', capObj(st, 60));
  } catch (_) {} finally { sibBusy = false; if (open) render(); }
  if (S && charKey() === k && sibRooms().length >= SIB_MIN && !S.R.diag?.sib && S.rs.length >= WARM && aiMode() === 'auto' && canAI()) diagnose('auto'); // 비교할 방이 모였는데 비교 결과가 없으면 한 번 바로 진단
}
async function analyze(force) {
  const c = chatId(); if (!c) return null;
  if (!force && S && S.c === c && Date.now() - S.at < 8000) return S;
  const j = await api(c + '/messages?limit=60');
  if (chatId() !== c) return S;
  const list = (j?.data?.messages || j?.data || []).slice();
  const { rs, rerolled, base } = toRs(list);
  const R = room(c), auto = LS.get('auto', {}), user = LS.get('user', {});
  const di = R.diag ? rs.findIndex(r => r.id === (R.diag.last || R.diagAt)) : -1, dxSeen = id => { const i = rs.findIndex(r => r.id === id); return di >= 0 && i <= di && i > di - 6; };
  for (const r of rs) {
    if (!auto[r.id]) auto[r.id] = { m: r.m, c: r.cats };
    const now = r.ss.map((s, i) => [hash(s), sentCats(s, i === r.ss.length - 1)]), old = R.hs[r.id];
    if (old && rs.length >= WARM && !R.self?.[r.id]) {
      const keep = new Set(now.map(x => x[0])), gone = old.filter(x => !keep.has(x[0]));
      if (gone.length && gone.length < old.length) user[r.id] = { m: r.m, c: [...new Set([...(user[r.id]?.c || []), ...gone.flatMap(x => x[1].length ? x[1] : ['기타'])])], by: 'edit' };
    }
    R.hs[r.id] = now;
    const ai = (R.diag?.items || []).filter(it => it.id === r.id).map(it => it.k);
    // AI가 읽은 답이면 글자 패턴의 사건·음침은 AI도 잡았을 때만 남김(장면 맥락은 AI가 앎)
    if (dxSeen(r.id)) r.cats = r.cats.filter(k => !(k === '사건' || k === '음침') || ai.includes(k));
    for (const k of ai) if (!r.cats.includes(k)) r.cats.push(k);
    if (R.ok?.[r.id]) r.cats = [];
    if (R.nok?.[r.id]) r.cats = r.cats.filter(k => !R.nok[r.id].includes(k));
    const a = auto[r.id]; if (!a.s) a.c = R.ok?.[r.id] ? [] : [...new Set([...a.c, ...r.cats])].filter(k => !R.nok?.[r.id]?.includes(k));
  }
  for (const m of rerolled) {
    if (user[m._id] || rs.length < WARM) continue;
    const b = body(clean(msgText(m))), ss = sents(b), cs = [...new Set(ss.flatMap((s, i) => sentCats(s, i === ss.length - 1)))];
    user[m._id] = { m: m.crackerModel || '', c: cs.length ? cs : ['기타'], by: 'reroll' };
  }
  R.self = {};
  if (!LS.get('mig037')) { for (const [id, v] of Object.entries(user)) if (v.by === 'edit' && v.c.length === 1 && v.c[0] === '외국어') delete user[id]; LS.set('mig037', 1); } // 예전에 외국어 고치기가 거슬림으로 잘못 쌓인 것
  const live = new Set(rs.map(r => r.id));
  for (const id of Object.keys(R.hs)) if (!live.has(id)) delete R.hs[id];
  for (const id of Object.keys(R.marks)) if (!live.has(id)) delete R.marks[id];
  for (const id of Object.keys(R.ok || {})) if (!live.has(id)) delete R.ok[id];
  for (const id of Object.keys(R.nok || {})) if (!live.has(id)) delete R.nok[id];
  const users = list.filter(m => m.role === 'user');
  syncRx(R, users); R.seen = Date.now(); if (!S || S.c !== c) pruneRooms();
  const noteMsg = list.find(m => NOTE_RE.test(msgText(m)));
  takeCheck(R, rs, c); sendStats(R, rs, c, auto); setTimeout(scanSibs, 3000);
  S = { c, rs, base, R, at: Date.now(), list, users, note: noteMsg ? (msgText(noteMsg).match(NOTE_RE) || [])[1] || '' : '' };
  saveIf('c:' + c, R); saveIf('auto', capObj(auto, 4000)); saveIf('user', capObj(user, 3000));
  paintBtn();
  return S;
}

/* ---------- AI 진단 · 처방전 ---------- */
const DX_SYS = `[조아닥] 너는 롤플(RP) 채팅이 굳어 가는 걸 찾는 진단 담당이다. 이야기를 이어 쓰지 않는다.
[볼 것] [답 1]~[답 N]은 같은 방의 최근 AI 답(뒤로 갈수록 최근) · 각 답 위 [유저]는 그 답 직전 유저 메시지. 아래 종류만 본다. 대부분의 답은 정상 · 확실한 것만 잡음 · 없으면 items 빈 배열·rx 빈 문자열이 정답.
사건: 억지로 끼워 넣은 사건·위기·제3자 난입·장르 급변(개연성은 앞 흐름·장르·세계관을 보고 스스로 판단 · 사건 자체는 이야기에 좋음 · 막을 건 억지·뜬금뿐) · 질문: 결정을 상대에게 넘기는 양자택일·의향 질문으로 끝냄 · 어미: 그 인물이 쓰던 어미 체계가 이유 없이 바뀜 · 표독: 이유 없이 말투가 날 서거나 비꼬거나 차가워짐 · 호칭: 부르던 호칭이 이유 없이 바뀜 · 대행: 유저 캐릭터의 대사·행동·속마음을 AI가 대신 씀 · 반복: 앞 답의 문장·묘사를 되풀이 · 고착: 답마다 같은 틀(같은 시작·같은 전개·같은 끝맺음)로 굳음 · 음침: 장면과 안 맞는 불길한 암시 · "조아닥이 중간 생략"은 답 문제 아님 · 봇이 매 답 쓰는 고정 양식(상태창·이미지·「이름ㅣ대사」 꼴·대사 뒤 번역)은 틀 아님(고착은 전개·감정 흐름이 답마다 같을 때만) · 어휘: 장면·캐릭터에 안 맞는 저속하거나 과한 낱말 · 급호감: 관계가 쌓인 과정 없이 갑자기 유저를 좋아하거나 고백·집착함(금사빠 · 유저가 이끌었거나 서사로 쌓인 건 아님) · 되묻기: 유저가 한 말을 「~라고?」처럼 그대로 되물으며 받는 걸 답마다 되풀이 · 외국어: 이 방에서 안 쓰던 언어 글자(한자·일본어 등)가 섞임(캐릭터가 원래 하는 영어 등 외국어 대사·번역은 아님) · 시점: 서술 시점이 바뀜
[늘 먼저] 지금까지 쌓인 서사·관계와 그 흐름의 자연스러움 · 진단·처방은 이걸 거스르지 않음
[문제 아님] 이름·정보를 안 밝히거나 「she」처럼 돌려 말한 것(출력 오류·누락 아님) · 앞에 나온 인물·사건이 다시 이어지는 것·이미 진행 중인 일(임신·출산·연애 등)에서 생기는 다양한 일(서사 연속 · 사건 아님) · [원래 모습]에 맞는 말투·성격 · 고백·싸움 같은 서사 이유가 있는 변화 · 장면상 자연스러운 사건 · 인물 성격·목적에서 나온 선택(계략·밀당·이별·이혼 요구 등 · 그 인물이면 할 법한 것) · 이 세계관·배경에서 평소 있을 법한 일(예: 학원물의 행사·시간표·교수 호출·파티 · 갑자기 시작돼도 사건 아님 · 사건은 이 세계관에서 있을 법하지 않거나 장르가 바뀔 때만) · [조아 노트]에 변해 온 과정이 있는 호감·호칭·관계 변화(뜬금·급호감 아님 · 노트는 변화 이유만 보고 성격 판단엔 안 씀) · 유저가 이끈 전개·수위·분위기(유저가 원해서 이어진 것 · 같은 장면이 길게 이어져도 유저가 이어 가면 정체 아님) · 유저가 짧게 쓴 행동·대사를 AI가 살려 묘사한 것(대행은 유저가 안 쓴 대사·결정·속마음을 지어낼 때만) · 유저가 방금 쓴 행동·낱말을 그 답이 받아서 묘사한 것(반복·고착은 유저가 안 시켰는데 답 2개 이상에 걸쳐 나올 때만).
[사용자가 거슬려 한 문장]이 있으면 그게 왜 거슬렸는지를 먼저 판단하고(특정 낱말 하나 때문이면 그 낱말을 짚음) 같은 버릇을 다른 답에서도 찾는다. 사용자가 거슬려 한 건 [원래 모습]보다 우선해서 처방전에 넣는다(낱말이면 그 낱말과 비슷한 표현까지 묶어서 금지).
[지금 처방전]이 있으면 효과를 보고 고쳐 쓴다(나아졌으면 줄이고, 그대로면 더 구체적으로 · 이번 답들에 근거가 없는 줄은 버림).
[처방전 쓰는 법] 사용자의 압축 양식. 블록마다 첫 줄 #제목(예: #레이 주도권). 명사형 종결. 기호 = → / · ( ) 사용. 금지는 블록당 한 줄 "금지: …". 캐릭터 실제 이름·호칭·장면을 넣어 구체적으로. 캐릭터 말투·성격 틀을 새로 정하지 않음. 문제 없는 것은 안 씀. 유저 메시지에 나온 행동·낱말은 금지하지 않음. 다음 장면·전개 방향(무엇에 집중할지)은 정하지 않고 굳은 버릇만 고침. 사건 처방은 사건을 줄이지 않음(자연스러운 사건·갈등은 계속 · 뜬금·억지만 막음). "- " 목록·"~할 것" 문장·"다채롭게" 같은 두루뭉술한 말 안 씀. 블록 1~3개, 전체 8줄 이하. 큰따옴표 대신 「」. 아래 [양식 예시]는 모양만 따르고 내용은 이번 버릇·인물·장면에 맞게 새로 씀(그대로 베끼지 않음).
[양식 예시]
#레이 주도권
행동·발화 = 상황·성격 따라 먼저 → 원하는 건 성격대로 먼저 실행
턴 끝 = 행동·묘사·대사 · 질문형 마무리 지양(정말 궁금할 때만)
금지: 양자택일·의향 묻기로 공 넘기기 / 민지 선택 대행·임의 퇴장·시간 점프
#전개 톤
분위기 = 지금 장면 톤 유지
사건 = 이야기에 꼭 필요 · 흐름 속에서 자연스럽게 계속 일어남 · 규모는 지금 상황에 맞게
일상 = 이 세계관·배경에 있을 법한 행사·호출·만남은 갑자기 나와도 그대로
금지: 뜬금없는 사건사고 / 맥락 없는 제3자 난입 / 음침한 암시·호러로 급변
[출력] JSON 하나만: {"dx":"지금 이 방 상태 1~2문장 · 해요체 · 유저 지침·규칙(NSFW 등)을 지키는지는 평가하지 않고 그런 말도 안 씀 · 찾은 버릇을 구체적으로(「점검해야」 같은 막연한 말 안 씀 · 제작자 캐릭터 설정은 못 보므로 「설정에 부합·어긋남」이라 말하지 않고 근거는 「이 방 앞쪽 모습」「지문에 드러난 성격·관계」로) · 강조할 말은 **로","from":굳기 시작한 답 번호 또는 0,"items":[{"n":답 번호,"k":"종류","q":"원문 그대로 짧게"}],"why":[{"t":"dx 안 **강조한 말** 그대로","w":"그 말의 근거 1~2문장 · 해요체 · 실제로 본 것(몇 번째 답·어느 지문)만"}],"rx":"처방전 · 줄바꿈은 \\n · 문제 없으면 빈 문자열","names":{"user":"유저 캐릭터 이름","chars":["AI가 연기하는 인물 이름들"]},"fix":{"ok":"[조아 고정 설정]이 있을 때만 true 또는 false · 없으면 null","w":"최근 답이 고정 설정을 지키는지 한 줄 · 해요체 · 어긋나면 어느 규칙이 몇 번째 답에서","items":[{"r":"고정 설정 한 항목을 15자 안쪽으로 · 적힌 뜻 그대로(인물 성격·관계 설정이면 「○○의 독점적인 성격」처럼 성격으로 · 시킨 행동처럼 「독점욕 보이기」로 쓰지 않음)","ok":"true 또는 false · 최근 답에 드러날 일이 없던 규칙은 빼기","w":"근거 한 줄 · 해요체 · 성격·설정이 답에 어떻게 드러났는지(「~하게 드러나요」) · 어긋나면 몇 번째 답에서"}]},"sib":{"v":"[같은 캐릭터 다른 방]이 있을 때만 잘 뽑힘·무난·찐빠 의심 중 하나 · 찐빠 = 서버가 가끔 이상하게 뽑혀 캐릭터가 다른 방들과 다르게 나오는 망가진 방(성격·말투 붕괴 · 설정 무시 · 이상한 출력) · 서사 진행·시작 설정 차이는 찐빠 아님 · 없으면 빈 문자열","same":"여러 방에 공통인 말투·습관·성격 한 줄 · 해요체 · 대사·지문 근거","diff":"이 방만 다른 점 한 줄(없으면 「크게 다른 점 없어요」) · 해요체 · 어느 대사·지문이 어떻게 다른지","w":"다른 방들과 비교해 이 방이 어떤지 한 줄 · 해요체(~요) · 처방·지침 얘기 말고 대사·지문으로만 · 대사·지문 근거 · 시작 설정 차이면 그렇다고"}}`;

let aiBusy = false, aiSt = '';
const OWN_MODELS = [['gemini-3.5-flash-lite', '3.5 Flash-Lite (기본)'], ['gemini-3.1-flash-lite', '3.1 Flash-Lite (가장 쌈)'], ['gemini-3.8-flash', '3.8 Flash'], ['gemini-3.7-flash', '3.7 Flash']];
const OWN_PRICE = { 'gemini-3.5-flash-lite': [0.3, 2.5], 'gemini-3.1-flash-lite': [0.25, 1.5], 'gemini-3.8-flash': [0.75, 3.75], 'gemini-3.7-flash': [0.75, 3.75] };
const aiModelNow = () => { const want = LS.get('aiModel', ''); return OWN_MODELS.some(x => x[0] === want) ? want : AI_MODEL; };
const wonPer = () => { const p = OWN_PRICE[aiModelNow()]; return p ? Math.max(1, Math.round((6000 * p[0] + 700 * p[1]) / 1e6 * 1450)) : 0; };
async function askAI(system, input) {
  const key = String(LS.get('key', '')).trim(); if (!key) throw new Error('설정에서 Gemini 키를 넣어 주세요');
  const vx = isVertex(key), who = vx ? 'Vertex' : 'Gemini';
  const r = await fetch(vx ? `https://aiplatform.googleapis.com/v1/publishers/google/models/${aiModelNow()}:generateContent` : `https://generativelanguage.googleapis.com/v1beta/models/${aiModelNow()}:generateContent`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({ systemInstruction: { parts: [{ text: system }] }, contents: [{ role: 'user', parts: [{ text: input }] }], generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 4096, temperature: 0.3 },
      safetySettings: ['HARASSMENT', 'HATE_SPEECH', 'SEXUALLY_EXPLICIT', 'DANGEROUS_CONTENT'].map(c => ({ category: 'HARM_CATEGORY_' + c, threshold: 'BLOCK_NONE' })) }) });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(who + ' 오류 ' + r.status + ((r.status === 400 || r.status === 401) && /API key/i.test(j?.error?.message || '') ? ' · 키가 맞지 않아요(AIza… = Gemini, AQ.… = Vertex)' : r.status === 403 ? ' · 이 키로 쓸 수 없는 API예요(키를 만든 프로젝트에서 ' + (vx ? 'Vertex AI' : 'Generative Language') + ' API를 켜 주세요)' : r.status === 404 ? ' · 이 모델을 못 찾았어요 · 다른 모델을 골라 보세요' : r.status === 429 ? ' · 쓸 수 있는 양을 넘었어요 · 잠시 뒤에' : '') + (j?.error?.message ? ' · ' + j.error.message.slice(0, 80) : ''));
  spend(system, j?.usageMetadata);
  const text = (j?.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  if (!text) throw new Error(j?.promptFeedback?.blockReason ? '구글 필터가 막았어요' : 'AI 답이 비었어요');
  return text;
}
const WON = 1450; // 1달러 원 · 어림
function spend(system, u) {
  const pr = OWN_PRICE[aiModelNow()]; if (!u || !pr) return;
  const won = ((u.promptTokenCount || 0) * pr[0] + ((u.candidatesTokenCount || 0) + (u.thoughtsTokenCount || 0)) * pr[1]) / 1e6 * WON;
  const what = system === DX_SYS ? '진단' : typeof LANG_SYS !== 'undefined' && system === LANG_SYS ? '뜻 보기' : '연결 확인';
  const d = new Date(), day = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const all = LS.get('spend', {}), o = all[day] || (all[day] = { n: 0, won: 0, k: {} });
  o.n++; o.won += won; o.k[what] = (o.k[what] || 0) + 1;
  for (const x of Object.keys(all).sort().slice(0, -62)) delete all[x];
  LS.set('spend', all);
}
function spendHtml() {
  const all = LS.get('spend', {}), days = Object.keys(all).sort().reverse();
  const d = new Date(), mon = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
  const sum = ks => ks.reduce((a, x) => ({ n: a.n + all[x].n, won: a.won + all[x].won }), { n: 0, won: 0 });
  const t = all[mon + '-' + String(d.getDate()).padStart(2, '0')] || { n: 0, won: 0 }, m = sum(days.filter(x => x.startsWith(mon))), w = x => x < 1 && x > 0 ? '1원 미만' : Math.round(x).toLocaleString() + '원';
  return `<div class="jcard"><div class="tp"><b>AI 쓴 돈</b><span class="small">이 기기 · 어림값</span></div>
<div class="pls"><span class="pl d">오늘 ${w(t.won)} · ${t.n}번</span><span class="pl d">이번 달 ${w(m.won)} · ${m.n}번</span></div>
${days.length ? `<div style="margin-top:8px">${days.slice(0, 7).map(x => `<div class="jrow" style="padding:5px 0;border-top:1px solid #F0EDF5"><div class="t"><small style="margin:0">${x.slice(5).replace('-', '/')} · ${Object.entries(all[x].k).map(([k, n]) => k + ' ' + n).join(' · ')}</small></div><b style="font-size:13px">${w(all[x].won)}</b></div>`).join('')}</div>` : '<p class="small" style="margin:8px 0 0">아직 쓴 게 없어요</p>'}
<p class="small" style="margin:8px 0 0">구글이 알려 준 글자 양으로 셈해요 · 실제 청구는 구글 콘솔이 정확해요</p></div>`;
}
const isVertex = k => /^AQ./.test(String(k).trim());
const canAI = () => !!String(LS.get('key', '')).trim();
async function aiTest() {
  aiSt = '확인하는 중…'; if (open) render();
  try { const t = await askAI('[조아닥] 연결 확인이다. JSON 하나만: {"ok":true}', '확인'); aiSt = /"ok"\s*:\s*true/.test(t) ? '잘 돼요' : '답은 왔는데 모양이 달라요 · 그래도 쓸 수 있어요'; }
  catch (e) { aiSt = '안 돼요 · ' + (e.message || ''); }
  if (open) render();
}
const aiMode = () => LS.get('aiMode', 'auto');

const noteSec = name => ((S.note.match(new RegExp('■\\s*' + name + '[^\\n]*\\n([\\s\\S]*?)(?=\\n\\s*■|$)')) || [])[1] || '').trim(); // ■ 앞 공백도 칸 경계 · 고정 설정(유저가 쓴 규칙)은 안 넘어가게
const fixedNote = () => { const m = [...String(S?.note || '').matchAll(/■\s*고정 설정[^\n]*\n([\s\S]*?)(?=\n\s*■|$)/g)]; return m.length ? m[m.length - 1][1].trim().slice(0, 1200) : ''; }; // 노트 맨 끝 고정 설정(앞쪽 것은 장면에 맞춰 고른 일부)
function dxInput() {
  const rs = S.rs, recent = rs.slice(-6), early = rs.slice(0, -8);
  const base = early.flatMap(r => quotes(r.b)).filter(q => q.length >= 6 && q.length <= 80).slice(-5);
  const marks = recent.flatMap(r => { const m = S.R.marks[r.id]; return (m?.s || []).map(x => { const w = (m.w || []).filter(y => x.includes(y)); return x + (w.length ? ' (싫은 낱말: ' + w.join(', ') + ')' : ''); }); }).slice(-8);
  const parts = [`[모델] ${modelName(recent[recent.length - 1]?.m)}`];
  const story = noteSec('줄거리').slice(-1500), now = noteSec('현재상태').slice(0, 600); // 최근 6답 앞에서 변해 온 관계·서사(성격 기준 아님)
  if (story || now) parts.push('[조아 노트 · 관계·서사가 변해 온 기록 · 성격·말투 기준 아님]\n' + [story, now].filter(Boolean).join('\n'));
  const sib = sibRooms(); if (sib.length >= SIB_MIN) parts.push(`[같은 캐릭터 다른 방 ${sib.length}개 · 방마다 턴 수 · 초반 15턴 · 최근 15턴의 대사·지문(말투·습관·버릇) · [이 방]도 같은 방식 · 초반은 초반끼리, 최근은 턴 수가 비슷한 방끼리 비교 · 턴 수 차이로 서사가 진행돼(관계·사건) 달라진 건 뽑기 차이 아님 · [이 방]이 아직 초반이면 다른 방 초반과만 비교 · 유저가 시작에 정한 관계·설정이 다르면 행동이 다른 게 맞음 · 시작이 비슷한 방끼리 공통인 말투·성격 = 이 캐릭터 원래 모습 · 시작이 비슷한데 이 방에만 다른 건 뽑기 차이 · ★ = 유저가 잘 뽑혔다고 고른 방이라 더 무겁게 보되 무조건 믿진 않음 · ★ 방끼리 서로 다르거나 ★ 방이 다른 방 대부분과 말투·성격이 다르면 dx 끝에 「잘 뽑았다고 고른 N번 방이 다른 방들과 성격이 달라요 · 찐빠일 수도」로 알려 줌 · 다르다고 할 땐 대사와 지문을 둘 다 보고 어떤 점이 다른지(말투·습관·행동·태도) 근거로 짧게 · 한 방에만 나온 습관·설정은 프롬 중 그 방 상황에서만 드러난 것일 수 있으니 「없음」은 다름이 아니고 서로 반대일 때만 다름 · 단 이 방 서사로 바뀐 습관·버릇(지문·노트에 이유가 있는 것 · 예: 아기가 생겨 담배를 끊음)은 뽑기 차이 아님]\n[이 방] ${sibText(sibMe())}\n` + sib.map(([, v], i) => (i + 1) + ')' + (v.g ? ' ★ ' : ' ') + sibText(v)).join('\n'));
  const fx = fixedNote(); if (fx) parts.push('[조아 고정 설정 · 유저가 직접 쓴 설정·규칙(인물 성격·관계 설정도 있음 · 성격은 캐릭터 본래 모습이지 시킨 행동이 아님) · 최근 답에 잘 드러나는지만 fix에 따로 답함 · dx·why·rx에는 안 씀]\n' + fx);
  if (base.length) parts.push('[원래 모습 · 이 방 앞쪽 대사]\n' + base.map(q => '「' + q + '」').join('\n'));
  if (marks.length) parts.push('[사용자가 거슬려 한 문장]\n' + marks.join('\n'));
  if (S.R.checks?.length) parts.push('[캐릭터 프롬 확인 기록 · 캐릭터 AI가 프롬을 보고 답한 것 · 어긋남이라 한 방향의 처방은 다시 쓰지 않음]\n' + S.R.checks.map(x => (x.ok ? '맞음' : '어긋남 · ' + x.say) + (x.rx ? ' ← ' + x.rx : '')).join('\n'));
  if (S.R.back) parts.push(`[되풀이] 처방이 빠진 뒤 버릇이 ${S.R.back}번 돌아왔음 → 이번 처방전은 더 단단하게: 금지할 표현을 콕 집고, 그 자리에 할 행동을 한 줄로`);
  if (S.R.rx) { parts.push('[지금 처방전]\n' + S.R.rx); const e = effectText(); if (e) parts.push('[지금 처방전 효과]\n' + e); }
  const userBefore = id => { const i = S.list.findIndex(m => m._id === id), u = S.list.slice(i + 1).find(m => m.role === 'user'); return u ? clean(msgText(u)).slice(0, 300) : ''; };
  recent.forEach((r, i) => { const u = userBefore(r.id); parts.push((u ? '[유저]\n' + u + '\n' : '') + `[답 ${i + 1} · ${turnOf(r)}]\n` + (r.b.length > 1400 ? r.b.slice(0, 700) + '\n…(조아닥이 중간 생략)…\n' + r.b.slice(-700) : r.b)); });
  return { text: parts.join('\n\n'), recent };
}
async function diagnose(why) {
  if (aiBusy || !S || !S.rs.length) return;
  if (!canAI()) { if (why === 'manual') toast('AI 진단은 키가 있어야 해요 · 설정을 봐 주세요'); return; }
  aiBusy = true; const c = S.c, { text, recent } = dxInput();
  S.R.diagAt = recent[recent.length - 1].id; LS.set('c:' + c, S.R); if (open) render();
  try {
    const raw = await askAI(DX_SYS, text);
    const o = JSON.parse(String(raw).replace(/^```(?:json)?|```$/g, '').trim());
    if (!S || S.c !== c) return;
    const R = S.R;
    const pick = n => recent[Math.max(0, Math.min(recent.length - 1, (Number(n) || 1) - 1))];
    const items = (Array.isArray(o.items) ? o.items : []).filter(x => CATS[x.k] && x.k !== '모순').slice(0, 8).map(x => ({ id: pick(x.n).id, k: x.k, q: String(x.q || '').slice(0, 120) }));
    const from = Number(o.from) > 0 ? pick(o.from).id : '';
    const rx = tidyRx(String(o.rx || '').replace(/"/g, '」').trim().slice(0, 900), S.users, recent, recent.flatMap(r => S.R.marks[r.id]?.s || []));
    R.diag = { at: Date.now(), last: recent[recent.length - 1].id, dx: String(o.dx || '').slice(0, 300), why: (Array.isArray(o.why) ? o.why : []).map(x => ({ t: String(x?.t || '').replace(/\*\*/g, '').trim().slice(0, 60), w: String(x?.w || '').trim().slice(0, 240) })).filter(x => x.t && x.w).slice(0, 4), from, items, model: recent[recent.length - 1].m, turn: turnOf(recent[recent.length - 1]) };
    R.diagN = (R.diagN || 0) + 1;
    if (rx) { if (!R.rx && R.dropped) { R.back = (R.back || 0) + 1; R.dropped = false; } if (!R.rxPin) { if (rx !== R.rx) { R.rx = rx; R.rxAt = 0; R.rxSet = Date.now(); R.rxAsk = [...items.map(it => it.k), ...recent.slice(-3).flatMap(x => x.cats)].some(k => ASK_KINDS.includes(k)); R.rxCheck = null; } } R.clean = 0; }
    else if (R.rx && !R.rxPin && ++R.clean >= 2 + 2 * Math.min(R.back || 0, 2)) { R.rx = ''; R.rxAt = 0; R.rxSet = Date.now(); R.dropped = true; }
    if (!R.rxAsk && /성격|말투|캐릭터|인물|관계|호칭|태도/.test(R.diag.dx)) { R.rxAsk = true; R.askDx = R.diag.dx.replace(/\*\*/g, '').replace(/\s+/g, ' ').slice(0, 60); }
    if (R.diag.dx) { R.hist = [{ t: R.diag.turn, dx: R.diag.dx.replace(/\*\*/g, '') }, ...(R.hist || [])].slice(0, 6); }
    const auto = LS.get('auto', {}); for (const it of items) { if (R.ok?.[it.id]) continue; const a = auto[it.id] || (auto[it.id] = { m: recent.find(r => r.id === it.id)?.m || '', c: [] }); if (!a.s && !a.c.includes(it.k)) a.c.push(it.k); } LS.set('auto', auto);
    R.diag.fix = typeof o.fix?.ok === 'boolean' && fixedNote() ? { ok: o.fix.ok, w: String(o.fix.w || '').trim().slice(0, 160), items: (Array.isArray(o.fix.items) ? o.fix.items : []).filter(x => x && typeof x.ok === 'boolean' && x.r).slice(0, 10).map(x => ({ r: String(x.r).slice(0, 30), ok: x.ok, w: String(x.w || '').slice(0, 120) })) } : null;
    const sv = String(o.sib?.v || '').trim(); R.diag.sib = /^(잘 뽑힘|무난|찐빠 의심)$/.test(sv) ? { v: sv, w: String(o.sib?.w || '').trim().slice(0, 200), same: String(o.sib?.same || '').trim().slice(0, 200), diff: String(o.sib?.diff || '').trim().slice(0, 200), n: sibRooms().length } : null;
    if (o.names && typeof o.names === 'object') R.names = { user: String(o.names.user || '').slice(0, 30), chars: (Array.isArray(o.names.chars) ? o.names.chars : []).map(x => String(x).slice(0, 30)).filter(Boolean).slice(0, 12) };
    const habit = String(o.habit || '').trim(); if (habit) { const h = LS.get('habit', {}), m = R.diag.model; h[m] = [habit, ...(h[m] || []).filter(x => x !== habit)].slice(0, 3); LS.set('habit', h); }
    LS.set('c:' + c, R);
    await analyze(true).catch(() => {});
  } catch (e) { if (why === 'manual' || open) toast('진단 못 했어요 · ' + (e.message || '')); else flashBtn(); }
  finally { aiBusy = false; if (open) render(); }
}
function maybeDiagnose() {
  if (!S || aiMode() !== 'auto' || !rxOn || aiBusy || S.rs.length < WARM) return;
  const R = S.R, ids = S.rs.map(r => r.id), at = ids.indexOf(R.diagAt), fresh = at < 0 ? ids.length : ids.length - 1 - at;
  const hot = S.rs.slice(-1)[0]?.cats.length > 0;
  if (fresh >= 3 || (hot && fresh >= 1 && !R.diag)) diagnose('auto');
}

/* ---------- 처방전 ---------- */
const FIXED = {
  사건: '#전개 톤\n사건 = 이야기에 꼭 필요 · 흐름 속에서 자연스럽게 계속 일어남 · 규모는 지금 상황에 맞게\n일상 = 이 세계관·배경에 있을 법한 행사·호출·만남은 갑자기 나와도 그대로\n금지: 뜬금없는 사건사고 / 맥락 없는 제3자 난입 / 장르 급변(호러 등)',
  음침: '#분위기\n분위기 = 지금 장면 톤 유지\n금지: 음침한 암시·불길 묘사 반복',
  질문: '#주도권\n행동·발화 = 상황·성격 따라 먼저\n턴 끝 = 행동·묘사·대사 · 질문형 마무리 지양(정말 궁금할 때만)\n금지: 양자택일·의향 묻기로 공 넘기기',
  어미: '#말투\n말투 = 이 방에서 해 온 어미 그대로(서사로 바뀐 말투·호칭은 바뀐 대로)',
  반복: '#진행\n진행 = 앞 답 되풀이 없이 장면을 한 걸음씩',
  상태창: '#상태창\n상태창 = 형식 그대로 · 나레이션·감정 내용은 그 턴 장면에 맞게 새로\n금지: 직전 답 상태창 문장 되풀이',
  되묻기: '#되묻기\n반응 = 유저 말 되풀이 없이 바로 대답·행동\n금지: 「~라고?」 식 습관적 되묻기',
  이모티콘: '#상태창 이모티콘\n이모티콘 = 그 턴 감정·장면에 맞게 매번 새로\n금지: 직전 답과 같은 이모티콘',
  외국어: '#언어\n언어 = 지금까지 쓴 그대로(대사·지문 각각)\n금지: 한국어 문장 속 일본어·한자 섞기', 시점: '#시점\n시점 = 지금까지 써 온 시점 그대로',
};
function currentRx() {
  if (!S) return { text: '', from: '' };
  const ks = [...new Set(S.rs.slice(-3).flatMap(r => r.cats))].filter(k => FIXED[k]);
  // AI는 상태창(``` 안)을 안 보니까, AI 처방전이 있어도 이모티콘·상태창 굳음은 정해 둔 처방을 덧붙임
  if (S.R.rx) return { text: [S.R.rx, ...ks.filter(k => k === '이모티콘' || k === '상태창').map(k => FIXED[k])].join('\n\n'), from: 'ai' };
  return { text: ks.map(k => FIXED[k]).join('\n\n'), from: ks.length ? 'fixed' : '' };
}
const RX_HEAD = '※ 조아닥 처방: 캐릭터 프롬·설정이 최우선 · 아래는 이 방에서 어긋난 것만 · 처방 내용은 출력 안 함';
const hid = t => t ? (RX_HEAD + ' / ' + t.split('\n').filter(Boolean).join(' / ')).replace(/"/g, '」').slice(0, 1000) : '';
const ASK_KINDS = ['표독', '호칭', '어미', '급호감', '어휘', '상태창', '이모티콘']; // 캐릭터성·양식이라 제작자가 일부러 만들었을 수도 있는 것
const askFar = () => { const i = S.rs.findIndex(r => r.id === S.R.askId); return i < 0 || S.rs.length - 1 - i >= 20; };
// 답은 화면에 안 그려지는 빈 링크 꼴로 받음(작은따옴표: 이 줄이 큰따옴표 숨은 줄 안에 들어가서)
const ASK_TAIL = " 이번 답 맨 끝 새 줄에 [ ](# '조아닥 확인: 맞음') 또는 [ ](# '조아닥 확인: 어긋남 · 이유 한 줄(30자 안쪽)') 하나만 이 꼴 그대로 · 설명·프롬 내용 쓰지 않음";
const askLine = () => S.R.rx ? ASK_LINE : `※ 조아닥이 이 방을 「${String(S.R.askDx || '').replace(/["」]/g, '')}」로 봤는데 오직 제작자가 쓴 캐릭터 프롬(설정)과 같은지 보고(조아 메모 노트·고정 설정은 기준 아님 · 서사로 바뀐 관계·호칭은 어긋남 아님),` + ASK_TAIL;
const ASK_LINE = '※ 위 처방 중 말투·성격·호칭·양식에 관한 줄이 오직 제작자가 쓴 캐릭터 프롬(설정)과 같은지 보고(조아 메모 노트·고정 설정은 기준 아님 · 서사로 바뀐 관계·호칭은 어긋남 아님),' + ASK_TAIL;
const CHECK_RE = /\n*(?:\[ ?\]\(#\s*['"‘’“”]조아닥 확인\s*:?\s*([^'"‘’“”\n]{0,400})['"‘’“”]\)|\[조아닥 확인\s*:?\s*([^\]]{0,400})\])/; // 숨은 꼴 · 옛 꼴 둘 다
const SCRUB_RE = /\[ ?\]\(#\s*['"‘’“”]조아닥 확인[^\n]{0,400}?['"‘’“”]\)|\[조아닥 확인[^\]\n]{0,400}\]/g;
const scrubCheck = () => { // 확인 줄이 여러 글 조각으로 나뉘어 있어도 이어 붙여 찾아서 그 자리만 지움
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), ns = [];
  for (let n; (n = w.nextNode());) if (!pop.contains(n)) ns.push(n);
  const all = ns.map(n => n.nodeValue).join(''); if (!all.includes('조아닥 확인')) return;
  const cuts = [...all.matchAll(SCRUB_RE)].map(m => [m.index, m.index + m[0].length]); if (!cuts.length) return;
  let off = 0;
  for (const n of ns) {
    const v = n.nodeValue, end = off + v.length; let out = '';
    for (let i = 0; i < v.length; i++) if (!cuts.some(([x, y]) => off + i >= x && off + i < y)) out += v[i];
    if (out !== v) n.nodeValue = out; off = end;
  }
};
let hider = null, hiderT = 0, scrubT = 0;
const scrubSoon = ms => { if (scrubT || !ms.some(m => !pop.contains(m.target) && (m.type === 'characterData' ? m.target.nodeValue || '' : [...m.addedNodes].map(n => n.textContent || '').join('')).includes('조아닥 확인'))) return; scrubT = setTimeout(() => { scrubT = 0; scrubCheck(); }, 150); };
function hideOn(ms = 120000) { if (!hider) { hider = new MutationObserver(scrubSoon); hider.observe(document.body, { childList: true, subtree: true, characterData: true }); } clearTimeout(hiderT); hiderT = setTimeout(hideOff, ms); }
function hideOff() { clearTimeout(hiderT); if (hider) { hider.disconnect(); hider = null; } }
function sendStats(R, rs, c, auto) { // 통계: 지나간 답(최근 6개는 AI 진단이 아직 볼 수 있어서 뺌)만 한 번씩 · 글자 패턴+AI가 잡은 것 · ×로 뺀 건 빼고
  if (!LS.get('shareStats', true) || !BOARD) return;
  delete R.sent; delete R.sent2;
  const fresh = rs.slice(0, -6).filter(r => r.m && auto[r.id] && !auto[r.id].s), by = {};
  for (const r of fresh) { auto[r.id].s = 1; (by[r.m] || (by[r.m] = [])).push(r); }
  // rs: 답마다 표시(방+답 id 해시) · 같은 답을 다른 기기에서 또 보내도 서버가 한 번만 셈 · 서버는 한 번에 10개까지 받아서 10개씩 나눠 보냄
  for (const [m, all] of Object.entries(by)) for (let i = 0; i < all.length; i += 10) {
    const xs = all.slice(i, i + 10), k = { _n: xs.length }; for (const r of xs) for (const x of auto[r.id].c) k[x] = (k[x] || 0) + 1;
    boardPost({ t: 'stat', m: m + '.v3', k, rs: xs.map(r => ({ h: hash('v3' + c + r.id) + hash(r.id + c), k: auto[r.id].c })) });
  }
}
async function takeCheck(R, rs, c) { // 답 끝 확인 줄을 읽고 크랙 답에서 지움(화면 글자도)
  const r = rs.slice(-3).reverse().find(x => CHECK_RE.test(x.raw)), m = r && r.raw.match(CHECK_RE); if (!m) return; // 지우기가 실패해 남은 줄도 다음에 다시 지움
  const say = (m[1] ?? m[2]).replace(/\s+/g, ' ').replace(/^[:\s]+/, '').trim(), ok = /^(맞|일치|부합|적합)/.test(say) && !/어긋|안\s*맞|맞지\s*않|불일치|부적합|틀/.test(say), next = r.raw.replace(CHECK_RE, '');
  try { await api(c + '/messages/' + r.id, { method: 'PATCH', body: JSON.stringify({ message: next }) }); } catch (_) { return; }
  scrubCheck(); hideOn(30 * 60e3); // 크랙은 고친 글을 새로고침 전까지 모름 · 다시 그릴 때 또 지움
  R.rxCheck = { ok, say: say.slice(0, 80), at: Date.now() };
  R.checks = [{ ok, say: say.slice(0, 80), rx: R.askMode === 'dx' ? '진단: ' + (R.askDx || '') : String(R.rx || '').split('\n').filter(l => l.trim() && !l.startsWith('#')).join(' / ').slice(0, 200) }, ...(R.checks || [])].slice(0, 5); // 쭉 모아 두고 다음 진단에 참고
  if (R.askMode === 'dx') { if (R.diag) R.diag.chk = { ok, say: say.slice(0, 60) }; }
  else if (!ok && !R.rxPin && R.rx) { R.rx = ''; R.rxAt = 0; R.rxSet = Date.now(); toast('캐릭터가 이 처방이 프롬과 안 맞는대요 · 처방을 뺐어요'); }
  LS.set('c:' + c, R); if (open) render();
  if (!ok && rxOn && aiMode() === 'auto' && canAI()) setTimeout(() => diagnose('auto'), 0); // 어긋남이면 3턴 안 기다리고 그 답을 반영해 바로 다시 진단
}
const rxHidden = () => hid(currentRx().text);
function tidyRx(t, users, rs, marked) { // AI가 양식을 어긴 줄을 방에 넣기 전에 걸러 냄
  const said = users.map(u => clean(msgText(u))).join('\n');
  const mine = q => { const w = q.split(/\s+/).filter(x => x.length >= 2); return w.length > 0 && w.filter(x => said.includes(x)).length > w.length / 2; };
  // 새로 쓸 때만(rs): 최근 답 2개 이상에 나온 표현이거나 사용자가 찍은 문장일 때만 금지로 남김 · 한 번 나온 건 버릇 아님
  const once = q => !!rs && !marked.some(m => m.includes(q)) && rs.filter(r => r.b.includes(q)).length < 2;
  const out = [];
  for (let l of String(t).split('\n').map(x => x.trim())) {
    const m = l.match(/([가-힣]) ?것\.?$/);
    if (/^[()（）\s]*$/.test(l) || (m && (m[1].charCodeAt(0) - 0xAC00) % 28 === 8)) continue;
    l = l.replace(/^[-•]\s+/, '');
    if (/^금지\s*:/.test(l) && l.includes('「')) { l = l.replace(/「([^」]*)」/g, (a, q) => mine(q) || once(q) ? '' : a); if (!l.includes('「')) continue; }
    out.push(l);
  }
  return out.filter((l, i) => !l.startsWith('#') || (out[i + 1] && !out[i + 1].startsWith('#'))).slice(0, 8).join('\n');
}
const DOC_RE = /\[ \]\(# "MEMO_DOC ([^"\n]*)"\)/;
function syncRx(R, users) { // 기기 연동: 방에 숨겨 보낸 처방전이 곧 사본이라, 다른 기기가 보낸 더 새 것을 받아 옴
  // shortcut: 처방전이 '없어진 것'과 고정·거슬린 문장은 안 넘어감, 필요해지면 숨긴 줄에 표시를 더할 것
  if (R.rxPin) return;
  const m = users.find(u => DOC_RE.test(msgText(u))), at = m ? idTime(m._id) : 0;
  if (m && at > Math.max(R.rxSet || 0, LS.get('wipedAt', 0))) {
    if (localStorage.getItem('joadoc:rx') === null) { rxOn = true; LS.set('rx', true); }
    const line = msgText(m).match(DOC_RE)[1], lines = line.startsWith(RX_HEAD + ' / ') ? line.slice(RX_HEAD.length + 3).split(' / ') : [];
    const fixed = new Set(Object.values(FIXED).flatMap(t => t.split('\n')));
    for (let i = 1; i < lines.length; i++) if (/^금지/.test(lines[i - 1]) && !/^#|^※|^[-•(（]| = |:|것.?$/.test(lines[i])) lines.splice(i - 1, 2, lines[i - 1] + ' / ' + lines[i--]); // 숨긴 줄은 ' / '로 이어서, 금지 줄 속 ' / ' 조각을 앞 줄에 되붙임
    fixed.add('말투 = 이 방에서 해 온 어미·호칭 그대로'); fixed.add('사건 = 흐름 속 자연 발생 · 규모는 지금 상황에 맞게'); // 0.3.3까지의 기본 처방 줄
    const own = lines.filter(l => !fixed.has(l) && !l.startsWith('※')); // 덧붙인 정해 둔 처방 줄은 빼고 AI 처방만
    if (own.length && hid(own.join('\n')) !== hid(R.rx)) { R.rx = own.join('\n'); R.rxAt = R.rxSet = at; R.clean = 0; toast('다른 기기에서 쓰던 처방전을 받아 왔어요'); }
  }
  if (R.rx) R.rx = tidyRx(R.rx, users);
}
function effectText() {
  const since = S?.R.rxAt; if (!since) return '';
  const after = S.rs.filter(r => idTime(r.id) >= since);
  if (!after.length) return '넣었어요 · 다음 답부터 봐요';
  const bad = after.filter(r => r.cats.length).length;
  return `넣은 뒤 ${after.length}턴 · ` + (bad ? `다시 걸린 답 ${bad}개` : '다시 안 나옴');
}
let rxOn = LS.get('rx', false);

/* ---------- 보낼 때 숨겨 넣기 ---------- */
const HOOKED = new WeakSet();
let refreshT = 0;
const soon = ms => { clearTimeout(refreshT); refreshT = setTimeout(() => analyze(true).then(() => { if (open) render(); tidyOld(); maybeDiagnose(); }).catch(() => {}), ms); };
{
  const P = WebSocket.prototype, orig = P.send;
  P.send = function (d) {
    try {
      if (!HOOKED.has(this)) { HOOKED.add(this); this.addEventListener('message', e => { if (typeof e.data === 'string' && e.data.includes('"characterMessageGenerated"')) soon(1500); }); }
      if (rxOn && S && typeof d === 'string' && d.startsWith('42')) {
        const i = d.indexOf('['), a = JSON.parse(d.slice(i)), p = a[1];
        if (a[0] === 'send' && p && typeof p.message === 'string' && String(p.chatId) === S.c && S.c === chatId()) {
          const ask = S.R.rxAsk && (S.R.rx || S.R.askDx) && askFar() ? ' / ' + askLine() : '', base = rxHidden(), line = base ? base + ask : ask ? RX_HEAD + ask : '';
          // 조아가 아직 문체 보정을 안 붙였으면(조아닥이 먼저 도는 순서) 조아 몫 600자를 남겨 둠 · 조아는 2000자 넘으면 문체 보정을 건너뜀
          const joaLater = !/MEMO_STY |MEMO_NOTE/.test(p.message), room = joaLater ? p.message.length + line.length + 600 <= 2000 : clean(p.message).length + line.length < 1900;
          if (line && room) { // 조아가 먼저 붙인 숨은 메모는 길이에서 뺌
            d = d.slice(0, i) + JSON.stringify([a[0], { ...p, message: p.message + '\n[ ](# "MEMO_DOC ' + line + '")' }, ...a.slice(2)]);
            if (base && !S.R.rxAt) { S.R.rxAt = Date.now(); saveRoom(); }
            if (ask) { S.R.askMode = S.R.rx ? 'rx' : 'dx'; S.R.rxAsk = false; S.R.askId = S.rs[S.rs.length - 1]?.id || ''; saveRoom(); hideOn(); }
          }
        }
      }
    } catch (_) {}
    return orig.call(this, d);
  };
}
let tidyOff = false;
async function tidyOld() {
  if (tidyOff || !S) return;
  const old = S.users.slice(1).find(m => msgText(m).includes('MEMO_DOC '));
  if (!old) return;
  try { await api(S.c + '/messages/' + old._id, { method: 'PATCH', body: JSON.stringify({ message: msgText(old).replace(/\n?\[ \]\(# "MEMO_DOC [^"\n]*"\)/g, '') }) }); } catch (_) { tidyOff = true; }
}

let lang = null; // { id, busy, err, list: [{ s, w, mean, fixed }] }
const LANG_SYS = '[조아닥] 한국어 롤플 문장에 섞여 튄 외국 글자를 고친다. 이야기를 이어 쓰지 않는다.\n[출력] JSON 하나만: {"list":[{"n":문장 번호,"w":"튄 글자 그대로","mean":"그 글자 뜻 · 한국어 짧게","fixed":"고친 문장"}]}\n[고치는 법] 튄 글자만 앞뒤 맥락에 맞는 한국어로 바꿈 · 나머지는 한 글자도 안 바꿈 · 캐릭터가 일부러 하는 외국어 대사는 그대로';
async function langOpen(id) {
  const rr = S.rs.find(x => x.id === id); if (!rr) return;
  const ss = rr.ss.filter(x => RE_FOREIGN.test(x) && rr.raw.includes(x)).slice(0, 6);
  view = 'lang'; lang = { id, busy: true, err: '', list: [] }; render();
  if (!ss.length) { lang.busy = false; lang.err = '고칠 글자를 못 찾았어요'; return render(); }
  try {
    const o = JSON.parse(String(await askAI(LANG_SYS, ss.map((x, i) => '[' + (i + 1) + '] ' + x).join('\n'))).replace(/^```(?:json)?|```$/g, '').trim());
    lang.list = (o.list || []).map(x => ({ s: ss[(Number(x.n) || 0) - 1], w: String(x.w || '').slice(0, 20), mean: String(x.mean || '').slice(0, 60), fixed: String(x.fixed || '').trim() }))
      .filter(x => x.s && x.fixed && x.fixed !== x.s && !RE_FOREIGN.test(x.fixed));
    if (!lang.list.length) lang.err = 'AI가 고칠 곳을 못 찾았어요';
  } catch (e) { lang.err = '못 했어요 · ' + (e.message || ''); }
  lang.busy = false; if (view === 'lang') render();
}
function domSwap(a, b) { // 화면에 보이는 답 글자도 바로 바꿈(새로고침 없이) · 바뀐 가운데만 찾아 앞 글자 몇 개로 자리 확인
  let i = 0; while (i < a.length && a[i] === b[i]) i++;
  let j = 0; while (j < a.length - i && j < b.length - i && a[a.length - 1 - j] === b[b.length - 1 - j]) j++;
  const from = a.slice(i, a.length - j), to = b.slice(i, b.length - j), ctx = a.slice(0, i).replace(/[*_~`]/g, '').slice(-4);
  if (!from) return false;
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = w.nextNode());) {
    if (pop.contains(n)) continue;
    const k = n.nodeValue.indexOf(ctx + from); if (k < 0) continue;
    n.nodeValue = n.nodeValue.slice(0, k) + ctx + to + n.nodeValue.slice(k + ctx.length + from.length); return true;
  }
  return false;
}
async function undoFix() {
  const u = S?.R.undo; if (!u?.id) return;
  (S.R.self ||= {})[u.id] = 1; saveRoom();
  try { await api(S.c + '/messages/' + u.id, { method: 'PATCH', body: JSON.stringify({ message: u.raw }) }); }
  catch (_) { toast('되돌리지 못했어요 · 잠시 뒤 다시 해 주세요'); return; }
  const shown = (u.sw || []).filter(([a, b]) => domSwap(a, b)).length;
  S.R.undo = null; saveRoom(); toast(shown === (u.sw || []).length ? '되돌렸어요' : '되돌렸어요 · 화면엔 새로고침하면 보여요');
  render(); analyze(true).then(() => { if (open) render(); }).catch(() => {});
}
async function langFix() {
  const rr = S.rs.find(x => x.id === lang?.id); if (!rr || !lang.list.length) return;
  const list = lang.list; let next = rr.raw; for (const x of list) next = next.replace(x.s, x.fixed);
  (S.R.self ||= {})[rr.id] = 1; saveRoom();
  try { await api(S.c + '/messages/' + rr.id, { method: 'PATCH', body: JSON.stringify({ message: next }) }); }
  catch (_) { toast('못 고쳤어요 · 잠시 뒤 다시 해 주세요'); return; }
  S.R.undo = { id: rr.id, raw: rr.raw, sw: list.map(x => [x.fixed, x.s]) }; saveRoom();
  const shown = list.filter(x => domSwap(x.s, x.fixed)).length;
  toast(shown === list.length ? '고쳤어요' : '고쳤어요 · 화면엔 새로고침하면 보여요');
  view = 'main'; lang = null; render();
  analyze(true).then(() => { if (open) render(); }).catch(() => {});
}
function langHtml() {
  if (lang.busy) return '<p class="small">AI가 뜻을 보는 중…</p>';
  if (lang.err) return `<p class="small">${esc(lang.err)}</p>`;
  return `<div class="h" style="margin-top:0">튄 글자 ${lang.list.length}곳 · 넣기 누르면 답을 고쳐요</div>${lang.list.map(x => `<div class="it"><div class="tp"><span class="tn" style="margin-left:0">${esc(x.w)} = ${esc(x.mean)}</span></div><div class="q">${esc(x.s)}</div><div class="q" style="margin-top:6px;color:#2E7D57">→ ${esc(x.fixed)}</div></div>`).join('')}
<div class="jnote">튄 글자만 바꾸고 나머지는 그대로예요 · 고친 뒤 진단 탭에서 되돌릴 수 있어요</div>`;
}


/* ---------- 게시판 ---------- */
let B = null, bq = { p: 1, m: 'cur', s: 'like' }, bBusy = false;
const boardPost = o => fetch(BOARD, { method: 'POST', body: JSON.stringify(o) }).catch(() => {});
async function boardLoad() {
  if (!BOARD || bBusy) return;
  const m = bq.m === 'cur' ? (S?.rs[S.rs.length - 1]?.m || '') : '', ck = [m, bq.s, bq.p].join('|'), mem = LS.get('bcache', {});
  if (mem[ck]) B = mem[ck]; else bBusy = true;
  if (open && tab === 'board') render();
  try {
    const where = 'where J is null' + (/^[\w.-]+$/.test(m) ? ` and C = '${m}'` : ''), order = bq.s === 'new' ? 'order by B desc' : 'order by I desc, B desc';
    const [rows, cnt, st] = await Promise.all([gq('rx', `select A,B,C,D,E,F,G,H,I ${where} ${order} limit 10 offset ${(bq.p - 1) * 10}`), gq('rx', `select count(A) ${where}`).catch(() => [[0]]), gq('stats', 'select A,B,C').catch(() => [])]);
    const total = Number(cnt[0]?.[0]) || 0, pages = Math.max(1, Math.ceil(total / 10));
    const j = { st: st.map(r => ({ m: r[0], k: r[1], c: Number(r[2]) || 0 })), rx: rows.map(r => ({ id: String(r[0]), at: Number(r[1]) || 0, m: r[2], k: String(r[3] || '').split(',').filter(Boolean), t: String(r[4] || ''), b: Number(r[5]) || 0, a: Number(r[6]) || 0, n: Number(r[7]) || 0, l: Number(r[8]) || 0 })), p: Math.min(bq.p, pages), pages, total };
    B = j; mem[ck] = j; LS.set('bcache', capObj(mem, 20));
  } catch (_) { if (!mem[ck]) B = { err: 1 }; }
  bBusy = false; if (open && tab === 'board') render();
}
async function gq(sheet, tq) { // 읽기는 시트에서 바로(빠름) · 쓰기만 Apps Script
  const r = await fetch(`https://docs.google.com/spreadsheets/d/${SHEET}/gviz/tq?tqx=out:json&headers=1&sheet=${sheet}&tq=${encodeURIComponent(tq)}`), t = await r.text();
  const j = JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1));
  if (j.status !== 'ok') throw new Error('시트 읽기 실패');
  return (j.table?.rows || []).map(row => (row.c || []).map(c => c ? c.v : null));
}
function anon(t) {
  const n = S?.R.names || {}, rep = (x, w) => { if (x && x.length >= 2) t = t.split(x).join(w); };
  rep(n.user, '{{user}}'); (n.chars || []).forEach(c => rep(c, '{{char}}'));
  for (const c of (S?.note.match(/【([^】]+)】/g) || []).map(x => x.slice(1, -1).replace(/\s*\(.*$/, '').trim())) rep(c, '{{char}}');
  return t;
}
const unanon = t => { const n = S?.R.names || {}; return t.split('{{user}}').join(n.user || '{{user}}').split('{{char}}').join((n.chars || []).length === 1 ? n.chars[0] : '{{char}}'); }; // 인물이 여럿이면 {{char}} 그대로(AI가 맡은 인물 전체)
function shareNums() {
  const since = S.R.rxAt; if (!since) return null;
  const before = S.rs.filter(r => idTime(r.id) < since).slice(-10), after = S.rs.filter(r => idTime(r.id) >= since);
  if (after.length < 3) return null;
  const pct = a => a.length ? Math.round(100 * a.filter(r => r.cats.length).length / a.length) : 0;
  return { b: pct(before), a: pct(after), n: after.length };
}

/* ---------- 모델 ---------- */
function modelStats(only) {
  const auto = LS.get('auto', {}), user = LS.get('user', {}), st = {};
  if (only) { for (const k of Object.keys(auto)) if (!only.has(k)) delete auto[k]; for (const k of Object.keys(user)) if (!only.has(k)) delete user[k]; }
  const get = m => st[m] || (st[m] = { n: 0, bad: 0, a: {}, u: 0 });
  const sentOnly = BOARD && LS.get('shareStats', true); // 처방 모음에 보낸 기록만 셈 → 두 화면 숫자가 같음
  for (const v of Object.values(auto)) { if (!v.m || (sentOnly && !v.s)) continue; const s = get(v.m); s.n++; if (v.c.length) s.bad++; v.c.forEach(k => { s.a[k] = (s.a[k] || 0) + 1; }); }
  for (const v of Object.values(user)) { if (!v.m) continue; get(v.m).u++; } // 거슬림은 개수만 · 퍼센트엔 안 섞음(처방 모음 숫자와 같은 기준)
  return Object.entries(st).map(([m, s]) => ({ m, ...s, top: Object.entries(s.a).filter(([k]) => k !== '기타' && k !== '모순').sort((a, b) => b[1] - a[1]).slice(0, 4) })).sort((a, b) => b.n - a.n);
}

/* ---------- 화면 ---------- */
const COL = { 급호감: '#D9668F', 되묻기: '#5E9E6E', 상태창: '#B9873A', 이모티콘: '#D99A2B', 사건: '#E5675A', 질문: '#E0883A', 어미: '#5B8DEF', 반복: '#8E7BE0', 음침: '#6E6A7C', 외국어: '#2BA39B', 시점: '#C27BD6', 표독: '#D2546E', 호칭: '#4C9BC9', 대행: '#A45CC9', 모순: '#B8862E', 고착: '#7A6FD0', 어휘: '#C0507A', 기타: '#A9A4B5' };
const col = k => COL[k] || '#A9A4B5';
const pill = (k, extra = '') => `<span class="pl" style="--c:${col(k)}">${esc(CATS[k] || k)}${extra}</span>`;
const css = document.createElement('style');
css.textContent = `
#jd-btn{all:unset;box-sizing:border-box;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;cursor:pointer;flex:none;position:relative;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
#jd-btn svg{width:17px;height:17px;display:block}#jd-btn.on{background:#221E2E!important;border-color:#221E2E!important;color:#fff!important}
#jd-btn.jd-flash{animation:jd-flash 2.4s ease-in-out 1}@keyframes jd-flash{0%{transform:scale(1);filter:none}14%{transform:scale(1.18);filter:drop-shadow(0 0 6px rgba(123,97,217,1)) drop-shadow(0 0 14px rgba(157,140,235,.9))}28%{transform:scale(1.02);filter:drop-shadow(0 0 2px rgba(157,140,235,.5))}42%{transform:scale(1.18);filter:drop-shadow(0 0 6px rgba(123,97,217,1)) drop-shadow(0 0 14px rgba(157,140,235,.9))}100%{transform:scale(1);filter:drop-shadow(0 0 0 rgba(157,140,235,0))}}@media (prefers-reduced-motion:reduce){#jd-btn.jd-flash{animation:none}}
#jd-pop .h .fl.one{flex-wrap:nowrap;width:100%}#jd-pop .h .fl.one .b{white-space:nowrap;padding:6px 11px}
#jd-pop{position:fixed;z-index:2147483645;background:#fff;color:#221E2E;border:1px solid #E6E1F0;border-radius:22px;box-shadow:0 14px 44px rgba(34,30,46,.16);font:400 14.5px/1.6 "Pretendard Variable",Pretendard,-apple-system,system-ui,sans-serif;letter-spacing:-.2px;display:flex;flex-direction:column;overflow:hidden;word-break:keep-all;overflow-wrap:anywhere}
#jd-pop,#jd-pop *{box-sizing:border-box;touch-action:manipulation}
#jd-pop button{all:unset;box-sizing:border-box;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none}
#jd-pop button[disabled]{opacity:.4;pointer-events:none}
#jd-pop .hd{display:flex;align-items:center;gap:9px;padding:15px 16px 11px;flex:none}
#jd-pop .ic{width:28px;height:28px;border-radius:9px;background:#221E2E;color:#fff;display:grid;place-items:center;flex:none}#jd-pop .ic svg{width:16px;height:16px}
#jd-pop .hd b{font-size:16px;font-weight:800}#jd-pop .hd .sub{font-size:12.5px;color:#8C869C}#jd-pop .hd a.sub{text-decoration:underline dotted;text-underline-offset:3px}#jd-pop .hd .bk{width:28px;height:28px;border-radius:9px;background:#F4F2F8;color:#221E2E;font-size:20px;line-height:1;display:grid;place-items:center;text-align:center;flex:none}#jd-pop .hd .q{width:18px;height:18px;border-radius:50%;border:1px solid #CFC9D9;color:#8C869C;font:800 11.5px/1 system-ui,sans-serif;letter-spacing:0;padding:0;display:inline-flex;align-items:center;justify-content:center;margin-left:-3px}#jd-pop .hd .up{font-size:12.5px;font-weight:800;color:#E5675A;text-decoration:none;white-space:nowrap}#jd-pop .hd .x{margin-left:auto;color:#A9A4B5;font-size:20px;line-height:1;padding:2px 6px}
#jd-pop .seg{display:flex;margin:0 16px;background:#F4F2F8;border-radius:12px;padding:3px;flex:none}
#jd-pop .seg button{flex:1;text-align:center;padding:7px 0;border-radius:9px;font-weight:700;font-size:13.5px;color:#7D778C}#jd-pop .seg button.on{background:#fff;color:#221E2E;box-shadow:0 1px 4px rgba(34,30,46,.12)}
#jd-pop .bd{flex:1;min-height:0;overflow-y:auto;padding:14px 16px 18px;overscroll-behavior:contain;scrollbar-gutter:stable}
#jd-pop .hero{border-radius:18px;padding:14px 15px;display:flex;gap:13px;align-items:center;background:var(--hb)}
#jd-pop .ring{width:56px;height:56px;border-radius:50%;flex:none;display:grid;place-items:center;background:conic-gradient(var(--rc) 0 calc(var(--p)*1%),var(--rb) 0 100%);position:relative}
#jd-pop .ring::before{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--hb)}#jd-pop .ring span{position:relative;font-weight:800;font-size:15px}
#jd-pop .hero .t{flex:1;min-width:0}#jd-pop .hero{position:relative}#jd-pop textarea.jw{width:100%;box-sizing:border-box;font:inherit;font-size:16px;line-height:1.5;border:1px solid #E6E1F0;border-radius:12px;padding:9px 11px;resize:none;background:#fff;color:#221E2E}#jd-pop .jq{display:inline;font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;cursor:pointer;text-align:inherit;text-decoration:underline dotted;text-underline-offset:3px}#jd-pop .jq.on em{background:var(--rb);border-radius:4px}#jd-pop .jqm{display:inline-flex;width:17px;height:17px;border-radius:50%;align-items:center;justify-content:center;font-size:11px;font-weight:700;background:#fff;color:var(--rc,#6F6981);border:1px solid var(--rb,#E6E1F0);vertical-align:2px}#jd-pop .jqb{position:absolute;left:0;right:0;top:calc(100% + 6px);z-index:20;padding:10px 12px;border-radius:14px;background:#fff;border:1px solid #E6E1F0;box-shadow:0 10px 30px rgba(34,30,46,.16);font-weight:400}#jd-pop .hero .jqb b{display:block;font-size:12.5px;line-height:1.4;margin-bottom:3px}#jd-pop .jqb p{margin:0;font-size:12px;line-height:1.55;color:#4A4458;white-space:pre-line}#jd-pop .hero b{display:block;font-size:16px;line-height:1.45}#jd-pop .hero b em{font-style:normal;color:var(--rc)}
#jd-pop .hero small{display:block;color:#6F6981;font-size:12.5px;margin-top:3px}
#jd-pop .lnk{color:#221E2E;font-weight:700;border-bottom:1px solid #CFC9D9;line-height:1.3}
#jd-pop .h{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:800;color:#4A4558;margin:18px 0 8px}#jd-pop .h .r{margin-left:auto;font-weight:600;font-size:12px;color:#8C869C}
#jd-pop .strip{display:grid;grid-template-columns:repeat(var(--n,15),1fr);gap:3px}#jd-pop .cell{height:22px;border-radius:5px;background:#F1EEF6}#jd-pop .cell.src{outline:2px solid #221E2E;outline-offset:1px}#jd-pop .cell.mk{box-shadow:inset 0 -3px 0 #221E2E}
#jd-pop .axis{display:flex;justify-content:space-between;font-size:11.5px;color:#A9A4B5;margin-top:5px}
#jd-pop .pl{display:inline-flex;align-items:center;font-size:12px;font-weight:700;border-radius:999px;padding:3px 10px;color:var(--c);background:color-mix(in srgb,var(--c) 13%,#fff);white-space:nowrap}
#jd-pop .pl.g{--c:#2E7D57}#jd-pop .pl.d{--c:#221E2E}#jd-pop .pl.m{--c:#8C869C}
#jd-pop .pls{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
#jd-pop .it{padding:11px 13px;border-radius:14px;background:#F7F5FA;margin-bottom:8px}
#jd-pop .it .tp{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#jd-pop .it .tn{margin-left:auto;font-size:12px;color:#8C869C;font-weight:700}
#jd-pop .it .fx{color:#A9A4B5;font-size:18px;line-height:1;padding:0 0 0 8px}#jd-pop .it .q{font-size:13.5px;margin-top:6px;line-height:1.55;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
#jd-pop .jcard{border:1px solid #EEEBF3;border-radius:16px;padding:13px 14px;margin-top:10px}
#jd-pop .jcard .tp{display:flex;align-items:center;gap:6px;flex-wrap:wrap}#jd-pop .jcard .tp b{font-size:14.5px;margin-right:2px}
#jd-pop .rx{background:#F7F5FA;border-radius:12px;padding:11px 13px;margin-top:10px;font-size:13.5px;line-height:1.7;white-space:pre-wrap}#jd-pop .rx .t{font-weight:800}
#jd-pop .acts{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
#jd-pop .b{padding:7px 13px;border-radius:999px;border:1px solid #E6E1F0;font-size:12.5px;font-weight:700;color:#221E2E;background:#fff}#jd-pop .b.on{background:#221E2E;border-color:#221E2E;color:#fff}
#jd-pop .jrow{display:flex;align-items:center;gap:12px}#jd-pop .jrow .t{flex:1;min-width:0}#jd-pop .jrow .t b{display:block;font-size:14.5px}#jd-pop .jrow .t small{display:block;color:#6F6981;font-size:12.5px;line-height:1.5}
#jd-pop .sw{width:44px;height:26px;border-radius:13px;background:#D9D4E3;position:relative;flex:none;transition:background .15s}#jd-pop .sw::after{content:"";position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;transition:left .15s;box-shadow:0 1px 3px rgba(0,0,0,.15)}#jd-pop .sw.on{background:#221E2E}#jd-pop .sw.on::after{left:21px}
#jd-pop .sib{margin-top:8px}#jd-pop .sib>div{display:flex;gap:6px;align-items:center;padding:7px 0;border-top:1px solid #F1EEF6;font-size:13px}#jd-pop .sib>div:first-child{border-top:0}#jd-pop .sib .n{color:#8C869C;font-weight:600;flex:none}#jd-pop .sib .u{flex:1;min-width:0;overflow-wrap:anywhere}#jd-pop .sib .b{padding:5px 10px;flex:none}
#jd-pop .log{font-size:13px}#jd-pop .log>div{display:flex;gap:10px;padding:7px 0;border-top:1px solid #F1EEF6}#jd-pop .log>div:first-child{border-top:0}#jd-pop .log span{color:#8C869C;width:44px;flex:none;font-weight:700}
#jd-pop .ft{display:flex;gap:8px;padding:12px 16px 15px;border-top:1px solid #F1EEF6;flex:none}
#jd-pop .ft button{flex:1;text-align:center;padding:11px 0;border-radius:14px;font-weight:800;font-size:13.5px;border:1px solid #E6E1F0;color:#221E2E}#jd-pop .ft button.go{background:#221E2E;border-color:#221E2E;color:#fff}
#jd-pop .sn{display:block;width:100%;padding:10px 12px;border-radius:12px;background:#F7F5FA;margin-bottom:7px;font-size:14px;line-height:1.55}#jd-pop .sn.on{background:#FDECEA;box-shadow:inset 3px 0 0 #E5675A}
#jd-pop .wds{display:flex;flex-wrap:wrap;gap:5px;margin:-1px 0 10px 4px}#jd-pop .wds .b{padding:4px 10px;font-size:12px}#jd-pop .mc{border:1px solid #EEEBF3;border-radius:16px;padding:13px 14px;margin-bottom:10px}#jd-pop .mc.cur{border-color:#221E2E}
#jd-pop .mc .tp{display:flex;align-items:center;gap:6px}#jd-pop .mc .tp b{font-size:15px}#jd-pop .mc .tp .r{margin-left:auto;font-size:12px;color:#8C869C;white-space:nowrap}
#jd-pop .jbar{display:flex;align-items:center;gap:10px;margin-top:10px}#jd-pop .jbar i{flex:1;height:8px;border-radius:4px;background:#F1EEF6;overflow:hidden;display:block}#jd-pop .jbar i s{display:block;height:100%;background:#E5675A;border-radius:4px;text-decoration:none}#jd-pop .jbar b{font-size:14px;min-width:38px;text-align:right}
#jd-pop .mc p{margin:8px 0 0;font-size:13.5px;color:#4A4558;line-height:1.55}
#jd-pop .opt{display:flex;gap:6px;margin-top:8px}#jd-pop .opt button{flex:1;text-align:center;padding:9px 0;border-radius:11px;border:1px solid #E6E1F0;font-size:13px;font-weight:700;color:#7D778C}#jd-pop .opt button.on{border-color:#221E2E;color:#221E2E;box-shadow:inset 0 0 0 1px #221E2E}
#jd-pop .jkey{display:flex;gap:6px;margin-top:8px}#jd-pop .jkey input{flex:1;min-width:0;font:16px/1.4 inherit;padding:9px 12px;border:1px solid #E6E1F0;border-radius:11px;color:#221E2E;background:#fff}#jd-pop .jkey button{padding:0 14px;border-radius:11px;background:#221E2E;color:#fff;font-weight:700;font-size:13px;display:flex;align-items:center}
#jd-pop .jok{display:flex;align-items:center;gap:8px;padding:11px 13px;border-radius:14px;background:#E9F5EE;color:#2E7D57;font-weight:700;font-size:13.5px;margin-top:8px}
#jd-pop .jnote{font-size:12.5px;color:#6F6981;background:#F7F5FA;border-radius:12px;padding:10px 12px;margin-top:10px;line-height:1.55}
#jd-pop .small{font-size:13px;color:#6F6981;line-height:1.6}
#jd-pop .pg{display:flex;justify-content:center;gap:4px;margin-top:14px}#jd-pop .pg button{min-width:32px;height:32px;display:inline-flex;align-items:center;justify-content:center;border-radius:9px;font-size:13.5px;font-weight:700;color:#7D778C}#jd-pop .pg button.on{background:#221E2E;color:#fff}
#jd-pop .fl{display:flex;gap:6px;align-items:center;flex-wrap:wrap}#jd-pop .fl .sp{margin-left:auto}
#jd-toast{position:fixed;left:50%;top:18px;transform:translateX(-50%);z-index:2147483647;background:#221E2E;color:#fff;border-radius:14px;padding:10px 16px;font:600 13px/1.45 "Pretendard Variable",Pretendard,-apple-system,system-ui,sans-serif;max-width:calc(100vw - 32px);box-shadow:0 8px 24px rgba(34,30,46,.25)}
`;
(document.head || document.documentElement).appendChild(css);

const ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><g transform="translate(0 -.6)"><path d="M12 20.5s-7.5-4.6-7.5-10.3A4.2 4.2 0 0 1 12 7.6a4.2 4.2 0 0 1 7.5 2.6c0 5.7-7.5 10.3-7.5 10.3z"/><path d="M12 10.5v5M9.5 13h5"/></g></svg>';
const btn = document.createElement('button');
btn.type = 'button'; btn.id = 'jd-btn'; btn.setAttribute('aria-label', '조아닥'); btn.title = '조아닥'; btn.innerHTML = ICON;
const pop = document.createElement('div'); pop.id = 'jd-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', '조아닥');
let open = false, tab = 'dx', view = 'main', mark = null, wipeAsk = false;

function toast(t) {
  document.getElementById('jd-toast')?.remove();
  const d = document.createElement('div'); d.id = 'jd-toast'; d.textContent = t; document.body.appendChild(d);
  setTimeout(() => d.remove(), 3200);
}
function flashBtn() { btn.classList.remove('jd-flash'); void btn.offsetWidth; btn.classList.add('jd-flash'); setTimeout(() => btn.classList.remove('jd-flash'), 2500); }
function paintBtn() { // 빨간 점 대신: 처방전이 새로 생기거나 바뀌면 한 번(두 번 반짝) 번쩍
  const t = S ? currentRx().text : ''; if (!S) return;
  if (t && S.R.flashed !== hash(t)) { S.R.flashed = hash(t); saveRoom(); flashBtn(); }
}
function place() {
  if (!chatId()) { btn.remove(); if (open) closePop(); return; }
  const group = document.querySelector('button[aria-label="상황 추가"]')?.parentElement; if (!group) return;
  const cam = document.getElementById('jm-cap-btn'), prev = cam && cam.parentElement === group ? cam : null;
  // 입력창이 새로 그려지면 조아 카메라가 먼저 자리 잡게 1.5초 기다림(조아는 맨 끝 버튼 뒤에 붙어서, 먼저 들어가면 서로 밀어냄)
  if (group !== placeG) { placeG = group; placeAt = Date.now(); }
  if (!prev && Date.now() - placeAt < 1500) { if (btn.parentElement !== group) setTimeout(place, 1600 - (Date.now() - placeAt)); return; }
  if (btn.parentElement === group && (prev ? btn.previousElementSibling === prev : btn === group.lastElementChild)) return;
  const ref = group.querySelector('button[aria-label="상황 추가"]'), cs = getComputedStyle(ref), r = ref.getBoundingClientRect();
  btn.style.cssText = `width:${r.width}px;height:${r.height}px;border:${cs.borderTopWidth} solid ${cs.borderTopColor};color:${cs.color};background:${cs.backgroundColor}`;
  if (prev) prev.after(btn); else group.appendChild(btn);
}
let lastPath = location.pathname, placeT = 0, placeG = null, placeAt = 0;
new MutationObserver(ms => {
  if (placeT || ms.every(m => pop.contains(m.target) || m.target === btn)) return;
  placeT = setTimeout(() => {
    placeT = 0;
    if (location.pathname !== lastPath) { lastPath = location.pathname; S = null; B = null; mark = null; view = 'main'; if (open) closePop(); delete btn.dataset.dot; }
    place();
  }, 400);
}).observe(document.documentElement, { childList: true, subtree: true });

function posPop() {
  const r = btn.getBoundingClientRect(), W = innerWidth, bottom = Math.max(12, innerHeight - r.top + 10), h = Math.max(320, Math.min(600, r.top - 70)) + 'px';
  if (W < 640) Object.assign(pop.style, { left: '10px', right: '10px', width: 'auto', bottom: bottom + 'px', height: h });
  else Object.assign(pop.style, { left: Math.min(Math.max(12, r.left - 20), W - 402) + 'px', right: 'auto', width: '390px', bottom: bottom + 'px', height: h });
}
async function openPop() {
  open = true; btn.classList.add('on'); document.body.appendChild(pop); posPop();
  pop.innerHTML = head() + '<div class="bd"><p class="small">이 방을 읽는 중…</p></div>';
  try { await analyze(); if (BOARD && !B) boardLoad(); checkUpdate(); } catch (e) { pop.querySelector('.bd').innerHTML = '<p class="small">' + esc(e.message || '못 읽었어요') + '</p>'; return; }
  render();
}
function closePop() { open = false; mark = null; view = 'main'; wipeAsk = false; btn.classList.remove('on'); pop.remove(); }
function head() {
  if (view === 'mark' && mark) { const r = S.rs[S.rs.length - 1 - mark.back]; return `<div class="hd"><span class="ic">${ICON}</span><b>${esc(turnOf(r).replace(/ 답$/, ''))} 답</b><span class="sub">${esc(modelName(r.m))}</span><span style="margin-left:auto;display:flex;gap:4px"><button class="b" data-a="mback" ${mark.back >= Math.min(4, S.rs.length - 1) ? 'disabled' : ''}>‹</button><button class="b" data-a="mfwd" ${mark.back ? '' : 'disabled'}>›</button></span></div>`; }
  const sub = view === 'lang' ? '튄 글자 고치기' : view === 'share' ? '처방 모음에 올리기' : view === 'help' ? '사용법' : view === 'sib' ? '같은 캐릭터 방' : 'v' + VER;
  return `<div class="hd">${view === 'main' ? `<span class="ic">${ICON}</span>` : '<button class="bk" data-a="back" aria-label="뒤로">‹</button>'}<b>조아닥</b>${view === 'main' ? '<button class="q" data-a="help" aria-label="사용법">?</button>' : ''}${view === 'main' ? `<a class="sub" href="${RAW}" target="_blank" rel="noopener" title="눌러서 최신 판 받기">${sub}</a>` : `<span class="sub">${sub}</span>`}${hasUpdate() ? `<a class="up" href="${RAW}" target="_blank" rel="noopener" title="${esc(newVer)} 업데이트 받기">↑ ${esc(newVer)}</a>` : ''}<button class="x" data-a="close" aria-label="닫기">×</button></div>`
    + (view === 'main' ? `<div class="seg">${[['dx', '진단'], ['model', '모델'], ['board', '처방 모음'], ['set', '설정']].map(([k, l]) => `<button class="${tab === k ? 'on' : ''}" data-a="tab" data-v="${k}">${l}</button>`).join('')}</div>` : '');
}
const emph = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<em>$1</em>');
let tipAt = -1; // 지금 펼친 근거 번호
const whyTip = (label, i) => `<button class="jq${tipAt === i ? ' on' : ''}" data-a="tip" data-v="${i}">${label}</button>`;
const whyList = (s, why) => { const left = why.map((y, i) => ({ ...y, i })), used = []; String(s).replace(/\*\*(.+?)\*\*/g, (a, x) => { const k = left.findIndex(y => y.t === x || x.includes(y.t) || y.t.includes(x)); if (k >= 0) used.push({ x, ...left.splice(k, 1)[0] }); return a; }); return { used, left }; };
const emphWhy = (s, why) => { const { used, left } = whyList(s, why); let out = esc(s).replace(/\*\*(.+?)\*\*/g, (a, x) => { const u = used.find(y => esc(y.x) === x); return u ? whyTip(`<em>${x}</em>`, u.i) : `<em>${x}</em>`; });
  if (left.length) out += ' ' + whyTip('<span class="jqm">?</span>', left[0].i); return out; };
const noSet = t => String(t || '').replace(/(?:(?:캐릭터|인물)\s*)?설정/g, '이 방 앞쪽 모습');
const tipHtml = why => { const y = why[tipAt]; return y ? `<div class="jqb"><b>${esc(noSet(y.t))}</b><p>${esc(noSet(y.w))}</p></div>` : ''; };
const rxHtml = t => esc(t).split('\n').map(l => l.startsWith('#') ? `<span class="t">${l}</span>` : l.trim() && !/^[-※]/.test(l) ? '- ' + l : l).join('\n'); // 창에서 볼 때만 줄마다 - (넣는 처방엔 안 붙음)

const BOXK = ['이모티콘', '상태창']; // 여러 답에 걸친 버릇이라 이어진 답을 한 줄로 묶어 보여 줌
function boxKey(r, i, kind) {
  const a = S.rs[i - 1], b = S.rs[i - 2]; if (!a || !b) return '';
  if (kind === '이모티콘') return r.kao.find(k => a.kao.includes(k) && b.kao.includes(k)) || '';
  const k = Object.keys(r.box).find(k => a.box[k] === r.box[k] && b.box[k] === r.box[k]); return k ? boxLines(clean(r.raw)).find(l => l.startsWith(k)) || k : '';
}
function foundList(rs) { // 최근 15턴 · 이모티콘·상태창은 같은 것이 이어진 답끼리 묶음 · 다른 버릇은 답마다 따로
  const out = [];
  for (const x of rs.map((r, i) => ({ r, i })).slice(-15).filter(x => x.r.cats.length).reverse()) {
    const rest = x.r.cats.filter(k => !BOXK.includes(k));
    if (rest.length) out.push({ ...x, ks: rest, ids: [x.r.id] });
    for (const k of x.r.cats.filter(k => BOXK.includes(k))) {
      const w = boxKey(x.r, x.i, k), g = out.find(f => f.box === k && f.w === w && f.lo === x.i + 1);
      if (g) { g.lo = x.i; g.ids.push(x.r.id); } else out.push({ ...x, ks: [k], box: k, w, lo: x.i, ids: [x.r.id] });
    }
  }
  return out;
}
const spanTurns = (a, b) => { const x = turnOf(a), y = turnOf(b), m = /^(\d+)턴$/; return m.test(x) && m.test(y) ? x.replace('턴', '') + '~' + y : x + ' ~ ' + y; };
let fixOpen = false;
function checkHtml(d) { // 제작자 프롬(캐릭터 AI가 프롬 보고 답함) · 조아 고정 설정(진단 AI가 봄)
  const cs = [d?.chk && ['제작자 프롬', d.chk.ok, d.chk.say.replace(/^어긋남\s*·?\s*/, '')], d?.fix && ['조아 고정 설정', d.fix.ok, d.fix.w]].filter(Boolean);
  if (!cs.length) return '';
  return `<div class="pls" style="margin-top:6px">${cs.map(([n, ok]) => n === '조아 고정 설정' && d.fix.items?.length ? `<button class="pl" style="--c:${ok ? '#2E7D57' : '#D2546E'};border:0;cursor:pointer" data-a="fixq" aria-expanded="${fixOpen}">${n} ${ok ? '✓' : '✕'} ${fixOpen ? '▴' : '▾'}</button>` : `<span class="pl" style="--c:${ok ? '#2E7D57' : '#D2546E'}">${n} ${ok ? '✓' : '✕'}</span>`).join('')}</div>${fixOpen && d.fix?.items?.length ? `<div class="jnote" style="margin-top:6px">${d.fix.items.map(x => `<div><b style="color:${x.ok ? '#2E7D57' : '#D2546E'}">${x.ok ? '✓' : '✕'} ${esc(x.r)}</b>${x.w ? ` · ${esc(x.w)}` : ''}</div>`).join('')}</div>` : ''}${cs.filter(c => !c[1] && c[2]).map(([n, , w]) => `<small style="color:#D2546E">${n} · ${esc(w)}</small>`).join('')}`;
}
function dxHtml() {
  const rs = S.rs, R = S.R; if (!rs.length) return '<p class="small">아직 AI 답이 없어요.</p>';
  const d = R.diag, last5 = rs.slice(-5), bad5 = last5.filter(r => r.cats.length).length, fresh = d && rs.some(r => r.id === R.diagAt);
  const tone = bad5 >= 3 ? ['#FFF1EE', '#E5675A', '#F6DAD5'] : bad5 ? ['#FFF6EC', '#E0883A', '#F6E3CC'] : ['#EEF8F2', '#2E7D57', '#D3EADC'];
  const kinds = [...new Set(last5.flatMap(r => r.cats))];
  const warm = rs.length < WARM && !(d && fresh);
  const title = warm ? '성격 알아 가는 중이에요' : d && fresh && d.dx ? emphWhy(noSet(d.dx), (Array.isArray(d.why) ? d.why : []).map(y => ({ ...y, t: noSet(y.t) }))) : bad5 >= 3 ? '방이 굳는 중이에요' : bad5 ? '살짝 튀는 중이에요' : '지금은 괜찮아요';
  const fromR = d?.from && rs.find(r => r.id === d.from);
  let src = -1; for (let i = rs.length - 1; i >= Math.max(0, rs.length - 6); i--) { if (rs[i].cats.length) src = i; else if (src >= 0) break; }
  const strip = rs.slice(-15), off = rs.length - strip.length;
  const found = foundList(rs), fpn = Math.ceil(found.length / 5), fp = Math.max(0, Math.min(fi, fpn - 1));
  const rx = currentRx(), eff = rx.text && R.rxAt ? effectText() : '', effBad = /다시 걸린/.test(eff);
  const nums = shareNums();
  return `<div class="hero" style="--hb:${tone[0]};--rc:${tone[1]};--rb:${tone[2]};--p:${bad5 * 20}"><div class="ring"><span>${bad5}/5</span></div><div class="t"><b>${title}</b>${d && fresh && Array.isArray(d.why) ? tipHtml(d.why) : ''}
${checkHtml(d && fresh ? d : null)}<small>${fromR ? `${esc(turnOf(fromR))} 답부터 굳었어요 · <button class="lnk" data-a="goto" data-v="${fromR.id}">그 답 보기</button>` : (warm ? `처음 ${WARM}턴은 버릇을 안 봐요 · 지금 ${rs.length}턴` : `최근 5턴 중 ${bad5}턴에 버릇`)}${d && fresh ? ` · ${esc(d.turn)} AI 진단` : ''}</small>
${kinds.length ? `<div class="pls">${kinds.slice(0, 4).map(k => pill(k)).join('')}</div>` : ''}</div></div>
<div class="jcard"><div class="jrow"><div class="t"><b>자동 관리</b><small>버릇이 보이면 이 방에 맞는 처방전을 다음 메시지에 조용히 넣어요</small></div><button class="sw${rxOn ? ' on' : ''}" data-a="auto" role="switch" aria-checked="${rxOn}" aria-label="자동 관리"></button></div></div>
<div class="h">최근 ${strip.length}턴<span class="r">${aiBusy ? 'AI가 보는 중…' : canAI() ? '<button class="lnk" data-a="dxnow">지금 AI 진단</button>' : '<button class="lnk" data-a="tab" data-v="set">AI 진단 켜기</button>'}</span></div>
<div class="strip" style="--n:${strip.length}">${strip.map((r, j) => `<div class="cell${off + j === src ? ' src' : ''}${R.marks[r.id] ? ' mk' : ''}" style="${r.cats.length ? 'background:' + col(r.cats[0]) + 'C0' : ''}" title="${esc(turnOf(r) + ' ' + r.cats.map(k => CATS[k]).join(', '))}"></div>`).join('')}</div>
<div class="axis"><span>${esc(turnOf(strip[0]))}</span><span>색칠된 칸 = 버릇 나온 답</span><span>${esc(turnOf(strip[strip.length - 1]))}</span></div>
<div class="h">처방전${rx.text && R.rxCheck?.ok ? '<span class="pl g" title="캐릭터 AI가 제작자 프롬과 맞는대요">제작자 프롬 ✓</span>' : rx.text && R.rxAsk ? '<span class="pl m">다음 답에서 프롬 확인</span>' : ''}${rx.text && R.back && !R.rxPin ? `<span class="pl d">되풀이 ${R.back}번 · 더 오래 넣어요</span>` : ''}${rx.text ? (R.rxPin ? '<span class="pl d">고정</span>' : rxOn ? '<span class="pl g">넣는 중</span>' : '<span class="pl m">자동 꺼짐</span>') : ''}${eff ? `<span class="r"><span class="pl" style="--c:${effBad ? '#E5675A' : '#2E7D57'}">${esc(eff.replace('넣은 뒤 ', ''))}</span></span>` : ''}</div>
${rx.text ? `<div class="rx" style="margin-top:0">${rxHtml(rx.text)}</div>
<div class="acts">${rx.from === 'ai' ? `<button class="b" data-a="pin">${R.rxPin ? '고정 풀기' : '고정하기'}</button>${BOARD ? '<button class="b" data-a="share">올리기</button>' : ''}` : '<span class="small">기본 처방 · AI 진단을 켜면 이 방 인물 이름을 넣어서 써요</span>'}</div>` : `<p class="small" style="margin:0">버릇이 보이면 이 방에 맞는 처방전이 여기 생겨요.</p>`}
${R.undo?.id && rs.slice(-15).some(r => r.id === R.undo.id) ? `<div class="acts" style="margin-top:10px"><button class="b" data-a="undo">${esc(turnOf(rs.find(r => r.id === R.undo.id)))} 튄 글자 고친 거 되돌리기</button></div>` : ''}${found.length ? `<div class="h">찾은 것<span class="r">${found.length}개</span></div>${found.slice(fp * 5, fp * 5 + 5).map(({ r, ks, box, w, lo, ids }) => { const it = !box && (R.diag?.items || []).find(x => x.id === r.id && ks.includes(x.k)); const q = box ? `${w || CATS[box]} · ${ids.length + 2}답 연속 ${box === '이모티콘' ? '같은 이모티콘' : '같은 상태창'}` : it?.q || r.ss.find(s => sentCats(s, s === r.ss[r.ss.length - 1]).some(k => ks.includes(k))) || r.ss[r.ss.length - 1] || ''; return `<div class="it"><div class="tp">${ks.slice(0, 3).map(k => pill(k)).join('')}<span class="tn">${esc(box ? spanTurns(rs[Math.max(0, lo - 2)], r) : turnOf(r))}</span><button class="fx" data-a="fdel" data-v="${ids.join(',')}"${box ? ` data-k="${box}"` : ''} aria-label="버릇 아님 · 빼기">×</button></div><div class="q">${esc(q)}</div>${ks.includes('외국어') ? `<div class="acts" style="margin-top:6px"><button class="b" data-a="lang" data-v="${r.id}">뜻 보고 고치기</button></div>` : ''}</div>`; }).join('')}${fpn > 1 ? `<div class="pg" style="margin-top:4px">${Array.from({ length: fpn }, (_, i) => `<button class="${i === fp ? 'on' : ''}" data-a="fp" data-v="${i}">${i + 1}</button>`).join('')}</div>` : ''}` : ''}
${sibRow()}
${(R.hist || []).length > 1 ? `<div class="h">지난 진단</div><div class="log">${R.hist.slice(1, 5).map(h => `<div><span>${esc(h.t)}</span>${esc(h.dx)}</div>`).join('')}</div>` : ''}`;
}
const SIB_NOTE = '다른 방들과 비교한 짐작이라 틀릴 수 있어요(시작 설정·찐빠 방 차이) · 성격은 캐릭터 AI의 프롬 확인이 더 정확해요.';
let sibQ = false;
function sibVerdict() { // 마지막 AI 진단이 다른 방과 비교한 결과 · 없으면 진단 누르라고
  const d = S.R.diag, used = sibRooms().length; if (used < SIB_MIN) return '';
  if (!d?.sib) return `<div class="jnote">비교 전 · ${canAI() ? '<button class="lnk" data-a="dxnow">지금 비교</button>' : '<button class="lnk" data-a="tab" data-v="set">AI 진단 켜기</button>'}</div>`;
  const c = { '잘 뽑힘': '#2E7D57', '무난': '#8C869C', '찐빠 의심': '#D2546E' }[d.sib.v];
  return `<div class="jnote"><span class="pl" style="--c:${c}">${esc(d.sib.v)}</span> ${esc(d.sib.w)}${d.sib.same ? `<br><b>공통</b> ${esc(d.sib.same)}` : ''}${d.sib.diff ? `<br><b>이 방만</b> ${esc(d.sib.diff)}` : ''}</div>`;
}
function sibRow() {
  const k = charKey(); if (!k) return '';
  const all = LS.get(SIBK, {})[k] || {}, used = sibRooms().length, star = Object.values(all).filter(v => v.g).length;
  return `<div class="jcard"><div class="jrow"><div class="t"><b>같은 캐릭터 방 <button class="jqm" style="cursor:pointer" data-a="sibq" aria-label="같은 캐릭터 방 설명" aria-expanded="${sibQ}">?</button></b><small>${used >= SIB_MIN ? `${used}개와 비교 중` : `비교는 ${SIB_MIN}개부터 · 지금 ${used}개`}${star ? ` · ★ ${star}` : ''}${all[S.c]?.g ? ' · 이 방 ★' : ''}</small></div><button class="b" data-a="sibview">보기</button></div>${sibVerdict()}${sibQ ? `<div class="jnote">${SIB_NOTE}</div>` : ''}</div>`;
}
function sibHtml() { // 같은 캐릭터 방: 이 방 ★ · 다른 방 목록(★ / 빼기 / 열기)
  const k = charKey(); if (!k) return '';
  const me = (LS.get(SIBK, {})[k] || {})[S.c], others = sibAll(), useIds = new Set(sibRooms().map(([id]) => id)), used = useIds.size, forks = {};
  for (const [, v] of me ? [['', me], ...others] : others) forks[sibFork(v)] = (forks[sibFork(v)] || 0) + 1;
  const meBtn = S.rs.length < WARM ? `<span class="small">${WARM}턴부터 표시할 수 있어요</span>` : `<button class="b${me?.g ? ' on' : ''}" data-a="sgood" aria-pressed="${!!me?.g}">${me?.g ? '★ 잘 뽑힌 방' : '이 방 잘 뽑혔어요'}</button>`;
  return `${sibVerdict()}<p class="small" style="margin:0 0 8px">참고용 <button class="jqm" style="cursor:pointer" data-a="sibq" aria-label="같은 캐릭터 방 설명" aria-expanded="${sibQ}">?</button> · ${used >= SIB_MIN ? `${used}개와 비교` : `${used}개 · ${SIB_MIN}개부터 비교`} · ${sibBusy ? '보관함 읽는 중…' : '<button class="lnk" data-a="sibscan">다시 읽기</button>'}</p>${sibQ ? `<div class="jnote" style="margin:0 0 10px">${SIB_NOTE} 30턴 넘은 방 중 ★ 먼저, 최근 순 10개 · 분기는 하나만.</div>` : ''}
<div class="acts" style="margin-top:0">${meBtn}</div>
${others.length ? `<div class="sib">${others.map(([id, v], i) => `<div><b class="n">${i + 1}번</b><div class="u">${useIds.has(id) ? '<span class="pl g">비교에 씀</span> ' : ''}${forks[sibFork(v)] > 1 ? `<span class="pl m">분기 · 같은 갈래 ${forks[sibFork(v)]}개${me && sibFork(me) === sibFork(v) ? ' · 이 방 갈래' : ''}</span> ` : ''}${v.g ? (v.bad >= SIB_BAD ? '<span class="pl d">★ 골랐는데 앞쪽 버릇 많음</span> ' : '<span class="pl g">★ 잘 뽑힘</span> ') : v.x ? '<span class="pl m">뺌</span> ' : v.bad >= SIB_BAD ? '<span class="pl d">찐빠 의심 · 빠짐</span> ' : ''}${v.n ? `${v.n}턴${v.full ? '' : '+'} · ` : ''}${esc((v.u || '시작 모름').slice(0, 40))}</div><button class="b${v.g ? ' on' : ''}" data-a="sibg" data-v="${esc(id)}" aria-label="잘 뽑힌 방">★</button><button class="b" data-a="sibx" data-v="${esc(id)}">${v.x ? '넣기' : '빼기'}</button>${v.p ? `<a class="lnk" href="${esc(v.p)}">열기</a>` : ''}</div>`).join('')}</div>` : `<p class="small" style="margin:6px 0 0">${sibBusy ? '찾는 중…' : '30턴 넘은 방이 아직 없어요'}</p>`}`;
}
function markHtml() {
  const r = S.rs[S.rs.length - 1 - mark.back];
  const wordsOf = g => [...new Set(g.join(' ').split(/\s+/).map(w => w.replace(/^[^가-힣A-Za-z0-9]+|[^가-힣A-Za-z0-9]+$/g, '')).filter(w => w.length >= 2))];
  return `<p class="small" style="margin:0 0 10px">거슬린 문장을 톡 눌러요 · 낱말만 싫으면 아래에 뜨는 낱말도 골라요</p>${r.sg.map((g, i) => `<button class="sn${mark.sel.has(i) ? ' on' : ''}" data-a="sg" data-v="${i}">${g.map(esc).join('<br>')}</button>${mark.sel.has(i) ? `<div class="wds">${wordsOf(g).map(w => `<button class="b${mark.words.has(w) ? ' on' : ''}" data-a="wd" data-v="${esc(w)}">${esc(w)}</button>`).join('')}</div>` : ''}`).join('')}`;
}
let mScope = 'room', fi = 0;
let newVer = LS.get('newVer', '');
const verNum = v => String(v).split('.').reduce((a, n) => a * 1000 + (+n || 0), 0);
const hasUpdate = () => verNum(newVer) > verNum(VER);
async function checkUpdate() { // 6시간에 한 번만 깃허브 판 번호를 봄
  if (Date.now() - LS.get('verAt', 0) < 6 * 3600e3) return;
  LS.set('verAt', Date.now());
  try { newVer = ((await (await fetch(RAW, { cache: 'no-store' })).text()).match(/@version\s+([\d.]+)/) || [])[1] || ''; LS.set('newVer', newVer); if (open) render(); } catch (_) {}
}
function modelHtml() {
  const st = modelStats(mScope === 'room' ? new Set(S.list.map(m => m._id)) : null), cur = S.rs[S.rs.length - 1]?.m, hb = LS.get('habit', {});
  const seg = `<div class="opt" style="margin:0 0 12px"><button class="${mScope === 'room' ? 'on' : ''}" data-a="mscope" data-v="room">이 방</button><button class="${mScope === 'all' ? 'on' : ''}" data-a="mscope" data-v="all">내 방 전체</button></div>`;
  if (!st.length) return seg + '<p class="small">아직 기록이 없어요.</p>';
  const list = [...st.filter(s => s.m === cur), ...st.filter(s => s.m !== cur)].slice(0, 6);
  return seg + `<p class="small" style="margin:0 0 10px">${mScope === 'room' ? '이 방 최근 답만 · 방마다 버릇이 달라서 따로 봐요' : '내가 연 방들을 다 합친 거예요'}</p>` + list.map(s => { const p = Math.round(100 * s.bad / Math.max(1, s.n)); return `<div class="mc${s.m === cur ? ' cur' : ''}"><div class="tp"><b>${esc(modelName(s.m))}</b>${s.m === cur ? '<span class="pl g">지금</span>' : ''}<span class="r">답 ${s.n}${s.u ? ` · 거슬림 ${s.u}` : ''}</span></div>
<div class="jbar"><i><s style="width:${Math.min(100, p)}%"></s></i><b>${p}%</b></div>
${s.n < 10 ? '<p>아직 답이 적어서 보는 중이에요.</p>' : `${s.top.length ? `<div class="pls">${s.top.map(([k, v]) => pill(k, ' ' + Math.round(100 * v / s.n) + '%')).join('')}</div>` : '<p>눈에 띄는 버릇 없음 👍</p>'}`}</div>`; }).join('');
}
function boardHtml() {
  if (!BOARD) return '<div class="jnote" style="margin-top:0">게시판 준비 중이에요 · 곧 열려요</div>';
  if (!B && !bBusy) { boardLoad(); return '<p class="small">불러오는 중…</p>'; }
  if (B?.err) return '<p class="small">게시판을 못 불러왔어요</p><div class="acts"><button class="b" data-a="breload">다시</button></div>';
  const cur = S.rs[S.rs.length - 1]?.m, byM = {};
  for (const x of (B?.st || []).filter(x => x.k !== '모순' && /.v3$/.test(x.m)).map(x => ({ ...x, m: x.m.slice(0, -3) }))) { const o = byM[x.m] || (byM[x.m] = { n: 0, k: {} }); if (x.k === '_n') o.n += x.c; else o.k[x.k] = (o.k[x.k] || 0) + x.c; }
  const sm = cur && byM[cur], top3 = sm ? Object.entries(sm.k).sort((a, b) => b[1] - a[1]).slice(0, 4) : [];
  const liked = LS.get('liked', {}), pages = B?.pages || 1, p = B?.p || 1, lo = Math.max(1, Math.min(p - 2, pages - 4)), hi = Math.min(pages, lo + 4);
  return `<div class="jcard" style="margin-top:0"><div class="tp"><b>${esc(modelName(cur))}</b><span class="small">랙시들 방에서 자주 잡힌 버릇</span></div>
<div class="pls">${top3.length && sm.n ? top3.map(([k, c]) => pill(k, ' ' + Math.round(100 * c / sm.n) + '%')).join('') : '<span class="small">아직 모인 숫자가 없어요 · 설정에서 「모델 버릇 통계에 보태기」를 켠 사람들 것이 모여요</span>'}</div></div>
<div class="h"><span class="fl one"><button class="b${bq.m === 'cur' ? ' on' : ''}" data-a="bm" data-v="cur">이 모델</button><button class="b${bq.m === 'all' ? ' on' : ''}" data-a="bm" data-v="all">전체</button><button class="b${bq.m === 'mine' ? ' on' : ''}" data-a="bm" data-v="mine">내가 올린 것</button><button class="b sp" data-a="bs" data-v="${bq.s === 'like' ? 'new' : 'like'}" title="눌러서 순서 바꾸기">${bq.s === 'like' ? '추천순' : '최신순'} ⇅</button></span></div>
${bq.m === 'mine' ? mineHtml() : bBusy ? '<p class="small">불러오는 중…</p>' : (B?.rx || []).length ? B.rx.map(x => { const [w, body] = splitWhen(x.t); return `<div class="jcard"><div class="tp"><b>${esc(modelName(x.m))}</b>${x.k.slice(0, 3).map(k => pill(k)).join('')}${w ? `<button class="jqm" style="margin-left:auto;cursor:pointer" data-a="bwhen" data-v="${esc(x.id)}" aria-label="어떤 때 쓰는지">?</button>` : ''}</div>
${w && bWhen === x.id ? `<div class="jnote" style="margin-top:8px"><b>어떤 때 쓰나</b><br>${esc(w)}</div>` : ''}<div class="pls"><span class="pl" style="--c:#2E7D57">${x.n >= 3 ? `${x.b}% → ${x.a}% · ${x.n}턴` : '효과 기록 전'}</span></div>
<div class="rx">${rxHtml(body)}</div>
<div class="acts"><button class="b" data-a="bcopy" data-v="${esc(x.id)}">복사</button><button class="b" data-a="buse" data-v="${esc(x.id)}">이 방에 쓰기</button><button class="b${liked[x.id] ? ' on' : ''}" style="margin-left:auto" data-a="blike" data-v="${esc(x.id)}" aria-pressed="${!!liked[x.id]}">추천 ${x.l}</button>${LS.get('admin', '') ? `<button class="b" data-a="adel" data-v="${esc(x.id)}">지우기</button>` : ''}</div></div>`; }).join('') : '<p class="small">아직 올라온 처방전이 없어요.</p>'}
${pages > 1 && bq.m !== 'mine' ? `<div class="pg">${p > 1 ? `<button data-a="bp" data-v="${p - 1}">‹</button>` : ''}${Array.from({ length: hi - lo + 1 }, (_, i) => lo + i).map(n => `<button class="${n === p ? 'on' : ''}" data-a="bp" data-v="${n}">${n}</button>`).join('')}${p < pages ? `<button data-a="bp" data-v="${p + 1}">›</button>` : ''}</div>` : ''}`;
}
const WHEN = '언제: '; // 올린 처방전 첫 줄 · 어떤 때 쓰는 건지
const splitWhen = t => { t = String(t); if (!t.startsWith(WHEN)) return ['', t]; const n = t.indexOf('\n'); return n < 0 ? [t.slice(WHEN.length), ''] : [t.slice(WHEN.length, n), t.slice(n + 1)]; };
let bWhen = '', mDel = -1;
function mineHtml() {
  const mine = LS.get('mine', []);
  if (!mine.length) return '<p class="small">아직 올린 처방전이 없어요 · 써 보고 마음에 들면 진단 탭 처방전 카드에서 [올리기]</p>';
  return '<p class="small" style="margin:0 0 8px">이 기기에서 올린 것만 보여요</p>' + mine.map((x, i) => { const [w, body] = splitWhen(x.t); return `<div class="jcard"><div class="tp"><b>${esc(modelName(x.m))}</b>${(x.k || []).slice(0, 3).map(k => pill(k)).join('')}<span class="small" style="margin-left:auto">${new Date(x.at).toLocaleDateString()}</span></div>${w ? `<div class="jnote" style="margin-top:8px"><b>어떤 때 쓰나</b><br>${esc(w)}</div>` : ''}<div class="rx">${rxHtml(body)}</div><div class="acts"><button class="b" data-a="mcopy" data-v="${i}">복사</button><button class="b" data-a="muse" data-v="${i}">이 방에 쓰기</button><button class="b" style="margin-left:auto" data-a="mdel" data-v="${i}">${mDel === i ? '한 번 더 누르면 지워요' : '지우기'}</button></div></div>`; }).join('');
}
function shareHtml() {
  const nums = shareNums(), t = anon(S.R.rx || ''), when = anon(String(S.R.diag?.dx || '').replace(/\*\*/g, '')).slice(0, 120);
  return `<div class="h" style="margin-top:0">어떤 때 쓰는 건지</div><textarea class="jw" data-k="when" rows="2" maxlength="120" placeholder="예: {{char}}가 자꾸 양자택일로 끝낼 때">${esc(when)}</textarea>
<div class="h">이렇게 올라가요</div><div class="rx" style="margin-top:0">${rxHtml(t)}</div>
<div class="pls"><span class="pl d">${esc(modelName(S.R.diag?.model))}</span>${nums ? `<span class="pl" style="--c:#2E7D57">넣기 전 ${nums.b}% → 넣은 뒤 ${nums.a}% · ${nums.n}턴</span>` : '<span class="pl m">효과는 아직 몰라요 · 써 본 뒤 올리면 숫자가 붙어요</span>'}</div>
<div class="jnote">인물 이름은 {{char}}, 유저 이름은 {{user}}로 바뀌어요 · 「어떤 때」 한 줄·처방전·모델·숫자만 올라가요 · 이름이 남아 있으면 고치거나 올리지 마세요</div>`;
}
function setHtml() {
  const mode = aiMode(), own = String(LS.get('key', '')).trim(), m = aiModelNow(), won = wonPer();
  const stOk = /^잘 돼요|쓸 수 있어요/.test(aiSt);
  return `<div class="jcard" style="margin-top:0">
<div class="tp"><b>AI 진단</b><span class="small">낱말 검사로 못 잡는 버릇까지 AI가 봐요</span></div>
<div class="h" style="margin-top:12px">Gemini · Vertex 키${own ? `<span class="pl ${isVertex(own) ? "d" : "g"}" style="margin-left:4px">${isVertex(own) ? "Vertex" : "Gemini"}</span>` : ""}</div>
<div class="jkey" style="margin-top:0"><input type="password" data-k="key" placeholder="AIza… 또는 AQ.…" value="${esc(own)}" autocomplete="off" spellcheck="false"><button data-a="peek" style="background:#fff;color:#221E2E;border:1px solid #E6E1F0">보기</button><button data-a="keysave">저장</button></div>
<p class="small" style="margin:6px 0 0">Gemini 키(AIza…)는 Google AI Studio, Vertex 키(AQ.…)는 구글 클라우드 콘솔에서 받아요 · 키 모양으로 알아서 골라요 · 한 번 저장하면 이 브라우저에 계속 남아요(기기마다 따로)</p>
<div class="h">모델</div><select data-k="model" style="width:100%;font:15px/1.4 inherit;padding:9px 10px;border:1px solid #E6E1F0;border-radius:11px;background:#fff;color:#221E2E">${OWN_MODELS.map(([id, n]) => `<option value="${esc(id)}"${id === m ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>
<p class="small" style="margin:6px 0 0">진단 한 번에 약 ${won}원</p>
<div class="jrow" style="margin-top:12px"><div class="t"><small style="color:${aiSt ? (stOk ? '#2E7D57' : aiSt === '확인하는 중…' ? '#6F6981' : '#D2546E') : '#6F6981'};font-weight:700">${esc(aiSt || (own ? '저장됨 · 아직 확인 안 함' : '키를 넣어 주세요'))}</small></div><button class="b" data-a="aitest" ${canAI() ? '' : 'disabled'}>연결 테스트</button></div>
</div>
${spendHtml()}
<div class="jcard"><div class="tp"><b>언제 볼까요?</b></div>
<div class="opt">${[['off', '끄기'], ['tap', '누를 때만'], ['auto', '3턴마다']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-a="mode" data-v="${k}">${l}</button>`).join('')}</div>
<p class="small" style="margin:8px 0 0">3턴마다는 자동 관리가 켜져 있을 때만 돌아요 · 거슬린 문장을 알려 주면 그때도 봐요</p></div>
${BOARD ? `<div class="jcard"><div class="jrow"><div class="t"><b>모델 버릇 통계에 보태기</b><small>찾은 버릇 종류와 개수만 보내요(예: 울트라챗 · 반복 2) · 대화 글은 안 보내요 · 모이면 처방 모음 탭 맨 위에 모델별로 나와요</small></div><button class="sw${LS.get('shareStats', true) ? ' on' : ''}" data-a="sst" role="switch" aria-label="모델 버릇 통계에 보태기"></button></div></div>` : ''}
${BOARD ? `<div class="jcard"><div class="tp"><b>관리자</b><span class="small">처방 모음 글 지우기 · 비번은 Apps Script의 ADMIN</span></div><div class="jkey" style="margin-top:6px"><input type="password" data-k="admin" placeholder="관리자 비번" value="${esc(LS.get('admin', ''))}" autocomplete="off" spellcheck="false"><button data-a="adminsave">저장</button></div></div>` : ''}
<div class="jcard"><div class="jrow"><div class="t"><b>기록 지우기</b><small>모델 기록·거슬린 문장·이 브라우저의 진단 · 키는 안 지워요</small></div><button class="b${wipeAsk ? ' on' : ''}" data-a="wipe">${wipeAsk ? '정말 지우기' : '지우기'}</button></div></div>`;
}
function helpHtml() {
  const row = (t, d) => `<div class="it"><b style="font-size:14px">${t}</b><div class="small" style="margin-top:3px">${d}</div></div>`;
  return row('자동 관리', '켜 두면 버릇이 보일 때 이 방에 맞는 처방전을 다음 메시지에 숨겨서 넣어요. 캐릭터 프롬이 늘 먼저예요.')
    + row('👎 거슬린 문장', '거슬린 문장을 톡 눌러 알려 주면 다음 진단과 처방전에 반영돼요.')
    + row('AI 진단', '설정에 Gemini 키를 넣으면 낱말 검사로 못 잡는 버릇까지 봐요.')
    + row('컴·폰 같이 쓰기', '처방전은 방을 열면 알아서 따라와요 · 이미 넣고 있는 처방전은 어느 기기에서 보내도 그대로 들어가요.<br>진단·찾은 것은 기기마다 따로라 다르게 보일 수 있어요 · 다른 기기에선 「지금 AI 진단」을 한 번 눌러 주세요.<br>키와 설정도 기기마다 따로예요.')
    + `<p class="small" style="margin:12px 2px 0">지금 판 v${VER}${hasUpdate() ? ` · <a class="lnk" href="${RAW}" target="_blank" rel="noopener" style="text-decoration:none">${esc(newVer)} 업데이트 받기</a>` : ' · 최신이에요'}</p>`;
}
function foot() {
  if (view === 'help' || view === 'sib') return '';
  if (view === 'mark') return `<div class="ft"><button data-a="mcancel">취소</button><button class="go" data-a="msave">${mark.sel.size ? `알려 주기 · ${mark.sel.size}곳` : '알려 주기'}</button></div>`;
  if (view === 'share') return '<div class="ft"><button data-a="back">취소</button><button class="go" data-a="sharego">올리기</button></div>';
  if (view === 'lang') return `<div class="ft"><button data-a="back">취소</button>${lang && !lang.busy && lang.list.length ? '<button class="go" data-a="langgo">넣기</button>' : ''}</div>`;
  if (tab !== 'dx') return '';
  return `<div class="ft"><button data-a="mark">👎 거슬린 문장</button></div>`;
}
function render() {
  if (!open || !S) return;
  const y = pop.querySelector('.bd')?.scrollTop || 0, same = pop.dataset.v === tab + view;
  pop.innerHTML = head() + '<div class="bd">' + (view === 'mark' ? markHtml() : view === 'lang' ? langHtml() : view === 'share' ? shareHtml() : view === 'help' ? helpHtml() : view === 'sib' ? sibHtml() : tab === 'dx' ? dxHtml() : tab === 'model' ? modelHtml() : tab === 'board' ? boardHtml() : setHtml()) + '</div>' + foot();
  pop.dataset.v = tab + view; if (same) pop.querySelector('.bd').scrollTop = y; posPop();
}

btn.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); open ? closePop() : openPop(); });
document.addEventListener('pointerdown', e => { if (open && !pop.contains(e.target) && !btn.contains(e.target)) closePop(); }, true);
document.addEventListener('keydown', e => { if (open && e.key === 'Escape') closePop(); });
addEventListener('resize', () => { if (open) posPop(); });
pop.addEventListener('change', e => { if (e.target.dataset?.k === 'model') { LS.set('aiModel', e.target.value); aiSt = ''; render(); } });
const selOf = (r, old) => new Set(old ? r.sg.map((g, i) => g.every(p => old.s.includes(p)) ? i : -1).filter(i => i >= 0) : []);
pop.addEventListener('click', async e => {
  const t = e.target.closest('[data-a]'); if (!t) return;
  const a = t.dataset.a, v = t.dataset.v;
  if (a !== 'wipe') wipeAsk = false;
  if (a === 'close') return closePop();
  if (a !== 'tip') tipAt = -1;
  if (a !== 'mdel') mDel = -1;
  if (a === 'tab') { tab = v; view = 'main'; pop.querySelector('.bd').scrollTop = 0; }
  else if (a === 'auto') { rxOn = !rxOn; LS.set('rx', rxOn); toast(rxOn ? '자동 관리를 켰어요 · 다음 메시지부터 처방전을 넣어요' : '자동 관리를 껐어요'); if (rxOn) maybeDiagnose(); }
  else if (a === 'dxnow') diagnose('manual');
  else if (a === 'sgood' || a === 'sibg' || a === 'sibx') {
    if (a === 'sgood' && S.rs.length >= WARM) keepSib(S.c, sibMe());
    const all = LS.get(SIBK, {}), y = all[charKey()]?.[a === 'sgood' ? S.c : v];
    if (!y) toast('이 방 대사가 아직 부족해요');
    else { if (a === 'sibx') { y.x = y.x ? 0 : 1; if (y.x) y.g = 0; } else { y.g = y.g ? 0 : 1; if (y.g) y.x = 0; } LS.set(SIBK, all); if (a === 'sgood') toast(y.g ? '잘 뽑힌 방으로 표시했어요 · 같은 캐릭터 다른 방 진단 때 기준으로 더 무겁게 봐요' : '표시를 뺐어요'); }
  }
  else if (a === 'pin') { S.R.rxPin = !S.R.rxPin; saveRoom(); toast(S.R.rxPin ? '이 처방전을 고정했어요 · 진단이 바뀌어도 그대로 넣어요' : '고정을 풀었어요'); }
  else if (a === 'goto') { const el = document.querySelector(`[data-message-id="${CSS.escape(v)}"],[data-message-group-id="${CSS.escape(v)}"]`); if (el) { closePop(); el.scrollIntoView({ behavior: 'smooth', block: 'center' }); } else toast('화면에 그 답이 없어요 · 위로 올려서 불러온 뒤 다시 눌러 주세요'); return; }
  else if (a === 'mark') { const r = S.rs[S.rs.length - 1]; mark = { back: 0, sel: selOf(r, S.R.marks[r.id]), words: new Set(S.R.marks[r.id]?.w || []) }; view = 'mark'; }
  else if (a === 'mback' || a === 'mfwd') { mark.back += a === 'mback' ? 1 : -1; const r = S.rs[S.rs.length - 1 - mark.back]; mark.sel = selOf(r, S.R.marks[r.id]); mark.words = new Set(S.R.marks[r.id]?.w || []); }
  else if (a === 'wd') { mark.words.has(v) ? mark.words.delete(v) : mark.words.add(v); }
  else if (a === 'sg') { const i = +v; mark.sel.has(i) ? mark.sel.delete(i) : mark.sel.add(i); }
  else if (a === 'mcancel' || a === 'back') { view = 'main'; mark = null; lang = null; }
  else if (a === 'msave') {
    const r = S.rs[S.rs.length - 1 - mark.back], ss = [...mark.sel].sort((x, y) => x - y).flatMap(i => r.sg[i]);
    if (ss.length) {
      const cs = [...new Set(ss.flatMap(s => sentCats(s, s === r.ss[r.ss.length - 1])))];
      S.R.marks[r.id] = { s: ss, w: [...mark.words].filter(x => ss.some(y => y.includes(x))) }; saveRoom();
      const user = LS.get('user', {}); user[r.id] = { m: r.m, c: cs.length ? cs : ['기타'], by: 'mark' }; LS.set('user', capObj(user, 3000));
    } else { delete S.R.marks[r.id]; saveRoom(); }
    view = 'main'; mark = null;
    if (ss.length && canAI() && aiMode() !== 'off') { toast('알려 줬어요 · AI가 왜 거슬렸는지 보고 처방전을 고쳐요'); diagnose('manual'); } else if (ss.length) toast('알려 줬어요 · 다음 진단과 처방전에 반영돼요');
  }
  else if (a === 'tip') tipAt = tipAt === +v ? -1 : +v;
  else if (a === 'lang') { if (!canAI()) { toast('뜻 보기는 키가 있어야 해요 · 설정을 봐 주세요'); return; } return langOpen(v); }
  else if (a === 'undo') { t.setAttribute('disabled', ''); return undoFix(); }
  else if (a === 'langgo') { t.setAttribute('disabled', ''); return langFix(); }
  else if (a === 'mode') LS.set('aiMode', v);
  else if (a === 'mscope') mScope = v;
  else if (a === 'fp') fi = +v;
  else if (a === 'help') view = 'help';
  else if (a === 'sibq') sibQ = !sibQ;
  else if (a === 'fixq') fixOpen = !fixOpen;
  else if (a === 'sibscan') scanSibs(true);
  else if (a === 'sibview') { view = 'sib'; pop.querySelector('.bd').scrollTop = 0; }
  else if (a === 'fdel' && t.dataset.k) { // 묶은 줄의 ×: 그 답들에서 이 버릇만 뺌
    const k = t.dataset.k, auto = LS.get('auto', {}), nok = S.R.nok || (S.R.nok = {});
    for (const id of v.split(',')) { nok[id] = [...new Set([...(nok[id] || []), k])]; const r = S.rs.find(x => x.id === id); if (r) r.cats = r.cats.filter(c => c !== k); if (auto[id]) auto[id].c = auto[id].c.filter(c => c !== k); }
    LS.set('auto', auto); saveRoom(); paintBtn(); toast('버릇이 아닌 걸로 뺐어요');
  }
  else if (a === 'fdel') { (S.R.ok || (S.R.ok = {}))[v] = 1; const r = S.rs.find(x => x.id === v); if (r) r.cats = []; const auto = LS.get('auto', {}); if (auto[v]) { auto[v].c = []; LS.set('auto', auto); } saveRoom(); paintBtn(); toast('버릇이 아닌 걸로 뺐어요'); }
  else if (a === 'adminsave') { const k = pop.querySelector('input[data-k="admin"]')?.value.trim() || ''; LS.set('admin', k); toast(k ? '관리자 비번을 저장했어요 · 처방 모음 글마다 지우기가 생겨요' : '관리자 비번을 지웠어요'); }
  else if (a === 'adel') { // 화면에서 먼저 빼고(기다림 없음) 서버엔 뒤에서 · 안 되면 알림
    if (B?.rx) B.rx = B.rx.filter(x => x.id !== v); LS.set('bcache', {});
    fetch(BOARD + '?a=del&id=' + encodeURIComponent(v) + '&admin=' + encodeURIComponent(LS.get('admin', ''))).then(r => r.json()).then(j => { if (!j?.ok) throw 0; }).catch(() => toast('못 지웠어요 · 관리자 비번을 확인해 주세요'));
  }
  else if (a === 'keysave') { const k = pop.querySelector('input[data-k="key"]')?.value.trim() || ''; LS.set('key', k); aiSt = ''; toast(k ? '키를 저장했어요 · 연결 테스트를 눌러 보세요' : '키를 지웠어요'); }
  else if (a === 'peek') { const i = pop.querySelector('input[data-k="key"]'); if (i) { i.type = i.type === 'password' ? 'text' : 'password'; t.textContent = i.type === 'password' ? '보기' : '숨기기'; } return; }
  else if (a === 'aitest') { aiTest(); return; }
  else if (a === 'sst') LS.set('shareStats', !LS.get('shareStats', true));
  else if (a === 'share') view = 'share';
  else if (a === 'sharego') {
    const nums = shareNums() || { b: 0, a: 0, n: 0 }, when = String(pop.querySelector('textarea[data-k="when"]')?.value || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    const m = S.R.diag?.model || S.rs[S.rs.length - 1]?.m, k = [...new Set((S.R.diag?.items || []).map(x => x.k))], x = (when ? WHEN + when + '\n' : '') + anon(S.R.rx);
    const key = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
    t.setAttribute('disabled', ''); const res = await boardPost({ t: 'rx', m, k, x, key, ...nums }).then(r => r?.json()).catch(() => null);
    LS.set('mine', [{ at: Date.now(), m, k, t: x, id: res?.id || '', key, ...nums }, ...LS.get('mine', [])].slice(0, 50)); toast('올렸어요 · 처방 모음 「내가 올린 것」에서 볼 수 있어요'); B = null; view = 'main';
  }
  else if (a === 'bm' || a === 'bs' || a === 'bp') { if (a === 'bm') bq.m = v; if (a === 'bs') bq.s = v; bq.p = a === 'bp' ? +v : 1; pop.querySelector('.bd').scrollTop = 0; if (bq.m === 'mine') { render(); return; } boardLoad(); return; }
  else if (a === 'bwhen') bWhen = bWhen === v ? '' : v;
  else if (a === 'mdel') {
    if (mDel !== +v) { mDel = +v; render(); return; }
    mDel = -1; const mine = LS.get('mine', []), x = mine[+v]; if (!x) return;
    mine.splice(+v, 1); LS.set('mine', mine); LS.set('bcache', {}); if (B?.rx) B.rx = B.rx.filter(y => y.id !== x.id);
    if (x.id) fetch(BOARD + '?a=del&id=' + encodeURIComponent(x.id) + '&key=' + encodeURIComponent(x.key || '')).then(r => r.json()).then(j => { if (!j?.ok) throw 0; }).catch(() => toast('이 기기 목록에서만 지웠어요 · 처방 모음에선 못 지웠어요(예전에 올린 것)'));
  }
  else if (a === 'mcopy' || a === 'muse') {
    const x = LS.get('mine', [])[+v]; if (!x) return; const body = splitWhen(x.t)[1];
    if (a === 'mcopy') { try { await navigator.clipboard.writeText(body); toast('복사했어요'); } catch (_) { toast('복사가 막혔어요'); } return; }
    S.R.rx = unanon(body); S.R.rxAt = 0; S.R.rxSet = Date.now(); S.R.rxPin = true; saveRoom(); toast('이 방 처방전으로 넣고 고정했어요'); tab = 'dx';
  }
  else if (a === 'breload') B = null;
  else if (a === 'bcopy' || a === 'buse') {
    const x = (B?.rx || []).find(y => y.id === v); if (!x) return;
    if (a === 'bcopy') { try { await navigator.clipboard.writeText(splitWhen(x.t)[1]); toast('복사했어요'); } catch (_) { toast('복사가 막혔어요'); } return; }
    S.R.rx = unanon(splitWhen(x.t)[1]); S.R.rxAt = 0; S.R.rxSet = Date.now(); S.R.rxPin = true; saveRoom(); toast('이 방 처방전으로 넣고 고정했어요'); tab = 'dx';
  }
  else if (a === 'blike') { // 한 번 더 누르면 추천 취소
    const lk = LS.get('liked', {}), un = !!lk[v], x = (B?.rx || []).find(y => y.id === v);
    if (un) delete lk[v]; else lk[v] = 1; LS.set('liked', capObj(lk, 2000)); LS.set('bcache', {});
    if (x) x.l = Math.max(0, x.l + (un ? -1 : 1));
    fetch(BOARD + '?a=' + (un ? 'unlike' : 'like') + '&id=' + encodeURIComponent(v)).catch(() => {});
  }
  else if (a === 'wipe') { if (!wipeAsk) wipeAsk = true; else { wipeAsk = false; for (const k of Object.keys(localStorage)) if (k.startsWith('joadoc:') && !/^joadoc:(key|aiModel|aiMode|rx|shareStats|liked|admin)$/.test(k)) localStorage.removeItem(k); LS.set('wipedAt', Date.now()); S = null; await analyze(true).catch(() => {}); toast('기록을 지웠어요'); } }
  render();
});
})();
