// 複数の画面で使う集計と表示部品。
import { app, go, LABEL } from '../state.js';
import { h, icon, toast, errorToast, toastOnce, bindLongPress, openSheet, fxMark, fxRecent, isPointerFine, coverPaint } from '../ui.js';
import { user, saveSettings, isFavorite, toggleFavorite, collections, collectionOf, toggleInCollection, addCollection, setCollections } from '../store.js';

// 既読巻数／登録済み巻数（要件4）
export function readStats(workId) {
  const w = app.ix.works.get(workId);
  const vols = app.ix.volumesByWork.get(workId) || [];
  const read = vols.filter(v => user.volumes.get(v.volume_id)?.is_read).length;
  return { read, total: vols.length, complete: !!w?.volumes_complete };
}

export function readStatusText(workId) {
  const s = readStats(workId);
  if (!s.total) return '';
  if (s.read === s.total) return s.complete ? '最新巻まで読了' : '登録済みの巻を読了';
  return s.complete ? `${s.read}/${s.total}巻` : `${s.read}/${s.total}巻（登録分）`;
}

export function hasAnime(workId) {
  return (app.ix.seasonsByWork.get(workId) || []).length > 0;
}

export function statusLabel(workId) {
  const w = user.works.get(workId);
  return w ? LABEL[w.status] : '未登録';
}

// 画面上部の帯（大見出しは1画面に1か所）
export function hero(title, lead) {
  return h('header', { class: 'hero' }, h('h1', { class: 'display' }, title), lead ? h('p', { class: 'lead' }, lead) : null);
}

export function workLink(workId, child, cls = '') {
  return h('a', { href: `#work-${encodeURIComponent(workId)}`, class: cls }, child);
}

export function backButton() {
  return h('button', { class: 'btn btn-ghost btn-back', onclick: () => (history.length > 1 ? history.back() : go('#search')) }, '← もどる');
}

// ---- 第1.1版（試作）----
// 作品詳細を最後に開いたあとに、自動取得で増えた巻・話
export function newSince(workId) {
  const w = user.works.get(workId);
  const since = (w && w.seen_at) || '2026-12-15T00:00:00+09:00'; // 試作：一度も開いていなければ、この日時以降を「新しい」とみなす
  // 新刊：自動で入った巻のうち、まだ既読にしていないもの（既読にしたら印が消える）
  const vols = (app.ix.volumesByWork.get(workId) || []).filter(v => v.origin === '自動取得' && !user.volumes.get(v.volume_id)?.is_read);
  // 最新話：Web連載は話の既読を記録しないので、作品詳細を開いたら印が消える
  const chs = (app.ix.chaptersByWork.get(workId) || []).filter(c => c.origin === '自動取得' && c.fetched_at > since);
  return { vols: vols.length, chs: chs.length };
}

export function autoMark() {
  return h('span', { class: 'tag-auto' }, '自動取得');
}

// お気に入りの星：押すとすぐお気に入り（もう一度押すと外れる）。長押しでコレクションを選ぶ（Pinterestの保存に近い）
export function favStar(key, label = '') {
  const on = isFavorite(key);
  const btn = h('button', {
    class: 'fav' + (on ? ' is-on' : '') + (on && fxRecent(`fav:${key}`) ? ' fx-pop' : ''), 'aria-pressed': String(on),
    'aria-label': on ? `${label}をお気に入りから外す（長押しでコレクションを選ぶ）` : `${label}をお気に入りにする（長押しでコレクションを選ぶ）`,
  }, icon('star', 20));
  bindLongPress(btn, () => openCollectionPicker(key, label), async (e) => {
    e.preventDefault(); e.stopPropagation();
    const before = collections();
    try {
      const now = await toggleFavorite(key);
      if (now) fxMark(`fav:${key}`);
      if (now) toastOnce('fav-on', isPointerFine() ? 'お気に入りにしました。☆の横の「▾」で、コレクションにも分けられます' : 'お気に入りにしました。☆を長押しすると、コレクションにも分けられます');
      else if (before.some(c => c.id !== 'fav' && c.items.includes(key))) {
        toast('お気に入りから外しました（コレクションからも外れました）', 'info', { label: '元に戻す', onclick: async () => { await setCollections(before); app.render(); } });
      } else toastOnce('fav-off', 'お気に入りから外しました');
      app.render();
    } catch (err) { errorToast(err); }
  });
  // リンクの上に重なっているので、押してもリンクを開かない
  btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); });
  if (!isPointerFine()) return btn;
  // パソコンでは、長押しの代わりに ☆ の横の「▾」でコレクションを選ぶ
  const more = h('button', { class: 'fav-more', 'aria-label': `${label}を入れるコレクションを選ぶ`, title: 'コレクションを選ぶ' }, '▾');
  more.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); openCollectionPicker(key, label); });
  return h('span', { class: 'fav-pair' }, btn, more);
}

