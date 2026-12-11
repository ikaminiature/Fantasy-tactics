# Fantasy Tactics

開発中のオリジナルファンタジー・ターン制戦略ゲーム。iPad横画面のWebブラウザを対象とします。

現在の実装は Ver.0.02（固定マップ・カメラ・ユニット配置・選択・状態表示）です。設計仕様は Ver.23.18 です。

## iPadでの確認

Ver.0.02 のマージと GitHub Pages のデプロイ完了後、iPad を横向きにして Safari で開きます。[Fantasy Tactics — GitHub Pages](https://ikaminiature.github.io/Fantasy-tactics/)

GitHub Pages の公開元は `Settings → Pages → Deploy from a branch → main / (root)` です。リポジトリ内の `index.html`、`src/`、`data/` を静的ファイルとして配信します。

1. 起動時に固定マップの四隅が見えることを確認します。空きマスをタップすると座標と仮地形名が表示されます。青・赤のユニットをタップすると枠で強調され、陣営・兵種・向き・HP・AP・疲労が左下に表示されます。ユニット上の矢印と HP バーでも向きと残り HP を確認できます。
2. 1本指と2本指でドラッグし、2本指でピンチします。選択したマスと固定パネルが維持されることを確認します。
3. ＋／−で整数倍率の段階を切り替え、全体表示でマップの四隅に戻れることを確認します。
4. URLの末尾に `?mode=test` を付けると、通常の配置とは別のテストモードが開きます。4 方向のユニットを選択し、HP の減少、AP 0 や 4.5、疲労 7.5 や最大値を表示できることを確認します。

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
