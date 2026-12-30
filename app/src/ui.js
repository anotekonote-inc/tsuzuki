// 画面部品の共通処理（要素の作成・お知らせ・下から出る画面・確認）。
// 文字列は textContent で入れる（データ中のHTMLを実行しない）。

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'style') el.setAttribute('style', v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'html') el.innerHTML = v; // 自前の固定SVGにだけ使う
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// 線のアイコン（線の端を丸め、太さは2pxにそろえる）
const ICONS = {
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  keep: '<path d="M7 4h10v16l-5-4-5 4z"/>',
  check: '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M8 12.5l3 3 5-6"/>',
  settings: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  question: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6"/><path d="M12 16.9v.1"/>',
  news: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  star: '<path pathLength="10" d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"/>',
  mypage: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c1-3.5 3.8-5.5 7-5.5s6 2 7 5.5"/>',
  book: '<path d="M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5z"/><path d="M12 6v13.5"/>',
  borrow: '<path d="M4 9h12l-3-3"/><path d="M20 15H8l3 3"/>',
  cup: '<path d="M5 9h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16"/><path d="M8.5 3.5v2.5M12.5 3.5v2.5"/>',
  phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 17.5h2"/>',
  dots: '<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>',
  up: '<path d="M6 14l6-6 6 6"/>',
  down: '<path d="M6 10l6 6 6-6"/>',
  tv: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M9 3l3 3 3-3"/>',
};
export function icon(name, size = 22) {
  return h('span', { class: 'icon', 'aria-hidden': 'true', html: `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</svg>` });
}

