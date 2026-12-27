// S-02 気になる一覧／S-03 読んだ一覧（マイページの中）：表紙タイル、絞り込み、並び替え
import { app, go } from '../state.js';
import { h, coverTile, errorToast, icon, markSwiped } from '../ui.js';
import { user, saveSettings } from '../store.js';
import { acquisitionText } from '../flows.js';
import { hero, readStatusText, hasAnime, workLink, newSince, favStar, coverOf, colorOf, publisherOf, spineOf, openCollectionPicker, shelfView } from './common.js';
import { onLongPress, isPointerFine } from '../ui.js';

// 絞り込みの状態（タブごと。保存はしない）
const filters = { KEEP: newFilter(), CHECK: newFilter() };
function newFilter() { return { acq: new Set(), person: new Set(), anime: false, open: false }; }

// 入手方法の絞り込み用の値（作品の既定値＋巻ごとの有効な設定）
function acqToken(acq, appId) { return acq === 'digital' ? `digital:${appId || ''}` : acq; }
function acqTokensOfWork(workId) {
  const set = new Set();
  const w = user.works.get(workId);
  if (w?.acquisition) set.add(acqToken(w.acquisition, w.app_id));
  for (const v of app.ix.volumesByWork.get(workId) || []) {
    const uv = user.volumes.get(v.volume_id);
    if (uv?.acquisition) set.add(acqToken(uv.acquisition, uv.app_id));
  }
  return set;
}
function tokenLabel(t) {
  if (t.startsWith('digital:')) return acquisitionText('digital', t.slice(8) || null);
  return acquisitionText(t, null);
}

