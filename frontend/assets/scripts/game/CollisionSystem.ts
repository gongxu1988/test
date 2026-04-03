import { GameConfig } from './GameConfig';

export interface AABB {
    x: number;
    y: number;
    hw: number;
    hh: number;
}

export class CollisionSystem {
    static overlap(a: AABB, b: AABB): boolean {
        return Math.abs(a.x - b.x) < (a.hw + b.hw)
            && Math.abs(a.y - b.y) < (a.hh + b.hh);
    }

    static getHurtbox(entity: { posX: number; posY: number }): AABB {
        return {
            x: entity.posX,
            y: entity.posY,
            hw: GameConfig.PLAYER_HURTBOX.halfWidth,
            hh: GameConfig.PLAYER_HURTBOX.halfHeight,
        };
    }

    static getHitbox(
        entity: { posX: number; posY: number; facingRight: boolean },
        attackData: typeof GameConfig.ATTACK_SLASH,
    ): AABB {
        const dir = entity.facingRight ? 1 : -1;
        return {
            x: entity.posX + attackData.hitbox.offsetX * dir,
            y: entity.posY + attackData.hitbox.offsetY,
            hw: attackData.hitbox.halfWidth,
            hh: attackData.hitbox.halfHeight,
        };
    }
}
