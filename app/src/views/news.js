// 新着（2026-12-24 作り直し）：この1週間に見つかった新連載・読切を、曜日ごとの横スクロールで並べる。
// ・書影の下の「気になる」「読んだ」で記録すると、この一覧から消える
// ・書影を長押しすると「興味なし」（取り消しは下に出る「元に戻す」、または探すで検索して逆スワイプ）
// ・興味なしにしたものを新着でもう一度表示する切り替えはない（1週間で自然に消えるため）
import { app } from '../state.js';
import { h, sectionHead, coverTile, toast, errorToast, onLongPress, isPointerFine, openSheet } from '../ui.js';
import { user, isHidden, setHidden, saveSettings, favEver } from '../store.js';
import { hero, authorLinks, workLink, colorOf, coverOf, favStar, publisherOf, spineOf, shelfView, shelfViewSwitch, newSince } from './common.js';
import { itemRow, readLink } from './rows.js';
import { statusButtons } from '../flows.js';
import { nextDate } from '../lib/schedule.js';

// 日本時間の今日（2026-12-25 の形）。開いたときの時刻で決まる
const TODAY = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const DAYS = 7;
const WEEK_EN = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const WEEK_JA = ['日', '月', '火', '水', '木', '金', '土'];
const view = { seg: 'all', site: new Set() };

const md = (iso) => { const d = (iso || '').slice(0, 10); return d ? `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}` : ''; };
const siteName = (id) => app.ix.sites.get(id)?.name || '（不明なサイト）';
const dayOf = (iso) => (iso || '').slice(0, 10);
const daysAgo = (iso) => Math.round((Date.parse(TODAY) - Date.parse(dayOf(iso))) / 864e5);
export const isNew = (iso) => { const d = daysAgo(iso); return d >= 0 && d < DAYS; };
// 気になる・読んだにしたものは新着から消す。ただし、この新着を開いているあいだに記録したものは、
// 開き直すまで残して、ほかのタブと同じ反応（✓・小さな弾み・続けて出る入力）を見せる
const keptNow = new Set();
let keptSeq = -1;
const recorded = (id) => user.works.has(id) && !keptNow.has(id);

// 新着に出すもの（新連載・読切をまとめて、日付つきで）
function entries() {
  const cands = [...app.ix.candidates.values()].map(c => ({ id: c.candidate_id, kind: '新連載', date: c.first_seen_at, site: c.site_id, url: c.url, author: c.author }));
  const shots = app.ix.oneshots.map(o => ({ id: o.oneshot_id, kind: '読切', date: o.published_at, site: o.site_id, url: o.url, author: o.author, award: o.award_name ? `${o.award_name} ${o.award_rank}` : null }));
  return [...cands, ...shots].filter(e => isNew(e.date) && !isHidden(e.id) && !recorded(e.id));
}

async function hide(id) {
  try {
    await setHidden(id, true); app.render();
    toast('興味なしにしました', 'info', { label: '元に戻す', onclick: async () => { await setHidden(id, false); app.render(); } });
  } catch (e) { errorToast(e); }
}

// 横スクロールの1枚
function card(e) {
  const w = app.ix.works.get(e.id);
  const cover = workLink(e.id, coverTile(w.title, { src: w.cover, color: colorOf(e.id) }), 'news-cover');
  const pc = isPointerFine();
  if (!pc) onLongPress(cover, () => hide(e.id));
  const li = h('li', { class: 'news-card' + (user.works.has(e.id) ? ' is-recorded' : '') },
    cover, favStar(`work:${e.id}`, w.title),
    h('p', { class: 'news-meta' }, h('span', { class: 'news-kind' }, e.kind), siteName(e.site)),
    workLink(e.id, h('span', { class: 'news-title' }, w.title), 'news-title-link'),
    e.award ? h('p', { class: 'tag-award news-award' }, `受賞：${e.award}`) : null,
    user.works.has(e.id) ? h('p', { class: 'news-recorded' }, '記録しました（次に開くと消えます）') : null,
    h('div', { class: 'news-actions' }, statusButtons(e.id),
      // パソコンでは、長押しの代わりに「興味なし」のボタンを出す
      pc && !user.works.has(e.id) ? h('button', { class: 'btn btn-s btn-hide', onclick: () => hide(e.id) }, '興味なし') : null));
  // 押したら、この作品は今回は消さずに残す
  li.addEventListener('click', (ev) => { if (ev.target.closest('[data-status-btn]')) keptNow.add(e.id); }, true);
  return li;
}

const shelf = (list) => h('ul', { class: 'news-shelf' }, list.map(card));

