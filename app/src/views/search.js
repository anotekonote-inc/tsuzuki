// S-01 探す：作品名・読み・作家名で探して「気になる」「読んだ」に記録。今期のアニメから探す。登録待ちメモ
import { app } from '../state.js';
import { h, icon, coverTile, sectionHead, toast, errorToast } from '../ui.js';
import { tagsOf, groupedTags, groupOfTag, tagsVersion, TAG_GROUPS } from '../tags.js';
import { user, addNote, deleteNote, collectionOf } from '../store.js';
import { normalizeForSearch } from '../lib/normalize.js';
import { classicsReady, classicsAllReady, loadClassics, loadClassicsMore, loadClassicsAdult, adultReady, ensureVolumes, isClassicId, classicsOnDevice } from '../classics.js';
import { getPicks, getWants, refreshPicks, monthOf, monthlyOrder } from '../picks.js';
import { looksAdult } from '../lib/adult.js';
import { itemRow, hiddenToggle, swipeHint } from './rows.js';
import { isHidden } from '../store.js';
import { hero, statusLabel, workLink, readStatusText, authorLinks, coverOf, publisherOf } from './common.js';

let query = '';
let lastArg = null;
let showHidden = false;
let tab = 'title'; // 'title'：作品名で探す／'anime'：今期のアニメから探す

