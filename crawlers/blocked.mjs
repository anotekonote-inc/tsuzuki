// 読まないサイト。規約で自動での読み取りが禁じられているか、自動のアクセスを断っている（403）サイト。
// URLメモに貼られても読まず、管理表に手で入れてもらう。
export const BLOCKED = {
  'yanmaga.jp': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'youngchampion.jp': 'サイトが自動のアクセスを断っています（403）',
  'championcross.jp': 'サイトが自動のアクセスを断っています（403）',
  'younganimal.com': 'サイトが自動のアクセスを断っています（403）',
};
export function blockedReason(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const key = Object.keys(BLOCKED).find(h => host === h || host.endsWith('.' + h));
  return key ? BLOCKED[key] : null;
}
