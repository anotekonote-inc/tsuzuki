// 読まないサイト。規約で自動での読み取りが禁じられているか、自動のアクセスを断っている（403）サイト。
// URLメモに貼られても読まず、管理表に手で入れてもらう。
export const BLOCKED = {
  'yanmaga.jp': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'youngchampion.jp': 'サイトが自動のアクセスを断っています（403）',
  'championcross.jp': 'サイトが自動のアクセスを断っています（403）',
  'younganimal.com': 'サイトが自動のアクセスを断っています（403）',
  'bigcomics.jp': 'サイトが自動のアクセスを断っています（403）',
  'manga-zegra.com': 'サイトが自動のアクセスを断っています（403）',
  'kimicomi.com': 'サイトが自動のアクセスを断っています（403）',
  'comicride.jp': 'サイトが自動のアクセスを断っています（403）',
  'rimacomiplus.jp': 'サイトが自動のアクセスを断っています（403）',
  'hanayume.com': 'サイトが自動のアクセスを断っています（403）',
  'palcy.jp': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'comics.manga-bang.com': 'サイトが自動のアクセスを断っています（403）',
  'mangaspa.nikkan-spa.jp': 'サイトが自動のアクセスを断っています（403）',
  'comic-days.com': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'takecomic.jp': 'サイトが自動のアクセスを断っています（403）',
  'heros-web.com': 'サイトが自動のアクセスを断っています（403）',
  'comic-growl.com': 'サイトが自動のアクセスを断っています（403）',
  'andsofa.com': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'getsumagakichi.com': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'firecross.jp': '開くと自動アクセスの確認画面になります',
  'drecomi-plus.jp': 'サイトが自動のアクセスを断っています（403）',
  'hayacomic.jp': 'サイトが自動のアクセスを断っています（403）',
  'morningtwo.com': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'unicorn.comic-ryu.jp': 'サイトが自動のアクセスを断っています（403）',
  'comic-medu.com': 'サイトが自動のアクセスを断っています（403）',
  'bibliosirius.com': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'comic.j-nbooks.jp': 'サイトが自動のアクセスを断っています（403）',
  'comic-ryu.jp': 'サイトが自動のアクセスを断っています（403）',
  'kansai.mag-garden.co.jp': 'サイトが自動のアクセスを断っています（403）',
  'asacomi.jp': 'サイトが自動のアクセスを断っています（403）',
  'mangabox.me': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'morning.kodansha.co.jp': '利用規約で、クローラなど自動化された手段でのアクセス・収集が禁じられています',
  'alphapolis.co.jp': '開くと自動アクセスの確認画面になります',
  'comicpash.jp': 'サイトが自動のアクセスを断っています（403）',
  'manga.line.me': 'サイトが自動のアクセスを断っています（412。日本国内からだけ開ける仕組みです）',
  'g-comi.jp': 'サイトが自動のアクセスを断っています（403）',
};
export function blockedReason(url) {
  const host = new URL(url).hostname.replace(/^www\./, '');
  const key = Object.keys(BLOCKED).find(h => host === h || host.endsWith('.' + h));
  return key ? BLOCKED[key] : null;
}