// 検索用に、作品名・読み・作家名をつないで整えた文字を、作品ごとに1回だけ作っておく（打つたびに作り直さない）
const searchText = new WeakMap();
const textOf = (w) => {
  let t = searchText.get(w);
  if (t === undefined) {
    t = [w.title, w.title_kana || '', ...(w.authors || []).map(a => a.name)].map(normalizeForSearch).join('\u0001');
    searchText.set(w, t);
  }
  return t;
};
// 何も打っていないときに並べる作品（picks.js）：
//   ① 運営者のお気に入り → ② みんなの「気になる」が多い順 → ③ 残りの連載・単行本（月替わりのランダム）
let mixed = { of: null, month: '', list: [] };
function randomWorks() {
  const month = monthOf();
  if (mixed.of !== app.ix.worksSorted || mixed.month !== month) {
    const list = app.ix.worksSorted.filter(w => !w.quiet && !looksAdult(w.title)).map(w => [monthlyOrder(w.work_id, month), w]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    mixed = { of: app.ix.worksSorted, month, list };
  }
  return mixed.list;
}
const defaultWorks = () => [...new Set([...getPicks().map(id => app.ix.works.get(id)).filter(w => w && !w.is_adult && !w.quiet),
  ...getWants().map(id => app.ix.works.get(id)).filter(w => w && !w.is_adult && !w.quiet && !looksAdult(w.title)), ...randomWorks()])];
// 「気になる」「読んだ」「お気に入り」にした作品は、この一覧には出さない。
// ただし、ここを開いているあいだに記録したものは、開き直すまで残す（新着と同じ。続けて出る入力や取り消しができるように）
const seenNow = new Set();
let seenSeq = -1;

export function searchWorks(q) {
  const n = normalizeForSearch(q);
  if (!n) return defaultWorks();
  // 検索したときは、連載・単行本・読切・昔の作品のすべてから探す。作品名が同じもの、作品名の始まりが同じもの、の順に先に出す
  const all = [...app.ix.worksSorted, ...app.ix.oneshots.map(o => app.ix.works.get(o.oneshot_id)), ...(app.ix.classics || []), ...(app.ix.classicsMore || []), ...(showAdult() ? app.ix.classicsAdult || [] : [])];
  const rank = (w) => { const [t, k] = textOf(w).split('\u0001'); return t === n || k === n ? 0 : t.startsWith(n) || k.startsWith(n) ? 1 : t.includes(n) || k.includes(n) ? 2 : 3; };
  return all.filter(w => textOf(w).includes(n)).map((w, i) => [rank(w), i, w]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}

// ---- 絞り込み（種類・成分・年代・出版社）。別の種類の条件は「すべて満たす」、成分は「選んだものを全部ふくむ」 ----
const filter = { open: false, kind: '', tags: new Set(), decade: 0, pub: '', mag: '' };
const KINDS = [['serial', '連載中'], ['finished', '完結'], ['book', '単行本'], ['oneshot', '読切']];
const DECADES = [[1970, '〜70年代'], [1980, '80年代'], [1990, '90年代'], [2000, '00年代'], [2010, '10年代'], [2020, '20年代']];
const PUBS = ['集英社', '講談社', '小学館', 'KADOKAWA', '秋田書店', '白泉社', 'スクウェア・エニックス', '双葉社', '芳文社', '竹書房', '一迅社', '新潮社'];
const filterCount = () => (filter.kind ? 1 : 0) + filter.tags.size + (filter.decade ? 1 : 0) + (filter.pub ? 1 : 0) + (filter.mag ? 1 : 0);
// 掲載サイト（いまの連載）と掲載誌（昔の作品。Wikidata で分かるものだけ）：作品の多い順に、それぞれ上から選べるようにする
let magList = { site: [], mag: [] }, magKey = -1;
function topMagazines() {
  if (magKey === app.ix.works.size) return magList;
  const site = new Map(), mag = new Map();
  for (const w of app.ix.works.values()) {
    if (!w.magazine || w.is_candidate || w.is_adult) continue;
    const n = w.is_classic ? mag : site;
    n.set(w.magazine, (n.get(w.magazine) || 0) + 1);
  }
  const top = (n, max) => [...n].sort((a, b) => b[1] - a[1]).slice(0, max).map(x => x[0]);
  magList = { site: top(site, 16), mag: top(mag, 24).filter(m => !site.has(m)) };
  // 同じ名前の雑誌とサイト（週刊少年ジャンプ など）は、1つにまとめて「掲載誌」の先頭へ
  const both = top(mag, 24).filter(m => site.has(m));
  magList.site = magList.site.filter(m => !both.includes(m));
  magList.mag = [...both, ...magList.mag];
  magKey = app.ix.works.size;
  return magList;
}
const needsBooks = () => filterCount() > 0 && !['serial', 'oneshot', 'finished'].includes(filter.kind); // 絞り込み中は、昔の単行本もふくめて探す（連載中・読切だけを見るとき以外）
function passes(w) {
  if (filter.kind === 'serial' && (w.is_classic || w.is_oneshot || w.finished || w.format !== 'Web連載')) return false;
  // 完結：巡回や管理表で、完結が分かっている作品だけ（昔の単行本は、完結かどうかのデータがないので出ない）
  if (filter.kind === 'finished' && !(w.finished || (w.format === '単行本' && w.volumes_complete && !w.is_classic))) return false;
  if (filter.kind === 'book' && !(w.is_classic || w.format === '単行本' || w.volume_count)) return false;
  if (filter.kind === 'oneshot' && !w.is_oneshot) return false;
  if (filter.decade) {
    if (!w.year) return false;
    const d = Math.max(1970, Math.floor(w.year / 10) * 10);
    if (d !== filter.decade) return false;
  }
  if (filter.pub && !publisherOf(w.work_id).includes(filter.pub === 'KADOKAWA' ? 'KADOKAWA' : filter.pub) && !(filter.pub === 'KADOKAWA' && /角川/.test(publisherOf(w.work_id)))) return false;
  if (filter.mag && w.magazine !== filter.mag) return false;
  if (filter.tags.size) { const t = tagsOf(w.work_id); for (const x of filter.tags) if (!t.includes(x)) return false; }
  return true;
}
// 成分は「ジャンル・要素・好み・おすすめ」に分け、1つずつ開いて選ぶ。選んだ成分は、どれを開いていても上に出す
const TAG_TOP = 12; // はじめに出す数
let tagGroup = TAG_GROUPS[0], tagAll = false, tagLists = null, tagListsKey = '';
function tagPicker(chip, update) {
  const key = `${app.ix.works.size}/${tagsVersion()}`;
  if (tagListsKey !== key) { tagLists = groupedTags(true); tagListsKey = key; }
  const list = tagLists[tagGroup], show = tagAll ? list : list.slice(0, TAG_TOP);
  const toggle = (t) => chip(t, filter.tags.has(t), () => { filter.tags.has(t) ? filter.tags.delete(t) : filter.tags.add(t); });
  const others = [...filter.tags].filter(t => !show.includes(t));
  return h('div', { class: 'stack-s' }, h('p', { class: 'label' }, '成分'),
    h('div', { class: 'seg seg-4', role: 'group', 'aria-label': '成分の種類' }, TAG_GROUPS.map(g => {
      const on = [...filter.tags].filter(t => groupOfTag(t) === g).length;
      return h('button', { class: 'seg-btn' + (tagGroup === g ? ' is-on' : ''), 'aria-pressed': String(tagGroup === g), onclick: () => { tagGroup = g; tagAll = false; update(); } }, on ? `${g} ${on}` : g);
    })),
    others.length ? h('div', { class: 'chips' }, others.map(toggle)) : null,
    h('div', { class: 'chips' }, show.map(toggle),
      list.length > TAG_TOP ? h('button', { class: 'chip chip-add', 'aria-expanded': String(tagAll), onclick: () => { tagAll = !tagAll; update(); } }, tagAll ? '少なくする' : `ほか${list.length - TAG_TOP}件`) : null));
}
function filterPanel(update) {
  const n = filterCount();
  const set = (fn) => () => { fn(); shown = query.trim() ? PAGE : FEED; update(); };
  const chip = (label, on, fn) => h('button', { class: 'chip chip-toggle' + (on ? ' is-on' : ''), 'aria-pressed': String(on), onclick: set(fn) }, label);
  const group = (label, chips) => h('div', { class: 'stack-s' }, h('p', { class: 'label' }, label), h('div', { class: 'chips' }, chips));
  const now = [KINDS.find(k => k[0] === filter.kind)?.[1], ...filter.tags, DECADES.find(d => d[0] === filter.decade)?.[1], filter.pub, filter.mag].filter(Boolean).join('・');
  const head = h('button', { class: 'disclosure', 'aria-expanded': String(filter.open), onclick: () => {
    filter.open = !filter.open; update();
    // 昔の作品のデータが端末に残っていれば、掲載誌を選べるように読んでおく（通信なし）
    if (filter.open && !classicsAllReady()) classicsOnDevice().then(ok => ok && loadClassicsMore().then(update)).catch(() => {});
  } },
    h('span', {}, `くわしく設定：絞り込み（いまは${n ? now : 'すべて表示'}）`), icon('chevron', 18));
  if (!filter.open) return h('div', { class: 'disclosure-wrap search-filter' }, head);
  return h('div', { class: 'disclosure-wrap search-filter' }, head, h('div', { class: 'filter-body stack' },
    group('種類', KINDS.map(([v, l]) => chip(l, filter.kind === v, () => { filter.kind = filter.kind === v ? '' : v; }))),
    tagPicker(chip, update),
    group('年代（単行本が出はじめた年）', DECADES.map(([v, l]) => chip(l, filter.decade === v, () => { filter.decade = filter.decade === v ? 0 : v; }))),
    group('出版社', PUBS.map(p => chip(p, filter.pub === p, () => { filter.pub = filter.pub === p ? '' : p; }))),
    ...(() => {
      const { site, mag } = topMagazines();
      const chips = (list) => list.map(m => chip(m, filter.mag === m, () => { filter.mag = filter.mag === m ? '' : m; }));
      const extra = filter.mag && !site.includes(filter.mag) && !mag.includes(filter.mag) ? [filter.mag] : [];
      return [group('掲載サイト（いまの連載）', chips(site)), mag.length || extra.length ? group('掲載誌', chips([...extra, ...mag])) : null].filter(Boolean);
    })(),
    n ? h('button', { class: 'btn btn-s', onclick: set(() => { filter.kind = ''; filter.tags.clear(); filter.decade = 0; filter.pub = ''; filter.mag = ''; }) }, '絞り込みを解除') : null,
    h('p', { class: 'note' }, '成分は、選んだものを全部ふくむ作品だけが出ます。成分は作品名から自動で付けたものが多く、付いていない作品もあります。掲載サイト・掲載誌は、作品の多い順です。昔の作品は、掲載誌が分かるものだけが出ます（出典：Wikidata）。掲載誌は、昔の作品のデータを読み込んだあとに選べます。')));
}

// BL・TL・成人向けの作品：設定で「表示する」を選んだ人だけ、検索と絞り込みで出す（おすすめの並びには出さない）
const showAdult = () => !!user.settings.show_adult;

// 一度に描く件数。作品が何千件あっても、画面には少しずつ出す（多数掲載のサービスと同じ考え方）
const PAGE = 40;
const FEED = 20; // 何も打っていないときは、まだ記録していない作品をいつも20件
let shown = FEED;

// 作家・出版社の行
const byLine = (w) => h('span', {}, authorLinks(w.authors), publisherOf(w.work_id) ? `・${publisherOf(w.work_id)}` : '');

function resultRow(w) {
  ensureVolumes(w.work_id);
  const st = statusLabel(w.work_id);
  return itemRow(w, { meta: [byLine(w), [w.is_oneshot ? '読切' : w.is_classic ? `${w.volume_count ? '単行本' : w.from_wiki ? '漫画' : '雑誌掲載'}${w.year ? `・${w.year}年〜` : ''}` : '', st === '未登録' ? '未登録' : `登録：${st}`, readStatusText(w.work_id)].filter(Boolean).join('　')] });
}

export function notesList() {
  const notes = [...user.notes.values()].sort((a, b) => b.created_at.localeCompare(a.created_at));
  if (!notes.length) return h('p', { class: 'note' }, 'まだありません。見つからなかった作品名をメモしておけます。');
  return h('ul', { class: 'plain-list' }, notes.map(n => h('li', { class: 'note-row' },
    h('span', { class: 'body' }, n.text),
    h('button', { class: 'btn btn-s', onclick: async () => {
      try { await deleteNote(n.note_id); toast('メモを削除しました'); app.render(); } catch (e) { errorToast(e); }
    } }, '削除'))));
}

// 検索できる作品の数（100件単位の目安。昔の作品は検索を始めてから読むので、数だけ先に受け取っている）
const allCount = () => (Math.floor((app.ix.worksSorted.length + app.ix.oneshots.length + (app.master.classic_count || 0)) / 100) * 100).toLocaleString('ja-JP');

export function renderSearch(root, arg) {
  // 「#search-tag-ファンタジー」で開いたら、その成分で絞り込む（作品詳細の成分から来る）
  if (arg && arg.startsWith('mag-') && lastArg !== arg) { filter.kind = ''; filter.decade = 0; filter.pub = ''; filter.tags = new Set(); filter.mag = arg.slice(4); filter.open = true; query = ''; tab = 'title'; }
  if (arg && arg.startsWith('tag-') && lastArg !== arg) { filter.kind = ''; filter.decade = 0; filter.pub = ''; filter.mag = ''; filter.tags = new Set([arg.slice(4)]); filter.open = true; query = ''; tab = 'title'; }
  lastArg = arg || null;
  const input = h('input', { type: 'search', class: 'input input-search', placeholder: '作品名・読み・作家名で探す', value: query, 'aria-label': '作品名で検索', enterkeyhint: 'search' });
  const results = h('div', {});
  const filters = h('div', {});
  if (seenSeq !== app.viewSeq) { seenNow.clear(); seenSeq = app.viewSeq; if (!query.trim()) shown = FEED; }
  refreshPicks(() => { if (input.isConnected && !query.trim()) update(); });
  const update = () => {
    if (query !== input.value) shown = input.value.trim() ? PAGE : FEED;
    query = input.value;
    // 検索を始めたら（または並べる作品に昔の作品があれば）、昔の作品のデータを読み、届いたら並べ直す
    if (!classicsAllReady() && (query.trim() || needsBooks() || getPicks().some(isClassicId))) {
      const again = () => { if (input.isConnected) update(); };
      if (!classicsReady()) loadClassics().then(again).catch(errorToast);
      loadClassicsMore().then(again).catch(() => {}); // 1〜2巻の作品は、あとから届く
    }
    if (showAdult() && !adultReady() && (query.trim() || needsBooks())) loadClassicsAdult().then(() => { if (input.isConnected) update(); }).catch(() => {});
    filters.replaceChildren(filterPanel(update));
    const narrowed = filterCount() > 0;
    // 絞り込み中は、読切や昔の単行本もふくめた全部から探す（単行本の条件のときは、そのデータも読む）
    const base = !query.trim() && narrowed ? [...new Set([...defaultWorks(), ...app.ix.oneshots.map(o => app.ix.works.get(o.oneshot_id)), ...(app.ix.classics || []), ...(app.ix.classicsMore || []), ...(showAdult() ? [...app.ix.worksSorted.filter(w => w.quiet), ...(app.ix.classicsAdult || [])] : [])])] : searchWorks(query);
    const found = narrowed ? base.filter(passes) : base;
    // 検索語がないときの一覧では、興味なしにした作品を隠す（検索すれば出る）
    const hiddenCount = query.trim() || narrowed ? 0 : found.filter(w => isHidden(w.work_id)).length;
    const feed = !query.trim() && !showHidden && !narrowed; // 絞り込み中は、記録した作品も出す
    const favs = new Set(collectionOf('fav')?.items || []);
    const done = (w) => user.works.has(w.work_id) || favs.has(`work:${w.work_id}`);
    let list = query.trim() || narrowed ? found
      : showHidden ? found.filter(w => isHidden(w.work_id)) // 興味なしにした作品だけを見る
        : found.filter(w => !isHidden(w.work_id) && (!done(w) || seenNow.has(w.work_id)));
    // いま記録したものは残したまま、記録していない作品がいつも20件（「もっと見る」でさらに20件ずつ）並ぶようにする
    let end = shown;
    if (feed) {
      for (let i = 0, n = 0; ; i++) { if (i >= list.length || n >= shown) { end = i; break; } if (!done(list[i])) n++; }
      for (const w of list.slice(0, end)) seenNow.add(w.work_id);
    }
    results.replaceChildren();
    if (list.length) {
      results.append(h('div', { class: 'list-head' }, h('p', { class: 'note' }, query.trim() || narrowed ? `${list.length.toLocaleString('ja-JP')}件見つかりました` : `作品名や作家名を入れると、約${allCount()}作品から探せます`),
        hiddenToggle(hiddenCount, showHidden, () => { showHidden = !showHidden; update(); })),
        ...[showHidden ? swipeHint('restore') : swipeHint('both')].filter(Boolean),
        h('ul', { class: 'item-list' }, list.slice(0, end).map(resultRow)),
        (query.trim() || needsBooks()) && !classicsAllReady() ? h('p', { class: 'note' }, '昔の作品をさらに探しています…') : '',
        list.length > end ? h('button', { class: 'btn btn-more', onclick: () => { shown += feed ? FEED : PAGE * 2; update(); } }, feed ? 'もっと見る' : `もっと見る（残り${list.length - end}件）`) : '');
    } else if (!classicsAllReady() && (query.trim() || needsBooks())) {
      results.append(h('p', { class: 'note' }, '探しています…'));
    } else {
      const q = query.trim();
      if (!q) results.append(h('div', { class: 'empty box' }, h('p', { class: 'body' }, 'この絞り込みに合う作品は、まだありません。'), h('p', { class: 'note' }, '条件を減らすと見つかるかもしれません。')));
      else results.append(h('div', { class: 'empty box' },
        h('p', { class: 'body' }, `「${q}」はまだ登録されていません。`),
        h('p', { class: 'note' }, '登録待ちメモに残しておくと、あとでデータを追加するときの目印になります。'),
        h('button', { class: 'btn', onclick: async () => {
          if (!q) return;
          try { await addNote(q); toast('登録待ちに追加しました'); app.render(); } catch (e) { errorToast(e); }
        } }, '登録待ちに追加')));
    }
  };
  // 打つたびではなく、手が止まったら探す（文字を打つ途中の無駄な描き直しを減らす）
  let timer = null;
  input.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(update, 150); });
  update();
  const tabBtn = (v, label) => h('button', { class: 'seg-btn' + (tab === v ? ' is-on' : ''), 'aria-pressed': String(tab === v), onclick: () => { tab = v; app.render(); } }, label);
  root.append(
    hero('漫画を探して記録する', '読んだ漫画も、人に勧められた漫画も、ここで探して「気になる」「読んだ」に入れておけます。'),
    h('div', { class: 'section stack' },
      h('div', { class: 'seg', role: 'group', 'aria-label': '探し方' }, tabBtn('title', '作品名・作家名で'), tabBtn('anime', '今期のアニメから')),
      tab === 'title' ? h('div', { class: 'stack-s' }, input, filters, results) : animeList()),
    h('section', { class: 'section' }, sectionHead('MEMO', '見つからなかった作品のメモ'), notesList()),
  );
  if (query && tab === 'title') setTimeout(() => { input.focus(); input.setSelectionRange(query.length, query.length); }, 0);
}

// 今期（いま放送中）のアニメ：原作の続きがどこからかを、作品の詳細で確かめられる
function animeList() {
  const cour = app.master.current_cour || null;
  const seasons = (app.master.anime_seasons || []).filter(s => cour && s.cour === cour.id);
  // BL・大人向けなど（quiet）は、一番下にまとめる
  const low = (s) => (app.ix.works.get(s.work_id)?.quiet ? 1 : 0);
  seasons.sort((a, b) => low(a) - low(b));
  if (!seasons.length) return h('p', { class: 'note' }, '今期のアニメはまだ登録されていません。');
  return h('div', { class: 'stack' },
    h('p', { class: 'note' }, `${cour.label}に放送中のアニメ（${seasons.length}本）。作品を開くと「アニメの何話まで観た→原作の続きはどこから」を確かめられます。`),
    h('ul', { class: 'item-list' }, seasons.map(s => {
      const w = app.ix.works.get(s.work_id);
      return itemRow(w, {
        meta: [byLine(w), `アニメ：${s.name}${s.episode_count ? `（全${s.episode_count}話）` : ""}`],
        extra: [workLink(s.work_id, '続きは原作のどこから？', 'btn btn-s btn-link')],
      });
    })));
}
