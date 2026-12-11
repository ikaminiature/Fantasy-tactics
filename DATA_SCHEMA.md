# データ構造 Ver.23.18
以下は実装用の提案スキーマであり、完成したJSON Schemaではない。型・ID参照・範囲を検証し、未確定値を暗黙に補わない。

## 分離と単位
ルールエンジン、状態、表示、データ定義、永続化、AIを分離。データはJSON、安定した文字列IDと独立バージョン。名称を参照キーにしない。標準データは読み取り専用、複製で編集。戦闘開始時に不変スナップショットを作成。AP・疲労は0.5、占領は0.25刻み。内部整数（例 AP×2、占領×4、休息端数×4）または正確な有理数を推奨。丸めはルール所定の段階のみ。座標原点左上、x右、y下、向きN/E/S/W（技術上の提案）。

|定義|主要フィールド（提案）|
|---|---|
|Dataset|id, name, version, schemaVersion, rules, units, skills, equipment, terrains, bases, techs, factions, aiProfiles, assets|
|Rules|apStep, captureStep, facingMultipliers, fatigueBands, rounding, turnCostAfterAttack, supplyThresholds, restRates, turnOrder, undoPolicy|
|UnitType|id, name, hpMax, apMax, apRecovery, attack, defense, normalSkillId, fatigueMax, fatigueRates, moveCosts, terrainOverrides, heightRules, turnCost, zocCost, transitCost, captureRate, cost, productionTurns, skillIds, techRequirements, ranks, promotionPaths, equipmentSlots, vision, supply, graphics, sounds|
|Skill|id, name, category, conditions, apCost, fatigueCost, targetFilter, range, facing, losRule, area, attackPower, effects, counterMode, resolutionMode, friendlyFire, internalTargetMode, stackGroupId|
|Effect|id, type, value, stat, duration, timing, stackMode, stackLimit, stackGroupId, directionRule, targetFilter|
|Terrain|id, movementCost, fatigueMultiplier, supplyCost, statModifiers, los, passability, graphicVariants, autotile|
|BaseType|id, income, tpIncome, slots, supplyRange, captureTarget, decay, firstCaptureTP, externalDefense, internalDefense, recovery, productionAllowed, researchSlots, tpPurchaseBonus|
|Tech|id, category, costTP, duration, prerequisites, effects, unlockIds|
|Equipment|id, slot, compatibility, prerequisites, cost, duration, effects|
|Faction|id, name, color, allowedUnits, techTree, startingResources, modifiers|
|Scenario|id, version, datasetId, map, factions, initialRoster, deployment, fog, victoryRules, events, undoPolicy, turnLimit|
|MapTile|x, y, terrainId, extraTerrainIds, elevation, baseInstanceId, graphicOverride|
|UnitInstance|id, typeId, factionId, name, position, facing, hp, ap, fatigue, xp, rank, equipment, statuses, actionFlags, chargeDistance, lastEndFacing, restRemainders, supplyState, outOfSupplyCount, stock, history, baseInstanceId|
|BaseInstance|id, typeId, ownerId, position, overrides, slots, defenseOrder, captureProgressByFaction, firstCaptureFlags, contributionRecords|
|Slot|kind (empty/garrison/production/promotion/upgrade), unitId, targetId, remainingTurns, progress|
|FactionState|id, money, tp, vp, unlockedTechs, researchJobs, purchaseCount, exploredTiles, knownEnemies|
|BattleState|id, activeFaction, turn, phase, units, bases, factions, eventState, logs, undoHistory, rngState, result|

条件は型付きAND/ORツリー、効果は登録済み命令の順序付き配列。任意JavaScript実行は禁止。未知の種類は検証エラーにする。行動コマンドは検証→純粋な状態遷移→結果イベント→表示、プレビューと実行で計算器を共有。派生値は必要に応じ再計算。敵非公開情報の表示は陣営ビューで制限。

## 保存・互換
手動・自動・履歴（各陣営ターン開始直近10件）、複数戦闘、ターン途中保存。行動・生産・研究・開始/終了・決着後自動保存。ブラウザ永続化（IndexedDB推奨）＋JSONインポート/エクスポート。ゲーム/スキーマ/ルール/データセット/シナリオ/AIのバージョンを独立記録。保存対象：全BattleState、ルール/データセット/シナリオのスナップショット、乱数、Undo、探索、回復端数、補給カウント、個体戦歴、イベント状態。形式マイグレーションとルール更新を区別。既存戦闘のルールは無断変更しない。最新ルール変換は任意、元データバックアップ、変換不可警告。旧エンジン挙動が必要なら対応バージョンを明示し、読込不能時に破壊しない。インポートは型・参照・範囲・重複ID検証、失敗時は既存状態維持。
