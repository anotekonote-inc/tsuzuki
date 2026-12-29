// Googleログインと、記録のクラウド同期（Firebase Authentication／Cloud Firestore）。
// ・ログインは任意。ログインしていない人には Firebase を読み込まない（通信量を増やさない）
// ・記録はまず端末（IndexedDB）に保存し、ログイン中はあとからクラウドへ送る（通信できない場所でも記録できる）
// ・クラウドの置き場所：users/{利用者ID}/{記録の種類}/{記録のID}。本人しか読み書きできない（Firestore のルール）
// ・同じ記録が端末とクラウドの両方で変わっていたら、更新日時 _u が新しい方を残す（送る直前にもクラウドの日時を確かめ、新しい記録を上書きしない）
// ・設定とコレクション（お気に入りなど）は、前に合わせたときの控えと比べて、両方の「足した・外した」を反映する（lib/merge.js）
import { SYNC_STORES, STORES, getAll, getOutbox, write, onWrite, clearLocal } from './db.js';
import { user, loadUserData, collectionOf, applySettings } from './store.js';
import { mergeSettings } from './lib/merge.js';
import { orderPicks, setPicks, orderWants, monthOf } from './picks.js';
import { sharedTags, setSharedTags, toShared, mergeExperts, loadMyTags, setMyTags, myTags } from './tags.js';
import { app } from './state.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.5.1';
// ウェブアプリの設定値。公開して使う前提の値（秘密の鍵ではない）。データはルールで守る
const CONFIG = {
  apiKey: 'AIzaSyACdMd_ulGyvqWyCycPu9Q6GZY-K3t7Eq8',
  authDomain: 'tsuzuki-manga.firebaseapp.com',
  projectId: 'tsuzuki-manga',
  storageBucket: 'tsuzuki-manga.firebasestorage.app',
  messagingSenderId: '830847805701',
  appId: '1:830847805701:web:7d0797d7841a33f36daf6c',
};
const FLAG = 'tsuzuki-signed-in';          // ログイン中の利用者ID（次に開いたとき Firebase を読み込むかの目印）
const REDIRECTING = 'tsuzuki-redirecting'; // ポップアップが使えず、ページ移動でログイン中
const marksKey = (uid) => `tsuzuki-sync-${uid}`;
const baseKey = (uid) => `tsuzuki-sync-base-${uid}`; // 前に合わせたときの設定の控え

// 画面に見せる同期の状態
export const syncState = {
  user: null,        // { uid, name, email, photo }
  phase: 'off',      // off（未ログイン）／loading／syncing／ok／error／expired（ログインが切れた）
  lastAt: null,      // 最後に同期が終わった日時
  error: null,
};

let fb = null; // 読み込んだ Firebase の部品
const store = (k) => ({
  get: (n) => { try { return window[k].getItem(n); } catch { return null; } },
  set: (n, v) => { try { window[k].setItem(n, v); } catch { /* 保存できなくても動かす */ } },
  del: (n) => { try { window[k].removeItem(n); } catch { /* 同上 */ } },
});
const ls = store('localStorage'), ss = store('sessionStorage');

// ログインの画面を出したときに、先に部品を読み込んでおく。
// iPhoneのSafariは、ボタンを押してからログインの小窓を開くまでに時間がかかると、小窓を止めてしまうため
export const prepareSignIn = () => { if (!inAppBrowser()) loadFirebase().catch(() => {}); };

let loadingFb = null;
function loadFirebase() {
  if (!loadingFb) { loadingFb = loadFirebaseOnce(); loadingFb.catch(() => { loadingFb = null; }); }
  return loadingFb;
}
async function loadFirebaseOnce() {
  const [a, au, fs] = await Promise.all([
    import(`${SDK}/firebase-app.js`), import(`${SDK}/firebase-auth.js`), import(`${SDK}/firebase-firestore.js`),
  ]).catch((e) => {
    // 原因を確かめられるよう、ブラウザが返した理由もそのまま見せる
    throw new Error(`ログインの部品を読み込めませんでした（${(e && e.message) || '理由不明'}）`);
  });
  const fapp = a.initializeApp(CONFIG);
  fb = { au, fs, auth: au.getAuth(fapp), db: fs.initializeFirestore(fapp, { ignoreUndefinedProperties: true }) };
  return fb;
}

