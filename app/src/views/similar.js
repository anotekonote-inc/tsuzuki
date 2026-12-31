// 作品詳細のいちばん下に出す「同じ作者の作品」「同じ成分の作品」
// ・同じ作者：作者名が1人でも同じ作品。記録の状態（読んだ・気になる）も出す
// ・同じ成分：成分（タグ）の重なりが多い順（重なりの数が同じなら、ほかの成分が少ない作品を先に）。まだ記録していない作品だけ（次に読む作品を探すための場所なので）
// ・昔の作品のデータが端末に残っていれば、それもふくめて探す。残っていなければ「昔の作品からも探す」を押したときに読む
// ・BL・TL・成人向けは、設定で選んだ人にだけ出す
import { app } from '../state.js';
import { h, sectionHead, coverTile, errorToast } from '../ui.js';
import { user } from '../store.js';
import { tagsOf, tagsVersion } from '../tags.js';
import { looksAdult } from '../lib/adult.js';
import { getPicks, getWants, monthOf, monthlyOrder } from '../picks.js';
import { classicsAllReady, classicsOnDevice, loadClassicsMore } from '../classics.js';
import { workLink, coverOf, colorOf, statusLabel } from './common.js';

const MAX = 12;
const namesOf = (w) => (w.authors || []).map(a => a.name).filter(Boolean);
const hidden = (w) => (w.is_adult || w.quiet || looksAdult(w.title)) && !user.settings.show_adult;

// 成分 → 作品ID の索引。作品の数か成分の中身が変わったときだけ作り直す
let index = null, indexKey = '';
function tagIndex() {
  const key = `${app.ix.works.size}/${tagsVersion()}`;
  if (index && indexKey === key) return index;
  index = new Map();
  for (const w of app.ix.works.values()) {
    if (w.is_candidate) continue;
    for (const t of tagsOf(w.work_id)) { if (!index.has(t)) index.set(t, []); index.get(t).push(w.work_id); }
  }
  indexKey = key;
  return index;
}

export function sameAuthorWorks(work) {
  const names = new Set(namesOf(work));
  if (!names.size) return [];
  const out = [];
  for (const w of app.ix.works.values()) {
    if (w.work_id === work.work_id || w.is_candidate || hidden(w)) continue;
    if ((w.authors || []).some(a => names.has(a.name))) out.push(w);
  }
  // 記録している作品 → 巻数の多い順 → 新しい順
  const rec = (w) => (user.works.has(w.work_id) ? 1 : 0);
  return out.sort((a, b) => rec(b) - rec(a) || (b.volume_count || 0) - (a.volume_count || 0) || (b.year || 0) - (a.year || 0) || a.title.localeCompare(b.title, 'ja'));
}

export function sameTagWorks(work) {
  const mine = tagsOf(work.work_id);
  if (!mine.length) return [];
  const ix = tagIndex();
  const shared = new Map();
  for (const t of mine) for (const id of ix.get(t) || []) if (id !== work.work_id) shared.set(id, (shared.get(id) || 0) + 1);
  const picks = new Set(getPicks()), month = monthOf();
  const wantAt = new Map(getWants().map((id, i) => [id, i])); // みんなの「気になる」の多い順（先頭ほど多い）
  const want = (id) => (wantAt.has(id) ? wantAt.get(id) : 1e9);
  const names = new Set(namesOf(work));
  const list = [];
  for (const [id, n] of shared) {
    if (user.works.has(id)) continue;
    const w = app.ix.works.get(id);
    if (!w || hidden(w) || w.is_oneshot || (w.authors || []).some(a => names.has(a.name))) continue; // 同じ作者の作品は、上の段に出ている
    const all = tagsOf(id).length;
    list.push({ w, n, rate: n / (mine.length + all - n) });
  }
  list.sort((a, b) => b.n - a.n || b.rate - a.rate
    || (picks.has(b.w.work_id) ? 1 : 0) - (picks.has(a.w.work_id) ? 1 : 0)
    || want(a.w.work_id) - want(b.w.work_id)
    || monthlyOrder(a.w.work_id, month) - monthlyOrder(b.w.work_id, month));
  return list.slice(0, MAX).map(x => ({ ...x, common: mine.filter(t => tagsOf(x.w.work_id).includes(t)) }));
}

const card = (w, meta) => h('li', { class: 'news-card' },
  workLink(w.work_id, coverTile(w.title, { src: coverOf(w.work_id), color: colorOf(w.work_id) }), 'news-cover'),
  meta ? h('p', { class: 'news-meta' }, meta) : null,
  workLink(w.work_id, h('span', { class: 'news-title' }, w.title), 'news-title-link'));

export function similarSections(work) {
  const box = h('div', { class: 'similar' });
  let loading = false;
  const draw = () => {
    const authors = sameAuthorWorks(work), tags = sameTagWorks(work);
    const first = namesOf(work)[0];
    box.replaceChildren(...[
      authors.length ? h('section', { class: 'section stack' },
        sectionHead('AUTHOR', '同じ作者の作品'),
        h('ul', { class: 'news-shelf' }, authors.slice(0, MAX).map(w => card(w, user.works.has(w.work_id) ? statusLabel(w.work_id) : (w.volume_count ? `${w.volume_count}巻` : '')))),
        authors.length > MAX && first ? h('p', { class: 'note' }, h('a', { class: 'btn-link', href: `#author-${encodeURIComponent(first)}` }, `${first}さんの作品をすべて見る（${authors.length}件）`)) : null) : null,
      tags.length ? h('section', { class: 'section stack' },
        sectionHead('SIMILAR', '同じ成分の作品'),
        h('ul', { class: 'news-shelf' }, tags.map(x => card(x.w, x.common.slice(0, 3).join('・')))),
        h('p', { class: 'note' }, 'この作品と成分の重なりが多い順です。記録していない作品だけが出ます。')) : null,
      classicsAllReady() ? null : h('div', { class: 'section' },
        h('button', { class: 'btn btn-s', disabled: loading, onclick: more }, loading ? '読み込んでいます…' : '昔の作品からも探す'),
        h('p', { class: 'note' }, 'はじめの1回だけ、昔の作品のデータ（約7MB）を読み込みます。2回目からは端末に残った分を使います。')),
    ].filter(Boolean));
  };
  const more = async () => {
    loading = true; draw();
    try { await loadClassicsMore(); } catch (e) { errorToast(e); }
    loading = false;
    if (box.isConnected) draw();
  };
  // 画面を先に出してから探す（作品の数が多いので、開くのを待たせない）
  setTimeout(async () => {
    if (!box.isConnected) return;
    draw();
    if (!classicsAllReady() && await classicsOnDevice() && box.isConnected) more();
  }, 0);
  return box;
}