// 起動画面（index.html の #splash）にも同じ形を直接書いてある。ロゴや印を変えたら、両方を直す
// ロゴ「ツヅキ」（手描き風の文字。色は currentColor ＝まわりの文字の色に合わせる）
const LOGO_PATHS = '<path d="M4.33,28.29c-.45-1.81-.54-3.35-1.01-5.04-.5-1.8-.99-3.56-1.5-5.22-.56-1.79-1.23-3.2-1.82-4.84,1.62-1.21,3.14-2.06,4.76-3.16s3.04-2.94,4.71-3.96c.36,1.03.08,2.88.59,4.56.36,1.2.98,2.49,1.42,4.02.36,1.25.43,2.71.84,4.19.36,1.29,1.2,2.23,1.61,3.69-1.71.88-2.8,2.45-4.51,3.45s-3.44,1.22-5.1,2.31ZM19.96,19.98c-.27-1.4-.3-2.93-.8-5-.38-1.55-.8-3.3-1.3-5.2-.42-1.6-1-3.03-1.52-4.88,1.65-.84,3.13-1.28,4.78-2.02s3.25-2.22,4.93-2.87c.38,1.42-.07,3.23.27,4.54.37,1.43.93,2.74,1.25,4.04.36,1.46.36,2.9.65,4.19.34,1.5,1.14,2.43,1.38,3.69-1.69.51-2.91,1.8-4.6,2.4s-3.37.42-5.04,1.11ZM42.63,24.42c-.7,1.35-1.58,2.56-2.43,3.87s-1.72,2.46-2.69,3.69-1.82,2.39-2.88,3.56c-1,1.11-2.14,2.12-3.26,3.23-1.06,1.05-1.6,2.71-2.77,3.78-1.11,1.01-2.35,1.09-3.55,2.12-1.27-1.37-2.27-2.33-3.54-3.64s-2.12-2.32-3.41-3.6c1.21-1.12,1.8-1.89,2.9-2.96,1.18-1.16,1.64-2.92,2.69-4.04,1.13-1.21,2.1-2.42,3.07-3.6,1.05-1.28,2.21-2.34,3.07-3.6.92-1.36,1.48-2.8,2.18-4.18.7-1.36,1.14-2.83,1.71-4.42.52-1.45,2.03-2.65,2.44-4.29.37-1.5.71-3.1.99-4.76.25-1.53-.18-3.59,0-5.26,1.96.21,4.33.04,6.3.35s3.63,1.62,5.58,2.01c-.19,1.57-.35,2.95-.61,4.42-.27,1.56-.31,3.12-.65,4.56-.36,1.54-.94,2.98-1.38,4.4-.46,1.51-.57,3.12-1.12,4.49-.59,1.47-1.94,2.53-2.62,3.85Z"/><path d="M74.6,26.28c-.34-1.58-.36-2.93-.71-4.46s-.7-3.15-1.08-4.67-.9-3.1-1.3-4.61-.81-2.58-1.25-4.08c1.64-.14,2.73-.99,4.38-1.11s2.87.89,4.52.8c.33,1.22.58,2.17,1.07,4.1.35,1.39.36,3.06.8,4.83.36,1.45,1.27,2.9,1.68,4.61.37,1.49,1.71,3.31,2.12,4.99-1.67.03-3.8.42-5.47.47s-3.1-.93-4.76-.86ZM90.13,26.25c-.22-1.21-.16-2.44-.52-4.16-.28-1.31-.57-2.79-.93-4.4-.3-1.35-.74-2.79-1.1-4.35-.31-1.38-.64-2.3-1-3.84,1.66,0,2.81-.77,4.46-.77s2.77,1.04,4.43,1.04c.38,1.55.67,2.47,1,3.89.37,1.56.31,3.13.63,4.54.36,1.59,1.2,2.96,1.49,4.35.34,1.62,1.53,3.45,1.79,4.82-1.68-.05-3.79.15-5.47.1s-3.1-1.17-4.78-1.22ZM112.7,37.99c-.82,1.38-1.83,2.55-2.84,3.82s-2.05,2.35-3.24,3.48-2.25,2.17-3.57,3.16-2.63,1.68-4.05,2.53c-1.35.81-2.5,2.46-4,3.19-.86-1.27-.92-3.37-1.78-4.64s-1.95-2.39-2.82-3.66-1.28-1.84-2.14-3.11c1.58-.67,2.34-1.32,3.72-2.09,1.5-.84,2.28-2.64,3.54-3.59,1.36-1.03,2.44-2.12,3.53-3.29,1.15-1.23,2.35-2.24,3.2-3.62.74-1.2,1.07-2.61,1.66-4.1.52-1.32.74-2.73,1.14-4.27.36-1.38,1.96-2.56,2.22-4.12.24-1.42.29-2.62.45-4.18,1.31.47,2.54,0,3.85.46s2.75.5,4.06.94,2.12,1.94,3.44,2.37c-.19,1.51-.31,2.84-.55,4.25-.26,1.5-.25,3.01-.58,4.4-.35,1.49-.97,2.85-1.4,4.2-.47,1.46-.5,3.05-1.05,4.35-.6,1.41-2.09,2.31-2.8,3.54ZM114.52,13.11c-.3-1.35-.24-2.45-.54-3.8s-.77-2.09-1.07-3.44c1.9-.05,3.12-.14,5.02-.22.29,1.35.19,2.4.48,3.75s1.44,2.81,1.73,4.16c-1.87.08-3.74-.49-5.62-.45ZM123.44,12.83c-.3-1.35-.23-2.45-.53-3.8s-.76-2.11-1.06-3.46c1.87-.09,3.08-.21,4.95-.35.3,1.33.21,2.36.51,3.69s1.47,2.75,1.77,4.08c-1.87.18-3.76-.29-5.63-.16Z"/><path d="M177.22,42.53c.24,1.5.28,3.28.51,4.77s.44,2.99.66,4.49.59,2.69.78,4.19c-1.26.61-2.33.83-3.59,1.38s-2.2,1.96-3.48,2.45-2.23,0-3.53.43c-.22-1.51-.34-2.42-.55-3.93s-.05-3.08-.27-4.6-1.14-3.29-1.36-4.81c-1.47.44-3.04,1.78-4.47,2.11s-2.99.74-4.44.98-3.07.12-4.54.25-3.56.28-5.03.3c-.1-1.95-.54-4.26-.64-6.21s.96-3.66.87-5.6c1.87,0,3.46.08,5.29-.07s3.56-1.37,5.38-1.69,3.01-.81,4.8-1.28c-.24-1.26.43-1.89.2-3.08-.25-1.26-.66-2.53-.88-3.73-1.7.38-3.41.99-5.14,1.23s-3.48.19-5.23.28-3.82.44-5.58.38c-.01-1.91.91-4.14.9-6.05s-.24-3.53-.25-5.44c1.46.06,2.57.08,4.02.03s2.95-.03,4.39-.19,2.4-1.04,3.82-1.33c-.44-1.56-.28-2.98-.76-4.6s-1.53-3.38-2.03-4.98c1.87-.58,4.39-.31,6.25-1s3.39-1.95,5.22-2.74c.5,1.7.28,3.51.75,5.21s1.81,3.02,2.28,4.72c1.35-.56,2.33-1.81,3.94-2.61,1.34-.66,2.61-1.59,4.14-2.46,1.32-.75,3.45-1.18,4.91-2.12.45,1.71.53,3.99.98,5.69s1.4,3.46,1.86,5.16c-1.17.77-2.35,2.5-4.01,3.48-1.3.77-2.78,1.66-4.39,2.5-1.38.73-3.14.58-4.76,1.33.5,2.18.77,4.3,1.27,6.54,1.33-.63,2.53-1.55,3.93-2.33,1.28-.72,3.15-.6,4.5-1.46,1.23-.79,1.66-1.33,2.96-2.26.48,1.67,1.18,2.39,1.66,4.05s.08,2.92.56,4.58c-1.37,1-2.26,1.39-3.61,2.28-1.41.94-2.52,2.19-3.9,3.01-1.46.86-2.95,1.99-4.39,2.73Z"/>';
export function logoMark(height = 28) {
  const w = Math.round(height * 189.12 / 60.25);
  return h('span', { class: 'logo-mark', 'aria-hidden': 'true', html: `<svg width="${w}" height="${height}" viewBox="0 0 189.12 60.25" fill="currentColor">${LOGO_PATHS}</svg>` });
}

