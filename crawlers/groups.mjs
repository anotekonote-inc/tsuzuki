// まとめて1つのジョブで回すサイト（ブラウザを使わず、RSSやページを読むだけで軽いので、1つずつジョブを分けるとGitHubの待ち時間のほうが長くなる）
export const GROUPS = {
  // サイトマップと作品ページの共有情報だけを読むサイト（話の一覧なし）
  web: ["bunshun", "ynjn", "to-ti", "yawaspi", "cycomi", "manga-up", "kirapo", "jumptoon", "comic-boost", "nanairo", "comic-nettai", "gorakuweb", "souffle", "erotics-f", "twi4"],
  // ブラウザで開いて読むpixivコミックの掲載誌
  pixiv: ["pixiv-gene", "pixiv-lake", "pixiv-pool", "pixiv-gangan"],
  giga: ["jump-plus", "sunday-webry", "tonarinoyj", "comic-gardo", "comic-zenon", "ichijin-plus", "comic-y-ours", "kuragebunch", "comic-action", "magcomi", "ourfeel", "comic-earthstar", "feelweb", "mangatime-square", "comic-ogyaaa", "comicborder", "comic-trail", "comic-seasons", "nico-w-sirius", "nico-dashcomic", "nico-kirara", "nico-grandjump", "nico-dangan", "gangan-online"],
};
