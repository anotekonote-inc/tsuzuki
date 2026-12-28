// 遊び心の部品：読んだ巻を積み上げた高さ／本棚を1枚の画像にする
import { app } from '../state.js';
import { h, openSheet, toast, errorToast, coverPaint } from '../ui.js';
import { user } from '../store.js';
import { colorOf } from './common.js';

// ---- 積み上げた高さ ----
// 単行本1冊の厚みを 1.5cm として計算する。巻の既読を記録していない「読んだ」作品は、全巻読んだものとして数える
const THICK = 1.5;
const MARKS = [[30, 'ねこの背'], [110, '小学1年生の背'], [170, 'おとなの背'], [305, 'バスケットのゴール'], [500, 'キリン'], [1000, '3階建ての家'], [3000, '10階建てのビル'], [9300, '自由の女神（台座こみ）'], [33300, '東京タワー'], [63400, '東京スカイツリー'], [377600, '富士山']];
export function stackedVolumes() {
  let n = 0;
  for (const u of user.works.values()) {
    if (u.status !== 'CHECK') continue;
    const w = app.ix.works.get(u.work_id);
    if (!w || w.is_oneshot) continue;
    const vols = app.ix.volumesByWork.get(u.work_id) || [];
    const read = vols.filter(v => user.volumes.get(v.volume_id)?.is_read).length;
    n += read || vols.length || (w.is_classic ? w.volume_count || 0 : 0);
  }
  return n;
}
export function stackLine() {
  const n = stackedVolumes();
  if (!n) return h('p', { class: 'sum-stack' }, '単行本を「読んだ」に入れると、積み上げた高さがここに出ます。');
  const cm = n * THICK;
  const tall = cm >= 100 ? `${(cm / 100).toFixed(cm >= 1000 ? 0 : 1)}m` : `${Math.round(cm)}cm`;
  const passed = MARKS.filter(m => cm >= m[0]).pop();
  const next = MARKS.find(m => cm < m[0]);
  return h('p', { class: 'sum-stack' },
    h('span', { class: 'sum-stack-main' }, '積み上げると ', h('span', { class: 'num' }, tall)),
    h('span', {}, [passed ? `${passed[1]}をこえました。` : '', next ? `あと${Math.ceil((next[0] - cm) / THICK).toLocaleString('ja-JP')}冊で${next[1]}。` : ''].join('')),
    h('span', { class: 'sum-stack-note' }, `単行本${n.toLocaleString('ja-JP')}冊・1冊${THICK}cmで計算`));
}

