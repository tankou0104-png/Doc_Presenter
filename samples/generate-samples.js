const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const audienceHtml = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: "Hiragino Sans", -apple-system, sans-serif; color: #1e293b; line-height: 1.7; }
  .hero { background: linear-gradient(135deg, #1e3a8a, #3b82f6); color: #fff; padding: 36px; border-radius: 14px; margin-bottom: 24px; }
  .hero h1 { font-size: 28px; margin: 0 0 8px; }
  .hero p { margin: 0; opacity: 0.9; font-size: 14px; }
  h2 { color: #1e40af; border-bottom: 2px solid #bfdbfe; padding-bottom: 6px; margin-top: 28px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; margin: 16px 0; }
  .card { background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 10px; padding: 16px; }
  .card h3 { margin: 0 0 6px; color: #0f172a; font-size: 15px; }
  .metric { font-size: 30px; font-weight: 800; color: #2563eb; }
  .page-break { page-break-before: always; }
  table { width: 100%; border-collapse: collapse; margin: 16px 0; }
  th, td { border: 1px solid #cbd5e1; padding: 10px 12px; text-align: left; font-size: 13px; }
  th { background: #eff6ff; color: #1e3a8a; }
  .callout { background: #eff6ff; border-left: 4px solid #3b82f6; padding: 14px 18px; border-radius: 6px; margin: 18px 0; }
</style>
</head>
<body>
  <div class="hero">
    <h1>2026年度 プロダクト戦略ドキュメント</h1>
    <p>聴衆向けプレゼンテーション資料（サンプルPDF — DocPresenter）</p>
  </div>

  <h2>1. プロジェクト概要と背景</h2>
  <p>本ドキュメントは、縦長ドキュメント資料をそのままプレゼンテーションに活用するためのサンプル資料です。発表者画面でスクロールすると、聴衆側の画面も滑らかに同期されます。</p>
  <div class="grid">
    <div class="card">
      <h3>アクティブユーザー成長率</h3>
      <div class="metric">+142%</div>
      <p>前年比で大幅な伸長を達成</p>
    </div>
    <div class="card">
      <h3>顧客満足度スコア</h3>
      <div class="metric">4.8 / 5.0</div>
      <p>サポート対応とUX改善が寄与</p>
    </div>
  </div>
  <div class="callout">
    <strong>レーザーポインターを試してみよう：</strong> 発表者画面のツールバー（または <code>L</code> キー）でレーザーをONにし、この枠や上の数値を指してみてください。聴衆画面でもまったく同じ位置に光ります。
  </div>

  <div class="page-break"></div>
  <h2>2. 四半期ロードマップ比較</h2>
  <p>各四半期における主要マイルストーンと担当チームの計画は以下の通りです。</p>
  <table>
    <thead>
      <tr><th>時期</th><th>主要テーマ</th><th>ゴール指標</th><th>ステータス</th></tr>
    </thead>
    <tbody>
      <tr><td>Q1 (4-6月)</td><td>コア基盤刷新・高速化</td><td>応答速度 40%改善</td><td>完了</td></tr>
      <tr><td>Q2 (7-9月)</td><td>マルチメディア連携機能</td><td>動画・Web統合表示</td><td>進行中</td></tr>
      <tr><td>Q3 (10-12月)</td><td>チーム共有ワークスペース</td><td>導入企業 300社</td><td>計画済</td></tr>
      <tr><td>Q4 (1-3月)</td><td>グローバル展開</td><td>多言語対応 5言語</td><td>検討中</td></tr>
    </tbody>
  </table>

  <h2>3. デモセクション（動画・Web切替）</h2>
  <p>ここで下部の「表示切替キュー」から動画やWebサイトへ切り替えると、聴衆画面にシームレスに外部コンテンツを映し出すことができます。説明が終わったら「発表資料 (PDF)」をクリックしてここへ戻ります。</p>

  <div class="page-break"></div>
  <h2>4. まとめとネクストアクション</h2>
  <ul>
    <li>縦長の企画書・仕様書・レポートをスライドに作り直さず、そのまま美しく発表可能</li>
    <li>発表者だけが手元の台本PDFを見ながら進行できる安心感</li>
    <li>動画・Webサイト・レーザーポインター・画面暗転をワンクリックで統合操作</li>
  </ul>
  <div class="callout">
    ご清聴ありがとうございました。質疑応答に移ります。
  </div>
</body>
</html>`;

const presenterHtml = `<!DOCTYPE html>
<html lang="ja">
<head>
<meta charset="UTF-8">
<style>
  @page { size: A4; margin: 18mm; }
  body { font-family: "Hiragino Sans", -apple-system, sans-serif; color: #1f2937; line-height: 1.75; }
  .banner { background: #1e293b; color: #f8fafc; padding: 20px 24px; border-radius: 10px; margin-bottom: 20px; }
  .banner h1 { margin: 0 0 4px; font-size: 20px; }
  .banner p { margin: 0; font-size: 12px; color: #94a3b8; }
  h2 { color: #b45309; background: #fef3c7; padding: 6px 12px; border-radius: 6px; font-size: 15px; margin-top: 22px; }
  .cue { background: #ecfdf5; border-left: 4px solid #10b981; padding: 10px 14px; margin: 12px 0; font-size: 13px; }
  .warn { background: #fef2f2; border-left: 4px solid #ef4444; padding: 10px 14px; margin: 12px 0; font-size: 13px; }
  .page-break { page-break-before: always; }
</style>
</head>
<body>
  <div class="banner">
    <h1>【発表者専用台本・メモ】聴衆には非表示</h1>
    <p>目安時間：5分 ／ 進行チェックリスト付き（サンプルPDF）</p>
  </div>

  <h2>セクション1：冒頭あいさつ＆ハイライト（目安 1分30秒）</h2>
  <p>「本日はお集まりいただきありがとうございます。2026年度のプロダクト戦略について、ドキュメント資料に沿ってご説明します。」</p>
  <div class="cue">
    <strong>操作メモ：</strong> <code>L</code> キーでレーザーポインターをONにして、聴衆資料の「+142%」と「4.8 / 5.0」の数字を強調しながら話す。
  </div>
  <p>特にアクティブユーザーの成長率は前年比142%と好調で、これは昨年のオンボーディング改善が大きく貢献しています。</p>

  <div class="page-break"></div>
  <h2>セクション2：ロードマップとデモ切替（目安 2分30秒）</h2>
  <p>表の上から順に説明。Q1は予定通り完了済みであることを明確に伝える。</p>
  <div class="cue">
    <strong>操作メモ：</strong> Q2の説明に入ったら、下部ドックの「＋ Webを追加」または「＋ 動画を追加」で用意したデモ画面へ切り替える！
  </div>
  <div class="warn">
    <strong>注意：</strong> デモ終了後は、下部ドック左端の「発表資料 (PDF)」をクリックして資料画面へ戻すのを忘れないこと。
  </div>

  <div class="page-break"></div>
  <h2>セクション3：クロージング＆質疑応答（目安 1分）</h2>
  <p>最後に3つのポイントを簡潔に振り返る。質疑応答で画面を一度落ち着かせたい場合は <code>B</code> キーで画面暗転（ブラックアウト）を活用する。</p>
  <ul>
    <li>想定質問1：外部モニター接続方法は？ → 上部ドロップダウンから外部ディスプレイを選んで「全画面で出力」。</li>
    <li>想定質問2：Webサイトもスクロール同期できる？ → はい、発表者画面のWebプレビューをスクロールすると聴衆側も追従します。</li>
  </ul>
</body>
</html>`;

async function generatePdf(html, outPath) {
  const win = new BrowserWindow({
    show: false,
    width: 800,
    height: 1120,
    webPreferences: { offscreen: true }
  });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
  const data = await win.webContents.printToPDF({
    printBackground: true,
    pageSize: 'A4'
  });
  fs.writeFileSync(outPath, data);
  win.close();
}

app.whenReady().then(async () => {
  const dir = __dirname;
  await generatePdf(audienceHtml, path.join(dir, 'audience-doc.pdf'));
  await generatePdf(presenterHtml, path.join(dir, 'presenter-notes.pdf'));
  console.log('Generated sample PDFs successfully.');
  app.quit();
});
