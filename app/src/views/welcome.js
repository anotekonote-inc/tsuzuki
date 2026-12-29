// はじめての人への案内（3枚）。使い方と、ログインのことを短く伝える。
// ・出すのは、記録がまだ1つもなく、この端末で案内を見ていない人にだけ（1回）。設定の「使い方の案内を見る」から、いつでも見直せる
// ・絵は、色の四角と線だけで描く（本の背表紙・しおり・雲）
import { h, errorToast, toast } from '../ui.js';
import { user, saveSettings } from '../store.js';
import { syncState, signIn, inAppBrowser, prepareSignIn } from '../sync.js';
import { app } from '../state.js';

const KEY = 'tsuzuki-welcome';
const seen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const remember = () => {
  try { localStorage.setItem(KEY, '1'); } catch { /* 保存できなくても進める */ }
  if (!(user.settings.hints_seen || []).includes('welcome')) saveSettings({ hints_seen: [...(user.settings.hints_seen || []), 'welcome'] }).catch(() => {});
};

const svg = (inner) => { const d = document.createElement('div'); d.className = 'welcome-pic'; d.innerHTML = `<svg viewBox="0 0 240 150" role="img" aria-hidden="true">${inner}</svg>`; return d; };
// 1枚目：本棚と、はさんだしおり
const picShelf = () => svg(`
  <rect x="20" y="128" width="200" height="4" fill="#000"/>
  <rect x="34" y="38" width="22" height="90" rx="2" fill="#009968"/><rect x="60" y="52" width="18" height="76" rx="2" fill="#EEE9D2"/>
  <rect x="82" y="30" width="26" height="98" rx="2" fill="#065192"/><rect x="112" y="46" width="20" height="82" rx="2" fill="#FFDF00"/>
  <rect x="136" y="36" width="24" height="92" rx="2" fill="#EA5415"/><rect x="164" y="56" width="18" height="72" rx="2" fill="#CCFFCC"/>
  <rect x="186" y="42" width="20" height="86" rx="2" fill="#000"/>
  <path d="M143 20h10v30l-5-6-5 6z" fill="#fff" stroke="#000" stroke-width="2" stroke-linejoin="round"/>`);
// 2枚目：気になる → 読んだ → つづき
const picSteps = () => svg(`
  <rect x="14" y="50" width="60" height="50" rx="4" fill="#EEE9D2"/><rect x="90" y="50" width="60" height="50" rx="4" fill="#CCFFCC"/><rect x="166" y="50" width="60" height="50" rx="4" fill="#009968"/>
  <path d="M76 75h10M152 75h10" stroke="#000" stroke-width="2" stroke-linecap="round"/><path d="M83 71l4 4-4 4M159 71l4 4-4 4" fill="none" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
  <circle cx="44" cy="75" r="11" fill="none" stroke="#000" stroke-width="2"/><path d="M52 83l8 8" stroke="#000" stroke-width="2" stroke-linecap="round"/>
  <path d="M108 76l8 8 16-18" fill="none" stroke="#000" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M184 62h24v28l-12-9-12 9z" fill="#fff"/>`);
// 3枚目：スマホとパソコンで同じ記録
const picCloud = () => svg(`
  <path d="M88 70a22 22 0 0 1 42-8 18 18 0 0 1 24 17 16 16 0 0 1-4 31H92a20 20 0 0 1-4-40z" fill="#CCFFCC" stroke="#000" stroke-width="2" stroke-linejoin="round"/>
  <rect x="24" y="74" width="34" height="58" rx="4" fill="#fff" stroke="#000" stroke-width="2"/><rect x="30" y="82" width="22" height="8" fill="#009968"/><rect x="30" y="94" width="22" height="8" fill="#EEE9D2"/>
  <rect x="170" y="80" width="52" height="36" rx="3" fill="#fff" stroke="#000" stroke-width="2"/><rect x="162" y="120" width="68" height="4" fill="#000"/><rect x="178" y="88" width="36" height="8" fill="#009968"/><rect x="178" y="100" width="36" height="8" fill="#EEE9D2"/>
  <path d="M62 100h22M166 100h-10" stroke="#000" stroke-width="2" stroke-linecap="round" stroke-dasharray="2 5"/>`);