// ---- 本棚を画像にする ----
const S = 2;                       // 画面の2倍の細かさで描く
const W = 1080, PAD = 54, SPINE_H = 200 * S, GAP = 3 * S, BOARD = 6 * S, ROW_GAP = 36;
const MAX = 150;                   // 1枚に並べる作品の上限
const FONT = '"Zen Maru Gothic", sans-serif';
const hashOf = (s) => { let n = 0; for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
const SIDEWAYS = /[\x20-\x7eー〜～−‐―…（）「」『』【】〈〉《》：；＝]/; // 縦書きで横に寝かせる文字

// 縦書き：上から1文字ずつ。列は右から左へ
function drawVertical(ctx, text, { cx, top, maxH, size, cols, color, weight = 700 }) {
  const chars = [...text];
  const step = size * 1.1;
  const per = Math.max(1, Math.floor(maxH / step));
  const lines = [];
  for (let i = 0; i < chars.length && lines.length < cols; i += per) lines.push(chars.slice(i, i + per));
  if (chars.length > per * cols) lines[lines.length - 1][per - 1] = '…';
  ctx.fillStyle = color; ctx.font = `${weight} ${size}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const total = lines.length * size * 1.1;
  lines.forEach((line, li) => {
    const x = cx + total / 2 - size * 0.55 - li * size * 1.1;
    line.forEach((ch, i) => {
      const y = top + step * (i + 0.5);
      if (SIDEWAYS.test(ch)) { ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 2); ctx.fillText(ch, 0, 0); ctx.restore(); }
      else ctx.fillText(ch, x, y);
    });
  });
}

function spineBox(w) {
  const n = [...(w.title || '')].length;
  const [size, min] = n > 33 ? [10, 46] : n > 18 ? [11, 40] : [13, 34];
  return { w: Math.max(min, 34 + (hashOf(String(w.work_id)) % 4) * 4) * S, size: size * S };
}
function drawSpine(ctx, w, x, y) {
  const box = spineBox(w);
  const color = colorOf(w.work_id);
  const two = typeof color !== 'string';
  const top = coverPaint(two ? color.top : color), band = two ? coverPaint(color.bottom) : null;
  ctx.fillStyle = two ? color.top : color; ctx.fillRect(x, y, box.w, SPINE_H);
  if (two) { ctx.fillStyle = color.bottom; ctx.fillRect(x, y + SPINE_H * 0.75, box.w, SPINE_H * 0.25); }
  ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = S; ctx.strokeRect(x + S / 2, y + S / 2, box.w - S, SPINE_H - S);
  drawVertical(ctx, (w.title || '').replace(/^【テスト】/, ''), { cx: x + box.w / 2, top: y + 12 * S, maxH: 130 * S, size: box.size, cols: Math.max(1, Math.floor((box.w - 4 * S) / (box.size * 1.1))), color: top?.topInk || '#000' });
  const names = (Array.isArray(w.authors) ? w.authors.map(a => a.name) : [w.author]).filter(Boolean).slice(0, 2);
  if (names.length) {
    const longest = Math.max(...names.map(t => [...t].length));
    // 帯（下4分の1）の中に収まる大きさにする。それでも長い名前は「…」で切る
    const size = Math.max(6 * S, Math.min(11 * S, Math.floor((42 * S) / (longest * 1.1))));
    names.forEach((name, i) => drawVertical(ctx, name, { cx: x + box.w / 2 + (names.length === 2 ? (i ? -1 : 1) * size * 0.6 : 0), top: y + SPINE_H * 0.75 + 3 * S, maxH: 44 * S, size, cols: 1, color: (band || top)?.topInk || '#000', weight: 500 }));
  }
  return box.w;
}

async function drawShelf(works, title) {
  await Promise.all([document.fonts.load(`700 26px ${FONT}`, 'あ'), document.fonts.load(`500 22px ${FONT}`, 'あ'), document.fonts.load('700 28px Montserrat', 'A')]).catch(() => {});
  const list = works.slice(0, MAX);
  // 何段になるかを先に数える
  const rows = [[]];
  let x = PAD;
  for (const w of list) {
    const bw = spineBox(w).w;
    if (x + bw > W - PAD && rows.at(-1).length) { rows.push([]); x = PAD; }
    rows.at(-1).push(w); x += bw + GAP;
  }
  const HEAD = 190, FOOT = 120;
  const H = HEAD + rows.length * (SPINE_H + BOARD + ROW_GAP) + FOOT;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#009968'; ctx.font = '700 26px Montserrat, sans-serif';
  ctx.fillText('M Y  S H E L F', PAD, 70);
  ctx.fillStyle = '#000000'; ctx.font = `700 52px ${FONT}`;
  ctx.fillText(title, PAD, 136);
  ctx.fillStyle = '#666666'; ctx.font = `500 26px ${FONT}`;
  const more = works.length > list.length ? `（${list.length}作品まで表示）` : '';
  ctx.textAlign = 'right'; ctx.fillText(`${works.length.toLocaleString('ja-JP')}作品${more}`, W - PAD, 136);
  rows.forEach((row, r) => {
    const y = HEAD + r * (SPINE_H + BOARD + ROW_GAP);
    let rx = PAD;
    for (const w of row) rx += drawSpine(ctx, w, rx, y) + GAP;
    ctx.fillStyle = '#EEE9D2'; ctx.fillRect(PAD - 18, y + SPINE_H, W - (PAD - 18) * 2, BOARD);
  });
  ctx.textAlign = 'left'; ctx.fillStyle = '#000000'; ctx.font = `700 34px ${FONT}`;
  ctx.fillText('ツヅキ', PAD, H - 52);
  ctx.fillStyle = '#666666'; ctx.font = `500 24px ${FONT}`;
  ctx.fillText('漫画のつづきを記録するアプリ', PAD + 130, H - 52);
  return canvas;
}

// 画像を作って、共有する（共有が使えない環境では、保存用の小窓を出す）
export async function shareShelf(works, title) {
  if (!works.length) { toast('まだ作品がありません'); return; }
  try {
    const canvas = await drawShelf(works, title);
    const blob = await new Promise((ok, ng) => canvas.toBlob(b => (b ? ok(b) : ng(new Error('画像を作れませんでした'))), 'image/png'));
    const file = new File([blob], 'tsuzuki-shelf.png', { type: 'image/png' });
    const url = URL.createObjectURL(blob);
    const canShare = !!navigator.canShare && navigator.canShare({ files: [file] });
    const close = openSheet('本棚の画像', h('div', { class: 'stack' },
      h('img', { class: 'shelf-shot', src: url, alt: `${title}の背表紙を並べた画像` }),
      h('div', { class: 'my-sheet-actions' },
        canShare ? h('button', { class: 'btn', onclick: async () => { try { await navigator.share({ files: [file], title: `ツヅキ：${title}` }); } catch (e) { if (e.name !== 'AbortError') errorToast(e); } } }, '共有する') : null,
        h('a', { class: 'btn btn-link', href: url, download: 'tsuzuki-shelf.png' }, '保存する')),
      h('p', { class: 'note' }, '保存できないときは、画像を長押し（パソコンでは右クリック）して保存してください。作品名と作者名だけの画像で、表紙の絵は入っていません。')),
    { onClose: () => URL.revokeObjectURL(url) });
    void close;
  } catch (e) { errorToast(e); }
}