// 個性の一点：コマ割り＋次のコマ（緑）。ロゴの横に置く
export function motif(size = 26) {
  return h('span', { class: 'motif', 'aria-hidden': 'true', html: `<svg width="${size}" height="${size}" viewBox="0 0 64 64"><rect x="6" y="6" width="52" height="52" rx="4" fill="none" stroke="currentColor" stroke-width="5"/><line x1="6" y1="28" x2="58" y2="28" stroke="currentColor" stroke-width="5"/><line x1="34" y1="28" x2="28" y2="58" stroke="currentColor" stroke-width="5"/><rect x="38" y="35" width="14" height="14" rx="2" class="motif-next"/></svg>` });
}

// 画面下のメッセージ（文字数に応じて2.5〜9秒、タップで閉じる）
// action：{ label, onclick } を渡すと「元に戻す」などのボタンが付く
export function toast(message, kind = 'info', action = null) {
  const root = document.getElementById('toast-root');
  const el = h('div', { class: `toast toast-${kind}`, role: kind === 'error' ? 'alert' : 'status' }, h('span', {}, message),
    action ? h('button', { class: 'toast-action', onclick: (e) => { e.stopPropagation(); close(); action.onclick(); } }, action.label) : null);
  const ms = Math.min(9000, Math.max(action ? 5000 : 2500, message.length * 120));
  const close = () => { el.remove(); };
  el.addEventListener('click', close);
  root.classList.toggle('at-bottom', !!action); // 元に戻す付きは親指が届く下、それ以外はロゴの帯のすぐ下
  root.replaceChildren(el); // お知らせは1つずつ（重ねない）
  setTimeout(close, ms);
}

