// 成分（タグ）の表示と、「成分を付ける」小窓（運営者と、漫画博士＝500作品以上読んだ人）
import { app } from '../state.js';
import { h, openSheet, errorToast } from '../ui.js';
import { user, saveSettings } from '../store.js';
import { tagsOf, groupedTags, groupOfTag, ownerTagsOf, TAG_GROUPS } from '../tags.js';
import { ownerNow, doctorNow, saveWorkTags, saveMyTags } from '../sync.js';

// この作品の成分を変えられる立場か。運営者：どの作品でも。漫画博士：自分が「読んだ」作品だけ
const roleFor = (workId) => (ownerNow() ? 'owner' : doctorNow() && user.works.get(workId)?.status === 'CHECK' ? 'doctor' : null);

// 作品詳細に出す成分。押すと、その成分で「探す」を絞り込む
export function tagRow(workId) {
  const tags = tagsOf(workId);
  const role = roleFor(workId);
  if (!tags.length && !role) return null;
  return h('div', { class: 'stack-s tag-row' },
    h('p', { class: 'label' }, '成分'),
    h('div', { class: 'chips' },
      tags.map(t => h('a', { class: 'chip chip-tag', href: `#search-tag-${encodeURIComponent(t)}`, 'aria-label': `成分「${t}」で探す` }, t)),
      role ? h('button', { class: 'chip chip-add', onclick: () => openTagSheet(workId) }, tags.length ? '＋ 成分を編集' : '＋ 成分を付ける') : null),
    tags.length ? h('p', { class: 'note' }, '成分は、作品名や掲載サイトから自動で付けたものと、運営者・漫画博士（たくさん読んだ人）が付けたものです。外れていることがあります。') : null);
}

// 成分を付ける。押すたびに付ける／外すが切り替わり、すぐ保存する
export function openTagSheet(workId) {
  const w = app.ix.works.get(workId);
  const role = roleFor(workId);
  if (!w || !role) return;
  const locked = role === 'doctor' ? ownerTagsOf(workId) : []; // 運営者が付けた成分は、漫画博士には外せない
  let mine = [...tagsOf(workId)];
  const list = h('div', { class: 'stack' });
  const groups = groupedTags();
  const input = h('input', { class: 'input', placeholder: '新しい成分（例：タイムリープ）', 'aria-label': '新しい成分の名前', maxlength: 16 });
  const state = h('p', { class: 'note', role: 'status' });
  const save = async (next) => {
    const before = mine;
    mine = next; draw(); state.textContent = '保存しています…';
    try { await (role === 'owner' ? saveWorkTags : saveMyTags)(workId, mine); state.textContent = role === 'owner' ? '保存しました' : '送りました'; }
    catch (e) { mine = before; draw(); state.textContent = ''; errorToast(e); }
  };
  const draw = () => {
    // 「ジャンル・要素・好み・おすすめ」に分けて並べる。この小窓で新しく足した成分も、入る場所に出す
    for (const t of mine) if (!groups[groupOfTag(t)].includes(t)) groups[groupOfTag(t)].push(t);
    const chipOf = (t) => {
      const on = mine.includes(t);
      if (locked.includes(t)) return h('button', { class: 'chip chip-toggle is-on is-locked', 'aria-pressed': 'true', disabled: true, title: '運営者が付けた成分です' }, t);
      return h('button', { class: 'chip chip-toggle' + (on ? ' is-on' : ''), 'aria-pressed': String(on), onclick: () => save(on ? mine.filter(x => x !== t) : [...mine, t]) }, t);
    };
    list.replaceChildren(...TAG_GROUPS.map(g => h('div', { class: 'stack-s' }, h('p', { class: 'label' }, g), h('div', { class: 'chips' }, groups[g].map(chipOf)))));
  };
  const add = () => {
    const t = input.value.trim().replace(/^-+/, '');
    if (!t) return;
    input.value = '';
    if (!mine.includes(t)) save([...mine, t]);
  };
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); add(); } });
  draw();
  const close = openSheet('成分を付ける', h('div', { class: 'stack' },
    h('p', { class: 'body strong' }, w.title),
    h('p', { class: 'note' }, role === 'owner' ? '押すたびに付ける／外すが切り替わります。付けた成分は、すべての利用者に見えます。'
      : '押すたびに付ける／外すが切り替わります。あなたの画面にはすぐ出ます。ほかの人には、運営者がアプリを開いたあとで見えるようになります。'),
    list,
    locked.length ? h('p', { class: 'note' }, '色のうすい成分は運営者が付けたもので、外せません。') : null,
    h('div', { class: 'inline-form' }, input, h('button', { class: 'btn', onclick: add }, '足す')),
    state,
    h('div', { class: 'row-end' }, h('button', { class: 'btn btn-final', onclick: () => close() }, 'できた'))), { onClose: () => app.render() });
}

// 500作品を読んだ人に、1回だけ出すあいさつ
let greeted = false;
export function maybeGreetDoctor() {
  if (greeted || !doctorNow() || (user.settings.hints_seen || []).includes('doctor') || document.body.classList.contains('sheet-open')) return;
  greeted = true;
  const done = async () => { try { await saveSettings({ hints_seen: [...(user.settings.hints_seen || []), 'doctor'] }); } catch (e) { errorToast(e); } };
  const close = openSheet('こんにちは、漫画博士さん。', h('div', { class: 'stack' },
    h('p', { class: 'body' }, 'これからは、読んだ漫画の成分を選択できます。あなたの選んだ成分が誰かの漫画のおすすめの入り口になるかもしれません。'),
    h('p', { class: 'body' }, '面倒だったり既存の成分で問題ないと思う場合は、もちろん、なにもしなくてOKです。'),
    h('p', { class: 'body' }, '今後ともよろしくお願いします！'),
    h('p', { class: 'note' }, '読んだ作品の詳細にある「成分」から選べます。'),
    h('div', { class: 'row-end' }, h('button', { class: 'btn btn-final', onclick: () => close() }, 'わかった'))), { onClose: done });
}