// paged：3×3（9件）ずつのページにして横にめくる（マイページの「読んだ」）。star：書影に☆を重ねる
export function renderList(root, status, { embedded = false, paged = false, star = false } = {}) {
  const f = filters[status];
  // マスターに存在する作品だけを表示（存在しないIDの記録は消さずに残す）
  const all = [...user.works.values()].filter(w => w.status === status && app.ix.works.has(w.work_id));
  const acqOptions = new Set(), personOptions = new Set();
  all.forEach(w => { acqTokensOfWork(w.work_id).forEach(t => acqOptions.add(t)); if (w.rec_source === '人' && w.rec_person_name) personOptions.add(w.rec_person_name); });
  // 選択中だが選択肢から消えた値は外す
  [...f.acq].forEach(t => { if (!acqOptions.has(t)) f.acq.delete(t); });
  [...f.person].forEach(p => { if (!personOptions.has(p)) f.person.delete(p); });

  const matched = all.filter(w => {
    if (f.acq.size) { const ts = acqTokensOfWork(w.work_id); if (![...f.acq].some(t => ts.has(t))) return false; }
    if (f.person.size && !(w.rec_source === '人' && f.person.has(w.rec_person_name))) return false;
    if (f.anime && !hasAnime(w.work_id)) return false;
    return true;
  });
  const sort = user.settings.sort || 'updated';
  const kanaOf = (w) => { const m = app.ix.works.get(w.work_id); return m.title_kana || m.title; };
  matched.sort(sort === 'kana'
    ? (a, b) => kanaOf(a).localeCompare(kanaOf(b), 'ja')
    : (a, b) => b.updated_at.localeCompare(a.updated_at));

  const activeCount = f.acq.size + f.person.size + (f.anime ? 1 : 0);
  const chip = (label, on, toggle, cls = 'chip-toggle') => h('button', { class: `chip ${cls}` + (on ? ' is-on' : ''), 'aria-pressed': String(on), onclick: () => { toggle(); app.render(); } }, label);
  const filterBody = h('div', { class: 'filter-body stack-s', hidden: !f.open },
    acqOptions.size ? h('div', { class: 'stack-s' }, h('p', { class: 'label' }, '入手方法・電子サービス'),
      h('div', { class: 'chips' }, [...acqOptions].sort().map(t => chip(tokenLabel(t), f.acq.has(t), () => (f.acq.has(t) ? f.acq.delete(t) : f.acq.add(t)))))) : null,
    personOptions.size ? h('div', { class: 'stack-s' }, h('p', { class: 'label' }, 'おすすめした人'),
      h('div', { class: 'chips' }, [...personOptions].sort((a, b) => a.localeCompare(b, 'ja')).map(p => chip(p, f.person.has(p), () => (f.person.has(p) ? f.person.delete(p) : f.person.add(p)))))) : null,
    h('div', { class: 'stack-s' }, h('p', { class: 'label' }, 'アニメ'),
      h('div', { class: 'chips' }, chip('アニメあり', f.anime, () => { f.anime = !f.anime; }))),
    activeCount ? h('button', { class: 'btn btn-s', onclick: () => { filters[status] = { ...newFilter(), open: true }; app.render(); } }, '絞り込みを解除') : null,
    h('p', { class: 'note' }, '別の種類の条件は「すべて満たす」、同じ種類の中で複数選ぶと「どれか1つ」で絞り込みます。'));
  const filterHead = h('button', { class: 'disclosure', 'aria-expanded': String(f.open), onclick: () => { f.open = !f.open; app.render(); } },
    h('span', {}, `くわしく設定：絞り込み（いまは${activeCount ? `${activeCount}件で絞り込み中` : ' すべて表示'}）`), icon('chevron', 18));

  const seg = (value, label) => h('button', {
    class: 'seg-btn' + (sort === value ? ' is-on' : ''), 'aria-pressed': String(sort === value),
    onclick: async () => { try { await saveSettings({ sort: value }); app.render(); } catch (e) { errorToast(e); } },
  }, label);

  // 書影タイル：題名は2行まで、説明は1行（出版社・進み具合・アニメ・新刊）。ページ送りでも高さがそろう
  const tile = (w) => {
    const m = app.ix.works.get(w.work_id);
    const rs = readStatusText(w.work_id);
    const n = newSince(w.work_id);
    const kind = m.is_oneshot ? '読切' : m.is_candidate ? '新着候補' : '';
    const meta = [publisherOf(w.work_id).replace(/^【テスト】/, ''), rs].filter(Boolean).join('・');
    const link = workLink(w.work_id, h('div', { class: 'tile' },
      coverTile(m.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }),
      h('span', { class: 'tile-title' }, m.title),
      meta ? h('span', { class: 'tile-sub' }, meta) : null,
      (kind || hasAnime(w.work_id) || n.vols || n.chs) ? h('span', { class: 'tile-meta' },
        kind ? h('span', { class: 'badge' }, kind) : null,
        hasAnime(w.work_id) ? h('span', { class: 'badge' }, 'アニメあり') : null,
        n.vols ? h('span', { class: 'badge badge-new' }, '新刊あり') : n.chs ? h('span', { class: 'badge badge-new' }, '更新あり') : null) : null));
    return h('li', { class: 'tile-wrap' }, star ? favStar(`work:${w.work_id}`, m.title) : null, link);
  };
  // 背表紙で並べる（マイページ）：押すと作品、長押しでコレクションを選ぶ
  const spineItem = (w) => {
    const m = app.ix.works.get(w.work_id);
    const link = workLink(w.work_id, spineOf(w.work_id), 'spine-link');
    link.setAttribute('aria-label', m.title);
    onLongPress(link, () => openCollectionPicker(`work:${w.work_id}`, m.title));
    return h('li', {}, link, favStar(`work:${w.work_id}`, m.title));
  };
  const spineMode = star && shelfView() === 'spine';
  const grid = spineMode ? h('div', { class: 'stack-s' }, h('ul', { class: 'spine-shelf' }, matched.map(spineItem)), h('p', { class: 'note' }, (isPointerFine() ? '背表紙を押すと作品が開きます。下の☆でお気に入りにできます。' : '背表紙を押すと作品、長押しでコレクションに入れられます。下の☆でお気に入りにできます。')))
    : paged ? pager(matched, tile, status) : h('ul', { class: 'tile-grid' }, matched.map(tile));

  let body;
  if (!all.length) {
    body = h('div', { class: 'empty box' },
      h('p', { class: 'body' }, status === 'KEEP' ? '「気になる」にはまだ作品がありません。' : '「読んだ」にはまだ作品がありません。'),
      h('p', { class: 'note' }, '「探す」で作品を見つけて登録すると、ここに並びます。'),
      h('button', { class: 'btn', onclick: () => go('#search') }, '作品を探す'));
  } else if (!matched.length) {
    body = h('div', { class: 'empty box' },
      h('p', { class: 'body' }, `絞り込みに合う作品がありません（登録は${all.length}件あります）。`),
      h('button', { class: 'btn', onclick: () => { filters[status] = newFilter(); app.render(); } }, '絞り込みを解除'));
  } else {
    body = h('div', {}, h('p', { class: 'note' }, activeCount ? `${matched.length}件（全${all.length}件）` : `${all.length}件`), grid);
  }

  root.append(...[
    embedded ? null : hero(status === 'KEEP' ? '気になる漫画' : '読んだ漫画',
      status === 'KEEP' ? 'これから読みたい作品の置き場所です。読んだら「読んだ」に移しましょう。' : '読んでいる作品の進み具合を確認できます。'),
    h('div', { class: embedded ? 'stack' : 'section stack' },
      h('div', { class: 'seg', role: 'group', 'aria-label': '並び替え' }, seg('updated', '記録が新しい順'), seg('kana', '作品名の読み順')),
      h('div', { class: 'disclosure-wrap' }, filterHead, filterBody),
      body)].filter(Boolean));
}

