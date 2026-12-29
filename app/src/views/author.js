// 作家ページ：その作家の連載作品・新連載の候補・読切をまとめて見る。「この作家を追う」もここで。
import { app } from '../state.js';
import { h, sectionHead, toast, errorToast, toastOnce } from '../ui.js';
import { user, toggleAuthor } from '../store.js';
import { hero, readStatusText, backButton } from './common.js';
import { oneshotRow, candidateRow } from './news.js';
import { itemRow, swipeHint } from './rows.js';

export function renderAuthor(root, name) {
  const works = [...app.ix.works.values()].filter(w => !w.is_candidate && (w.authors || []).some(a => a.name === name));
  const cands = [...app.ix.candidates.values()].filter(c => c.author === name);
  const shots = app.ix.oneshots.filter(o => (o.author || '').split('、').includes(name));
  const following = user.authors.has(name);
  const roleOf = (w) => (w.authors || []).find(a => a.name === name)?.role || '';

  root.append(
    backButton(),
    hero(name, `作品 ${works.length + cands.length}件・読切 ${shots.length}件`),
    h('div', { class: 'section' }, h('button', {
      class: 'btn' + (following ? ' is-on' : ''), 'aria-pressed': String(following),
      onclick: async () => {
        try { const now = await toggleAuthor(name); (now ? toastOnce('follow-on', `${name}さんを追いかけます。新作は「新着」のいちばん上の「あなたへのお知らせ」に出ます`) : toastOnce('follow-off', '追いかけるのをやめました')); app.render(); } catch (e) { errorToast(e); }
      },
    }, following ? '✓ 追いかけ中' : 'この作家を追う')),
    h('section', { class: 'section stack' }, sectionHead('WORKS', '連載作品'), swipeHint('keep'),
      works.length || cands.length
        ? h('ul', { class: 'item-list' }, works.map(w => itemRow(w, { meta: [[roleOf(w), readStatusText(w.work_id)].filter(Boolean).join('　')], swipe: 'keep' })), cands.map(c => candidateRow(c, { swipe: 'keep' })))
        : h('p', { class: 'note' }, '登録されている連載作品はありません。')),
    h('section', { class: 'section stack' }, sectionHead('ONESHOT', '読切'),
      shots.length ? h('ul', { class: 'item-list' }, shots.map(o => oneshotRow(o, { swipe: 'keep' }))) : h('p', { class: 'note' }, '登録されている読切はありません。')),
    h('p', { class: 'section note' }, 'ペンネームの変更や、原作・作画の分け方の違いで、同じ人の作品が別の名前に分かれていることがあります。'));
}
