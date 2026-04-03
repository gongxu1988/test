import { FP_SCALE } from './FixedPoint';

export class DeterministicRNG {
    private _state: number;

    constructor(seed: number) {
        this._state = seed >>> 0;
    }

    private _nextRaw(): number {
        let t = this._state += 0x6D2B79F5;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0);
    }

    next(): number {
        return this._nextRaw() / 0x100000000;
    }

    nextInt(min: number, max: number): number {
        const raw = this._nextRaw();
        return (min + (raw % (max - min + 1))) | 0;
    }

    nextFP(min: number, max: number): number {
        const raw = this._nextRaw();
        const range = max - min;
        return (min + ((raw % (range + 1)))) | 0;
    }
}