// 最初の1回だけ出すお知らせ。既読の記録は app.js で登録する
let seenApi = null;
export function useToastSeen(api) { seenApi = api; }
export function toastOnce(key, message) {
  if (seenApi && seenApi.has(key)) return;
  toast(message);
  if (seenApi) seenApi.add(key);
}

export function errorToast(e) {
  console.error(e);
  toast(`保存できませんでした：${e && e.message ? e.message : e}`, 'error');
}

// 下から出る画面。content は要素、戻り値は close 関数
export function openSheet(title, content, { onClose } = {}) {
  const root = document.getElementById('sheet-root');
  const close = () => { wrap.remove(); document.body.classList.remove('sheet-open'); if (onClose) onClose(); };
  const wrap = h('div', { class: 'sheet-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
    h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
      h('div', { class: 'sheet-head' },
        h('h2', { class: 'title' }, title),
        h('button', { class: 'btn-icon', 'aria-label': '閉じる', onclick: close }, icon('close'))),
      content));
  root.append(wrap);
  document.body.classList.add('sheet-open');
  const first = wrap.querySelector('input, button.btn');
  if (first) setTimeout(() => first.focus(), 50);
  return close;
}

// 確認（M-03）。twice=true なら確定ボタンをもう一度押して確定する（全削除の二重確認）
export function confirmSheet({ title, message, okLabel, danger = false, twice = false }) {
  return new Promise(resolve => {
    let done = false;
    let armed = false;
    const ok = h('button', { class: danger ? 'btn btn-final btn-danger' : 'btn btn-final' }, okLabel);
    const hint = h('p', { class: 'note' }, twice ? 'この操作は元に戻せません。確定ボタンを2回押すと実行します。' : '');
    const content = h('div', { class: 'stack' },
      h('p', { class: 'body' }, message), twice ? hint : null,
      h('div', { class: 'row-end' },
        h('button', { class: 'btn', onclick: () => close() }, 'やめる'), ok));
    const close = openSheet(title, content, { onClose: () => { if (!done) resolve(false); } });
    ok.addEventListener('click', () => {
      if (twice && !armed) { armed = true; ok.textContent = 'もう一度押して確定'; hint.textContent = '本当に実行します。もう一度押してください。'; return; }
      done = true; close(); resolve(true);
    });
  });
}

