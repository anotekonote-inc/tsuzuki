// まとめて1つのジョブで回すサイト（ブラウザを使わず、RSSやページを読むだけで軽いので、1つずつジョブを分けるとGitHubの待ち時間のほうが長くなる）
export const GROUPS = {
  // サイトマップと作品ページの共有情報だけを読むサイト（話の一覧なし）
  // 上から順に読み、時間の上限（80分）に達したら残りは次回になる。ページ数の多いマンガUP!は、ほかのサイトを待たせないように最後に置く
  web: ["shincomi", "bunshun", "ynjn", "to-ti", "yawaspi", "cycomi", "jumptoon", "kirapo", "gorakuweb", "souffle", "erotics-f", "twi4", "comic-boost", "nanairo", "comic-nettai", "manga-up"],
  // 連載の一覧だけを読むサイト（crawlers/list-site.mjs の設定で動く。ブラウザで開くものを含む）
  web2: ["comic-fuz", "flowercomics", "corocoro", "ciao-plus", "zebrack", "manga-mee", "zerosum", "manga-park", "gaugau", "corona-ex", "ganma", "nora", "manga-5", "sorajima", "yosumi", "shuro", "ohta", "iwate", "comic-essay", "comipo", "harta-alt", "nova", "polca"],
  // ブラウザで開いて読むpixivコミックの掲載誌
  pixiv: ["pixiv-gene", "pixiv-lake", "pixiv-pool", "pixiv-gangan"],
  giga: ["jump-plus", "sunday-webry", "tonarinoyj", "comic-gardo", "comic-zenon", "ichijin-plus", "comic-y-ours", "kuragebunch", "comic-action", "magcomi", "ourfeel", "comic-earthstar", "feelweb", "mangatime-square", "comic-ogyaaa", "comicborder", "comic-trail", "comic-seasons", "nico-w-sirius", "nico-dashcomic", "nico-kirara", "nico-grandjump", "nico-dangan", "gangan-online"],
};