// 初めてのときだけの説明。説明そのものを長押しすると消える（書影の長押しの練習になる）
function longPressHint() {
  const seen = user.settings.hints_seen || [];
  if (seen.includes('longpress') || isPointerFine()) return null;
  const box = h('div', { class: 'swipe-hint hint-press', role: 'note' },
    h('span', {}, '書影を長押しすると「興味なし」になります'),
    h('span', { class: 'hint-try' }, 'この説明を長押しすると消えます'));
  onLongPress(box, async () => { try { await saveSettings({ hints_seen: [...seen, 'longpress'] }); app.render(); } catch (e) { errorToast(e); } });
  return box;
}

// 追いかけ中の作家の新作（新着の一番上）
// ---- あなたへのお知らせ（新着のいちばん上）----
// 1. お気に入りにしたことのある作品の作者（と、追いかけ中の作家）の、新連載・読切
// 2. 「気になる」にした作品の更新（この1週間に新しい話が出た・新刊が入った）
// 設定の「新着のお知らせ」で消せる（news_for_you === false）
const authorNames = (s) => (s || '').split(/[、,\t]/).map(x => x.trim()).filter(Boolean);
function myAuthors() {
  const names = new Set(user.authors.keys());
  for (const key of favEver()) {
    if (!key.startsWith('work:')) continue;
    for (const a of app.ix.works.get(key.slice(5))?.authors || []) if (a.name) names.add(a.name);
  }
  return names;
}
function wantUpdates() {
  const weekAgo = new Date(Date.parse(TODAY) - (DAYS - 1) * 864e5).toISOString().slice(0, 10);
  const out = [];
  for (const u of user.works.values()) {
    if (u.status !== 'KEEP') continue;
    const w = app.ix.works.get(u.work_id);
    if (!w || w.is_oneshot || w.is_candidate) continue;
    const seen = (u.seen_at || u.keep_at || '').slice(0, 10);
    const last = (w.ch?.last || '').slice(0, 10);
    const fresh = newSince(u.work_id);
    const what = fresh.vols ? '新刊あり' : (fresh.chs || (last && last >= weekAgo && last > seen)) ? '更新あり' : '';
    if (what) out.push({ w, what, last });
  }
  return out.sort((a, b) => b.last.localeCompare(a.last)).slice(0, 20);
}
function forYouSection(all) {
  if (user.settings.news_for_you === false) return null;
  const names = myAuthors();
  const keeps = [...user.works.values()].some(u => u.status === 'KEEP');
  if (!names.size && !keeps) return null;
  const list = all.filter(e => authorNames(e.author).some(n => names.has(n)));
  const ups = wantUpdates();
  const off = h('a', { class: 'btn-link note', href: '#settings' }, '設定で消せます');
  if (!list.length && !ups.length) return h('section', { class: 'section stack-s' },
    h('div', { class: 'section-head-row' }, sectionHead('FOR YOU', 'あなたへのお知らせ'), off),
    h('p', { class: 'note' }, 'いまは、お知らせはありません。お気に入りにした作品の作者の新作と、「気になる」にした作品の更新があると、ここに出ます。'));
  return h('section', { class: 'section stack' },
    h('div', { class: 'section-head-row' }, sectionHead('FOR YOU', 'あなたへのお知らせ'), off),
    list.length ? h('div', { class: 'stack-s' }, h('p', { class: 'label' }, `お気に入りの作品の作者の新作（${list.length}）`), shelf(list)) : null,
    ups.length ? h('div', { class: 'stack-s' }, h('p', { class: 'label' }, `「気になる」作品の更新（${ups.length}）`),
      h('ul', { class: 'news-shelf' }, ups.map(({ w, what }) => h('li', { class: 'news-card' },
        workLink(w.work_id, coverTile(w.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }), 'news-cover'),
        h('p', { class: 'news-meta' }, h('span', { class: 'badge badge-new' }, what), placeOf(w)),
        workLink(w.work_id, h('span', { class: 'news-title' }, w.title), 'news-title-link'))))) : null);
}

function siteChips(all) {
  const ids = [...new Set(all.map(x => x.site))];
  if (ids.length < 2) return null;
  return h('div', { class: 'chips chips-scroll' }, ids.map(id => h('button', {
    class: 'chip chip-toggle' + (view.site.has(id) ? ' is-on' : ''), 'aria-pressed': String(view.site.has(id)),
    onclick: () => { view.site.has(id) ? view.site.delete(id) : view.site.add(id); app.render(); },
  }, siteName(id))));
}

