// Googleログインと、記録のクラウド同期（Firebase Authentication／Cloud Firestore）。
// ・ログインは任意。ログインしていない人には Firebase を読み込まない（通信量を増やさない）
// ・記録はまず端末（IndexedDB）に保存し、ログイン中はあとからクラウドへ送る（通信できない場所でも記録できる）
// ・クラウドの置き場所：users/{利用者ID}/{記録の種類}/{記録のID}。本人しか読み書きできない（Firestore のルール）
// ・同じ記録が端末とクラウドの両方で変わっていたら、更新日時 _u が新しい方を残す
// ・コレクション（お気に入りなど）は、両方の中身を合わせる
import { SYNC_STORES, STORES, getAll, getOutbox, write, onWrite, clearLocal } from './db.js';
import { user, loadUserData, collectionOf } from './store.js';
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

async function loadFirebase() {
  if (fb) return fb;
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
  if (prev && prev !== u.uid) { await clearLocal(); ls.del(marksKey(prev)); await loadUserData(); }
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
    // ポップアップが開けない環境では、ページを移動してログインする
    if (['auth/popup-blocked', 'auth/operation-not-supported-in-this-environment'].includes(e.code)) {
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
  await runSync({ pull: false, throwOnError: true });
  const left = await unsentCount();
  if (left) throw new Error(`まだクラウドに送れていない記録が${left}件あります。通信できる所でもう一度試してください`);
  const uid = syncState.user.uid;
  await fb.au.signOut(fb.auth);
  ls.del(FLAG); ls.del(marksKey(uid));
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
  clearTimeout(pushTimer);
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
    ls.del(marksKey(uid)); ls.del(`tsuzuki-sync-base-${uid}`); ls.del(`tsuzuki-votes-${uid}`);
    leaving = false;
    runSync();
    throw new Error(`${step}を消せなかったため、退会は終わっていません（${e.code || e.message}）。この端末の記録は残っています。通信できる所でもう一度試してください`);
  }
  // アカウントはもうないので、この先は失敗しても退会は済んでいる
  syncState.user = null; syncState.lastAt = null;
  [marksKey(uid), `tsuzuki-sync-base-${uid}`, `tsuzuki-votes-${uid}`, `tsuzuki-mytags-${uid}`, `tsuzuki-owner-${uid}`].forEach(ls.del);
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
let running = null, again = false, pushTimer = null;
let leaving = false; // 退会の手続き中（同期を止める）
function schedulePush() {
  if (!syncState.user || leaving) return;
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => runSync({ pull: false }), 1500);
}

export function runSync(opts = {}) {
  if (!syncState.user || leaving) return Promise.resolve();
  if (running) { again = true; return running; }
  running = (async () => {
    try {
      // 送るだけのとき（記録するたびの同期）は、画面を描き直さない（入力中の文字が消えないように）
      const quiet = opts.pull === false;
      if (!quiet) setPhase('syncing');
      await doSync(opts);
      syncState.lastAt = Date.now();
      setPhase('ok', null, !quiet);
    } catch (e) {
      console.error(e);
      setPhase('error', e.code === 'permission-denied' ? 'クラウドの記録を読み書きできませんでした（権限がありません）' : `同期できませんでした：${e.message}`);
      if (opts.throwOnError) throw e;
    } finally {
      running = null;
      if (again) { again = false; runSync({ pull: false }); }
    }
  })();
  return running;
}

const fallbackU = (r) => r._u || r.updated_at || r.created_at || r.at || '';
const strip = (d) => { const o = { ...d }; delete o._s; delete o._k; delete o._del; return o; };

// 設定を合わせる：項目ごとに新しい方を使う。ただし新しい方が空（未設定）なら古い方を残す。
// コレクションは、同じIDは新しい方の並びを先に、もう一方にしかない作品を後ろに足す
const isEmpty = (v) => v == null || (Array.isArray(v) && v.length === 0);
function mergeSettings(newer, older) {
  const out = { ...older };
  for (const [k, v] of Object.entries(newer)) if (!isEmpty(v) || isEmpty(older[k])) out[k] = v;
  const byId = new Map((older.collections || []).map(c => [c.id, c]));
  const cols = (newer.collections || []).map(c => {
    const o = byId.get(c.id); byId.delete(c.id);
    return o ? { ...c, items: [...c.items, ...o.items.filter(k => !c.items.includes(k))] } : c;
  });
  out.collections = [...cols, ...byId.values()];
  out.toasts_seen = [...new Set([...(newer.toasts_seen || []), ...(older.toasts_seen || [])])];
  return out;
}

