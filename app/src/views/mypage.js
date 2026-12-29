// マイページ（2026-12-24 作り直し）：まとめ → お気に入り・コレクション → 読んだ
// ・MY BEST（殿堂入り）はやめて、コレクション（インスタのコレクションのようなまとまり）にした
// ・☆（お気に入り）は、マイページの「読んだ」の書影にだけ出す（まだ読んでいない作品には付けない）
import { app } from '../state.js';
import { h, icon, coverTile, sectionHead, openSheet, confirmSheet, toast, errorToast, onLongPress, isPointerFine } from '../ui.js';
import {
  user, saveSettings, collections, collectionOf, toggleInCollection, setCollectionItems, addCollection, renameCollection, deleteCollection,
} from '../store.js';
import { stackLine, shareShelf } from './fun.js';
import { workLink, coverOf, colorOf, favStar, spineOf, shelfViewSwitch, shelfView } from './common.js';
import { renderList } from './list.js';
import { tagsOf } from '../tags.js';

const view = { col: 'fav', sorting: false };

// ---- アイコン画像：選んだ画像を正方形に切り抜き、小さくして保存する ----
function pickAvatar() {
  const input = h('input', { type: 'file', accept: 'image/*', hidden: true });
  input.addEventListener('change', () => {
    const file = input.files && input.files[0];
    if (!file) return;
    const img = new Image();
    img.onload = async () => {
      const size = 256, c = document.createElement('canvas');
      c.width = size; c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      try { await saveSettings({ avatar: c.toDataURL('image/jpeg', 0.85) }); toast('アイコンを変えました'); app.render(); } catch (e) { errorToast(e); }
    };
    img.onerror = () => toast('この画像は読み込めませんでした。別の画像を選んでください', 'error');
    img.src = URL.createObjectURL(file);
  });
  document.body.append(input);
  input.click();
  setTimeout(() => input.remove(), 60000);
}

function heroBlock() {
  const a = user.settings.avatar;
  return h('header', { class: 'hero mypage-hero' },
    h('button', { class: 'avatar avatar-btn', 'aria-label': 'アイコンの画像を変える', onclick: pickAvatar },
      a ? h('img', { src: a, alt: '' }) : icon('mypage', 32), h('span', { class: 'avatar-edit' }, '変える')),
    h('div', {}, h('h1', { class: 'display' }, 'マイページ'),
      h('p', { class: 'lead' }, 'アイコンを押すと画像を変えられます。設定でGoogleにログインすると、スマホとパソコンで記録をそろえられます。')));
}

