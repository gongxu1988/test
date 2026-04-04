'use strict';

const FP_SCALE = 1000;

function fpFromInt(value) {
  return (value * FP_SCALE) | 0;
}

function fpToFloat(value) {
  return value / FP_SCALE;
}

function fpMul(a, b) {
  return ((a * b) / FP_SCALE) | 0;
}

function fpDiv(a, b) {
  if (!b) {
    return 0;
  }
  return ((a * FP_SCALE) / b) | 0;
}

function fpAbs(value) {
  return Math.abs(value);
}

function fpDistance(dx, dy) {
  const absDx = fpAbs(dx);
  const absDy = fpAbs(dy);
  const max = absDx > absDy ? absDx : absDy;
  const min = absDx > absDy ? absDy : absDx;
  return (max + fpMul(min, 414)) | 0;
}

function fpClamp(value, min, max) {
  if (value < min) {
    return min;
  }
  if (value > max) {
    return max;
  }
  return value;
}

module.exports = {
  FP_SCALE,
  fpFromInt,
  fpToFloat,
  fpMul,
  fpDiv,
  fpAbs,
  fpDistance,
  fpClamp,
};
