# 鏡餅タワー

スマートフォンの縦画面で遊ぶ、30秒のシングルプレイゲームです。

[GitHub Pagesで遊ぶ](https://sometimes305.github.io/kagami-mochi-tower/)

画面をタップすると、左右に動く餅が落ちます。端に乗った餅は傾いたり滑ったりし、下の餅が台に残っていればそこから積み続けられます。30秒の終了時点で台に支えられている餅は1段につき1,000点です。終了の笛が鳴ったあとにミカンが落ち、着地して少ししてから記録を表示します。自己ベストと効果音の設定はブラウザーに保存します。キーボードではスペースキーでも操作できます。

## 起動

`index.html` をブラウザーで開くか、このフォルダーを静的サイトとして配信します。

```powershell
python -m http.server 8000 --bind 127.0.0.1
```

この場合は [ローカルのゲーム画面](http://127.0.0.1:8000/) を開きます。

## GRAVITYで使う場合

`index.html`、CSS、JavaScript、`assets` と `vendor` フォルダーを同じ構成で配信します。`GRAVITY_GAME_BASE.md` の安全領域の仕様と、`gravity-game-foundation/gravity-platform.js` のプロフィール取得とアバター表示の処理を使用しています。

GRAVITY内では `AgentSDK.user.getMyUserInfo()` からプレイヤーを取得します。旧ローダーではプロフィール取得用の `postMessage` を使います。上端の除外量はGRAVITY内で既定74px、通常のブラウザー内では0pxです。ローダーから変更する場合は起動前に `window.KAGAMI_LAYOUT_CONFIG.hostTopInsetPx` を指定するか、ルート要素に CSS の `--host-top-inset` を指定します。端末の上端の安全領域とは大きい方を使用します。

GRAVITYのゲームフレームでは、リザルトを表示したときに、残り時間が0秒の時点で確定した段数を得点に換算し、`{ type: "gameOver", score }` としてローダーに1回送ります。ローダーは同じ形式で親フレームへ中継します。

イラストは本作向けにImageGenで制作しました。同梱の題字フォント Yuji Boku は SIL Open Font License です。[ライセンス](assets/title-OFL.txt)

餅とミカンの着地には同じ音を使っています。EZduzziteh の CC0 素材を切り出し、立ち上がりと響きを調整しました。[着地の音素材](https://opengameart.org/content/squish-sounds-effects)

終了の笛は SpliceSound が体育館で録音した CC0 素材です。短い音と少し長い音に編集し、音量を調整しました。[笛の元音源](https://commons.wikimedia.org/wiki/File:218318_splicesound_referee-whistle-blow-gymnasium.wav)

餅の物理演算には Matter.js 0.20.0 を使用しています。[ライセンス](vendor/matter-LICENSE.txt)