// ---- 私の本棚：「読んだ」に入れた連載中の作品を、次の連載日の順に並べる ----
// ・更新があったかは確かめない。休載も考えない（決まった連載日だけを出す）
// ・連載が終わるまでずっと並び、完結が分かったら消える。完結が分からない作品は「外す」で消せる（探すや読んだの記録はそのまま）
const isMine = (w) => !w.is_oneshot && !w.finished && !(w.format === '単行本' && w.volumes_complete);
const offShelf = () => user.settings.shelf_off || [];
async function takeOff(w) {
  const before = offShelf();
  try {
    await saveSettings({ shelf_off: [...before, w.work_id] }); app.render();
    toast(`「${w.title}」を私の本棚から外しました`, 'info', { label: '元に戻す', onclick: async () => { await saveSettings({ shelf_off: before }); app.render(); } });
  } catch (e) { errorToast(e); }
}
function myWorks() {
  const off = new Set(offShelf());
  return [...user.works.values()].filter(u => u.status === 'CHECK' && !off.has(u.work_id)).map(u => app.ix.works.get(u.work_id)).filter(w => w && isMine(w))
    .map(w => ({ w, next: nextDate(w, TODAY) }));
}
const urlOf = (w) => w.url || (w.read_at || []).find(r => r.url)?.url;
const placeOf = (w) => (w.site_id && app.ix.sites.get(w.site_id)?.name) || w.magazine || publisherOf(w.work_id);
const whenText = (w, next) => next ? `${(w.next && w.next === next.date) ? '次回更新日' : (w.schedule || '').replace(/（推定）$/, '')}${next.guess ? '（目安）' : ''}` : '';

// 背表紙：押すと下から小窓が出て、読む・くわしく・外す を選べる
function openMySheet({ w, next }) {
  const url = urlOf(w);
  const close = openSheet(w.title, h('div', { class: 'stack' },
    h('p', { class: 'note' }, [placeOf(w), next ? `次は ${md(next.date)}（${WEEK_JA[new Date(`${next.date}T12:00:00+09:00`).getUTCDay()]}）` : '連載日が分からない作品', whenText(w, next)].filter(Boolean).join('・')),
    h('div', { class: 'my-sheet-actions' },
      url ? h('a', { class: 'btn btn-link', href: url, target: '_blank', rel: 'noopener', onclick: () => close() }, '読む ↗') : null,
      h('a', { class: 'btn btn-link', href: `#work-${encodeURIComponent(w.work_id)}`, onclick: () => close() }, 'くわしく'),
      h('button', { class: 'btn btn-hide', onclick: () => { close(); takeOff(w); } }, '外す'))));
}
function mySpine(x) {
  return h('li', {}, h('button', { class: 'spine-link spine-btn', 'aria-label': `${x.w.title}を開く`, 'aria-haspopup': 'dialog', onclick: () => openMySheet(x) }, spineOf(x.w.work_id)),
    favStar(`work:${x.w.work_id}`, x.w.title));
}
const myRow = (items) => shelfView() === 'spine'
  ? h('ul', { class: 'spine-shelf' }, items.map(mySpine))
  : h('ul', { class: 'news-shelf' }, items.map(myCard));
function myCard({ w, next }) {
  const url = urlOf(w);
  const place = placeOf(w);
  return h('li', { class: 'news-card' },
    workLink(w.work_id, coverTile(w.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }), 'news-cover'),
    favStar(`work:${w.work_id}`, w.title),
    h('p', { class: 'news-meta' }, place || ''),
    workLink(w.work_id, h('span', { class: 'news-title' }, w.title), 'news-title-link'),
    next ? h('p', { class: 'news-when' }, whenText(w, next)) : null,
    h('div', { class: 'news-actions my-actions' }, url ? h('a', { class: 'btn btn-s btn-link', href: url, target: '_blank', rel: 'noopener' }, '読む ↗') : null,
      h('button', { class: 'btn btn-s btn-hide', 'aria-label': `${w.title}を私の本棚から外す`, onclick: () => takeOff(w) }, '外す')));
}
function myShelf() {
  const list = myWorks();
  if (!list.length) return [h('div', { class: 'empty box' },
    h('p', { class: 'body' }, 'まだ並ぶ作品がありません。'),
    h('p', { class: 'note' }, '連載中の作品を「読んだ」に入れると、次の連載日の順にここへ並びます。'))];
  const byDate = new Map();
  for (const x of list.filter(x => x.next).sort((a, b) => a.next.date.localeCompare(b.next.date))) {
    if (!byDate.has(x.next.date)) byDate.set(x.next.date, []);
    byDate.get(x.next.date).push(x);
  }
  const unknown = list.filter(x => !x.next);
  const wdOf = (iso) => new Date(`${iso}T12:00:00+09:00`).getUTCDay();
  return [
    h('div', { class: 'my-shelf-head' },
      h('p', { class: 'note' }, `次の連載日の順です。休載や合併号は反映していません。${shelfView() === 'spine' ? '背表紙を押すと、読む・外すを選べます。' : '連載が終わった作品は「外す」で消せます。'}`), shelfViewSwitch()),
    ...[...byDate].map(([iso, items]) => h('section', { class: 'news-day stack-s' },
      sectionHead(WEEK_EN[wdOf(iso)], `${md(iso)}（${WEEK_JA[wdOf(iso)]}）${iso === TODAY ? '今日' : ''}`),
      myRow(items))),
    unknown.length ? h('section', { class: 'news-day stack-s' }, sectionHead('OTHER', '連載日が分からない作品'), myRow(unknown)) : null,
  ].filter(Boolean);
}

