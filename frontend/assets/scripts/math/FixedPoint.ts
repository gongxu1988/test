export const FP_SCALE = 1000;

export function fpFromInt(v: number): number {
    return (v * FP_SCALE) | 0;
}

export function fpToFloat(v: number): number {
    return v / FP_SCALE;
}

export function fpMul(a: number, b: number): number {
    return (a * b / FP_SCALE) | 0;
}

export function fpDiv(a: number, b: number): number {
    return (a * FP_SCALE / b) | 0;
}

export function fpAbs(v: number): number {
    return Math.abs(v);
}

export function fpDistance(dx: number, dy: number): number {
    const absDx = fpAbs(dx);
    const absDy = fpAbs(dy);
    const max = absDx > absDy ? absDx : absDy;
    const min = absDx > absDy ? absDy : absDx;
    return (max + fpMul(min, 414)) | 0;
}

export function fpClamp(v: number, min: number, max: number): number {
    if (v < min) return min;
    if (v > max) return max;
    return v;
}