const refresh = () => { try { app.render(); } catch { /* 画面がまだない */ } };
function setPhase(phase, error = null, render = true) {
  const changed = syncState.phase !== phase;
  syncState.phase = phase; syncState.error = error;
  if (render || changed) refresh();
}

// 起動時：前回ログインしていた（またはログインの途中だった）ときだけ Firebase を読み込む
export async function initSync() {
  onWrite(schedulePush);
  document.addEventListener('visibilitychange', () => {
    // 画面に戻ってきたら、ほかの端末の変更を取りにいく（短い間に何度も取りにいかない）
    if (document.visibilityState === 'visible' && syncState.user && Date.now() - (syncState.lastAt || 0) > 60000) runSync();
  });
  // 電波が戻ったら、送り残しを送る
  window.addEventListener('online', () => { if (syncState.user) runSync(); });
  const was = ls.get(FLAG), redirecting = ss.get(REDIRECTING);
  if (!was && !redirecting) return;
  ss.del(REDIRECTING);
  syncState.phase = 'loading';
  try {
    const { au, auth } = await loadFirebase();
    if (redirecting) await au.getRedirectResult(auth).catch(e => { setPhase('error', authMessage(e)); });
    listen();
  } catch (e) { setPhase('error', e.message); }
}

let listening = false;
function listen() {
  if (listening) return;
  listening = true;
  fb.au.onAuthStateChanged(fb.auth, async (u) => {
    if (u) { if (!syncState.user || syncState.user.uid !== u.uid) await signedIn(u); }
    else if (ls.get(FLAG)) { syncState.user = null; setPhase('expired', 'ログインが切れました。もう一度ログインしてください（この端末の記録は残っています）'); }
    else { syncState.user = null; setPhase('off'); }
  });
}

async function signedIn(u) {
  // 前にこの端末で別のアカウントを使っていたら、その記録が混ざらないよう先に消す
  const prev = ls.get(FLAG);
  if (prev && prev !== u.uid) { await clearLocal(); ls.del(marksKey(prev)); ls.del(baseKey(prev)); await loadUserData(); }
  syncState.user = { uid: u.uid, name: u.displayName || '', email: u.email || '', photo: u.photoURL || '' };
  ls.set(FLAG, u.uid);
  loadMyTags(u.uid);
  await runSync();
}

function authMessage(e) {
  const c = e && e.code || '';
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return 'ログインをやめました';
  if (c === 'auth/network-request-failed') return '通信できませんでした。電波のよい所でもう一度試してください';
  if (c === 'auth/unauthorized-domain') return 'このページのアドレスでは、ログインを使えません';
  if (c === 'auth/operation-not-supported-in-this-environment') return 'この画面ではログインを使えません。ブラウザで開いてください';
  return `ログインできませんでした（${c || (e && e.message) || '不明なエラー'}）`;
}

