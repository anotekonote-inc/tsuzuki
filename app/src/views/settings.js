// S-05 設定：読めるアプリ、登録待ちメモ、全削除、保存の注意、クレジット
import { app } from '../state.js';
import { h, sectionHead, toast, errorToast, confirmSheet } from '../ui.js';
import { user, saveSettings, addNote, clearAllUserData } from '../store.js';
import { notesList } from './search.js';
import { hero } from './common.js';
import { openWelcome } from './welcome.js';
import { acquisitionText } from '../flows.js';
import { isMemoryMode } from '../db.js';
import { syncState, signIn, signOut, runSync, deleteAccount, ownerNow, prepareSignIn, inAppBrowser, externalUrl } from '../sync.js';
import { installState, promptInstall, onInstallChange } from '../lib/install.js';

export const APP_VERSION = '1.1.0';
// 「12月29日 2:40」の形
const jst = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso || ''); return m ? `${Number(m[2])}月${Number(m[3])}日 ${Number(m[4])}:${m[5]}` : '不明'; };
// いつのデータか：連載サイトの巡回・データの作成・単行本（国会図書館）
function dataDates() {
  const m = app.master;
  return h('ul', { class: 'plain-list' },
    h('li', {}, `連載サイトの巡回：${jst(m.crawled_at)} のもの`),
    h('li', {}, `データの作成：${jst(m.generated_at)}`),
    m.books_until ? h('li', {}, `新しい単行本：${Number(m.books_until.slice(0, 4))}年${Number(m.books_until.slice(5, 7))}月の分まで（国立国会図書館）`) : null);
}

// ---- ホーム画面に追加（アプリとして入れる） ----
function installSection() {
  const body = h('div', { class: 'stack' });
  const draw = () => {
    const st = installState();
    const inApp = inAppBrowser();
    const rows = [];
    if (st === 'installed') {
      rows.push(h('div', { class: 'box box-point' }, h('p', { class: 'body strong' }, 'アプリとして開いています')));
      rows.push(h('p', { class: 'note' }, '電波がないときも、前回読み込んだ作品データで開けます。'));
    } else if (inApp) {
      rows.push(h('div', { class: 'box box-warn stack-s' },
        h('p', { class: 'body strong' }, `${inApp === 'LINE' ? 'LINE' : 'アプリ'}の中の画面からは追加できません`),
        h('p', { class: 'body' }, 'SafariやChromeで開き直してから、ホーム画面に追加してください。'),
        h('a', { class: 'btn', href: externalUrl(), target: '_blank', rel: 'noopener' }, 'ブラウザで開く')));
    } else {
      rows.push(h('p', { class: 'body' }, 'ホーム画面に追加すると、アプリのようにアイコンから開けます。ストアからのダウンロードや料金は要りません。'));
      if (st === 'prompt') {
        rows.push(h('button', { class: 'btn btn-final', onclick: async () => {
          if (await promptInstall()) toast('ホーム画面に追加しました');
        } }, 'ホーム画面に追加'));
      } else if (st === 'ios') {
        rows.push(h('ol', { class: 'box steps' },
          h('li', {}, 'Safariで開く（ほかのブラウザでも、共有ボタンがあれば同じ手順でできます）'),
          h('li', {}, '画面下（iPadは右上）の共有ボタン（四角から上向きの矢印）を押す'),
          h('li', {}, '「ホーム画面に追加」を選び、右上の「追加」を押す')));
        rows.push(h('div', { class: 'box box-warn stack-s' },
          h('p', { class: 'body strong' }, 'iPhone・iPadでは、記録が引き継がれません'),
          h('p', { class: 'body' }, 'ホーム画面から開いたツヅキは、Safariとは別の保存場所を使います。いまの記録を移したいときは、先に上の「Googleでログイン」をしてから追加し、追加したアプリでもログインしてください。')));
      } else {
        rows.push(h('ol', { class: 'box steps' },
          h('li', {}, 'ブラウザのメニュー（︙ や …）を開く'),
          h('li', {}, '「ホーム画面に追加」「アプリをインストール」などを選ぶ')));
        rows.push(h('p', { class: 'note' }, 'ボタンが出ないブラウザでは、メニューから追加します。項目が見つからないときは、Chrome・Edge・Safariで開いてください。'));
      }
    }
    body.replaceChildren(...rows);
  };
  draw();
  const off = onInstallChange(() => { if (!body.isConnected) { off(); return; } draw(); });
  return h('section', { class: 'section stack' }, sectionHead('INSTALL', 'ホーム画面に追加'), body);
}

