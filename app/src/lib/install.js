// ホーム画面に追加（アプリとして入れる）
//
// - Android の Chrome・パソコンの Chrome / Edge：ブラウザが「入れてよい」合図（beforeinstallprompt）をくれるので、
//   それを取っておき、設定画面のボタンで出す
// - iPhone / iPad：合図の仕組みがないので、共有ボタンから「ホーム画面に追加」する手順を案内する
// - すでにアプリとして開いている：その旨だけ表示する

let deferred = null;
const listeners = new Set();
const notify = () => listeners.forEach(fn => { try { fn(); } catch (e) { /* 画面が消えていたら何もしない */ } });

export function initInstall() {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; notify(); });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
  // 裏方（Service Worker）を登録する。失敗してもアプリはそのまま使える
  if ('serviceWorker' in navigator && window.isSecureContext) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  }
}

export const onInstallChange = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };

// いまの状態：'installed' | 'prompt'（ボタンで入れられる） | 'ios' | 'manual'（ブラウザのメニューから）
export function installState() {
  if (window.matchMedia('(display-mode: standalone)').matches || navigator.standalone) return 'installed';
  if (deferred) return 'prompt';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'ios';
  return 'manual';
}

export async function promptInstall() {
  if (!deferred) return false;
  const e = deferred;
  deferred = null;
  e.prompt();
  const { outcome } = await e.userChoice;
  notify();
  return outcome === 'accepted';
}