// LINE・Claude・Instagram などのアプリの中で開いた画面か。
// Googleは、アプリの中の画面からのログインを認めていない（安全のための決まり）ので、ブラウザで開き直してもらう
export function inAppBrowser() {
  const ua = navigator.userAgent || '';
  if (/\bLine\//i.test(ua)) return 'LINE';
  if (/FBAN|FBAV|Instagram/i.test(ua)) return 'アプリ';
  if (/Android/.test(ua) && /; wv\)/.test(ua)) return 'アプリ'; // AndroidのWebView（アプリの中の画面）
  if (/iPhone|iPad/.test(ua) && !/Safari\//.test(ua)) return 'アプリ';
  return null;
}
// いま開いているページを、外のブラウザで開くためのアドレス
export function externalUrl() {
  const u = new URL(location.href);
  u.hash = '#settings';
  if (/\bLine\//i.test(navigator.userAgent || '')) { u.searchParams.set('openExternalBrowser', '1'); return u.toString(); }
  if (/Android/.test(navigator.userAgent || '')) {
    return `intent://${u.host}${u.pathname}${u.search}#settings#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(u.toString())};end`;
  }
  return u.toString();
}

export async function signIn() {
  if (inAppBrowser()) throw new Error('アプリの中の画面では、Googleでログインできません。ブラウザで開き直してください');
  const { au, auth } = await loadFirebase();
  const provider = new au.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const r = await au.signInWithPopup(auth, provider);
    listen();
    if (!syncState.user || syncState.user.uid !== r.user.uid) await signedIn(r.user);
  } catch (e) {
    // 小窓を止められたとき：もう一度押せば開くことが多い。ページを移動するログインは、SafariやChromeでは完了できないので使わない
    // （アプリの住所と authDomain が違うため。https://firebase.google.com/docs/auth/web/redirect-best-practices）
    if (e.code === 'auth/popup-blocked') throw new Error('ログインの小窓が開けませんでした。もう一度「Googleでログイン」を押してください');
    if (e.code === 'auth/operation-not-supported-in-this-environment') {
      ss.set(REDIRECTING, '1');
      await au.signInWithRedirect(auth, provider);
      return;
    }
    throw new Error(authMessage(e));
  }
}

// ログアウト：送り残しがないことを確かめてから、この端末の記録を消す（クラウドには残る）
export async function signOut() {
  if (!fb || !syncState.user) throw new Error('ログインしていません');
  // 動いている同期が終わるのを待ってから送る（ログアウトのあとに、同期の続きが動かないように）
  clearTimeout(pushTimer); clearTimeout(retryTimer);
  while (running) await running;
  await runSync({ pull: false, throwOnError: true });
  while (running) await running;
  const left = await unsentCount();
  if (left) throw new Error(`まだクラウドに送れていない記録が${left}件あります。通信できる所でもう一度試してください`);
  const uid = syncState.user.uid;
  await fb.au.signOut(fb.auth);
  ls.del(FLAG); ls.del(marksKey(uid)); ls.del(baseKey(uid));
  syncState.user = null;
  loadMyTags(null);
  await clearLocal();
  await loadUserData();
  setPhase('off');
}

// ---- 退会：クラウドの記録・集計用に送ったもの・ログインのアカウントを消し、最後にこの端末の記録も消す ----
// ・先にGoogleで本人かを確かめる。アカウントの削除は「ログインしたばかり」でないと断られるため、
//   確かめる前に記録だけ消えてしまうことを防ぐ
// ・消す順番：集計用 → 記録 → アカウント。アカウントを先に消すと、記録を消す権限がなくなる
// ・運営者は退会できない（「探す」の並びや成分を更新する人がいなくなるため）
export async function deleteAccount(onStep = () => {}) {
  if (!fb || !syncState.user) throw new Error('ログインしていません');
  const { au, auth, fs, db } = fb;
  const uid = syncState.user.uid;
  if (await isOwner(uid)) throw new Error('運営者のアカウントは、アプリからは退会できません');
  onStep('Googleで本人かを確かめています…');
  try {
    const provider = new au.GoogleAuthProvider();
    provider.setCustomParameters({ login_hint: syncState.user.email });
    await au.reauthenticateWithPopup(auth.currentUser, provider);
  } catch (e) { throw new Error(`${reauthMessage(e)}。まだ何も消していません`); }

  // ここから先は、記録するたびの同期を止める（消したそばから送り直さないように）
  leaving = true;
  clearTimeout(pushTimer); clearTimeout(retryTimer);
  while (running) await running.catch(() => {});
  let step = '集計用のデータ';
  try {
    onStep('クラウドの記録を消しています…');
    // 使われていないIDでも、消す操作は成功する（漫画博士でない人にも同じ手順を使う）
    await fs.deleteDoc(fs.doc(db, 'fav_votes', uid));
    await fs.deleteDoc(fs.doc(db, 'tag_votes', uid));
    step = 'クラウドの記録';
    for (const store of SYNC_STORES) {
      // 必ずサーバーの中身を見て消す（通信できないときは、ここで失敗させる）
      const docs = (await fs.getDocsFromServer(fs.collection(db, 'users', uid, store))).docs;
      for (let i = 0; i < docs.length; i += 400) {
        const b = fs.writeBatch(db);
        docs.slice(i, i + 400).forEach(d => b.delete(d.ref));
        await b.commit();
      }
    }
    step = 'ログインのアカウント';
    onStep('アカウントを消しています…');
    ls.del(FLAG); // 「ログインが切れました」と出さないように、先に目印を外す
    await au.deleteUser(auth.currentUser);
  } catch (e) {
    console.error(e);
    // 途中で止まったら、この端末に残っている記録をクラウドへ送り直して、元に戻す
    ls.set(FLAG, uid);
    ls.del(marksKey(uid)); ls.del(baseKey(uid)); ls.del(`tsuzuki-votes-${uid}`);
    leaving = false;
    runSync();
    throw new Error(`${step}を消せなかったため、退会は終わっていません（${e.code || e.message}）。この端末の記録は残っています。通信できる所でもう一度試してください`);
  }
  // アカウントはもうないので、この先は失敗しても退会は済んでいる
  syncState.user = null; syncState.lastAt = null;
  [marksKey(uid), baseKey(uid), `tsuzuki-votes-${uid}`, `tsuzuki-mytags-${uid}`, `tsuzuki-owner-${uid}`].forEach(ls.del);
  ss.del(`tsuzuki-owner-${uid}`);
  leaving = false;
  loadMyTags(null);
  try { await clearLocal(); await loadUserData(); }
  finally { setPhase('off'); }
}
function reauthMessage(e) {
  const c = e && e.code || '';
  if (c === 'auth/user-mismatch') return 'ログイン中とは別のGoogleアカウントが選ばれました';
  if (c === 'auth/popup-blocked') return '確認の画面を開けませんでした。ブラウザの設定でポップアップを許可してください';
  if (c === 'auth/popup-closed-by-user' || c === 'auth/cancelled-popup-request') return '本人の確認をやめました';
  if (c === 'auth/network-request-failed') return '通信できませんでした';
  return `本人の確認ができませんでした（${c || (e && e.message) || '不明なエラー'}）`;
}

// ---- 同期の本体 ----
let running = null, again = false, againPull = false, pushTimer = null, retryTimer = null, retries = 0;
let leaving = false; // 退会の手続き中（同期を止める）
function schedulePush() {
  if (!syncState.user || leaving) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => runSync({ pull: false }), 1500);
}

