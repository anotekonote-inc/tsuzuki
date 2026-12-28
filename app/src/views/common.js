// 複数の画面で使う集計と表示部品。
import { app, go, LABEL } from '../state.js';
import { ownerNow } from '../sync.js';
import { openTagSheet } from './tags.js';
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
      // 運営者は、☆を付けたらそのまま成分も付けられる
      if (now && key.startsWith('work:') && ownerNow()) openTagSheet(key.slice(5));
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

// 書影の色。まだ色が分からない作品は、作品ごとに決まった仮の色にする（暗い画面で真っ黒に見えないように。表紙と背表紙で同じ色になる）
const FALLBACK = ['#EA5415', '#009968', '#065192', '#EEE9D2', '#FFDF00', '#CCFFCC'];
const hashOf = (s) => { let n = 0; for (const ch of s) n = (n * 31 + ch.charCodeAt(0)) >>> 0; return n; };
export const colorOf = (workId) => {
  const w = app.ix.works.get(workId);
  if (!w?.cover_color) return FALLBACK[hashOf(String(workId)) % FALLBACK.length];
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
// 背表紙は全作品をアプリで描く（書体と形をそろえるため）。2色目は下4分の1の帯にする
// 作品の背表紙。巻のISBNは最新巻のものを使う
// 作家名は切れないように、2列に分けて、列の長さに合わせて文字を小さくする（ここだけ標準の文字サイズの例外）
const AUTHOR_H = 42, AUTHOR_MAX = 11;
function spineAuthor(w) {
  const names = (Array.isArray(w?.authors) ? w.authors.map(a => a.name) : [w?.author]).filter(Boolean).slice(0, 2);
  let lines = names;
  if (names.length === 1 && [...names[0]].length > 4) {
    // 1人で長い名前は2列に。区切り（空白・中黒）があればそこで、なければ真ん中で分ける
    const c = [...names[0]];
    const mid = Math.ceil(c.length / 2);
    const cuts = c.map((x, i) => (/[\s　・＝=]/.test(x) ? i : -1)).filter(i => i > 0 && i < c.length - 1).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid));
    const at = cuts.length && Math.max(cuts[0], c.length - cuts[0]) <= mid + 2 ? cuts[0] : mid;
    lines = [c.slice(0, at).join(''), c.slice(at).join('').replace(/^[\s　]+/, '')];
  }
  // 半角の英数字は縦に寝かせて並ぶので、およそ0.6文字分として数える
  const len = (t) => [...t].reduce((n, x) => n + (/[\x20-\x7e]/.test(x) ? 0.62 : 1.02), 0);
  const size = Math.min(AUTHOR_MAX, Math.floor(AUTHOR_H / Math.max(1, ...lines.map(len)) * 10) / 10);
  return h('span', { class: 'spine-author', style: `font-size:${size}px` }, lines.map(t => h('span', {}, t)));
}

export function spineOf(workId) {
  const w = app.ix.works.get(workId);
  const color = colorOf(workId);
  const set = coverPaint(color);
  const band = typeof color === 'string' ? null : coverPaint(color.bottom);
  // 長い題名は、文字を小さくして背表紙を少し太くする（2列に収まるのは18文字くらいまで）
  const title = (w?.title || '').replace(/^【テスト】/, '');
  const n = [...title].length;
  const [size, min] = n > 33 ? [10, 46] : n > 18 ? [11, 40] : [13, 34];
  const drawn = h('div', { class: 'spine-drawn' + (band ? ' is-two' : ''), style: `width:${Math.max(min, 34 + (hashOf(String(workId)) % 4) * 4)}px` },
    h('span', { class: 'spine-title', style: `font-size:${size}px` }, title), spineAuthor(w));
  drawn.style.background = band ? `linear-gradient(to bottom, ${color.top} 0 75%, ${color.bottom} 75% 100%)` : set.background;
  drawn.querySelector('.spine-title').style.color = set.topInk;
  drawn.querySelector('.spine-author').style.color = band ? band.topInk : set.topInk;
  return h('div', { class: 'spine' + (isFavorite(`work:${workId}`) ? ' is-fav' : '') }, drawn);
}

// 並べ方の設定。まだ選んでいない人は背表紙
export const shelfView = () => user.settings.shelf_view || 'spine';

// 表紙で並べる／背表紙で並べる（設定に保存）
export function shelfViewSwitch() {
  const v = shelfView();
  const b = (key, label, ic) => h('button', { class: 'seg-btn seg-icon' + (v === key ? ' is-on' : ''), 'aria-pressed': String(v === key), 'aria-label': label, title: label,
    onclick: async () => { try { await saveSettings({ shelf_view: key }); app.render(); } catch (e) { errorToast(e); } } }, ic);
  return h('div', { class: 'seg seg-mini', role: 'group', 'aria-label': '並べ方' }, b('cover', '表紙で並べる', '表紙'), b('spine', '背表紙で並べる', '背表紙'));
}