// 「新着」タブ
export function renderNews(root, seg) {
  if (keptSeq !== app.viewSeq) { keptNow.clear(); keptSeq = app.viewSeq; }
  if (seg === 'oneshot' || seg === 'new' || seg === 'all' || seg === 'mine') view.seg = seg;
  const all = entries();
  let list = all;
  if (view.seg === 'new') list = list.filter(e => e.kind === '新連載');
  if (view.seg === 'oneshot') list = list.filter(e => e.kind === '読切');
  if (view.site.size) list = list.filter(e => view.site.has(e.site));
  const count = (k) => all.filter(e => !k || e.kind === k).length;
  const segBtn = (v, label) => h('button', { class: 'seg-btn' + (view.seg === v ? ' is-on' : ''), 'aria-pressed': String(view.seg === v), onclick: () => { view.seg = v; app.render(); } }, label);
  const mine = view.seg === 'mine';

  // 曜日ごとの段：今日がいちばん上、そこから1日ずつさかのぼる
  const days = [];
  for (let d = 0; d < DAYS; d++) {
    const date = new Date(Date.parse(TODAY) - d * 864e5);
    const iso = date.toISOString().slice(0, 10);
    const wd = new Date(`${iso}T12:00:00+09:00`).getUTCDay();
    const items = list.filter(e => dayOf(e.date) === iso);
    const ja = `${md(iso)}（${WEEK_JA[wd]}）${d === 0 ? '今日' : d === 1 ? 'きのう' : ''}`;
    days.push(h('section', { class: 'news-day stack-s' },
      sectionHead(WEEK_EN[wd], ja),
      items.length ? shelf(items) : h('p', { class: 'note' }, 'この日の新着はありません。')));
  }

  root.append(...[
    mine ? hero('私の本棚', '読んでいる連載が、次の連載日の順に並びます。')
      : hero('この1週間の新着', '自動で見つかった新連載と読切です。「気になる」「読んだ」にした作品と、興味なしにした作品は、ここから消えます。'),
    mine ? null : forYouSection(all),
    h('section', { class: 'section stack' },
      h('div', { class: 'seg seg-4', role: 'group', 'aria-label': '表示の切り替え' },
        segBtn('all', 'すべて'), segBtn('new', '新連載'), segBtn('oneshot', '読切'), segBtn('mine', '私の本棚')),
      ...(mine ? myShelf() : [h('p', { class: 'note' }, `新連載 ${count('新連載')}件・読切 ${count('読切')}件`), siteChips(all), longPressHint(), ...days]))].filter(Boolean));
}

// 作家ページで使う1行（縦の一覧。スワイプで「気になる」）
const metaLine = (author, siteId) => h('span', {}, authorLinks(author), `・${siteName(siteId)}`);
export function candidateRow(c, opts = {}) {
  return itemRow(app.ix.works.get(c.candidate_id), {
    meta: [metaLine(c.author, c.site_id), h('span', {}, h('span', { class: 'num' }, md(c.first_seen_at)), ' に見つけた新連載')],
    extra: [readLink(c.url)], ...opts,
  });
}
export function oneshotRow(o, opts = {}) {
  return itemRow(app.ix.works.get(o.oneshot_id), {
    meta: [metaLine(o.author, o.site_id),
      h('span', {}, h('span', { class: 'num' }, md(o.published_at)), ' 公開の読切', o.award_name ? h('span', { class: 'tag-award' }, `受賞：${o.award_name} ${o.award_rank}`) : null)],
    extra: [readLink(o.url)], ...opts,
  });
}