async function doSync({ pull = true } = {}) {
  const { fs, db } = fb;
  const uid = syncState.user.uid;
  const marks = JSON.parse(ls.get(marksKey(uid)) || '{}');
  const col = (store) => fs.collection(db, 'users', uid, store);
  const docId = (key) => encodeURIComponent(String(key));
  const pulled = new Set();   // クラウドから受け取った記録（送り返さない）
  const resend = [];          // 合わせた結果、送り直す記録

  if (pull) {
    const outbox = new Map((await getOutbox()).map(o => [o.id, o]));
    let maxS = marks.pull || 0;
    for (const store of SYNC_STORES) {
      const keyPath = STORES[store];
      const q = marks.pull ? fs.query(col(store), fs.where('_s', '>', fs.Timestamp.fromMillis(marks.pull))) : col(store);
      const snap = await fs.getDocs(q);
      if (snap.empty) continue;
      const local = new Map((await getAll(store)).map(r => [r[keyPath], r]));
      const ops = [];
      snap.forEach(d => {
        const r = d.data();
        if (r._s) maxS = Math.max(maxS, r._s.toMillis());
        const key = r._del ? r._k : (r[keyPath] ?? r._k);
        const mine = local.get(key), del = outbox.get(`${store}/${key}`);
        const mineU = del ? del._u : (mine ? fallbackU(mine) : '');
        if ((r._u || '') > mineU) {
          // クラウドの方が新しい
          if (r._del) { if (mine) ops.push({ store, del: key }); }
          else ops.push({ store, put: strip(r) });
          if (del) ops.push({ store: 'sync_outbox', del: del.id });
          pulled.add(`${store}/${key}`);
        } else if (store === 'settings' && mine && !r._del && !del) {
          // 設定は、端末の方が新しくてもコレクションの中身を合わせる
          resend.push({ store, put: mergeSettings(mine, strip(r)) });
        }
      });
      if (ops.length) await write(ops, { local: true });
    }
    marks.pull = maxS;
  }
  if (resend.length) await write(resend);

  // 送る：前回送ったあとに変わった記録と、消した記録
  const batchOps = [];
  let maxU = marks.push || '';
  for (const store of SYNC_STORES) {
    const keyPath = STORES[store];
    for (const r of await getAll(store)) {
      const u = fallbackU(r);
      if (marks.push && u <= marks.push) continue;
      if (pulled.has(`${store}/${r[keyPath]}`)) continue;
      batchOps.push({ ref: fs.doc(col(store), docId(r[keyPath])), data: { ...r, _u: u, _k: r[keyPath], _s: fs.serverTimestamp() } });
      if (u > maxU) maxU = u;
    }
  }
  const outbox = await getOutbox();
  for (const o of outbox) {
    batchOps.push({ ref: fs.doc(col(o.store), docId(o.key)), data: { _k: o.key, _del: true, _u: o._u, _s: fs.serverTimestamp() } });
  }
  // 1回にまとめて送れるのは500件までなので、400件ずつ送る
  for (let i = 0; i < batchOps.length; i += 400) {
    const b = fs.writeBatch(db);
    batchOps.slice(i, i + 400).forEach(x => b.set(x.ref, x.data));
    await b.commit();
  }
  if (outbox.length) await write(outbox.map(o => ({ store: 'sync_outbox', del: o.id })), { local: true });
  marks.push = maxU;
  ls.set(marksKey(uid), JSON.stringify(marks));
  if (pull) { await loadUserData(); }
  // お気に入りの集計は「おまけ」なので、失敗しても記録の同期は成功のままにする
  try { await shareFavorites(); } catch (e) { console.warn('お気に入りの集計を送れませんでした', e.code || e.message); }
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
async function unsentCount() {
  const marks = JSON.parse(ls.get(marksKey(syncState.user.uid)) || '{}');
  let n = (await getOutbox()).length;
  for (const store of SYNC_STORES) n += (await getAll(store)).filter(r => !marks.push || fallbackU(r) > marks.push).length;
  return n;
}
