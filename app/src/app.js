/*
 * ツヅキ（第1版）— 漫画の「続き」をどこで・どこから読むかを記録・確認するPWA
 *
 * 用語集（画面の言い方はこれにそろえる）
 *   作品        … マスターに登録された漫画1タイトル
 *   巻          … 単行本の1冊。表示は label（例：第1巻）があればそれ、なければ「○巻」
 *   話          … 原作の1話。表示は label（例：第7話、番外編）
 *   シーズン    … アニメの期・劇場版・OVAなどのまとまり。表示は name（例：第1期）
 *   アニメ話    … シーズン内の1話。表示は label
 *   気になる    … これから読みたい作品の置き場所（保存する値は KEEP）
 *   読んだ      … 読んでいる・読んだ作品の置き場所（保存する値は CHECK）。連載の途中でも「読んだ」
 *   興味なし    … 新着・探すの一覧から隠す（探すで検索すれば出る）
 *   コレクション … 読んだ作品を自分でまとめたもの。「お気に入り」は最初からあるコレクション
 *   未登録      … マスターにあるが、自分の記録にはまだない状態
 *   既読／未読  … 巻・話ごとの読んだかどうか（気になる／読んだとは別）
 *   観た／観てない … シーズン単位の視聴記録
 *   きっかけ    … 人におすすめされた／SNSで見た／なし
 *   入手方法    … 紙の本を購入／紙の本を借りた／漫画喫茶／電子書籍・漫画アプリ／その他／未設定
 *   登録待ちメモ … マスターにない作品名のメモ
 *   続きを読む目安 … アニメの話から、次に読む原作の話（断定できないときは理由を表示）
 *   一部対応／カット／未確認／アニメオリジナル … 対応表の区別（要件7）
 *   「戻す」は「気になるへ戻す」「未読に戻す」「作品の設定に戻す」「元に戻す（取り消し）」だけに使う
 */
import { app } from './state.js';
import { buildIndex } from './lib/mapping.js';
import { MASTER_FORMAT } from './lib/validate.js';
import { loadUserData, setMoved } from './store.js';
import { h, icon, logoMark, motif, countUp } from './ui.js';
import { renderSearch } from './views/search.js';
import { renderList } from './views/list.js';
import { renderDetail } from './views/detail.js';
import { renderSettings } from './views/settings.js';
import { renderNews } from './views/news.js';
import { maybeWelcome } from './views/welcome.js';
import { initInstall } from './lib/install.js';
import { renderMypage } from './views/mypage.js';
import { renderAuthor } from './views/author.js';
import { user, saveSettings } from './store.js';
import { useToastSeen } from './ui.js';
import { initSync } from './sync.js';
import { refreshPicks } from './picks.js';
import { maybeGreetDoctor } from './views/tags.js';
useToastSeen({
  has: (k) => (user.settings.toasts_seen || []).includes(k),
  add: (k) => { saveSettings({ toasts_seen: [...(user.settings.toasts_seen || []), k] }).catch(() => {}); },
});

// タブ：探す・新着・KEEP・マイページ・設定（2026-12-24 決定）
const TABS = [
  { id: 'search', label: '探す', icon: 'search', hash: '#search' },
  { id: 'news', label: '新着', icon: 'news', hash: '#news' },
  { id: 'keep', label: '気になる', icon: 'keep', hash: '#keep' },
  { id: 'mypage', label: 'マイページ', icon: 'mypage', hash: '#mypage' },
  { id: 'settings', label: '設定', icon: 'settings', hash: '#settings' },
];
const tabs = () => TABS;
let lastTab = 'mypage';

function parseRoute() {
  // 画面の場所は「#search」「#work-t01」「#news-oneshot」の形（Claudeのページでも使える書き方）
  let raw = (location.hash || '#mypage').slice(1);
  if (raw.startsWith('/')) raw = raw.slice(1).replace('/', '-'); // 古い「#/work/t01」形式も読めるように
  const i = raw.indexOf('-');
  const name = i < 0 ? raw : raw.slice(0, i);
  const arg = i < 0 ? null : decodeURIComponent(raw.slice(i + 1));
  return { name: name || 'search', arg: arg ? decodeURIComponent(arg) : null };
}

