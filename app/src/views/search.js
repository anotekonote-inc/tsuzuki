// S-01 探す：作品名・読み・作家名で探して「気になる」「読んだ」に記録。今期のアニメから探す。登録待ちメモ
import { app } from '../state.js';
import { h, coverTile, sectionHead, toast, errorToast } from '../ui.js';
import { user, addNote, deleteNote, collectionOf } from '../store.js';
import { normalizeForSearch } from '../lib/normalize.js';
import { classicsReady, classicsAllReady, loadClassics, loadClassicsMore, ensureVolumes, isClassicId } from '../classics.js';
import { getPicks, getWants, refreshPicks, monthOf, monthlyOrder } from '../picks.js';
import { looksAdult } from '../lib/adult.js';
import { itemRow, hiddenToggle, swipeHint } from './rows.js';
import { isHidden } from '../store.js';
import { hero, statusLabel, workLink, readStatusText, authorLinks, coverOf, publisherOf } from './common.js';

let query = '';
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
    const list = app.ix.worksSorted.filter(w => !looksAdult(w.title)).map(w => [monthlyOrder(w.work_id, month), w]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    mixed = { of: app.ix.worksSorted, month, list };
  }
  return mixed.list;
}
const defaultWorks = () => [...new Set([...getPicks().map(id => app.ix.works.get(id)).filter(Boolean),
  ...getWants().map(id => app.ix.works.get(id)).filter(w => w && !looksAdult(w.title)), ...randomWorks()])];
// 「気になる」「読んだ」「お気に入り」にした作品は、この一覧には出さない。
// ただし、ここを開いているあいだに記録したものは、開き直すまで残す（新着と同じ。続けて出る入力や取り消しができるように）
const seenNow = new Set();
let seenSeq = -1;

export function searchWorks(q) {
  const n = normalizeForSearch(q);
  if (!n) return defaultWorks();
  // 検索したときは、連載・単行本・読切・昔の作品のすべてから探す。作品名が同じもの、作品名の始まりが同じもの、の順に先に出す
  const all = [...app.ix.worksSorted, ...app.ix.oneshots.map(o => app.ix.works.get(o.oneshot_id)), ...(app.ix.classics || []), ...(app.ix.classicsMore || [])];
  const rank = (w) => { const [t, k] = textOf(w).split('\u0001'); return t === n || k === n ? 0 : t.startsWith(n) || k.startsWith(n) ? 1 : t.includes(n) || k.includes(n) ? 2 : 3; };
  return all.filter(w => textOf(w).includes(n)).map((w, i) => [rank(w), i, w]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(x => x[2]);
}

// 一度に描く件数。作品が何千件あっても、画面には少しずつ出す（多数掲載のサービスと同じ考え方）
const PAGE = 40;
const FEED = 20; // 何も打っていないときは、まだ記録していない作品をいつも20件
let shown = FEED;

// 作家・出版社の行
const byLine = (w) => h('span', {}, authorLinks(w.authors), publisherOf(w.work_id) ? `・${publisherOf(w.work_id)}` : '');

function resultRow(w) {
  ensureVolumes(w.work_id);
  const st = statusLabel(w.work_id);
  return itemRow(w, { meta: [byLine(w), [w.is_oneshot ? '読切' : w.is_classic ? `単行本${w.year ? `・${w.year}年〜` : ''}` : '', st === '未登録' ? '未登録' : `登録：${st}`, readStatusText(w.work_id)].filter(Boolean).join('　')] });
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

export function renderSearch(root) {
  const input = h('input', { type: 'search', class: 'input input-search', placeholder: '作品名・読み・作家名で探す', value: query, 'aria-label': '作品名で検索', enterkeyhint: 'search' });
  const results = h('div', {});
  if (seenSeq !== app.viewSeq) { seenNow.clear(); seenSeq = app.viewSeq; if (!query.trim()) shown = FEED; }
  refreshPicks(() => { if (input.isConnected && !query.trim()) update(); });
  const update = () => {
    if (query !== input.value) shown = input.value.trim() ? PAGE : FEED;
    query = input.value;
    // 検索を始めたら（または並べる作品に昔の作品があれば）、昔の作品のデータを読み、届いたら並べ直す
    if (!classicsAllReady() && (query.trim() || getPicks().some(isClassicId))) {
      const again = () => { if (input.isConnected) update(); };
      if (!classicsReady()) loadClassics().then(again).catch(errorToast);
      loadClassicsMore().then(again).catch(() => {}); // 1〜2巻の作品は、あとから届く
    }
    const found = searchWorks(query);
    // 検索語がないときの一覧では、興味なしにした作品を隠す（検索すれば出る）
    const hiddenCount = query.trim() ? 0 : found.filter(w => isHidden(w.work_id)).length;
    const feed = !query.trim() && !showHidden;
    const favs = new Set(collectionOf('fav')?.items || []);
    const done = (w) => user.works.has(w.work_id) || favs.has(`work:${w.work_id}`);
    let list = query.trim() ? found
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
      results.append(h('div', { class: 'list-head' }, h('p', { class: 'note' }, query.trim() ? `${list.length}件見つかりました` : `作品名や作家名を入れると、約${allCount()}作品から探せます`),
        hiddenToggle(hiddenCount, showHidden, () => { showHidden = !showHidden; update(); })),
        ...[showHidden ? swipeHint('restore') : swipeHint('both')].filter(Boolean),
        h('ul', { class: 'item-list' }, list.slice(0, end).map(resultRow)),
        query.trim() && !classicsAllReady() ? h('p', { class: 'note' }, '昔の作品をさらに探しています…') : '',
        list.length > end ? h('button', { class: 'btn btn-more', onclick: () => { shown += feed ? FEED : PAGE * 2; update(); } }, feed ? 'もっと見る' : `もっと見る（残り${list.length - end}件）`) : '');
    } else if (!classicsAllReady() && query.trim()) {
      results.append(h('p', { class: 'note' }, '探しています…'));
    } else {
      const q = query.trim();
      results.append(h('div', { class: 'empty box' },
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
      tab === 'title' ? h('div', {}, input, results) : animeList()),
    h('section', { class: 'section' }, sectionHead('MEMO', '見つからなかった作品のメモ'), notesList()),
  );
  if (query && tab === 'title') setTimeout(() => { input.focus(); input.setSelectionRange(query.length, query.length); }, 0);
}

// 今期（いま放送中）のアニメ：原作の続きがどこからかを、作品の詳細で確かめられる
function animeList() {
  const cour = app.master.current_cour || null;
  const seasons = (app.master.anime_seasons || []).filter(s => cour && s.cour === cour.id);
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
