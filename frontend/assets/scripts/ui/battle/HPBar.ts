import { _decorator, Component, Node, Sprite, Label, Color, tween, UITransform } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('HPBar')
export class HPBar extends Component {
    @property(Node) fillBar: Node = null!;
    @property(Node) bgBar: Node = null!;
    @property(Label) hpLabel: Label = null!;
    @property({ type: Boolean }) isSelf: boolean = true;

    private _maxHP: number = 100;
    private _currentHP: number = 100;
    private _targetWidth: number = 200;
    private _flashTween: any = null;

    onLoad() {
        this._targetWidth = this.isSelf ? 200 : 120;
    }

    setMaxHP(maxHP: number): void {
        this._maxHP = maxHP;
        this._currentHP = maxHP;
        this._updateBar(false);
    }

    setHP(hp: number): void {
        this._currentHP = Math.max(0, Math.min(hp, this._maxHP));
        this._updateBar(true);
    }

    _updateBar(animate: boolean): void {
        const ratio = this._currentHP / this._maxHP;
        const targetW = this._targetWidth * ratio;
        const fillTransform = this.fillBar.getComponent(UITransform);
        if (!fillTransform) return;

        if (animate) {
            const duration = this.isSelf ? 0.3 : 0.2;
            tween(fillTransform)
                .to(duration, { contentSize: { width: targetW, height: fillTransform.contentSize.height } }, { easing: 'quadOut' })
                .start();
        } else {
            fillTransform.setContentSize(targetW, fillTransform.contentSize.height);
        }

        const fillSprite = this.fillBar.getComponent(Sprite);
        if (fillSprite) {
            if (ratio > 0.3) {
                fillSprite.color = this.isSelf ? new Color(78, 205, 196) : new Color(255, 71, 87);
                this._stopFlash();
            } else if (ratio > 0.15) {
                fillSprite.color = new Color(250, 173, 20);
                this._stopFlash();
            } else {
                fillSprite.color = new Color(255, 107, 107);
                this._startFlash();
            }
        }

        if (this.hpLabel && this.isSelf) {
            this.hpLabel.string = `${this._currentHP}`;
        }
    }

    _startFlash(): void {
        if (this._flashTween) return;
        const fillSprite = this.fillBar.getComponent(Sprite);
        if (!fillSprite) return;
        this._flashTween = tween(fillSprite)
            .to(0.25, { color: new Color(255, 107, 107, 100) })
            .to(0.25, { color: new Color(255, 107, 107, 255) })
            .union()
            .repeatForever()
            .start();
    }

    _stopFlash(): void {
        if (this._flashTween) {
            this._flashTween.stop();
            this._flashTween = null;
        }
    }

    onDestroy() { this._stopFlash(); }
}