// ---- まとめ（2026-12-24 その5）：眺めて楽しむ場所なので、ここだけShelf風のカードにする（デザインルールの例外）。
// 色はコーポレートカラー（薄緑・イエロー・薄ベージュ）。カードを横にめくる。数字は画面に入ったときに数え上げる
const TILT = [-8, 6, -3, 9, -6, 4, -10, 7];
const SPOT = [[4, 30], [22, 6], [40, 34], [58, 8], [74, 30], [12, 58], [50, 60], [76, 62]];
function collage(ids) {
  if (!ids.length) return h('p', { class: 'sum-empty' }, 'まだありません。「読んだ」にすると、ここに表紙が集まります。');
  return h('div', { class: 'collage', 'aria-hidden': 'true' }, ids.slice(0, 8).map((id, i) => {
    const w = app.ix.works.get(id);
    return h('div', { class: 'collage-item', style: `left:${SPOT[i][0]}%;top:${SPOT[i][1]}px;--tilt:${TILT[i]}deg;--i:${i}` }, coverTile(w.title, { small: true, src: coverOf(id), color: colorOf(id) }));
  }));
}
function summarySection() {
  const now = new Date();
  const inMonth = (iso) => { if (!iso) return false; const d = new Date(iso); return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); };
  const checked = [...user.works.values()].filter(w => w.status === 'CHECK' && app.ix.works.has(w.work_id));
  const isShot = (w) => !!app.ix.works.get(w.work_id)?.is_oneshot;
  const series = checked.filter(w => !isShot(w)), shots = checked.filter(isShot);
  const vols = [...user.volumes.values()].filter(v => v.is_read);
  const monthWorks = checked.filter(w => inMonth(w.check_at)).sort((a, b) => (b.check_at || '').localeCompare(a.check_at || ''));
  const n = (v) => h('span', { class: 'num', 'data-count': String(v) }, String(v));
  // おすすめしてくれた人（読んだ作品のきっかけから）
  const people = new Map();
  checked.forEach(w => { if (w.rec_source === '人' && w.rec_person_name) people.set(w.rec_person_name, (people.get(w.rec_person_name) || 0) + 1); });
  const top = [...people.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  const cards = [
    h('li', { class: 'sum-card sum-card-green' },
      h('p', { class: 'sum-card-kicker' }, `${now.getMonth() + 1}月の記録`),
      h('p', { class: 'sum-card-big' }, n(monthWorks.length), h('span', { class: 'sum-card-unit' }, '作品を読みました')),
      collage(monthWorks.map(w => w.work_id))),
    h('li', { class: 'sum-card sum-card-yellow' },
      h('p', { class: 'sum-card-kicker' }, 'これまでに読んだ作品'),
      h('p', { class: 'sum-card-big' }, n(checked.length), h('span', { class: 'sum-card-unit' }, '作品')),
      h('ul', { class: 'sum-card-list' },
        h('li', {}, h('span', {}, '連載作品'), h('span', {}, n(series.length), ' 作品')),
        h('li', {}, h('span', {}, '読切'), h('span', {}, n(shots.length), ' 作品')),
        h('li', {}, h('span', {}, '単行本'), h('span', {}, n(vols.length), ' 冊'))),
      stackLine()),
    h('li', { class: 'sum-card sum-card-beige' },
      h('p', { class: 'sum-card-kicker' }, 'おすすめしてくれた人'),
      top.length ? h('ol', { class: 'sum-card-rank' }, top.map(([name, c], i) => h('li', {}, h('span', { class: 'num rank-no' }, String(i + 1)), h('span', { class: 'rank-name' }, name), h('span', {}, n(c), ' 作品'))))
        : h('p', { class: 'sum-empty' }, '「気になる」に入れるときに、おすすめしてくれた人を記録すると、ここに並びます。')),
  ];
  return h('section', { class: 'section stack' },
    sectionHead('SUMMARY', '読んだ記録のまとめ'),
    h('ul', { class: 'sum-cards' }, cards),
    h('p', { class: 'note' }, '横にめくると続きがあります。連載作品には、完結した作品やWeb連載も含みます。年末には「今年読んだもの」のまとめを出す予定です。'));
}

// ---- お気に入り・コレクション ----
const readWorks = () => [...user.works.values()].filter(w => w.status === 'CHECK' && app.ix.works.has(w.work_id));

function openNewCollection() {
  const input = h('input', { class: 'input', placeholder: '例：読み返したい、泣ける、人に勧めたい', 'aria-label': 'コレクションの名前', maxlength: 20 });
  const err = h('p', { class: 'note error', role: 'alert' });
  const save = async () => {
    try { const c = await addCollection(input.value); view.col = c.id; close(); toast(`「${c.name}」を作りました`); app.render(); }
    catch (e) { err.textContent = e.message; }
  };
  const close = openSheet('新しいコレクション', h('div', { class: 'stack' },
    h('p', { class: 'body' }, '読んだ作品を、自分で決めたまとまりに集められます。'),
    input, err, h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: () => close() }, 'やめる'), h('button', { class: 'btn btn-final', onclick: save }, '作る'))));
}

function openRename(c) {
  const input = h('input', { class: 'input', value: c.name, 'aria-label': 'コレクションの名前', maxlength: 20 });
  const err = h('p', { class: 'note error', role: 'alert' });
  const close = openSheet('名前を変える', h('div', { class: 'stack' }, input, err,
    h('div', { class: 'row-end' }, h('button', { class: 'btn', onclick: () => close() }, 'やめる'),
      h('button', { class: 'btn btn-final', onclick: async () => { try { await renameCollection(c.id, input.value); close(); app.render(); } catch (e) { err.textContent = e.message; } } }, '変える'))));
}

