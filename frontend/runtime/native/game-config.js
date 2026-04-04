'use strict';

const { fpFromInt } = require('./fixed-point');

const WEAPON_SLASH = {
  startupFrames: 2,
  activeFrames: 3,
  recoveryFrames: 4,
  damage: 15,
  knockback: fpFromInt(5),
  hitbox: { offsetX: fpFromInt(30), offsetY: 0, halfWidth: fpFromInt(20), halfHeight: fpFromInt(10) },
};

const GameConfig = {
  LOGIC_FPS: 15,
  FRAME_INTERVAL_MS: 66,
  MAX_FRAMES: 2700,
  MAX_TIME_SECONDS: 180,
  PLAYER_HP: 100,
  MOVE_SPEED: fpFromInt(5),
  DODGE_SPEED: fpFromInt(8),
  JUMP_SPEED: fpFromInt(8),
  DODGE_DURATION: 4,
  JUMP_DURATION: 4,
  IFRAME_DURATION: 3,
  JUMP_HEIGHT_PX: 18,
  WEAPON_SLASH,
  ATTACK_SLASH: WEAPON_SLASH,
  BLOCK_DAMAGE_REDUCTION: 0.7,
  PARRY_WINDOW_FRAMES: 2,
  PARRY_STUN_FRAMES: 8,
  MAP_WIDTH: fpFromInt(800),
  MAP_HEIGHT: fpFromInt(600),
  PLAYER_HURTBOX: { halfWidth: fpFromInt(12), halfHeight: fpFromInt(16) },
};

module.exports = {
  GameConfig,
};
