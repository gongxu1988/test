export class InputManager {
    private static _inst: InputManager = new InputManager();
    static get instance(): InputManager { return this._inst; }

    moveX: number = 0;
    moveY: number = 0;
    private _pendingActions: string[] = [];

    setMove(x: number, y: number): void {
        this.moveX = x;
        this.moveY = y;
    }

    addAction(action: 'attack' | 'dodge' | 'block'): void {
        if (!this._pendingActions.includes(action)) {
            this._pendingActions.push(action);
        }
    }

    removeAction(action: string): void {
        const idx = this._pendingActions.indexOf(action);
        if (idx !== -1) this._pendingActions.splice(idx, 1);
    }

    consumeActions(): string[] {
        const actions = this._pendingActions.slice();
        this._pendingActions = [];
        return actions;
    }

    reset(): void {
        this.moveX = 0;
        this.moveY = 0;
        this._pendingActions = [];
    }
}
