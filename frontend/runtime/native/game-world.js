'use strict';

const { PlayerEntity } = require('./player-entity');
const { CombatSystem } = require('./combat-system');
const { GameConfig } = require('./game-config');
const { DeterministicRNG } = require('./deterministic-rng');

class GameWorld {
  constructor() {
    this._entities = new Map();
    this._rng = new DeterministicRNG(0);
    this._logicFrame = 0;
    this._localPlayerId = 0;
    this._events = [];
    this._isGameOver = false;
    this._gameOverReason = '';
  }

  init(startData, localPlayerId) {
    this._rng = new DeterministicRNG(startData.seed);
    this._localPlayerId = localPlayerId;
    this._logicFrame = 0;
    this._isGameOver = false;
    this._gameOverReason = '';
    this._entities.clear();
    this._events = [];

    (startData.players || []).forEach((player, index) => {
      const roleKey = player.role_key || GameConfig.ROLE_ROTATION[index % GameConfig.ROLE_ROTATION.length];
      const weaponKey = player.weapon_key || this._resolveWeaponForRole(roleKey);
      const entity = new PlayerEntity(player.id, player.spawn_x, player.spawn_y, GameConfig.PLAYER_HP, roleKey, weaponKey);
      this._entities.set(player.id, entity);
    });
  }

  _resolveWeaponForRole(roleKey) {
    switch (roleKey) {
      case 'mage':
        return 'wand';
      case 'archer':
        return 'bow';
      default:
        return 'sword';
    }
  }

  get logicFrame() {
    return this._logicFrame;
  }

  get isGameOver() {
    return this._isGameOver;
  }

  get localPlayer() {
    return this._entities.get(this._localPlayerId);
  }

  getEntity(playerId) {
    return this._entities.get(playerId);
  }

  getAllEntities() {
    return Array.from(this._entities.values());
  }

  consumeEvents() {
    const events = this._events.slice();
    this._events = [];
    return events;
  }

  tick(frameData) {
    if (this._isGameOver) {
      return;
    }

    (frameData.inputs || []).forEach((input) => {
      const entity = this._entities.get(input.player_id);
      if (!entity || !entity.isAlive) {
        return;
      }
      if (entity.state === 'blocking' && !(input.actions || []).includes('block')) {
        entity.stopBlocking();
      }
      entity.applyInput(input, this._logicFrame);
    });

    (frameData.inputs || []).forEach((input) => {
      const entity = this._entities.get(input.player_id);
      if (entity && entity.isAlive) {
        entity.updateMovement(input);
      }
    });

    const aliveEntities = this.getAllEntities().filter((entity) => entity.isAlive);
    aliveEntities.forEach((entity) => {
      if (typeof entity.refreshTargeting === 'function') {
        entity.refreshTargeting(aliveEntities);
      }
    });

    this._entities.forEach((entity) => {
      if (entity.isAlive) {
        entity.updateState();
      }
    });

    const deaths = new Set();
    CombatSystem.resolveAttacks(aliveEntities, this._logicFrame).forEach((hit) => {
      this._events.push({ type: hit.parried ? 'parry' : 'hit', data: hit });
      const target = this._entities.get(hit.targetId);
      if (target && !target.isAlive && !deaths.has(hit.targetId)) {
        deaths.add(hit.targetId);
        this._events.push({
          type: 'death',
          data: { deadId: hit.targetId, killerId: hit.attackerId, frame: this._logicFrame },
        });
      }
      if (hit.counterTargetId) {
        const counterTarget = this._entities.get(hit.counterTargetId);
        if (counterTarget && !counterTarget.isAlive && !deaths.has(hit.counterTargetId)) {
          deaths.add(hit.counterTargetId);
          this._events.push({
            type: 'death',
            data: { deadId: hit.counterTargetId, killerId: hit.defenderId, frame: this._logicFrame },
          });
        }
      }
    });

    const aliveCount = this.getAllEntities().filter((entity) => entity.isAlive).length;
    if (aliveCount <= 1) {
      this._isGameOver = true;
      this._gameOverReason = 'last_survivor';
      this._events.push({ type: 'game_over', data: { reason: 'last_survivor' } });
    } else if (this._logicFrame >= GameConfig.MAX_FRAMES - 1) {
      this._isGameOver = true;
      this._gameOverReason = 'timeout';
      this._events.push({ type: 'game_over', data: { reason: 'timeout' } });
    }

    this._logicFrame += 1;
  }

  getResults() {
    const entities = this.getAllEntities();
    entities.sort((a, b) => {
      if (a.isAlive && !b.isAlive) {
        return -1;
      }
      if (!a.isAlive && b.isAlive) {
        return 1;
      }
      if (a.isAlive && b.isAlive) {
        return b.hp - a.hp;
      }
      return b.deathFrame - a.deathFrame;
    });

    const players = entities.map((entity, index) => ({
      player_id: entity.playerId,
      role_key: entity.roleKey,
      role_label: entity.displayRole,
      weapon_key: entity.weaponKey,
      weapon_label: entity.displayWeapon,
      rank: index + 1,
      damage_dealt: entity.damageDealt,
      damage_taken: entity.damageTaken,
      survival_time: entity.isAlive ? this._logicFrame : entity.deathFrame,
      kills: entity.kills,
    }));

    const alive = entities.filter((entity) => entity.isAlive);
    let winnerId = null;
    if (alive.length === 1) {
      winnerId = alive[0].playerId;
    } else if (alive.length > 1) {
      const maxHp = Math.max.apply(
        null,
        alive.map((entity) => entity.hp)
      );
      const leaders = alive.filter((entity) => entity.hp === maxHp);
      winnerId = leaders.length === 1 ? leaders[0].playerId : null;
    }

    return {
      winner_id: winnerId,
      players,
    };
  }
}

module.exports = {
  GameWorld,
};