// ---- アカウント（Googleログインと同期） ----
function accountSection() {
  const st = syncState;
  const busy = (btn, label) => { btn.disabled = true; btn.textContent = label; };
  const loginBtn = h('button', { class: 'btn', onclick: async (e) => {
    busy(e.currentTarget, 'ログインしています…');
    try { await signIn(); if (syncState.user) toast('ログインしました。記録をクラウドと合わせました'); }
    catch (err) { errorToast(err); }
    app.render();
  } }, 'Googleでログイン');
  const time = (t) => t ? new Date(t).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit' }) : '—';
  const rows = [];
  if (st.user) {
    rows.push(h('div', { class: 'box stack-s' },
      h('p', { class: 'label' }, 'ログイン中のアカウント'),
      h('p', { class: 'body strong' }, st.user.name || st.user.email),
      st.user.name ? h('p', { class: 'note' }, st.user.email) : null,
      h('p', { class: 'note' }, st.phase === 'syncing' ? 'クラウドと同期しています…' : st.phase === 'ok' ? `同期済み（最終 ${time(st.lastAt)}）` : '')));
    if (st.phase === 'error') rows.push(h('div', { class: 'box box-warn' }, h('p', { class: 'body' }, st.error)));
    rows.push(h('div', { class: 'row-end' },
      h('button', { class: 'btn btn-s', onclick: async (e) => { busy(e.currentTarget, '同期中…'); await runSync(); if (syncState.phase === 'ok') toast('同期しました'); } }, '今すぐ同期'),
      h('button', { class: 'btn btn-s', onclick: async () => {
        const ok = await confirmSheet({ title: 'ログアウト', okLabel: 'ログアウト',
          message: 'ログアウトすると、この端末からは記録が消えます（クラウドには残り、もう一度ログインすると戻ります）。まだ送れていない記録があるときは、ログアウトせずにお知らせします。' });
        if (!ok) return;
        try { await signOut(); toast('ログアウトしました'); } catch (err) { errorToast(err); }
        app.render();
      } }, 'ログアウト')));
  } else {
    if (st.phase === 'loading') rows.push(h('p', { class: 'note' }, 'ログインの状態を確かめています…'));
    if (st.phase === 'error' || st.phase === 'expired') rows.push(h('div', { class: 'box box-warn' }, h('p', { class: 'body' }, st.error)));
    rows.push(h('p', { class: 'body' }, 'Googleでログインすると、記録がクラウドにも保存され、スマホとパソコンで同じ記録を使えます。ログインしなくても、この端末だけで使えます。'));
    rows.push(h('p', { class: 'note' }, 'はじめてログインしたときは、この端末の記録とクラウドの記録を合わせます（同じ作品は新しく記録した方を残します）。お気に入りと「気になる」の作品は「探す」の並び順の集計に使います（だれのものかは、ほかの利用者には見えません）。'));
    const inApp = inAppBrowser();
    if (inApp) {
      // アプリの中の画面ではGoogleがログインを断るので、ボタンの代わりにブラウザで開く案内を出す
      rows.push(h('div', { class: 'box box-warn stack-s' },
        h('p', { class: 'body strong' }, `${inApp === 'LINE' ? 'LINE' : 'アプリ'}の中の画面では、Googleでログインできません`),
        h('p', { class: 'body' }, 'Googleの安全のための決まりで、アプリの中で開いたページからはログインできません。Chromeなどのブラウザで開き直してから、ログインしてください。'),
        h('p', { class: 'note' }, 'この画面で付けた記録は、ブラウザで開いたツヅキとは別に保存されています。'),
        h('a', { class: 'btn', href: externalUrl(), target: '_blank', rel: 'noopener' }, 'ブラウザで開く')));
    } else { rows.push(loginBtn); prepareSignIn(); }
  }
  return h('section', { class: 'section stack' }, sectionHead('ACCOUNT', 'ログインと同期'), ...rows);
}

