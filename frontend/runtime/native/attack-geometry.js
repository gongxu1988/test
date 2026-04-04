'use strict';

const { FP_SCALE, fpToFloat } = require('./fixed-point');

function resolveAttackAimDirection(entity) {
  if (!entity) {
    return { x: 1, y: 0 };
  }
  let aimX = Number(entity.attackAimX || 0);
  let aimY = Number(entity.attackAimY || 0);
  if (!aimX && !aimY) {
    aimX = Number(entity.lastInputAimX || 0);
    aimY = Number(entity.lastInputAimY || 0);
  }
  if (!aimX && !aimY) {
    aimX = entity.facingRight ? FP_SCALE : -FP_SCALE;
    aimY = 0;
  }
  const length = Math.hypot(aimX, aimY) || 1;
  return {
    x: aimX / length,
    y: aimY / length,
  };
}

function getAttackRangeExtents(attack) {
  if (!attack || !attack.hitbox) {
    return { rangeX: 0, rangeY: 0 };
  }
  const rangeX = attack.rangeX
    ? fpToFloat(attack.rangeX)
    : fpToFloat(attack.hitbox.offsetX + attack.hitbox.halfWidth);
  const rangeY = attack.rangeY
    ? fpToFloat(attack.rangeY)
    : attack.attackType === 'ranged'
      ? fpToFloat(Math.max(attack.hitbox.halfHeight * 6, Math.floor(attack.hitbox.offsetX / 2)))
      : fpToFloat(attack.hitbox.halfHeight * 3);
  return { rangeX, rangeY };
}

function getAttackSectorProfile(attack) {
  if (!attack || !attack.hitbox) {
    return {
      outerDistance: 0,
      nearHalfAngle: 0,
      farHalfAngle: 0,
    };
  }
  const range = getAttackRangeExtents(attack);
  const outerDistance = Math.max(0, Math.round(range.rangeX * FP_SCALE));
  const lateralDistance = Math.max(
    Math.round(range.rangeY * FP_SCALE * (attack.attackType === 'ranged' ? 0.72 : 0.42)),
    Math.round((attack.hitbox.halfWidth || 0) * (attack.attackType === 'ranged' ? 3.2 : 2.4))
  );
  const baseFarHalfAngle = Math.min(
    attack.attackType === 'ranged' ? 0.82 : 0.72,
    Math.max(
      attack.attackType === 'ranged' ? 0.28 : 0.3,
      Math.atan2(Math.max(12, lateralDistance), Math.max(24, outerDistance))
    )
  );
  let nearHalfAngle = baseFarHalfAngle;
  let farHalfAngle = baseFarHalfAngle;

  switch (attack.weaponKey) {
    case 'sword':
      nearHalfAngle = Math.min(1.02, baseFarHalfAngle + 0.24);
      farHalfAngle = Math.max(0.4, baseFarHalfAngle - 0.04);
      break;
    case 'fist':
      nearHalfAngle = Math.min(0.96, baseFarHalfAngle + 0.18);
      farHalfAngle = Math.max(0.38, baseFarHalfAngle - 0.02);
      break;
    case 'bow':
      nearHalfAngle = Math.max(0.24, baseFarHalfAngle - 0.04);
      farHalfAngle = Math.max(0.18, baseFarHalfAngle - 0.12);
      break;
    case 'wand':
      nearHalfAngle = Math.max(0.28, baseFarHalfAngle - 0.02);
      farHalfAngle = Math.max(0.2, baseFarHalfAngle - 0.08);
      break;
    default:
      if (attack.attackType === 'ranged') {
        nearHalfAngle = Math.max(0.26, baseFarHalfAngle - 0.02);
        farHalfAngle = Math.max(0.2, baseFarHalfAngle - 0.08);
      } else {
        nearHalfAngle = Math.min(0.88, baseFarHalfAngle + 0.12);
        farHalfAngle = Math.max(0.34, baseFarHalfAngle - 0.02);
      }
      break;
  }

  return { outerDistance, nearHalfAngle, farHalfAngle };
}

function getAttackHalfAngle(profile, distanceRatio) {
  if (!profile) {
    return 0;
  }
  const t = Math.max(0, Math.min(1, distanceRatio));
  const near = Number(profile.nearHalfAngle || 0);
  const far = Number(profile.farHalfAngle || 0);
  return near + (far - near) * t;
}

function isPointInsideAttackSector(entity, targetX, targetY, attack) {
  const profile = getAttackSectorProfile(attack);
  if (!profile.outerDistance) {
    return false;
  }
  const aim = resolveAttackAimDirection(entity);
  const dx = Number(targetX - entity.posX);
  const dy = Number(targetY - entity.posY);
  const radial = Math.hypot(dx, dy);
  if (radial <= 0 || radial > profile.outerDistance) {
    return false;
  }
  const forward = (dx * aim.x) + (dy * aim.y);
  if (forward <= 0) {
    return false;
  }
  const lateral = Math.abs((dx * aim.y) - (dy * aim.x));
  const halfAngle = getAttackHalfAngle(profile, forward / profile.outerDistance);
  return Math.atan2(lateral, forward) <= halfAngle;
}

module.exports = {
  resolveAttackAimDirection,
  getAttackRangeExtents,
  getAttackSectorProfile,
  getAttackHalfAngle,
  isPointInsideAttackSector,
};