export function openWelcome() {
  if (document.querySelector('.welcome-wrap')) return;
  let page = 0;
  const close = () => { remember(); wrap.remove(); document.body.classList.remove('sheet-open'); };
  const login = async () => {
    try { await signIn(); close(); toast('ログインしました。記録はクラウドにも残ります'); app.render(); }
    catch (e) { errorToast(e); }
  };
  const slides = [
    { en: 'WELCOME', title: 'つづきは、どこからだっけ？', pic: picShelf,
      body: 'ツヅキは、漫画を「どこまで読んだか」を覚えておくアプリです。連載中の作品も、昔の単行本も、作品名や作者名で探せます。' },
    { en: 'HOW TO', title: '探して、印をつけるだけ', pic: picSteps,
      body: '「探す」で作品を見つけたら、「気になる」か「読んだ」を押します。読んだ巻や話に印をつけておくと、次に読むところがすぐ分かります。新連載と読切は「新着」に毎日並びます。' },
    { en: 'KEEP', title: '記録を残すなら、ログイン', pic: picCloud,
      body: 'ログインしなくても使えます（記録はこの端末の中だけに残ります）。Googleでログインすると、機種を変えても記録が残り、スマホとパソコンで同じ記録を見られます。あとから「設定」でもログインできます。' },
  ];
  const card = h('div', { class: 'welcome', role: 'dialog', 'aria-modal': 'true', 'aria-label': '使い方の案内' });
  const wrap = h('div', { class: 'welcome-wrap' }, card);
  const draw = () => {
    const s = slides[page], last = page === slides.length - 1;
    if (last && !syncState.user) prepareSignIn();
    card.replaceChildren(...[
      h('div', { class: 'welcome-top' },
        h('p', { class: 'welcome-en' }, s.en),
        h('button', { class: 'btn btn-s btn-ghost', onclick: close }, last ? '閉じる' : 'とばす')),
      s.pic(),
      h('h2', { class: 'welcome-title' }, s.title),
      h('p', { class: 'body welcome-body' }, s.body),
      last && inAppBrowser() ? h('p', { class: 'note' }, 'いま開いているのは、アプリの中の画面です。ログインするときは、SafariやChromeで開き直してください。') : null,
      h('div', { class: 'welcome-dots', role: 'img', 'aria-label': `${slides.length}枚のうち${page + 1}枚目` }, slides.map((_, i) => h('span', { class: 'welcome-dot' + (i === page ? ' is-on' : '') }))),
      h('div', { class: 'welcome-actions' },
        page ? h('button', { class: 'btn', onclick: () => { page--; draw(); } }, 'もどる') : null,
        last
          ? [syncState.user || inAppBrowser() ? null : h('button', { class: 'btn', onclick: login }, 'Googleでログイン'),
            h('button', { class: 'btn btn-final', onclick: close }, 'はじめる')]
          : h('button', { class: 'btn btn-final', onclick: () => { page++; draw(); } }, 'つぎへ')),
    ].filter(Boolean));
    card.querySelector('.btn-final')?.focus();
  };
  document.getElementById('sheet-root').append(wrap);
  document.body.classList.add('sheet-open');
  draw();
}

// 起動のあとに呼ぶ：はじめての人にだけ出す
export function maybeWelcome() {
  if (seen() || (user.settings.hints_seen || []).includes('welcome')) return;
  if (user.works.size || syncState.user) { remember(); return; } // すでに使っている人には出さない
  if (/^#(work|author)-/.test(location.hash)) return; // 作品のページなどを直接開いたときは、じゃまをしない
  openWelcome();
}