function renderTabs(active) {
  const nav = document.getElementById('tabs');
  nav.replaceChildren(...tabs().map(t => h('a', {
    href: t.hash, class: 'tab' + (t.id === active ? ' is-on' : ''), 'aria-current': t.id === active ? 'page' : null,
  }, icon(t.icon, 22), h('span', { class: 'tab-label' }, t.label))));
}

function render() {
  const main = document.getElementById('main');
  const scrollY = window.scrollY;
  const route = parseRoute();
  const sameView = main.dataset.view === location.hash;
  main.replaceChildren();
  if (!sameView) app.viewSeq = (app.viewSeq || 0) + 1; // 別の画面に入った回数（新着の「今回記録したもの」を区切る）
  main.dataset.view = location.hash;
  try {
    if (route.name === 'work' && route.arg) renderDetail(main, route.arg);
    else if (route.name === 'keep') { lastTab = 'keep'; renderList(main, 'KEEP'); }
    else if (route.name === 'settings') { lastTab = 'settings'; renderSettings(main); }
    else if (route.name === 'news') { lastTab = 'news'; renderNews(main, route.arg); }
    else if (route.name === 'mypage' || route.name === 'check') { lastTab = 'mypage'; renderMypage(main); }
    else if (route.name === 'author' && route.arg) renderAuthor(main, route.arg);
    else if (route.name === 'search') { lastTab = 'search'; renderSearch(main, route.arg); }
    else { lastTab = 'mypage'; renderMypage(main); }
  } catch (e) {
    console.error(e);
    main.replaceChildren(h('div', { class: 'section box box-warn' }, h('p', { class: 'body' }, `画面を表示できませんでした：${e.message}`)));
  }
  renderTabs(['work', 'author'].includes(route.name) ? lastTab : route.name === 'check' ? 'mypage' : route.name);
  // 同じ画面の再描画ではスクロール位置を保つ。画面が変わったら先頭へ
  window.scrollTo(0, sameView ? scrollY : 0);
  maybeGreetDoctor(); // 500作品を読んだ人へのあいさつ（1回だけ）
  // 別の画面に入ったときだけ、カードや書影を順にふわっと出し、数字を数え上げる（描き直しのたびには動かさない）
  if (!sameView) {
    main.classList.remove('is-entering'); void main.offsetWidth; main.classList.add('is-entering');
    clearTimeout(render.enterTimer); render.enterTimer = setTimeout(() => main.classList.remove('is-entering'), 1200);
    countUp(main);
  }
}

// 起動画面（index.html の #splash）を消す。読み込みが速くてもロゴが一瞬で消えないよう、開いてから0.7秒は出しておく
const SPLASH_MIN = 700;
function hideSplash() {
  const el = document.getElementById('splash');
  if (!el) return;
  setTimeout(() => { el.classList.add('is-done'); setTimeout(() => el.remove(), 300); }, Math.max(0, SPLASH_MIN - performance.now()));
}

function fatal(message) {
  hideSplash();
  document.getElementById('main').replaceChildren(h('div', { class: 'section box box-warn stack-s' },
    h('p', { class: 'body strong' }, 'ツヅキを開けませんでした'), h('p', { class: 'body' }, message),
    h('button', { class: 'btn', onclick: () => location.reload() }, '読み込み直す')));
}

