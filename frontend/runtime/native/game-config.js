'use strict';

const { fpFromInt } = require('./fixed-point');

function createAttack(definition) {
  return Object.freeze({
    kind: definition.kind,
    startupFrames: definition.startupFrames,
    activeFrames: definition.activeFrames,
    recoveryFrames: definition.recoveryFrames,
    damage: definition.damage,
    knockback: fpFromInt(definition.knockback || 5),
    hitbox: {
      offsetX: fpFromInt(definition.hitbox.offsetX),
      offsetY: fpFromInt(definition.hitbox.offsetY || 0),
      halfWidth: fpFromInt(definition.hitbox.halfWidth),
      halfHeight: fpFromInt(definition.hitbox.halfHeight),
    },
    attackType: definition.attackType || 'melee',
    effectType: definition.effectType || 'slash',
    animationPhases: Object.freeze({
      startup: Object.freeze((definition.animationPhases && definition.animationPhases.startup) || []),
      active: Object.freeze((definition.animationPhases && definition.animationPhases.active) || []),
      recovery: Object.freeze((definition.animationPhases && definition.animationPhases.recovery) || []),
    }),
  });
}

const ROLE_ROTATION = Object.freeze(['warrior', 'mage', 'archer']);

const ROLE_CONFIGS = Object.freeze({
  warrior: Object.freeze({
    key: 'warrior',
    label: '战士',
    shortLabel: '战',
    ranged: false,
    colors: Object.freeze({
      primary: '#ef4444',
      accent: '#f59e0b',
      impact: '#fb7185',
      aura: '#fca5a5',
      shield: '#fde68a',
    }),
    parryCounterDamage: 12,
    weaponAttack: createAttack({
      kind: 'weapon',
      startupFrames: 2,
      activeFrames: 2,
      recoveryFrames: 4,
      damage: 16,
      hitbox: { offsetX: 30, halfWidth: 20, halfHeight: 10 },
      attackType: 'melee',
      effectType: 'slash',
      animationPhases: {
        startup: ['weaponskill02_1', 'weaponskill02_123', 'skill_combo1'],
        active: ['weaponskill02_2', 'weaponskill02_123', 'skill_combo1'],
        recovery: ['weaponskill02_3', 'weaponskill02_123', 'skill_combo2', 'idle'],
      },
    }),
    skillAttack: createAttack({
      kind: 'skill',
      startupFrames: 3,
      activeFrames: 3,
      recoveryFrames: 5,
      damage: 26,
      hitbox: { offsetX: 38, halfWidth: 30, halfHeight: 18 },
      attackType: 'melee',
      effectType: 'shockwave',
      animationPhases: {
        startup: ['weaponskill02_123', 'skill_combo1'],
        active: ['weaponskill02_123', 'skill_combo2'],
        recovery: ['skill_combo2', 'idle'],
      },
    }),
  }),
  mage: Object.freeze({
    key: 'mage',
    label: '法师',
    shortLabel: '法',
    ranged: true,
    colors: Object.freeze({
      primary: '#60a5fa',
      accent: '#c084fc',
      impact: '#93c5fd',
      aura: '#ddd6fe',
      shield: '#bfdbfe',
    }),
    parryCounterDamage: 10,
    weaponAttack: createAttack({
      kind: 'weapon',
      startupFrames: 2,
      activeFrames: 2,
      recoveryFrames: 4,
      damage: 13,
      hitbox: { offsetX: 74, halfWidth: 20, halfHeight: 16 },
      attackType: 'ranged',
      effectType: 'bolt',
      animationPhases: {
        startup: ['weaponskill05_1', 'weaponskill05_123', 'skill1'],
        active: ['weaponskill05_2', 'weaponskill05_123', 'skill_combo1'],
        recovery: ['weaponskill05_3', 'weaponskill05_123', 'skill_combo2', 'idle'],
      },
    }),
    skillAttack: createAttack({
      kind: 'skill',
      startupFrames: 3,
      activeFrames: 3,
      recoveryFrames: 5,
      damage: 22,
      hitbox: { offsetX: 108, halfWidth: 30, halfHeight: 24 },
      attackType: 'ranged',
      effectType: 'nova',
      animationPhases: {
        startup: ['weaponskill05_123', 'skill_combo1'],
        active: ['weaponskill05_123', 'skill_combo2'],
        recovery: ['skill_combo2', 'idle'],
      },
    }),
  }),
  archer: Object.freeze({
    key: 'archer',
    label: '弓箭手',
    shortLabel: '弓',
    ranged: true,
    colors: Object.freeze({
      primary: '#22c55e',
      accent: '#facc15',
      impact: '#86efac',
      aura: '#bbf7d0',
      shield: '#dcfce7',
    }),
    parryCounterDamage: 10,
    weaponAttack: createAttack({
      kind: 'weapon',
      startupFrames: 2,
      activeFrames: 2,
      recoveryFrames: 4,
      damage: 14,
      hitbox: { offsetX: 90, halfWidth: 18, halfHeight: 14 },
      attackType: 'ranged',
      effectType: 'arrow',
      animationPhases: {
        startup: ['weaponskill07_1', 'weaponskill07_123', 'skill1'],
        active: ['weaponskill07_2', 'weaponskill07_123', 'skill_combo1'],
        recovery: ['weaponskill07_3', 'weaponskill07_123', 'skill_combo2', 'idle'],
      },
    }),
    skillAttack: createAttack({
      kind: 'skill',
      startupFrames: 3,
      activeFrames: 3,
      recoveryFrames: 5,
      damage: 21,
      hitbox: { offsetX: 122, halfWidth: 34, halfHeight: 18 },
      attackType: 'ranged',
      effectType: 'volley',
      animationPhases: {
        startup: ['weaponskill07_123', 'skill_combo1'],
        active: ['weaponskill07_123', 'skill_combo2'],
        recovery: ['skill_combo2', 'idle'],
      },
    }),
  }),
});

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
  WEAPON_SLASH: ROLE_CONFIGS.warrior.weaponAttack,
  ATTACK_SLASH: ROLE_CONFIGS.warrior.weaponAttack,
  ROLE_ROTATION,
  ROLE_CONFIGS,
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