// 6件（3列×2段）ずつのページ。どのスマホでも1ページが画面に収まる大きさにする。
// 指で横に払うと1ページずつ「ペラッ」とめくれる（途中で止まらない）。下の丸を押しても移動できる
const pagerAt = new Map();
const PER_PAGE = 6;
function pager(list, tile, key = 'read') {
  const pages = [];
  for (let i = 0; i < list.length; i += PER_PAGE) pages.push(list.slice(i, i + PER_PAGE));
  let at = Math.min(pagerAt.get(key) || 0, Math.max(0, pages.length - 1));
  const strip = h('div', { class: 'pager-strip' }, pages.map(p => h('ul', { class: 'tile-grid pager-page' }, p.map(tile))));
  const view = h('div', { class: 'pager-view' }, strip);
  if (pages.length < 2) return view;
  const dots = h('div', { class: 'pager-dots' }, pages.map((_, i) => h('button', { class: 'dot', 'aria-label': `${i + 1}ページ目`, onclick: () => go(i) })));
  const label = h('span', { class: 'pager-count num' });
  const go = (i, animate = true) => {
    at = Math.max(0, Math.min(pages.length - 1, i)); pagerAt.set(key, at);
    strip.style.transition = animate ? 'transform 0.28s cubic-bezier(0.2, 0.8, 0.2, 1)' : 'none';
    strip.style.transform = `translateX(${-at * 100}%)`;
    [...dots.children].forEach((d, j) => { d.classList.toggle('is-on', at === j); d.setAttribute('aria-current', at === j ? 'true' : 'false'); });
    label.textContent = `${at + 1} / ${pages.length}`;
  };
  // 横に払う：指について動き、離すと前後どちらかのページにぴたっと止まる
  let x0 = 0, y0 = 0, dx = 0, t0 = 0, mode = null;
  view.addEventListener('pointerdown', (e) => { x0 = e.clientX; y0 = e.clientY; dx = 0; t0 = Date.now(); mode = 'wait'; });
  view.addEventListener('pointermove', (e) => {
    if (!mode) return;
    const mx = e.clientX - x0, my = e.clientY - y0;
    if (mode === 'wait') { if (Math.abs(mx) < 10 && Math.abs(my) < 10) return; mode = Math.abs(mx) > Math.abs(my) ? 'h' : null; if (!mode) return; }
    dx = mx;
    const edge = (at === 0 && dx > 0) || (at === pages.length - 1 && dx < 0) ? 0.3 : 1; // 端では少しだけ動く
    strip.style.transition = 'none';
    strip.style.transform = `translateX(calc(${-at * 100}% + ${dx * edge}px))`;
  });
  const end = () => {
    if (mode !== 'h') { mode = null; return; }
    mode = null; markSwiped();
    const fast = Math.abs(dx) / Math.max(1, Date.now() - t0) > 0.4;
    if (Math.abs(dx) > view.clientWidth * 0.18 || (fast && Math.abs(dx) > 20)) go(at + (dx < 0 ? 1 : -1)); else go(at);
  };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  go(at, false);
  return h('div', { class: 'pager' }, view, h('div', { class: 'pager-foot' }, dots, label));
}