// 取得元の一覧：数が多いので、押したときだけ開く。同期で画面を描き直しても、開いたままにする
let sitesOpen = false;
function sitesFold() {
  const names = [...app.ix.sites.values()].map(x => x.name);
  return h('details', { class: 'fold', open: sitesOpen, ontoggle: (e) => { sitesOpen = e.currentTarget.open; } },
    h('summary', {}, `${names.length}サイト（一覧を見る）`),
    h('p', {}, names.join('、')));
}

// ---- 退会 ----
function leaveSection() {
  const head = sectionHead('LEAVE', '退会');
  if (!syncState.user) return h('section', { class: 'section stack' }, head,
    h('p', { class: 'note' }, 'ログインしていないときは、退会の手続きはありません。この端末の記録は、上の「記録をすべて削除」で消せます。ログインして使ったことがある人は、もう一度ログインすると、ここから退会できます。'));
  if (ownerNow()) return h('section', { class: 'section stack' }, head,
    h('p', { class: 'note' }, '運営者のアカウントは、ここからは退会できません（「探す」の並びと成分を更新する人がいなくなるため）。ほかの人の画面では、ここに「退会する」ボタンが出ます。'));
  const status = h('p', { class: 'note', role: 'status' });
  const btn = h('button', { class: 'btn btn-danger-outline', onclick: async () => {
    const ok = await confirmSheet({ title: '退会', okLabel: '退会する', danger: true, twice: true,
      message: `ログインのアカウントと、クラウドとこの端末にある記録（作品${user.works.size}件、登録待ちメモ${user.notes.size}件、コレクション、設定）をすべて消します。集計のために送ったお気に入り・「気になる」と、漫画博士として送った成分も消します。次の画面で、本人かを確かめるためにGoogleアカウントを選んでください。` });
    if (!ok) return;
    btn.disabled = true;
    try {
      await deleteAccount((t) => { status.textContent = t; });
      toast('退会しました。いままで使っていただき、ありがとうございました');
    } catch (e) { console.error(e); toast(e.message, 'error'); }
    app.render();
  } }, '退会する');
  return h('section', { class: 'section stack' }, head,
    h('p', { class: 'note' }, 'ツヅキのログインのアカウントと、記録をすべて消します。消した記録は元に戻せません。Googleアカウントそのものは消えません。'),
    h('ul', { class: 'plain-list' },
      h('li', { class: 'note' }, '漫画博士として送った成分は、運営者が次にアプリを開いたときに、みんなの画面からも消えます。'),
      h('li', { class: 'note' }, '「探す」の人気の並び順には、次の月の更新まで、集計した結果だけが残ります（だれのものかは分かりません）。'),
      h('li', { class: 'note' }, 'ほかの端末に残った記録は、その端末で「記録をすべて削除」を押すと消えます。')),
    btn, status);
}