// 並べ替え：長押しで揺れるマスの表示になり、指で動かす。「完了」で保存（外すのは☆で）
function sortGrid(c, works) {
  let order = works.map(w => `work:${w.work_id}`);
  const grid = h('ul', { class: 'tile-grid col-sort is-sorting' }, works.map(w => h('li', { class: 'tile-wrap', 'data-id': `work:${w.work_id}` },
    h('div', { class: 'tile' }, coverTile(w.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }), h('span', { class: 'tile-title' }, w.title)))));
  let dragging = null;
  grid.addEventListener('pointerdown', (e) => {
    const li = e.target.closest('li'); if (!li) return;
    dragging = li; li.classList.add('is-dragging'); grid.setPointerCapture?.(e.pointerId);
  });
  grid.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const over = [...grid.children].find(li => { const b = li.getBoundingClientRect(); return li !== dragging && e.clientX > b.left && e.clientX < b.right && e.clientY > b.top && e.clientY < b.bottom; });
    if (!over) return;
    const b = over.getBoundingClientRect();
    over[e.clientX > b.left + b.width / 2 ? 'after' : 'before'](dragging);
  });
  const end = () => { if (!dragging) return; dragging.classList.remove('is-dragging'); dragging = null; order = [...grid.children].map(li => li.dataset.id); };
  grid.addEventListener('pointerup', end); grid.addEventListener('pointercancel', end);
  grid.addEventListener('touchmove', (e) => { if (dragging) e.preventDefault(); }, { passive: false });
  grid.addEventListener('contextmenu', (e) => e.preventDefault());
  const done = async () => {
    const rest = collectionOf(c.id).items.filter(k => !order.includes(k));
    try { await setCollectionItems(c.id, [...order, ...rest]); view.sorting = false; toast('並べ替えました'); app.render(); } catch (e) { errorToast(e); }
  };
  return h('div', { class: 'stack' },
    h('div', { class: 'row-between' }, h('p', { class: 'note' }, isPointerFine() ? 'マウスで書影をつかんで動かし、並べ替えます。' : '指で動かして並べ替えます。'), h('button', { class: 'btn btn-final btn-s', onclick: done }, '完了')),
    grid);
}

function collectionSection() {
  const pc = isPointerFine();
  const cols = collections();
  if (!cols.some(c => c.id === view.col)) view.col = 'fav';
  const c = collectionOf(view.col);
  const works = c.items.map(k => (k.startsWith('work:') ? app.ix.works.get(k.slice(5)) : null)).filter(Boolean);
  const chip = (x) => h('button', { class: 'chip' + (x.id === c.id ? ' is-on' : ''), 'aria-pressed': String(x.id === c.id), onclick: () => { view.col = x.id; view.sorting = false; app.render(); } },
    x.id === 'fav' ? `★ ${x.name}（${x.items.length}）` : `${x.name}（${x.items.length}）`);

  let body;
  if (view.sorting && works.length) body = sortGrid(c, works);
  else if (works.length && shelfView() === 'spine') {
    body = h('ul', { class: 'spine-shelf' }, works.map(w => {
      const link = workLink(w.work_id, spineOf(w.work_id), 'spine-link');
      link.setAttribute('aria-label', w.title);
      onLongPress(link, () => { view.sorting = true; app.render(); });
      return h('li', {}, link, favStar(`work:${w.work_id}`, w.title));
    }));
  } else if (works.length) {
    body = h('ul', { class: 'shelf' }, works.map(w => {
      const link = workLink(w.work_id, h('div', { class: 'tile' }, coverTile(w.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }), h('span', { class: 'tile-title' }, w.title)));
      onLongPress(link, () => { view.sorting = true; app.render(); });
      return h('li', { class: 'tile-wrap shelf-item' }, favStar(`work:${w.work_id}`, w.title), link);
    }));
  } else {
    body = h('p', { class: 'note' }, c.id === 'fav' ? '下の「読んだ」の書影にある ☆ を押すと、ここに入ります。' : (pc ? 'まだ作品が入っていません。☆の横の「▾」で、このコレクションを選べます。' : 'まだ作品が入っていません。☆を長押しすると、このコレクションを選べます。'));
  }
  return h('section', { class: 'section stack' },
    sectionHead('FAVORITE', 'お気に入り・コレクション'),
    h('div', { class: 'chips' }, cols.map(chip), h('button', { class: 'chip chip-add', onclick: openNewCollection }, '＋ 新しく作る')),
    body,
    view.sorting || !works.length ? null : h('div', { class: 'choice-row' },
      // パソコンでは、長押しの代わりに「並べ替え」ボタン
      pc && works.length > 1 ? h('button', { class: 'btn btn-s', onclick: () => { view.sorting = true; app.render(); } }, '並べ替え') : null,
      works.length ? h('button', { class: 'btn btn-s', onclick: () => shareShelf(works, c.name) }, '画像にする') : null,
      c.id === 'fav' ? null : h('button', { class: 'btn btn-s', onclick: () => openRename(c) }, '名前を変える'),
      c.id === 'fav' ? null : h('button', { class: 'btn btn-s btn-danger-outline', onclick: async () => {
        const ok = await confirmSheet({ title: 'コレクションを消す', message: `「${c.name}」を消します。入っていた作品は、お気に入りには残ります。`, okLabel: '消す', danger: true });
        if (!ok) return;
        try { await deleteCollection(c.id); view.col = 'fav'; toast('コレクションを消しました'); app.render(); } catch (e) { errorToast(e); }
      } }, '消す')),
    !view.sorting && works.length ? h('p', { class: 'note' }, pc ? '☆を押すとお気に入り、横の「▾」でコレクションに分けられます。' : '☆を押すとお気に入り、長押しでコレクションに分けられます。書影を長押しすると並べ替え。') : null);
}

