import { FP_SCALE, fpMul, fpDiv, fpDistance, fpClamp } from './FixedPoint';

export class FPVec2 {
    x: number;
    y: number;

    constructor(x: number = 0, y: number = 0) {
        this.x = x | 0;
        this.y = y | 0;
    }

    clone(): FPVec2 {
        return new FPVec2(this.x, this.y);
    }

    set(x: number, y: number): this {
        this.x = x | 0;
        this.y = y | 0;
        return this;
    }

    add(other: FPVec2): FPVec2 {
        return new FPVec2(this.x + other.x, this.y + other.y);
    }

    sub(other: FPVec2): FPVec2 {
        return new FPVec2(this.x - other.x, this.y - other.y);
    }

    scale(s: number): FPVec2 {
        return new FPVec2(fpMul(this.x, s), fpMul(this.y, s));
    }

    length(): number {
        return fpDistance(this.x, this.y);
    }

    normalize(): FPVec2 {
        const len = this.length();
        if (len === 0) return new FPVec2(0, 0);
        return new FPVec2(fpDiv(this.x, len) * FP_SCALE | 0, fpDiv(this.y, len) * FP_SCALE | 0);
    }

    clampLength(maxLen: number): FPVec2 {
        const len = this.length();
        if (len <= maxLen) return this.clone();
        return this.normalize().scale(fpDiv(maxLen, FP_SCALE));
    }

    equals(other: FPVec2): boolean {
        return this.x === other.x && this.y === other.y;
    }

    static readonly ZERO = new FPVec2(0, 0);
}