export function runSync(opts = {}) {
  if (!syncState.user || leaving) return Promise.resolve();
  if (running) { again = true; if (opts.pull !== false) againPull = true; return running; }
  running = (async () => {
    await null; // running に入れ終わってから始める（すぐ失敗したとき、「動いている」印が残らないように）
    try {
      // 送るだけのとき（記録するたびの同期）は、画面を描き直さない（入力中の文字が消えないように）
      const quiet = opts.pull === false;
      if (!quiet) setPhase('syncing');
      if (navigator.onLine === false) throw new Error('電波がありません。つながったら自動で送ります');
      await doSync(opts);
      syncState.lastAt = Date.now(); retries = 0;
      setPhase('ok', null, !quiet);
    } catch (e) {
      console.error(e);
      setPhase('error', e.code === 'permission-denied' ? 'クラウドの記録を読み書きできませんでした（権限がありません）'
        : e.code === 'resource-exhausted' ? 'クラウドの今日の利用上限に達したため、同期できませんでした。記録はこの端末に残っていて、あとで自動で送ります' : `同期できませんでした：${e.message}`);
      // 少し待って、もう一度試す（15秒後・1分後・5分後まで。電波がないときは、戻ったときに試す）
      clearTimeout(retryTimer);
      if (navigator.onLine !== false && e.code !== 'permission-denied' && retries < 3) retryTimer = setTimeout(() => runSync(), [15e3, 60e3, 300e3][retries++]);
      if (opts.throwOnError) throw e;
    } finally {
      running = null;
      if (again) { const pull = againPull; again = againPull = false; runSync({ pull }); }
    }
  })();
  return running;
}

