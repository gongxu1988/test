'use strict';

const { GameConfig } = require('./game-config');
const { fpMul } = require('./fixed-point');

class CollisionSystem {
  static overlap(a, b) {
    return Math.abs(a.x - b.x) < a.hw + b.hw && Math.abs(a.y - b.y) < a.hh + b.hh;
  }

  static getHurtbox(entity) {
    return {
      x: entity.posX,
      y: entity.posY,
      hw: GameConfig.PLAYER_HURTBOX.halfWidth,
      hh: GameConfig.PLAYER_HURTBOX.halfHeight,
    };
  }

  static getHitbox(entity, attackData) {
    const aimX = Number(entity.attackAimX || 0);
    const aimY = Number(entity.attackAimY || 0);
    const hasAim = aimX !== 0 || aimY !== 0;
    const offsetX = hasAim
      ? fpMul(attackData.hitbox.offsetX, aimX)
      : attackData.hitbox.offsetX * (entity.facingRight ? 1 : -1);
    const offsetY = hasAim
      ? fpMul(attackData.hitbox.offsetX, aimY)
      : 0;
    return {
      x: entity.posX + offsetX,
      y: entity.posY + offsetY + attackData.hitbox.offsetY,
      hw: attackData.hitbox.halfWidth,
      hh: attackData.hitbox.halfHeight,
    };
  }
}

module.exports = {
  CollisionSystem,
};
