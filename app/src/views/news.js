// 新着（2026-12-24 作り直し）：この1週間に見つかった新連載・読切を、曜日ごとの横スクロールで並べる。
// ・書影の下の「気になる」「読んだ」で記録すると、この一覧から消える
// ・書影を長押しすると「興味なし」（取り消しは下に出る「元に戻す」、または探すで検索して逆スワイプ）
// ・興味なしにしたものを新着でもう一度表示する切り替えはない（1週間で自然に消えるため）
import { app } from '../state.js';
import { h, sectionHead, coverTile, toast, errorToast, onLongPress, isPointerFine } from '../ui.js';
import { user, isHidden, setHidden, saveSettings } from '../store.js';
import { hero, authorLinks, workLink, colorOf } from './common.js';
import { itemRow, readLink } from './rows.js';
import { statusButtons } from '../flows.js';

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
    cover,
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
function followedSection(all) {
  const names = new Set(user.authors.keys());
  if (!names.size) return null;
  const list = all.filter(e => names.has(e.author));
  return h('section', { class: 'section stack' },
    sectionHead('FOLLOWING', '追いかけ中の作家の新作'),
    list.length ? shelf(list) : h('p', { class: 'note' }, `追いかけ中の作家（${[...names].join('、')}）の新作は、この1週間ありません。`));
}

function siteChips(all) {
  const ids = [...new Set(all.map(x => x.site))];
  if (ids.length < 2) return null;
  return h('div', { class: 'chips' }, ids.map(id => h('button', {
    class: 'chip chip-toggle' + (view.site.has(id) ? ' is-on' : ''), 'aria-pressed': String(view.site.has(id)),
    onclick: () => { view.site.has(id) ? view.site.delete(id) : view.site.add(id); app.render(); },
  }, siteName(id))));
}

// 「新着」タブ
export function renderNews(root, seg) {
  if (keptSeq !== app.viewSeq) { keptNow.clear(); keptSeq = app.viewSeq; }
  if (seg === 'oneshot' || seg === 'new' || seg === 'all') view.seg = seg;
  const all = entries();
  let list = all;
  if (view.seg === 'new') list = list.filter(e => e.kind === '新連載');
  if (view.seg === 'oneshot') list = list.filter(e => e.kind === '読切');
  if (view.site.size) list = list.filter(e => view.site.has(e.site));
  const count = (k) => all.filter(e => !k || e.kind === k).length;
  const segBtn = (v, label) => h('button', { class: 'seg-btn' + (view.seg === v ? ' is-on' : ''), 'aria-pressed': String(view.seg === v), onclick: () => { view.seg = v; app.render(); } }, label);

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
    hero('この1週間の新着', '自動で見つかった新連載と読切です。「気になる」「読んだ」にした作品と、興味なしにした作品は、ここから消えます。'),
    followedSection(all),
    h('section', { class: 'section stack' },
      h('div', { class: 'seg', role: 'group', 'aria-label': '表示の切り替え' },
        segBtn('all', `すべて（${count()}）`), segBtn('new', `新連載（${count('新連載')}）`), segBtn('oneshot', `読切（${count('読切')}）`)),
      siteChips(all), longPressHint(),
      ...days)].filter(Boolean));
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