const fallbackU = (r) => r._u || r.updated_at || r.created_at || r.at || '';
const strip = (d) => { const o = { ...d }; delete o._s; delete o._k; delete o._del; return o; };

const REC_STORES = SYNC_STORES.filter(x => x !== 'settings'); // 設定は syncSettings で別に合わせる
const docId = (key) => encodeURIComponent(String(key));
const OVERLAP = 10000; // 新しい記録を受け取った次の1回だけ、10秒前から見直す（ちょうど同じころにほかの端末が送った記録を見落とさないため）。
// 毎回見直すと、まとめて送った記録を開くたびに読み直して、無料枠をむだに使う

async function doSync({ pull = true, retried = false } = {}) {
  const { fs, db } = fb;
  const uid = syncState.user.uid;
  const marks = JSON.parse(ls.get(marksKey(uid)) || '{}');
  const col = (store) => fs.collection(db, 'users', uid, store);
  const saveMarks = () => ls.set(marksKey(uid), JSON.stringify(marks));
  if (marks.push !== true) {
    const first = marks.push === undefined, before = marks.push || '';
    // このアカウントではじめて同期するとき：ログイン前にこの端末で消した記録は、クラウドからは消さない（前に使っていた記録を守る）
    const ops = first ? (await getOutbox()).filter(o => !o.put).map(o => ({ store: 'sync_outbox', del: o.id })) : [];
    // 端末の記録を送り待ちに入れる（はじめてなら全部。marks.push が日時だった前の版からは、その日時よりあとの分だけ）。
    // 送り待ちに入れておけば、途中で止まっても、次は続きから送れる
    for (const store of REC_STORES) for (const r of await getAll(store)) {
      const u = fallbackU(r), key = r[STORES[store]];
      if (first || u > before) ops.push({ store: 'sync_outbox', put: { id: `${store}/${key}`, store, key, _u: u, put: true } });
    }
    if (ops.length) await write(ops, { local: true });
    if (before) marks.legacy = before; // 設定の控えを作るときに使う（syncSettings）
    marks.push = true; saveMarks();
  }

  if (pull) {
    const outbox = new Map((await getOutbox()).map(o => [o.id, o]));
    // どこまで受け取ったかは、記録の種類ごとに覚える（1つにまとめると、順に読んでいる間に届いた記録を見落とす）
    const pulls = marks.pulls || Object.fromEntries(REC_STORES.map(x => [x, marks.pull || 0]));
    const settled = marks.settled = marks.settled || {}; // 見直しが済んだところ
    for (const store of REC_STORES) {
      const keyPath = STORES[store], from = pulls[store] || 0, back = settled[store] === from ? 0 : OVERLAP;
      const snap = await fs.getDocs(from ? fs.query(col(store), fs.where('_s', '>', fs.Timestamp.fromMillis(from - back))) : col(store));
      if (snap.metadata.fromCache) throw new Error('クラウドにつながりませんでした。つながったら自動で送ります');
      if (snap.empty) { settled[store] = from; continue; }
      let maxS = from;
      const local = new Map((await getAll(store)).map(r => [r[keyPath], r]));
      const ops = [];
      snap.forEach(d => {
        const r = d.data();
        if (r._s) maxS = Math.max(maxS, r._s.toMillis());
        const key = r._del ? r._k : (r[keyPath] ?? r._k);
        const mine = local.get(key), wait = outbox.get(`${store}/${key}`), del = wait && !wait.put ? wait : null;
        const mineU = del ? del._u : (mine ? fallbackU(mine) : '');
        if (wait && (r._u || '') === mineU) ops.push({ store: 'sync_outbox', del: wait.id, ifOlder: r._u }); // 同じものがもうある
        if ((r._u || '') <= mineU) return;
        // クラウドの方が新しい（書き込む瞬間にも、端末の記録がもっと新しくなっていないかを確かめる）
        if (r._del) { if (mine) ops.push({ store, del: key, ifOlder: r._u }); }
        else ops.push({ store, put: strip(r), ifOlder: r._u });
        if (wait) ops.push({ store: 'sync_outbox', del: wait.id, ifOlder: r._u });
      });
      if (ops.length) await write(ops, { local: true });
      if (maxS === from) settled[store] = from;
      pulls[store] = maxS; marks.pulls = pulls; saveMarks(); // 途中で止まっても、読み終えた種類は読み直さない
    }
    marks.pulls = pulls; delete marks.pull;
  }
  await syncSettings(uid, marks, pull);

  // 送る：送り待ちの記録
  const sends = new Map();
  const outbox = (await getOutbox()).filter(o => o.store !== 'settings');
  const need = new Set(outbox.filter(o => o.put).map(o => o.store));
  const rows = new Map();
  for (const store of need) rows.set(store, new Map((await getAll(store)).map(r => [r[STORES[store]], r])));
  for (const o of outbox) {
    const r = o.put ? rows.get(o.store).get(o.key) : null;
    if (r) sends.set(o.id, { store: o.store, key: o.key, _u: fallbackU(r), data: r, wait: o });
    else if (!o.put) sends.set(o.id, { store: o.store, key: o.key, _u: o._u, wait: o });
  }
  const body = (x) => x.data ? { ...x.data, _u: x._u, _k: x.key, _s: fs.serverTimestamp() } : { _k: x.key, _del: true, _u: x._u, _s: fs.serverTimestamp() };
  // 1回にまとめて送れるのは500件までなので、400件ずつ送る
  const all = [...sends.values()];
  let conflict = false;
  for (let i = 0; i < all.length; i += 400) {
    const part = all.slice(i, i + 400).map(x => ({ ...x, ref: fs.doc(col(x.store), docId(x.key)) }));
    // 送る直前にクラウドの日時を確かめ、向こうが新しければ送らない（履歴は1件ずつ別の記録なので、確かめずに送る）
    const check = part.filter(x => x.store !== 'user_log');
    const newer = await fs.runTransaction(db, async (tx) => {
      const now = await Promise.all(check.map(x => tx.get(x.ref)));
      const lost = new Set(check.filter((x, j) => now[j].exists() && (now[j].data()._u || '') > x._u).map(x => x.ref.path));
      part.forEach(x => { if (!lost.has(x.ref.path)) tx.set(x.ref, body(x)); });
      return lost;
    });
    if (newer.size) conflict = true;
    // 送り終えた分を送り待ちから外す（送っている間に付け直した記録は、日時が新しいので残る）
    const done = part.filter(x => x.wait).map(x => ({ store: 'sync_outbox', del: x.wait.id, ifOlder: x._u }));
    if (done.length) await write(done, { local: true });
  }
  delete marks.legacy; saveMarks();
  // クラウドの方が新しい記録があったら、受け取り直す
  if (conflict && !retried) return doSync({ pull: true, retried: true });
  if (pull) { await loadUserData(); }
  // お気に入りの集計は「おまけ」なので、失敗しても記録の同期は成功のままにする
  try { await shareFavorites(); } catch (e) { console.warn('お気に入りの集計を送れませんでした', e.code || e.message); }
}

