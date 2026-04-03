import { CollisionSystem, AABB } from './CollisionSystem';
import { PlayerEntity, PlayerState } from './PlayerEntity';
import { GameConfig } from './GameConfig';

export interface HitResult {
    attackerId: number;
    targetId: number;
    damage: number;
    parried: boolean;
    blocked: boolean;
}

export class CombatSystem {
    static resolveAttacks(entities: PlayerEntity[], currentFrame: number): HitResult[] {
        const results: HitResult[] = [];
        const alreadyHit = new Set<string>();

        for (const attacker of entities) {
            if (attacker.state !== PlayerState.AttackActive) continue;
            if (!attacker.currentAttack) continue;

            const hitbox: AABB = CollisionSystem.getHitbox(attacker, attacker.currentAttack);

            for (const target of entities) {
                if (target.playerId === attacker.playerId) continue;
                if (!target.isAlive) continue;

                const hitKey = `${attacker.playerId}-${target.playerId}`;
                if (alreadyHit.has(hitKey)) continue;

                const hurtbox: AABB = CollisionSystem.getHurtbox(target);

                if (CollisionSystem.overlap(hitbox, hurtbox)) {
                    const rawDamage = attacker.currentAttack.damage;
                    const actualDamage = target.takeDamage(rawDamage, currentFrame);

                    if (actualDamage === -1) {
                        attacker.state = PlayerState.Stunned;
                        attacker.stateFrames = 0;
                        attacker.currentAttack = null;
                        results.push({
                            attackerId: attacker.playerId,
                            targetId: target.playerId,
                            damage: 0,
                            parried: true,
                            blocked: false,
                        });
                    } else {
                        attacker.damageDealt += actualDamage;
                        const blocked = target.state === PlayerState.Blocking;
                        results.push({
                            attackerId: attacker.playerId,
                            targetId: target.playerId,
                            damage: actualDamage,
                            parried: false,
                            blocked,
                        });

                        if (target.hp <= 0) {
                            attacker.kills++;
                        }
                    }
                    alreadyHit.add(hitKey);
                }
            }
        }
        return results;
    }
}
