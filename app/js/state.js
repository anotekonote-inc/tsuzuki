// アプリ全体で共有する状態（マスターの索引など）と画面移動。
export const app = {
  master: null,   // 同梱マスター（JSON）
  ix: null,       // マスターの索引（lib/mapping.js の buildIndex）
  render: () => {},
};

// 状態の呼び名（2026-12-24 決定）。保存する値は KEEP／CHECK のまま、画面の言葉だけ変える
export const LABEL = { KEEP: '気になる', CHECK: '読んだ' };

export function go(hash) {
  if (location.hash === hash) app.render(); else location.hash = hash;
}