// 設定とコレクションを合わせる。変わっていなければ書き込まない
const readBase = (uid) => { try { return JSON.parse(ls.get(baseKey(uid))); } catch { return null; } };
const mySettings = async () => (await getAll('settings')).find(r => r.key === 'main') || null;
async function syncSettings(uid, marks, pull) {
  const { fs, db } = fb;
  let base = readBase(uid);
  const mine = await mySettings();
  if (!mine || (!pull && base && base._u === mine._u)) return;
  const ref = fs.doc(db, 'users', uid, 'settings', 'main');
  const merged = await fs.runTransaction(db, async (tx) => {
    const d = await tx.get(ref);
    const theirs = d.exists() && !d.data()._del ? strip(d.data()) : null;
    // 控えがない前の版から引き継ぐとき：クラウドの設定がこの端末の送ったものなら、それを控えとみなす
    const from = base || (theirs && marks.legacy && (theirs._u || '') <= marks.legacy ? theirs : null);
    const out = theirs ? mergeSettings(from, mine, theirs) : { ...mine, _u: mine._u || new Date().toISOString() };
    if (out !== theirs) tx.set(ref, { ...out, _k: 'main', _s: fs.serverTimestamp() });
    return out;
  });
  // 合わせている間に設定を変えていたら、その変更も重ねる（次の同期で送る）
  const now = await mySettings();
  const next = now && now._u !== mine._u ? mergeSettings(mine, now, merged) : merged;
  if (next._u !== now?._u) await applySettings(next);
  ls.set(baseKey(uid), JSON.stringify(merged));
  const wait = (await getOutbox()).filter(o => o.store === 'settings');
  if (wait.length) await write(wait.map(o => ({ store: 'sync_outbox', del: o.id, ifOlder: merged._u })), { local: true });
}