// ---- 本棚の成分（円グラフ）----
// 「読んだ」作品のうち、成分のある作品だけで計算する。1作品を1として、成分が3つある作品は3分の1ずつ数える
const TASTE_COLORS = ['#009968', '#EA5415', '#065192', '#FFDF00', '#CCFFCC', '#EEE9D2'];
export function tasteOf(workIds) {
  const sum = new Map();
  let works = 0;
  for (const id of workIds) {
    const t = tagsOf(id);
    if (!t.length) continue;
    works++;
    for (const x of t) sum.set(x, (sum.get(x) || 0) + 1 / t.length);
  }
  const all = [...sum].sort((a, b) => b[1] - a[1]);
  const top = all.slice(0, TASTE_COLORS.length).map(([tag, v], i) => ({ tag, rate: v / works, color: TASTE_COLORS[i] }));
  const rest = all.slice(TASTE_COLORS.length).reduce((s, x) => s + x[1], 0);
  if (rest > 0) top.push({ tag: 'そのほか', rate: rest / works, color: '#BDBDBD', other: true });
  return { works, parts: top };
}
function tasteSection() {
  const ids = [...user.works.values()].filter(w => w.status === 'CHECK' && app.ix.works.has(w.work_id)).map(w => w.work_id);
  const { works, parts } = tasteOf(ids);
  if (works < 3) return null; // 少なすぎると、かたよった数字になるので出さない
  const R = 40, C = 2 * Math.PI * R;
  let at = 0;
  const arcs = parts.map(p => { const len = p.rate * C; const s = `<circle cx="60" cy="60" r="${R}" fill="none" stroke="${p.color}" stroke-width="26" stroke-dasharray="${Math.max(0, len - 1.2).toFixed(2)} ${(C - Math.max(0, len - 1.2)).toFixed(2)}" stroke-dashoffset="${(-at).toFixed(2)}" transform="rotate(-90 60 60)"/>`; at += len; return s; }).join('');
  const pic = h('div', { class: 'taste-pie' });
  const pct = (r) => Math.round(r * 100);
  pic.innerHTML = `<svg viewBox="0 0 120 120" role="img" aria-label="本棚の成分：${parts.map(p => `${p.tag}${pct(p.rate)}%`).join('、')}">${arcs}</svg>`;
  const lead = parts.filter(p => !p.other).slice(0, 3).map(p => `${p.tag}${pct(p.rate)}%`).join('、');
  return h('section', { class: 'section stack' }, sectionHead('TASTE', '本棚の成分'),
    h('p', { class: 'body strong' }, `あなたの本棚は、${lead}`),
    h('div', { class: 'taste' }, pic,
      h('ul', { class: 'taste-legend' }, parts.map(p => h('li', {},
        h('span', { class: 'taste-dot', style: `background:${p.color}` }),
        p.other ? h('span', {}, p.tag) : h('a', { class: 'taste-tag', href: `#search-tag-${encodeURIComponent(p.tag)}` }, p.tag),
        h('span', { class: 'num taste-num' }, `${pct(p.rate)}%`))))),
    h('p', { class: 'note' }, `「読んだ」${ids.length}作品のうち、成分のある${works}作品で計算しています。成分の名前を押すと、その成分の作品を探せます。`));
}

export function renderMypage(root) {
  const read = h('section', { class: 'section stack' }, h('div', { class: 'section-head-row' }, sectionHead('READ', '読んだ'), shelfViewSwitch()));
  renderList(read, 'CHECK', { embedded: true, paged: true, star: true });
  const readList = readWorks().sort((a, b) => (b.check_at || '').localeCompare(a.check_at || '')).map(u => app.ix.works.get(u.work_id));
  if (readList.length) read.append(h('div', { class: 'choice-row' }, h('button', { class: 'btn btn-s', onclick: () => shareShelf(readList, '読んだ漫画') }, '画像にする')));
  root.append(...[heroBlock(), summarySection(), tasteSection(), collectionSection(), read].filter(Boolean));
}
