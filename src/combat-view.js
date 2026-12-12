import { STATUS_LABELS } from './status.js?v=0.07';
const directions = { front: '正面', side: '側面', rear: '背面' };

function unitLabel(unit) {
  const { x, y } = unit.position;
  return `${unit.type.name} (${x}, ${y})`;
}

export function combatLogLines(result, activeFactionId, preview) {
  const { attacker, defender, attack, counter, apAfter, attackerFatigueAfter, defenderFatigueAfter } = result;
  const line = (kind, from, to, hit, fatigueAfter) => {
    const friendly = from.factionId === activeFactionId;
    const relation = friendly ? '自軍 → 敵軍' : '敵軍 → 自軍';
    return {
      tone: friendly ? 'friendly' : 'enemy',
      text: `${kind}［${relation}］ ${unitLabel(from)} → ${unitLabel(to)}（${directions[hit.direction]}） · ${hit.damage} ダメージ · HP ${to.hp} → ${hit.hpAfter}` +
        (preview ? ` · 発動側 疲労 ${from.fatigue} → ${fatigueAfter}（ATK補正 ${hit.fatigueAttack}）` : ''),
    };
  };

  const lines = [line('攻撃', attacker, defender, attack, attackerFatigueAfter)];
  if (counter) lines.push(line('反撃', defender, attacker, counter, defenderFatigueAfter));
  else lines.push({ tone: 'neutral', text: '反撃なし' });
  if (preview) {
    lines.push({ tone: 'neutral', text: `予測 · 消費 ${result.apCost} AP、残り ${apAfter} AP` });
  }
  return lines;
}

export function renderCombatLog(output, lines) {
  output.replaceChildren(...lines.map(({ tone, text }) => {
    const row = output.ownerDocument.createElement('span');
    row.className = `combat-line combat-line--${tone}`;
    row.textContent = text;
    return row;
  }));
}

export function createDamageNotice(output, { setTimer = setTimeout, clearTimer = clearTimeout } = {}) {
  let timer;

  function dismiss() {
    clearTimer(timer);
    timer = undefined;
    output.hidden = true;
    delete output.dataset.fading;
    output.replaceChildren();
  }

  return {
    dismiss,
    show(lines) {
      dismiss();
      renderCombatLog(output, lines);
      output.hidden = false;
      timer = setTimer(() => {
        output.dataset.fading = '';
        timer = setTimer(dismiss, 250);
      }, 3000);
    },
  };
}

export function drawAttackRange(context, range, target, size) {
  context.fillStyle = '#bd86ed8a';
  for (const { x, y } of range) {
    context.fillRect(x * size + 2, y * size + 2, size - 4, size - 4);
  }
  if (target) {
    context.strokeStyle = '#efc2ff';
    context.lineWidth = 2;
    context.strokeRect(target.x * size + 1, target.y * size + 1, size - 2, size - 2);
  }
}

export function drawCombatEffect(context, result, camera, size) {
  const hits = result.hits ?? [[result.defender, result.attack.damage]];
  if (result.counter) hits.push([result.attacker, result.counter.damage]);

  context.save();
  context.font = 'bold 17px sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'bottom';
  for (const [unit, damage] of hits) {
    const x = camera.x + (unit.position.x + 0.5) * size * camera.scale;
    const y = camera.y + unit.position.y * size * camera.scale;
    const radius = size * camera.scale * 0.32;
    context.fillStyle = '#fff2ba9c';
    context.fillRect(x - radius, y + radius / 2, radius * 2, radius * 2);
    const label = damage === 0 ? '0' : `−${damage}`;
    context.lineWidth = 4;
    context.strokeStyle = '#182220';
    context.strokeText(label, x, y + 1);
    context.fillStyle = '#fff2ba';
    context.fillText(label, x, y + 1);
  }
  context.restore();
}

function effectDetails(effect) {
  const details = {
    guard: `正面 DEF +${effect.value}`,
    brace: `正面から受けた攻撃への反撃 ATK +${effect.value}`,
    bind: `1歩の移動 AP +${effect.value}`,
    weaken: `基本 DEF −${effect.value}`,
  };
  return `${STATUS_LABELS[effect.id]}（${details[effect.id]}）`;
}

export function drawAbilityArea(context, tiles, tileSize) {
  context.strokeStyle = '#ffbd65';
  context.lineWidth = 2;
  for (const { x, y } of tiles) {
    context.strokeRect(x * tileSize + 3, y * tileSize + 3, tileSize - 6, tileSize - 6);
  }
}

export function abilityLines(plan, factionId, preview = true) {
  const neutral = text => ({ tone: 'neutral', text });
  const { ability, unit, changes } = plan;
  if (plan.combat) return [neutral(ability.name), ...combatLogLines(plan.combat, factionId, preview)];
  const lines = [neutral(`${ability.name} · ${ability.ap} AP · 疲労 ${unit.fatigue} → ${plan.fatigueAfter}`)];
  if (plan.choices && !plan.effectId) lines.push(neutral('解除する悪性状態を選択'));
  if (ability.kind === 'area' && changes.some(entry => entry.unit.factionId === factionId)) {
    lines.push({ tone: 'enemy', text: '誤射警告 · 味方または術者が範囲内です' });
  }
  for (const { unit: target, patch, hit } of changes) {
    if (hit) {
      const self = target.id === unit.id;
      const friendly = target.factionId === factionId;
      const relation = self ? '自傷' : friendly ? '味方への誤射' : '敵軍';
      lines.push({ tone: friendly ? 'enemy' : 'friendly',
        text: `${relation} · ${unitLabel(target)} · ${hit.damage} ダメージ · HP ${target.hp} → ${hit.hpAfter}` });
    } else if (patch.statuses) {
      lines.push(neutral(`${unitLabel(target)} · ${ability.effect ? effectDetails(ability.effect) : `${STATUS_LABELS[plan.effectId]}を解除`}`));
    } else if (patch.hp !== undefined) {
      lines.push(neutral(`${unitLabel(target)} · HP ${target.hp} → ${patch.hp}`));
    } else {
      lines.push(neutral(`${unitLabel(target)} · 疲労 ${target.fatigue} → ${patch.fatigue}`));
    }
  }
  return lines;
}