// 表紙。src（画像）があれば画像、なければ・読み込めなければ作品名入りの無地タイル
// color（#RRGGBB）があれば、無地タイルをその色で塗り、文字は読みやすい黒か白にする（管理表の「書影の色」）
export function inkOn(hex) {
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) > 150 ? '#000' : '#fff';
}
// 色は1色（#RRGGBB）か、上下2色 { top, bottom }（上3分の2・下3分の1。漫画の表紙・背表紙によくある塗り分け）
const HEX = /^#[0-9A-Fa-f]{6}$/;
export function coverPaint(color) {
  if (!color) return null;
  const top = typeof color === 'string' ? color : color.top;
  const bottom = typeof color === 'string' ? null : color.bottom;
  if (!HEX.test(top || '')) return null;
  if (!HEX.test(bottom || '')) return { background: top, topInk: inkOn(top), bottomInk: inkOn(top) };
  // 境目をぼかさず、2つの面としてはっきり分ける
  return { background: `linear-gradient(to bottom, ${top} 0 66.67%, ${bottom} 66.67% 100%)`, topInk: inkOn(top), bottomInk: inkOn(bottom) };
}
export function coverTile(title, { small = false, src = null, color = null } = {}) {
  const tile = h('div', { class: small ? 'cover cover-small' : 'cover' }, h('span', { class: 'cover-title' }, title));
  const paint = coverPaint(color);
  // 作品名はタイルの下に置くので、文字の色は下の色に合わせる
  if (paint) { tile.style.background = paint.background; tile.style.setProperty('--cover-ink', paint.bottomInk); tile.classList.add('has-color'); }
  if (src) {
    const img = h('img', { class: 'cover-img', src, alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => { img.remove(); tile.classList.remove('has-img'); });
    tile.classList.add('has-img'); tile.append(img);
  }
  return tile;
}

// 節の見出し：英字ラベル＋和文ラベル（＋右端の小さなリンク）
export function sectionHead(en, ja, link) {
  return h('div', { class: 'section-head' },
    h('span', { class: 'en-label' }, en),
    h('span', { class: 'ja-label' }, ja),
    link ? h('button', { class: 'section-link', onclick: link.onclick }, link.label) : null);
}

// 「?」で開閉する説明
export function helpToggle(text) {
  const box = h('div', { class: 'help-box', hidden: true }, text);
  const btn = h('button', { class: 'btn-help', 'aria-label': '説明を開く', 'aria-expanded': 'false', onclick: () => {
    box.hidden = !box.hidden; btn.setAttribute('aria-expanded', String(!box.hidden));
  } }, icon('question', 18));
  return { btn, box };
}

// 長押し（500ms）。通常のタップは onTap
export function bindLongPress(el, onLong, onTap) {
  let timer = null, long = false;
  const start = () => { long = false; timer = setTimeout(() => { long = true; pressFired = true; onLong(); }, 500); };
  const cancel = () => clearTimeout(timer);
  el.addEventListener('pointerdown', start);
  el.addEventListener('pointerup', cancel);
  el.addEventListener('pointerleave', cancel);
  el.addEventListener('pointercancel', cancel);
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('click', (e) => { if (long) { e.preventDefault(); long = false; return; } onTap(e); });
}

// パソコン（マウスで操作する画面）か。スワイプ・長押しの代わりにボタンを出すのに使う
export const isPointerFine = () => !!(window.matchMedia && window.matchMedia('(hover: hover) and (pointer: fine)').matches);

// ---- スワイプできる行 ----
// left / right：{ label, onDone }。左にスワイプすると右側から left.label が、右にスワイプすると左側から right.label が見える。
// 行の幅の35%以上動かして指を離したときだけ決まる（それより手前で離すと元に戻る）。
// スワイプした直後（0.5秒）は、指の下に来たボタンやリンクが押されたことにしない
let lastSwipeAt = 0;
// 横に払った直後のクリック（リンクが開くのなど）を止める
export const markSwiped = () => { lastSwipeAt = Date.now(); };
document.addEventListener('click', (e) => { if (Date.now() - lastSwipeAt < 500) { e.preventDefault(); e.stopPropagation(); } }, true);

export function swipeRow(content, { left = null, right = null, className = '' } = {}) {
  const fg = h('div', { class: 'swipe-fg' }, content);
  const bgLeft = right ? h('div', { class: 'swipe-bg swipe-bg-right' }, h('span', {}, right.label)) : null;
  const bgRight = left ? h('div', { class: 'swipe-bg swipe-bg-left' }, h('span', {}, left.label)) : null;
  const li = h('li', { class: 'swipe ' + className }, bgLeft, bgRight, fg);
  if (!left && !right) return li;
  let x0 = 0, y0 = 0, dx = 0, active = false, decided = false, horizontal = false;
  const reset = () => { fg.style.transition = ''; fg.style.transform = ''; li.classList.remove('is-l', 'is-r', 'is-ready'); };
  li.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || e.target.closest('button, a, input, select')) { if (e.pointerType === 'mouse') return; }
    x0 = e.clientX; y0 = e.clientY; dx = 0; active = true; decided = false; horizontal = false; fg.style.transition = 'none';
  });
  li.addEventListener('pointermove', (e) => {
    if (!active) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (!decided) { if (Math.abs(mx) < 12 && Math.abs(my) < 12) return; decided = true; horizontal = Math.abs(mx) > Math.abs(my) * 1.5; if (!horizontal) { active = false; return; } }
    dx = mx;
    if ((dx < 0 && !left) || (dx > 0 && !right)) dx = dx / 6; // その向きの操作がないときは少しだけ動く
    fg.style.transform = `translateX(${dx}px)`;
    const w = li.offsetWidth;
    li.classList.toggle('is-l', dx < 0); li.classList.toggle('is-r', dx > 0);
    li.classList.toggle('is-ready', Math.abs(dx) > w * 0.35);
  });
  const end = () => {
    if (!active) return; active = false;
    if (Math.abs(dx) > 12) lastSwipeAt = Date.now();
    const w = li.offsetWidth, go = Math.abs(dx) > w * 0.35;
    if (go && dx < 0 && left) { fg.style.transition = 'transform 0.18s ease-out'; fg.style.transform = `translateX(${-w}px)`; setTimeout(() => left.onDone(), 170); return; }
    if (go && dx > 0 && right) { fg.style.transition = 'transform 0.18s ease-out'; fg.style.transform = `translateX(${w}px)`; setTimeout(() => right.onDone(), 170); return; }
    fg.style.transition = 'transform 0.18s ease-out'; fg.style.transform = 'translateX(0)'; setTimeout(reset, 200);
  };
  li.addEventListener('pointerup', end); li.addEventListener('pointercancel', () => { active = false; reset(); });
  // ボタンを押したときはスワイプにしない
  li.addEventListener('click', (e) => { if (Math.abs(dx) > 12) { e.preventDefault(); e.stopPropagation(); } }, true);
  li.style.touchAction = 'pan-y';
  return li;
}