export function renderSettings(root) {
  const hidden = new Set(user.settings.hidden_app_ids || []);
  const appRows = app.ix.appsSorted.map(a => {
    const shown = !hidden.has(a.app_id);
    const locked = a.app_id === 'other';
    return h('li', { class: 'check-row' },
      h('label', { class: 'check-label' },
        h('input', { type: 'checkbox', checked: shown, disabled: locked, onchange: async (e) => {
          const next = new Set(user.settings.hidden_app_ids || []);
          if (e.target.checked) next.delete(a.app_id); else next.add(a.app_id);
          try { await saveSettings({ hidden_app_ids: [...next] }); app.render(); } catch (err) { errorToast(err); e.target.checked = !e.target.checked; }
        } }),
        h('span', { class: 'body' }, a.name), locked ? h('span', { class: 'note' }, '（常に表示）') : null));
  });

  const noteInput = h('input', { type: 'text', class: 'input', placeholder: '例：作品名や、どこで見かけたか', 'aria-label': '登録待ちメモ' });
  const noteErr = h('p', { class: 'field-error', hidden: true });
  noteInput.addEventListener('input', () => { noteErr.hidden = true; });
  const addBtn = h('button', { class: 'btn', onclick: async () => {
    if (!noteInput.value.trim()) { noteErr.textContent = 'メモを入力してください'; noteErr.hidden = false; return; }
    try { await addNote(noteInput.value); toast('登録待ちに追加しました'); app.render(); } catch (e) { errorToast(e); }
  } }, '追加');

  const persistLine = h('p', { class: 'note' }, '保護の状態を確認しています…');
  if (navigator.storage && navigator.storage.persisted) {
    navigator.storage.persisted().then(p => {
      persistLine.textContent = p
        ? 'ブラウザに「この記録を自動で消さない」よう依頼済みです。ただし、ブラウザのデータ消去・アンインストール・機種変更では消えます。'
        : 'ブラウザの判断で、空き容量が少ないときなどに記録が消される可能性があります（自動消去しない依頼は認められていません）。';
    }).catch(() => { persistLine.textContent = '保護の状態を確認できませんでした。'; });
  } else persistLine.textContent = 'このブラウザでは保護の状態を確認できません。';

  // 保存できない環境の注意（試作の切り替えは 2026-12-24 に削除）
  const mockBox = isMemoryMode() ? h('section', { class: 'section' }, h('div', { class: 'box box-warn' }, h('p', { class: 'body strong' }, 'この環境では記録を保存できないため、ページを閉じると記録が消えます。'))) : null;

  // ---- 作品データの更新状況（第1.1版） ----
  const log = app.master.update_log || {};
  const added = log.added || {};
  const fmt = (iso) => (iso ? `${iso.slice(0, 10).replaceAll('-', '/')} ${iso.slice(11, 16)}` : '不明');
  const updateBox = h('section', { class: 'section stack' },
    sectionHead('UPDATE', '作品データの自動更新'),
    h('dl', { class: 'about' },
      h('dt', {}, '最終更新'), h('dd', {}, h('span', { class: 'num' }, fmt(log.last_success_at))),
      h('dt', {}, '前回の実行'), h('dd', {}, `${fmt(log.last_run_at)}・${log.last_status || '不明'}`),
      h('dt', {}, '追加した数'), h('dd', {}, `新刊${added.volumes || 0}冊・最新話${added.chapters || 0}話・新連載${added.candidates || 0}件・読切${added.oneshots || 0}件`),
      h('dt', {}, '取得元'), h('dd', {}, sitesFold())),
    h('p', { class: 'note' }, '毎日1回、自動で作品データを更新しています。検証で問題が見つかった日は更新せず、前日までのデータを使います。'));

  root.append(
    hero('設定', '記録の保存場所や、入手方法の候補を管理します。'),
    ...(mockBox ? [mockBox] : []), installSection(), accountSection(), updateBox,
    h('section', { class: 'section stack' }, sectionHead('SERVICES', '使っている電子書籍・漫画アプリ'),
      h('p', { class: 'note' }, '使っているサービスにだけチェックを付けると、入手方法を選ぶときにそれだけが出ます。すでに記録した作品のサービス名は、チェックを外しても表示されます。'),
      (() => { const d = user.settings.default_acq; return h('div', { class: 'box stack-s' },
        h('p', { class: 'label' }, 'いつもの入手方法'),
        h('p', { class: 'body' }, d ? `${acquisitionText(d.acq, d.app_id)}（「読んだ」にすると自動で記録）` : 'なし（「読んだ」にするたびに選ぶ）'),
        d ? h('button', { class: 'btn btn-s', onclick: async () => { try { await saveSettings({ default_acq: null }); toast('いつもの入手方法をやめました'); app.render(); } catch (e) { errorToast(e); } } }, 'やめる（毎回選ぶ）')
          : h('p', { class: 'note' }, '「読んだ」にしたときに出る入手方法の選択で「次からもこれにする」を付けると設定できます。')); })(),
      h('ul', { class: 'plain-list check-list' }, appRows)),
    h('section', { class: 'section stack' }, sectionHead('NEWS', '新着のお知らせ'),
      h('label', { class: 'check-row' },
        h('input', { type: 'checkbox', checked: user.settings.news_for_you !== false, onchange: async (e) => {
          const on = e.target.checked;
          try { await saveSettings({ news_for_you: on }); toast(on ? '「新着」のいちばん上に、あなたへのお知らせを出します' : 'あなたへのお知らせを出さないようにしました'); }
          catch (err) { errorToast(err); e.target.checked = !on; }
        } }),
        h('span', { class: 'body' }, '「新着」のいちばん上に、あなたへのお知らせを出す')),
      h('p', { class: 'note' }, 'お気に入りにしたことのある作品の作者の新連載・読切と、「気になる」にした作品の更新を、まとめて出します。スマホの通知（プッシュ通知）は送りません。アプリを開いたときに見る場所です。')),
    h('section', { class: 'section stack' }, sectionHead('SHOW', '探せる作品'),
      h('label', { class: 'check-row' },
        h('input', { type: 'checkbox', checked: !!user.settings.show_adult, onchange: async (e) => {
          const on = e.target.checked;
          try {
            // 表示するときだけ、年齢を確かめる
            if (on && !(await confirmSheet({ title: '18歳以上ですか？', message: 'BL・TL・成人向けの作品（作品名・作者・巻数だけで、絵や中身は出ません）を、検索と絞り込みで見つけられるようにします。おすすめの並びには出ません。', okLabel: '18歳以上です。表示する' }))) { e.target.checked = false; return; }
            await saveSettings({ show_adult: on }); toast(on ? 'BL・TL・成人向けの作品も探せるようにしました' : 'BL・TL・成人向けの作品を探せないようにしました'); app.render();
          } catch (err) { errorToast(err); e.target.checked = !on; }
        } }),
        h('span', { class: 'body' }, 'BL・TL・成人向けの作品も、検索で見つけられるようにする')),
      h('p', { class: 'note' }, `選ぶと、約${(Math.floor((app.master.adult_count || 0) / 100) * 100).toLocaleString('ja-JP')}作品が検索と絞り込みに出るようになります。おすすめの並びや新着には出ません。ログインしていれば、ほかの端末でも同じ設定になります。出版社や作品名で見分けているので、分け方が外れていることがあります。`)),
    h('section', { class: 'section stack' }, sectionHead('MEMO', '見つからなかった作品のメモ'),
      h('div', { class: 'inline-form' }, noteInput, addBtn), noteErr, notesList()),
    h('section', { class: 'section stack' }, sectionHead('STORAGE', '記録の保存について'),
      syncState.user
        ? h('div', { class: 'box stack-s' },
          h('p', { class: 'body strong' }, '記録はこの端末と、あなた専用のクラウドの両方に保存されています'),
          h('p', { class: 'note' }, 'お気に入りと「気になる」の作品は、「探す」の並び順を決めるための集計に使います。だれのものかは、ほかの利用者には見えません。'),
          h('p', { class: 'body' }, '通信できないときも記録でき、つながったときにクラウドへ送ります。機種変更しても、同じGoogleアカウントでログインすれば記録が戻ります。'))
        : h('div', { class: 'box box-warn stack-s' },
          h('p', { class: 'body strong' }, '注意：記録はこの端末のこのブラウザの中にだけ保存されています'),
          h('p', { class: 'body' }, 'ログインしていないあいだは、ほかの端末と同期しません。ブラウザのデータ消去・アプリの再インストール・機種変更などで記録が失われます。上の「Googleでログイン」で、クラウドにも保存できます。')),
      persistLine),
    h('section', { class: 'section stack' }, sectionHead('RESET', '記録の全削除'),
      h('p', { class: 'note' }, '気になる／読んだ・既読・きっかけ・入手方法・視聴・登録待ちメモ・コレクション・設定をすべて消して、最初の状態に戻します。作品のデータは消えません。ログインのアカウントも消したいときは、下の「退会」を使ってください。'),
      h('button', { class: 'btn btn-danger-outline', onclick: async () => {
        const ok = await confirmSheet({ title: '記録をすべて削除', message: `あなたの記録（作品${user.works.size}件、登録待ちメモ${user.notes.size}件、設定）をすべて削除します。元に戻せません。`, okLabel: 'すべて削除', danger: true, twice: true });
        if (!ok) return;
        try { await clearAllUserData(); toast('記録をすべて削除しました'); app.render(); } catch (e) { errorToast(e); }
      } }, '記録をすべて削除')),
    leaveSection(),
    h('section', { class: 'section stack' }, sectionHead('ABOUT', 'このアプリについて'),
      h('dl', { class: 'about' },
        h('dt', {}, 'アプリ'), h('dd', {}, h('span', { class: 'num' }, `v${APP_VERSION}`)),
        h('dt', {}, '作品データ'), h('dd', {}, `${app.ix.works.size.toLocaleString('ja-JP')}作品（いま読み込んでいる数）`),
        h('dt', {}, 'データの日付'), h('dd', {}, dataDates()),
        h('dt', {}, '保存場所'), h('dd', {}, syncState.user ? 'このブラウザのIndexedDB／クラウド（Firebase・東京）' : 'このブラウザのIndexedDB'),
        h('dt', {}, 'データの出典'), h('dd', {}, h('a', { href: 'https://ndlsearch.ndl.go.jp/', target: '_blank', rel: 'noopener' }, 'NDLサーチ'), 'のAPIを使っています（巻のISBN・発売年月）。2022年からの単行本は、', h('a', { href: 'https://www.ndl.go.jp/data/data_service/jnb_product', target: '_blank', rel: 'noopener' }, '国立国会図書館書誌データ'), '（毎週取得）を編集・加工して使っています。昔の作品は、', h('a', { href: 'https://github.com/mediaarts-db/dataset', target: '_blank', rel: 'noopener' }, 'メディア芸術データベースデータセット'), '（国立アートリサーチセンター。自由に二次利用できるデータ）を編集・加工して使っています。一部の作品名・作者・巻数は、', h('a', { href: 'https://mangapark.jp/', target: '_blank', rel: 'noopener' }, '立川まんがぱーく'), 'の蔵書検索で確かめたものです。一部の作品とジャンルは、', h('a', { href: 'https://www.wikidata.org/', target: '_blank', rel: 'noopener' }, 'Wikidata'), '（CC0）のものです'),
        h('dt', {}, 'フォント'), h('dd', {}, 'Zen Maru Gothic、Montserrat（SIL Open Font License 1.1／Google Fonts）')),
      h('p', { class: 'note' }, '作品データの対応表には、確認中の仮データが含まれます。'),
      h('div', {}, h('button', { class: 'btn btn-s', onclick: openWelcome }, '使い方の案内を見る'))));
}
