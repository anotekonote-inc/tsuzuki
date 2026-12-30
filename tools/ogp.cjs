// 共有画像（URLを貼ったときに出る絵、1200×630）を書き出す。
// 使い方：node tools/ogp.cjs 出力ファイル.png　（書体 Zen Maru Gothic をパソコンに入れておく。ロゴと印は app/index.html から取る）
const fs=require('fs'),path=require('path');const {chromium}=require('playwright');
const html=fs.readFileSync(path.join(__dirname,'../app/index.html'),'utf8');
const LP=html.match(/splash-logo"[^>]*>(.*?)<\/svg>/s)[1], MP=html.match(/splash-mark"[^>]*>(.*?)<\/svg>/s)[1];
const logo=(h,c='#000')=>`<svg height="${h}" width="${h*189.12/60.25}" viewBox="0 0 189.12 60.25" fill="${c}" style="display:block">${LP}</svg>`;
const mark=(s,c='#000',n='#009968')=>`<svg width="${s}" height="${s}" viewBox="0 0 64 64" style="color:${c};display:block"><style>.motif-next{fill:${n}}</style>${MP}</svg>`;
const brand=(h,c,n)=>`<div style="display:flex;align-items:center;gap:${h*.22}px">${logo(h,c)}${mark(h*.92,c,n)}</div>`;
const css=`*{box-sizing:border-box;margin:0}body{width:1200px;height:630px;overflow:hidden;position:relative;font-family:'Zen Maru Gothic';color:#000;letter-spacing:.04em;background:#fff}
.a{position:absolute}.h{font-weight:700;line-height:1.3;font-size:66px}.s{font-size:29px;line-height:1.6}.b{font-weight:700}`;
// B 漫画のコマ
const B=`<div class="a" style="inset:0;background:#009968"></div><svg class="a" width="1200" height="630">
<polygon points="48,48 742,48 690,352 48,352" fill="#fff"/><polygon points="766,48 1152,48 1152,352 714,352" fill="#CCFFCC"/>
<polygon points="48,376 560,376 522,582 48,582" fill="#EEE9D2"/><polygon points="584,376 1152,376 1152,582 546,582" fill="none" stroke="#fff" stroke-width="6" stroke-dasharray="16 14" stroke-linejoin="round"/>
<g transform="translate(812 92)"><rect x="0" y="26" width="44" height="190" rx="3" fill="#009968"/><rect x="50" y="56" width="36" height="160" rx="3" fill="#fff"/><rect x="92" y="10" width="52" height="206" rx="3" fill="#065192"/><rect x="150" y="40" width="40" height="176" rx="3" fill="#FFDF00"/><rect x="196" y="20" width="48" height="196" rx="3" fill="#EA5415"/><path d="M106-10h24v66l-12-12-12 12z" fill="#fff" stroke="#000" stroke-width="4" stroke-linejoin="round"/><rect x="-14" y="216" width="272" height="6"/></g></svg>
<div class="a h" style="left:88px;top:108px;font-size:68px">つづきは、<br>どこからだっけ？</div>
<div class="a s" style="left:88px;top:420px;font-size:33px">漫画をどこまで読んだか、<br>記録しておけるアプリ</div>
<div class="a" style="left:640px;top:432px">${brand(94,'#fff','#CCFFCC')}</div>`;
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:630}});
await p.setContent(`<meta charset=utf-8><style>${css}</style>${B}`);await p.evaluate(()=>document.fonts.ready);
await p.screenshot({path:process.argv[2]||'ogp.png'});await b.close()})();
