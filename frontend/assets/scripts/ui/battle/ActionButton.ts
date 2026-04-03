import { _decorator, Component, Node, Label, Sprite, Color, tween, Vec3, UIOpacity } from 'cc';
import { InputManager } from '../../game/InputManager';
const { ccclass, property } = _decorator;

@ccclass('ActionButton')
export class ActionButton extends Component {
    @property({ type: String }) actionType: string = 'attack';
    @property(Node) cooldownMask: Node = null!;
    @property(Label) hintLabel: Label = null!;

    private _isCoolingDown: boolean = false;
    private _cooldownDuration: number = 0;
    private _isHolding: boolean = false;
    private _hintShown: boolean = false;

    onLoad() {
        switch (this.actionType) {
            case 'attack': this._cooldownDuration = 0.6; break;
            case 'dodge':  this._cooldownDuration = 1.0; break;
            case 'block':  this._cooldownDuration = 0; break;
        }

        this.node.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);

        if (this.cooldownMask) {
            this.cooldownMask.active = false;
        }

        this._showHintOnce();
    }

    _onTouchStart(): void {
        if (this._isCoolingDown && this.actionType !== 'block') return;

        tween(this.node).to(0.08, { scale: new Vec3(0.9, 0.9, 1) }).start();

        if (this.actionType === 'block') {
            this._isHolding = true;
            InputManager.instance.addAction('block');
        } else {
            InputManager.instance.addAction(this.actionType as 'attack' | 'dodge');
            this._startCooldown();
        }
    }

    _onTouchEnd(): void {
        tween(this.node).to(0.08, { scale: new Vec3(1, 1, 1) }).start();

        if (this.actionType === 'block' && this._isHolding) {
            this._isHolding = false;
            InputManager.instance.removeAction('block');
        }
    }

    _startCooldown(): void {
        if (this._cooldownDuration <= 0) return;
        this._isCoolingDown = true;

        if (this.cooldownMask) {
            this.cooldownMask.active = true;
            this.cooldownMask.angle = 0;
            tween(this.cooldownMask)
                .to(this._cooldownDuration, { angle: -360 }, { easing: 'linear' })
                .call(() => {
                    this._isCoolingDown = false;
                    this.cooldownMask.active = false;
                })
                .start();
        } else {
            this.scheduleOnce(() => { this._isCoolingDown = false; }, this._cooldownDuration);
        }
    }

    _showHintOnce(): void {
        if (!this.hintLabel || this._hintShown) return;
        const hintTexts: Record<string, string> = { attack: '攻击', dodge: '闪避', block: '格挡' };
        this.hintLabel.string = hintTexts[this.actionType] || '';
        this.hintLabel.node.active = true;

        const hintOpacity = this.hintLabel.node.getComponent(UIOpacity) || this.hintLabel.node.addComponent(UIOpacity);
        this.scheduleOnce(() => {
            tween(hintOpacity)
                .to(0.5, { opacity: 0 }, { easing: 'quadOut' })
                .call(() => { this.hintLabel.node.active = false; })
                .start();
            this._hintShown = true;
        }, 3);
    }

    onDestroy() {
        if (this._isHolding) {
            InputManager.instance.removeAction('block');
        }
    }
}