// コレクションを選ぶ（押すたびに入れる／外す）。お気に入りは必ず入る
export function openCollectionPicker(key, label) {
  const list = h('ul', { class: 'plain-list col-pick' });
  const input = h('input', { class: 'input', placeholder: '新しいコレクションの名前（例：読み返したい）', 'aria-label': '新しいコレクションの名前', maxlength: 20 });
  const err = h('p', { class: 'note error', role: 'alert' });
  const draw = () => {
    list.replaceChildren(...collections().map(c => {
      const inIt = c.items.includes(key);
      return h('li', {}, h('button', { class: 'col-pick-row' + (inIt ? ' is-on' : ''), 'aria-pressed': String(inIt),
        onclick: async () => { try { await toggleInCollection(c.id, key); draw(); } catch (e) { errorToast(e); } } },
        h('span', { class: 'col-pick-mark', 'aria-hidden': 'true' }, inIt ? '✓' : ''),
        h('span', { class: 'body' }, c.id === 'fav' ? `★ ${c.name}` : c.name),
        h('span', { class: 'note' }, `${c.items.length}作品`)));
    }));
  };
  const add = async () => {
    try { const c = await addCollection(input.value); await toggleInCollection(c.id, key); input.value = ''; err.textContent = ''; draw(); }
    catch (e) { err.textContent = e.message; }
  };
  draw();
  openSheet('コレクションに入れる', h('div', { class: 'stack' },
    h('p', { class: 'body strong' }, label),
    h('p', { class: 'note' }, '押すたびに入れる／外すが切り替わります。コレクションに入れると、お気に入りにも入ります。お気に入りから外すと、すべてのコレクションから外れます。'),
    list,
    h('div', { class: 'inline-form' }, input, h('button', { class: 'btn', onclick: add }, '作って入れる')), err), { onClose: () => app.render() });
}

// 作家名（作家ページへのリンク）。authors は [{name, role}] または名前の文字列
export function authorLinks(authors) {
  const list = (Array.isArray(authors) ? authors : authors ? [{ name: authors }] : []).filter(a => a && a.name);
  if (!list.length) return null;
  return h('span', { class: 'authors' }, list.map((a, i) => [i ? '・' : '',
    h('a', { href: `#author-${encodeURIComponent(a.name)}`, class: 'author-link', onclick: (e) => e.stopPropagation() }, a.name),
    a.role ? h('span', { class: 'note-inline' }, `（${a.role}）`) : null]));
}

// 作品の表紙：登録済みの最新巻の表紙を優先し、なければ作品の表紙
export function coverOf(workId) {
  const vols = (app.ix.volumesByWork.get(workId) || []).filter(v => v.cover);
  if (vols.length) return vols.at(-1).cover;
  return app.ix.works.get(workId)?.cover || null;
}

// 管理表の「書影の色」（なければ null）
export const colorOf = (workId) => {
  const w = app.ix.works.get(workId);
  if (!w?.cover_color) return null;
  return w.cover_color_bottom ? { top: w.cover_color, bottom: w.cover_color_bottom } : w.cover_color;
};

// 出版社（作品に無ければ、載っているサイトの運営元）。【テスト】の印は表示で外す
export function publisherOf(workId) {
  const w = app.ix.works.get(workId);
  if (!w) return '';
  const p = w.publisher || (w.site_id ? app.ix.sites.get(w.site_id)?.publisher : '') || '';
  return p;
}

