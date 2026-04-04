'use strict';

class DeterministicRNG {
  constructor(seed) {
    this._state = seed >>> 0;
  }

  _nextRaw() {
    let value = (this._state += 0x6d2b79f5);
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  }

  next() {
    return this._nextRaw() / 0x100000000;
  }
}

module.exports = {
  DeterministicRNG,
};