// ---- 「探す」の並び（お気に入りの集計） ----
// ・fav_votes/{利用者ID}：その人がお気に入り（works）と「気になる」（wants）にした作品のIDだけ。本人が書き、運営者だけが読める（ほかの利用者には見えない）
// ・public/picks：運営者のお気に入り（works）と、みんなの「気になる」が多い順（wants。月に1回だけ数え直す）。だれでも読める。人数は入れない
// ・運営者かどうかは、運営者だけが読める場所（owner/me）を読めるかで見分ける（メールアドレスをプログラムに書かないため）
let picksAt = 0, picksSig = '';
async function isOwner(uid) {
  const key = `tsuzuki-owner-${uid}`;
  if (ls.get(key) === 'yes') return true;
  if (ss.get(key) === 'no') return false; // 運営者でない人は、開き直すまで確かめ直さない
  try { await fb.fs.getDoc(fb.fs.doc(fb.db, 'owner', 'me')); ls.set(key, 'yes'); return true; }
  catch (e) { if (e.code === 'permission-denied') ss.set(key, 'no'); return false; }
}
async function shareFavorites() {
  const { fs, db } = fb;
  const uid = syncState.user.uid;
  // お気に入りは新しい順に入っている。早い順に直す
  const mine = [...(collectionOf('fav')?.items || [])].filter(k => k.startsWith('work:')).map(k => k.slice(5)).reverse();
  const wants = [...user.works.values()].filter(w => w.status === 'KEEP').map(w => w.work_id).sort().slice(0, 2000);
  const sig = JSON.stringify([mine, wants]), sentKey = `tsuzuki-votes-${uid}`;
  if (ls.get(sentKey) !== sig && (mine.length || wants.length || ls.get(sentKey))) {
    await fs.setDoc(fs.doc(db, 'fav_votes', uid), { works: mine.slice(-1000), wants, at: fs.serverTimestamp() });
    ls.set(sentKey, sig);
  }
  if (!(await isOwner(uid))) return;
  // 運営者の端末だけ：お気に入りが変わったとき（2分に1回まで。まとめて入れている間に何度も数え直さない）、または30分に1回、並びを作り直す
  if (Date.now() - picksAt < (sig === picksSig ? 30 * 60e3 : 2 * 60e3)) return;
  const counts = new Map(), wanted = new Map();
  (await fs.getDocs(fs.collection(db, 'fav_votes'))).forEach(d => {
    if (d.id !== uid) for (const id of new Set(d.data().works || [])) counts.set(id, (counts.get(id) || 0) + 1);
    for (const id of new Set(d.data().wants || [])) wanted.set(id, (wanted.get(id) || 0) + 1);
  });
  const list = orderPicks(mine, counts);
  // 「気になる」の順は、月が替わったときだけ作り直す
  const month = monthOf();
  const before = (await fs.getDoc(fs.doc(db, 'public', 'picks'))).data() || {};
  const wantsList = before.month === month ? before.wants || [] : orderWants(wanted, month);
  // 漫画博士（500作品以上読んだ利用者）が送った成分を、送られた順に重ねて1つにする
  const votes = [];
  (await fs.getDocs(fs.collection(db, 'tag_votes'))).forEach(d => {
    const x = d.data();
    if (d.id !== uid && (x.reads || 0) >= DOCTOR_READS) votes.push([x.at?.toMillis?.() || 0, x.tags]);
  });
  const tags2 = mergeExperts(votes.sort((a, b) => a[0] - b[0]).map(v => { try { return JSON.parse(v[1]); } catch { return {}; } }));
  await fs.setDoc(fs.doc(db, 'public', 'picks'), { works: list, wants: wantsList, month, tags2: JSON.stringify(tags2), at: fs.serverTimestamp() }, { merge: true }); // merge：成分（tags）を消さない
  setSharedTags(sharedTags(), tags2);
  setPicks(list, wantsList); picksSig = sig; picksAt = Date.now();
}

