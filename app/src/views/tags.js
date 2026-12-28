// 成分（タグ）の表示と、運営者だけが使える「成分を付ける」小窓
import { app } from '../state.js';
import { h, openSheet, errorToast } from '../ui.js';
import { tagsOf, allTags } from '../tags.js';
import { ownerNow, saveWorkTags } from '../sync.js';

// 作品詳細に出す成分。押すと、その成分で「探す」を絞り込む
export function tagRow(workId) {
  const tags = tagsOf(workId);
  const owner = ownerNow();
  if (!tags.length && !owner) return null;
  return h('div', { class: 'stack-s tag-row' },
    h('p', { class: 'label' }, '成分'),
    h('div', { class: 'chips' },
      tags.map(t => h('a', { class: 'chip chip-tag', href: `#search-tag-${encodeURIComponent(t)}`, 'aria-label': `成分「${t}」で探す` }, t)),
      owner ? h('button', { class: 'chip chip-add', onclick: () => openTagSheet(workId) }, tags.length ? '＋ 成分を編集' : '＋ 成分を付ける') : null),
    tags.length ? h('p', { class: 'note' }, '成分は、作品名から自動で付けたものと、運営者が付けたものです。外れていることがあります。') : null);
}

// 運営者用：成分を付ける。押すたびに付ける／外すが切り替わり、すぐ保存する
export function openTagSheet(workId) {
  const w = app.ix.works.get(workId);
  if (!w) return;
  let mine = [...tagsOf(workId)];
  const list = h('div', { class: 'chips' });
  const input = h('input', { class: 'input', placeholder: '新しい成分（例：タイムリープ）', 'aria-label': '新しい成分の名前', maxlength: 16 });
  const state = h('p', { class: 'note', role: 'status' });
  const save = async (next) => {
    const before = mine;
    mine = next; draw(); state.textContent = '保存しています…';
    try { await saveWorkTags(workId, mine); state.textContent = '保存しました'; }
    catch (e) { mine = before; draw(); state.textContent = ''; errorToast(e); }
  };
  const draw = () => {
    // 付いている成分を先に、そのあとに選べる成分
    const names = [...new Set([...mine, ...allTags()])];
    list.replaceChildren(...names.map(t => {
      const on = mine.includes(t);
      return h('button', { class: 'chip chip-toggle' + (on ? ' is-on' : ''), 'aria-pressed': String(on), onclick: () => save(on ? mine.filter(x => x !== t) : [...mine, t]) }, t);
    }));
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
    h('p', { class: 'note' }, '押すたびに付ける／外すが切り替わります。付けた成分は、すべての利用者に見えます。'),
    list,
    h('div', { class: 'inline-form' }, input, h('button', { class: 'btn', onclick: add }, '足す')),
    state,
    h('div', { class: 'row-end' }, h('button', { class: 'btn btn-final', onclick: () => close() }, 'できた'))), { onClose: () => app.render() });
}