// 巡回で足した作品は、短い配列の形で届く（scripts/crawl-merge.mjs の compactWorks）。元の形に戻して works に足す
function expandCompactWorks(master) {
  const c = master.works_c;
  if (!c) return;
  const site = new Map((master.sites || []).map(x => [x.site_id, x]));
  const o = master.oneshots_c;
  if (o) {
    const k = Object.fromEntries(o.keys.map((x, i) => [x, i]));
    for (const r of o.rows) master.oneshots.push({
      oneshot_id: r[k.oneshot_id], title: r[k.title], author: r[k.author], site_id: r[k.site_id],
      url: /^https?:/.test(r[k.url]) ? r[k.url] : (site.get(r[k.site_id])?.url || '') + r[k.url], published_at: r[k.published_at],
      cover_color: r[k.cover_color] ? '#' + r[k.cover_color] : null, cover_color_bottom: r[k.cover_color_bottom] ? '#' + r[k.cover_color_bottom] : null,
    });
    delete master.oneshots_c;
  }
  const at = Object.fromEntries(c.keys.map((k, i) => [k, i]));
  for (const r of c.rows) {
    const s = site.get(r[at.site_id]);
    const url = r[at.url];
    master.works.push({
      work_id: r[at.work_id], title: r[at.title], title_kana: r[at.kana] || '', format: 'Web連載', volumes_complete: false,
      latest_chapter: r[at.latest_chapter] || null,
      authors: r[at.authors] ? r[at.authors].split('\t').map(name => ({ name, role: '' })) : [],
      publisher: r[at.pub] || s?.publisher || '', year: r[at.year] || null, volume_count: r[at.vols] || 0, magazine: s?.name || '',
      cover_color: r[at.cover_color] ? '#' + r[at.cover_color] : null, cover_color_bottom: r[at.cover_color_bottom] ? '#' + r[at.cover_color_bottom] : null,
      // ほかのサイトでも読める作品は「読める場所」に並べる
      read_at: (r[at.also] || '').split('\t').filter(Boolean).map(x => { const [id, u] = x.split(' '); return { label: site.get(id)?.name || id, url: u }; }),
      tags: r[at.tags] ? r[at.tags].split(' ') : undefined, // 掲載サイトの一覧に出ているジャンル
      site_id: r[at.site_id] || null, url: /^https?:/.test(url) ? url : (s?.url || '') + url,
      schedule: r[at.schedule], next: r[at.next] || '', finished: !!r[at.finished], provisional: !!r[at.provisional], from_crawl: true,
      ch: r[at.ch_n] ? { n: r[at.ch_n], last: r[at.ch_last], ...(r[at.ch_total] ? { total: r[at.ch_total] } : {}) } : undefined,
    });
  }
  // 単行本も出ているWeb連載は、分かっている巻数だけ巻を並べる（巻のIDは「作品ID-v01」。store.js の引っ越しと同じ形）
  for (const r of c.rows) for (let i = 1; i <= (r[at.vols] || 0); i++) (master.volumes ||= []).push({ volume_id: `${r[at.work_id]}-v${String(i).padStart(2, '0')}`, work_id: r[at.work_id], number: i, provisional: true });
  delete master.works_c;
}

async function boot() {
  document.getElementById('brand').replaceChildren(h('a', { href: '#mypage', class: 'logo', 'aria-label': 'ツヅキ（マイページへ）' }, logoMark(28), motif(24)), h('span', { class: 'mock-badge' }, '試作'));
  app.render = render;
  let master;
  try {
    const res = await fetch('data/master.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`作品データを取得できませんでした（${res.status}）`);
    master = await res.json();
    if (master.format !== MASTER_FORMAT) throw new Error('作品データの形式が違います');
  } catch (e) {
    fatal(`${e.message}。通信状態を確認して、もう一度開いてください。`); return;
  }
  expandCompactWorks(master);
  app.master = master;
  app.ix = buildIndex(master);
  // 作品はデータを作るときに読みの順に並べてある（ここで並べ替えると、作品が多いとき時間がかかる）
  const coll = new Intl.Collator('ja');
  const kana = (w) => w.title_kana || w.title;
  app.ix.worksSorted.sort((a, b) => coll.compare(kana(a), kana(b)));
  setMoved(master.moved);
  refreshPicks(() => app.render()); // 「探す」の並びと、成分（タグ）
  try { await loadUserData(); }
  catch (e) { fatal(`記録を読み込めませんでした：${e.message}`); return; }
  // ブラウザに「記録を自動で消さない」よう依頼する（認められるかはブラウザ次第）
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  window.addEventListener('hashchange', render);
  render();
  hideSplash();
  maybeWelcome(); // はじめての人への案内（3枚）
  // ログインしていたら、クラウドとの同期を始める（終わったら画面を描き直す）
  initSync();
}

// ホーム画面への追加の合図を受け取り、裏方（Service Worker）を登録する
initInstall();
boot();
