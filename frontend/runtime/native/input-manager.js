'use strict';

class InputManager {
  constructor() {
    this.moveX = 0;
    this.moveY = 0;
    this._heldActions = new Set();
    this._tapActions = new Set();
  }

  setMove(x, y) {
    this.moveX = x | 0;
    this.moveY = y | 0;
  }

  triggerAction(action) {
    this._tapActions.add(action);
  }

  setActionHeld(action, active) {
    if (active) {
      this._heldActions.add(action);
      return;
    }
    this._heldActions.delete(action);
  }

  consumeActions() {
    const actions = Array.from(new Set([].concat(Array.from(this._heldActions), Array.from(this._tapActions))));
    this._tapActions.clear();
    return actions;
  }

  reset() {
    this.moveX = 0;
    this.moveY = 0;
    this._heldActions.clear();
    this._tapActions.clear();
  }
}

module.exports = {
  InputManager,
};