// ---- 成分（タグ）：運営者だけが保存できる ----
// いまログインしているのが運営者か（一度確かめた結果を使う。画面の出し分け用で、書けるかどうかはクラウドのルールが決める）
export const ownerNow = () => !!syncState.user && ls.get(`tsuzuki-owner-${syncState.user.uid}`) === 'yes';
// 作品1つ分の成分を保存する。ほかの端末で付けた分を消さないように、クラウドの最新を読んでから、その作品の分だけ書き換える
export async function saveWorkTags(workId, tags) {
  if (!ownerNow()) throw new Error('成分を保存できるのは運営者だけです');
  const { fs, db } = fb;
  const ref = fs.doc(db, 'public', 'picks');
  let map = {};
  try { map = JSON.parse((await fs.getDoc(ref)).data()?.tags || '{}'); } catch { map = { ...sharedTags() }; }
  const mine = toShared(workId, tags);
  if (mine.length) map[workId] = mine; else delete map[workId];
  await fs.setDoc(ref, { tags: JSON.stringify(map) }, { merge: true });
  setSharedTags(map);
}

// ---- 漫画博士：500作品以上読んだ利用者は、読んだ作品の成分を送れる ----
// 送ったものは、運営者がアプリを開いたときにまとめられて、すべての利用者に見えるようになる（それまでは自分の画面だけ）
export const DOCTOR_READS = 500;
const readCount = () => { let n = 0; for (const w of user.works.values()) if (w.status === 'CHECK') n++; return n; };
export const doctorNow = () => !!syncState.user && !ownerNow() && readCount() >= DOCTOR_READS;
export async function saveMyTags(workId, tags) {
  if (!doctorNow()) throw new Error('成分を送れるのは、500作品以上読んだ人だけです');
  const { fs, db } = fb;
  const uid = syncState.user.uid;
  const map = { ...myTags() };
  const edits = toShared(workId, tags, 'doctor');
  if (edits.length) map[workId] = edits; else delete map[workId];
  await fs.setDoc(fs.doc(db, 'tag_votes', uid), { tags: JSON.stringify(map), reads: readCount(), at: fs.serverTimestamp() });
  setMyTags(uid, map);
}

// 送り残しの数（ログアウト前の確認用）
const unsentCount = async () => (await getOutbox()).length;
