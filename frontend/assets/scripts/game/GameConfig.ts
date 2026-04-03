import { fpFromInt } from '../math/FixedPoint';

export const GameConfig = {
    LOGIC_FPS: 15,
    FRAME_INTERVAL_MS: 66,

    MAX_FRAMES: 2700,
    MAX_TIME_SECONDS: 180,

    PLAYER_HP: 100,
    MOVE_SPEED: fpFromInt(3),
    DODGE_SPEED: fpFromInt(8),
    DODGE_DURATION: 4,
    IFRAME_DURATION: 3,

    ATTACK_SLASH: {
        startupFrames: 2,
        activeFrames: 3,
        recoveryFrames: 4,
        damage: 15,
        knockback: fpFromInt(5),
        hitbox: { offsetX: fpFromInt(30), offsetY: 0, halfWidth: fpFromInt(20), halfHeight: fpFromInt(10) },
    },
    ATTACK_HEAVY: {
        startupFrames: 4,
        activeFrames: 2,
        recoveryFrames: 5,
        damage: 25,
        knockback: fpFromInt(8),
        hitbox: { offsetX: fpFromInt(25), offsetY: 0, halfWidth: fpFromInt(17), halfHeight: fpFromInt(15) },
    },

    BLOCK_DAMAGE_REDUCTION: 0.7,
    PARRY_WINDOW_FRAMES: 2,
    PARRY_STUN_FRAMES: 8,

    MAP_WIDTH: fpFromInt(800),
    MAP_HEIGHT: fpFromInt(500),

    SPAWN_POSITIONS: [
        { x: fpFromInt(100), y: fpFromInt(400) },
        { x: fpFromInt(700), y: fpFromInt(400) },
        { x: fpFromInt(100), y: fpFromInt(100) },
        { x: fpFromInt(700), y: fpFromInt(100) },
    ],

    PLAYER_HURTBOX: { halfWidth: fpFromInt(12), halfHeight: fpFromInt(16) },

    FRAME_HISTORY_SIZE: 150,
    RECONNECT_TIMEOUT_MS: 15000,

    COUNTDOWN_SECONDS: 3,
} as const;