// 長押しで画面が描き直されると、指を離したときのクリックが別の要素に届くので、画面全体で止める
let pressFired = false;
document.addEventListener('pointerup', () => { if (pressFired) { lastSwipeAt = Date.now(); pressFired = false; } }, true);
document.addEventListener('touchend', () => { if (pressFired) { lastSwipeAt = Date.now(); pressFired = false; } }, true);

// 長押し（0.5秒）。指が動いたら（横スクロールなど）取り消す。長押しのあとは、指を離したときのリンクを開かない
export function onLongPress(el, handler, ms = 500) {
  let timer = null, x0 = 0, y0 = 0, fired = false;
  const stop = () => { clearTimeout(timer); timer = null; };
  el.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button')) return;
    fired = false; x0 = e.clientX; y0 = e.clientY;
    timer = setTimeout(() => { fired = true; pressFired = true; timer = null; if (navigator.vibrate) { try { navigator.vibrate(15); } catch { /* 何もしない */ } } handler(e); }, ms);
  });
  el.addEventListener('pointermove', (e) => { if (timer && (Math.abs(e.clientX - x0) > 8 || Math.abs(e.clientY - y0) > 8)) stop(); });
  el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop); el.addEventListener('pointerleave', stop);
  el.addEventListener('contextmenu', (e) => e.preventDefault());
  el.addEventListener('click', (e) => { if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; } }, true);
}

// ---- 小さな動き（2026-12-24）。「動きを減らす」設定の端末では動かさない ----
export const reduceMotion = () => window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const recentFx = new Map();
// 押した直後の部品に印を付けておき、描き直したときに弾ませる
export const fxMark = (key) => recentFx.set(key, Date.now());
export const fxRecent = (key) => { const t = recentFx.get(key); return !!t && Date.now() - t < 700; };
// 数字を0から数え上げる（画面に入ったときだけ）
export function countUp(root) {
  if (reduceMotion()) return;
  for (const el of root.querySelectorAll('[data-count]')) {
    const to = Number(el.dataset.count); if (!to) continue;
    const t0 = performance.now(), dur = Math.min(900, 300 + to * 40);
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = String(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) requestAnimationFrame(step); };
    el.textContent = '0'; requestAnimationFrame(step);
  }
}
