# ツヅキ

漫画の「続き」を、どこで・どこから読むかを記録するアプリ「ツヅキ」のデータを作るリポジトリです。

## 毎朝の反映のしくみ

1. 管理表「ツヅキ_作品データ管理」（Googleスプレッドシート）を「ウェブに公開」してある
2. 毎朝5時（日本時間）に GitHub Actions が動き、公開されたCSVを読む
3. 管理表の点検用GASと同じ決まりで点検する
4. エラーがなければ `master.json` を作り、エックスサーバーへ送る
5. エラーがあれば作らずに止まる（アプリは前日のデータのまま）。GitHub から失敗の通知メールが届く

## ファイル

| 場所 | 中身 |
| --- | --- |
| `sheet.config.json` | 公開した管理表のURLと、タブの番号（gid） |
| `scripts/rules.mjs` | 点検の決まり（管理表のGASと同じ。片方を直したら、もう片方も直す） |
| `scripts/build.mjs` | CSVを読み、点検して、`dist/master.json` を作る |
| `scripts/csv.mjs` | CSVの読み取り |
| `app/` | アプリ本体（試作）。毎朝の反映で一緒に送る。検索エンジンには載せない設定（noindex） |
| `.github/workflows/daily.yml` | 毎朝5時に動かす設定と、エックスサーバーへ送る手順 |

## 手で動かす

- GitHub の「Actions」タブ →「毎朝の反映」→「Run workflow」
- 手元で試す：`node scripts/build.mjs`（公開CSVを読む）／`node scripts/build.mjs --from フォルダ`（手元のCSVを読む）

## エックスサーバーへ送るための設定

- 送り先（サーバー・サーバーID・フォルダ）は `.github/workflows/daily.yml` に書いてある。
  - 試しの置き場：http://xs943201.xsrv.jp/tsuzuki-manga/ （データは data/master.json。https はまだ使えない）
- 秘密鍵だけは、リポジトリの Settings → Secrets and variables → Actions に `XSERVER_SSH_KEY` として登録する。登録するまでは、送らずに終わる。

## 出典の表示

アプリでは、NDLサーチのAPIを使っていることを表示する（国立国会図書館サーチ APIの利用条件）。
