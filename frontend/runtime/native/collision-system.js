'use strict';

const { GameConfig } = require('./game-config');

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
    const dir = entity.facingRight ? 1 : -1;
    return {
      x: entity.posX + attackData.hitbox.offsetX * dir,
      y: entity.posY + attackData.hitbox.offsetY,
      hw: attackData.hitbox.halfWidth,
      hh: attackData.hitbox.halfHeight,
    };
  }
}

module.exports = {
  CollisionSystem,
};