// ---- 背表紙（2026-12-24）----
// ISBNがあれば OpenCover（opencover.jp、プレビュー版）の背表紙画像を使う。
// 無いとき・読み込めないときは、表紙から取った色と縦書きの題名で、背表紙をこちらで描く。
const OPENCOVER = (isbn) => `https://opencover.jp/api/v1/image/cover/spine/${isbn}.webp`;
const spineColor = new Map(); // 作品ID → [r, g, b]
const PALETTE = [[234, 84, 21], [0, 153, 104], [6, 81, 146], [238, 233, 210], [255, 223, 0], [40, 40, 40], [204, 255, 204]];
const hashOf = (s) => { let n = 0; for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
function sampleColor(workId, src, el) {
  if (!src || spineColor.has(workId)) return;
  const img = new Image();
  img.onload = () => {
    try {
      const c = document.createElement('canvas'); c.width = 12; c.height = 16;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0, 12, 16);
      const d = g.getImageData(0, 0, 12, 16).data; let r = 0, gg = 0, b = 0, n = 0;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; gg += d[i + 1]; b += d[i + 2]; n++; }
      spineColor.set(workId, [r / n, gg / n, b / n].map(Math.round));
      if (el.isConnected) paintSpine(el, spineColor.get(workId));
    } catch { /* 色が取れないときは仮の色のまま */ }
  };
  img.src = src;
}
function paintSpine(el, [r, g, b]) {
  const light = (0.299 * r + 0.587 * g + 0.114 * b) > 150;
  el.style.background = `rgb(${r}, ${g}, ${b})`;
  el.style.color = light ? '#000' : '#fff';
}
// 作品の背表紙。巻のISBNは最新巻のものを使う
export function spineOf(workId) {
  const w = app.ix.works.get(workId);
  const vols = app.ix.volumesByWork.get(workId) || [];
  const isbn = [...vols].reverse().find(v => v.isbn)?.isbn || w?.isbn || null;
  const n = hashOf(workId);
  const drawn = h('div', { class: 'spine-drawn', style: `width:${34 + (n % 4) * 4}px` },
    h('span', { class: 'spine-title' }, (w?.title || '').replace(/^【テスト】/, '')),
    h('span', { class: 'spine-author' }, (Array.isArray(w?.authors) ? w.authors[0]?.name : w?.author) || ''));
  // 色は、管理表の「書影の色」→表紙から取った色→仮の色、の順に使う
  const set = coverPaint(colorOf(workId));
  if (set) {
    // 管理表の色：上3分の2に題名、下3分の1に作家名。文字の色はそれぞれの面に合わせる
    drawn.style.background = set.background;
    if (set.topInk !== set.bottomInk || colorOf(workId)?.bottom) drawn.classList.add('is-two');
    drawn.querySelector('.spine-title').style.color = set.topInk;
    drawn.querySelector('.spine-author').style.color = set.bottomInk;
  } else {
    paintSpine(drawn, spineColor.get(workId) || PALETTE[n % PALETTE.length]);
    sampleColor(workId, coverOf(workId), drawn);
  }
  const box = h('div', { class: 'spine' + (isFavorite(`work:${workId}`) ? ' is-fav' : '') });
  // 管理表で色を決めた作品は、その色で描いた背表紙を使う
  if (isbn && !set) {
    const img = h('img', { class: 'spine-img', src: OPENCOVER(isbn), alt: '', loading: 'lazy', decoding: 'async' });
    img.addEventListener('error', () => img.replaceWith(drawn));
    box.append(img);
  } else box.append(drawn);
  return box;
}

// 表紙で並べる／背表紙で並べる（設定に保存）
export function shelfViewSwitch() {
  const v = user.settings.shelf_view || 'cover';
  const b = (key, label, ic) => h('button', { class: 'seg-btn seg-icon' + (v === key ? ' is-on' : ''), 'aria-pressed': String(v === key), 'aria-label': label, title: label,
    onclick: async () => { try { await saveSettings({ shelf_view: key }); app.render(); } catch (e) { errorToast(e); } } }, ic);
  return h('div', { class: 'seg seg-mini', role: 'group', 'aria-label': '並べ方' }, b('cover', '表紙で並べる', '表紙'), b('spine', '背表紙で並べる', '背表紙'));
}
