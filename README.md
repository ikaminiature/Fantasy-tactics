# Fantasy Tactics

開発中のオリジナルファンタジー・ターン制戦略ゲーム。iPad横画面のWebブラウザを対象とします。

現在の実装は Ver.0.03.1（固定マップ・カメラ・ユニット配置・選択・ターン・移動）です。設計仕様は Ver.23.18 です。

## iPadでの確認

Ver.0.03.1 のマージと GitHub Pages のデプロイ完了後、iPad を横向きにして Safari で開きます。[Fantasy Tactics — GitHub Pages](https://ikaminiature.github.io/Fantasy-tactics/)

GitHub Pages の公開元は `Settings → Pages → Deploy from a branch → main / (root)` です。リポジトリ内の `index.html`、`src/`、`data/` を静的ファイルとして配信します。

1. 起動時に固定マップの四隅が見えることを確認します。空きマスをタップすると座標と仮地形名が表示されます。青・赤のユニットをタップすると枠で強調され、陣営・兵種・向き・HP・AP・疲労が左下に表示されます。ユニット上の矢印と HP バーでも向きと残り HP を確認できます。
2. 1本指と2本指でドラッグし、2本指でピンチします。選択したマスと固定パネルが維持されることを確認します。
3. ＋／−で整数倍率の段階を切り替え、全体表示でマップの四隅に戻れることを確認します。
4. URLの末尾に `?mode=test` を付けると、通常の配置とは別のテストモードが開きます。4 方向のユニットを選択し、HP の減少、AP 0 や 4.5、疲労 7.5 や最大値を表示できることを確認します。
5. 操作中の陣営のユニットを選び、「前進」または「移動範囲」で行き先を選びます。経路、消費 AP、移動後の向きを確認して「移動確定」を押します。「移動範囲」では最終向きも指定できます。回頭ボタンは表示された AP でその場で回頭します。
6. 別の味方に切り替えて操作し、「Undo」で陣営内の移動・回頭が新しい順に戻り、取り消したユニットの行動完了マークが解除されることを確認します。復元後の AP が 0 の場合は自動完了が続きます。「行動完了」は目印です。「ターン終了」を押すと相手陣営に切り替わります。未完了の味方が残っている場合は確認が表示されます。

## ホーム画面からの更新

起動時と画面復帰時に最新版を確認します。「更新」を押すと、現在の対局を初期状態から開き直す確認が出ます。更新は新しい URL を使って HTML を取得し、JavaScript、CSS、配置 JSON は版付き URL で取得します。ブラウザの保存領域は更新時も保持します。Ver.0.02 以前のキャッシュ済み画面には更新ボタンがないため、初回は Safari で [新しい URL](https://ikaminiature.github.io/Fantasy-tactics/?_refresh=0.03.1) を開きます。

リリース時は `version.json`、`src/version.js`、HTML の表記とアセット参照、JavaScript のモジュール参照を同じ版に更新します。`node --test` の版整合テストで確認できます。

## ローカルでの確認

リポジトリ直下で `python3 -m http.server 3000` を実行し、ブラウザで `http://localhost:3000/` を開きます。自動テストはリポジトリ直下で `node --test` を実行します。

## 開発資料

- [開発指示](AGENTS.md)
- [ゲーム設計](GAME_DESIGN.md)
- [詳細ルール](GAME_RULES.md)
- [兵種データ](UNIT_DATA.md)
- [地形・拠点等](WORLD_DATA.md)
- [データ構造](DATA_SCHEMA.md)
- [UI設計](UI_DESIGN.md)
- [AI設計](AI_DESIGN.md)
- [エディター設計](EDITOR_DESIGN.md)
- [開発工程](DEVELOPMENT_PLAN.md)
- [テスト仕様](TEST_SPEC.md)
GitHub Pages deployment enabled.
