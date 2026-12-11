const directions = { front: '正面', side: '側面', rear: '背面' };

export function combatMessage(result, preview) {
  const { attacker, defender, attack, counter, apAfter } = result;
  const inflicted = `${defender.type.name}（${directions[attack.direction]}）に ${attack.damage} ダメージ、HP ${defender.hp} → ${attack.hpAfter}`;
  const received = counter
    ? `反撃 ${counter.damage} ダメージ、HP ${attacker.hp} → ${counter.hpAfter}`
    : '反撃なし';
  return `${inflicted} · ${received}` +
    (preview ? ` · 消費 ${attacker.type.weapon.attackAp} AP、残り ${apAfter} AP` : '');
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
  const hits = [[result.defender, result.attack.damage]];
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
