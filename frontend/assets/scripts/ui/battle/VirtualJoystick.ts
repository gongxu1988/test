import { _decorator, Component, Node, UITransform, UIOpacity, Vec2, Vec3, tween, EventTouch, Color, Sprite } from 'cc';
import { InputManager } from '../../game/InputManager';
const { ccclass, property } = _decorator;

@ccclass('VirtualJoystick')
export class VirtualJoystick extends Component {
    @property(Node) outerRing: Node = null!;
    @property(Node) knob: Node = null!;

    private _touchId: number = -1;
    private _centerPos: Vec2 = new Vec2();
    private _maxDisplacement: number = 36;
    private _deadZone: number = 8;
    private _isActive: boolean = false;

    onLoad() {
        this.node.on(Node.EventType.TOUCH_START, this._onTouchStart, this);
        this.node.on(Node.EventType.TOUCH_MOVE, this._onTouchMove, this);
        this.node.on(Node.EventType.TOUCH_END, this._onTouchEnd, this);
        this.node.on(Node.EventType.TOUCH_CANCEL, this._onTouchEnd, this);

        this._setOpacity(76);
    }

    _onTouchStart(event: EventTouch): void {
        if (this._touchId !== -1) return;
        this._touchId = event.getID();
        this._isActive = true;

        const touchPos = event.getUILocation();
        const localPos = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(touchPos.x, touchPos.y, 0));
        this.outerRing.setPosition(localPos.x, localPos.y, 0);
        this._centerPos.set(localPos.x, localPos.y);
        this.knob.setPosition(0, 0, 0);

        this._setOpacity(255);
    }

    _onTouchMove(event: EventTouch): void {
        if (event.getID() !== this._touchId) return;
        const touchPos = event.getUILocation();
        const localPos = this.node.getComponent(UITransform)!.convertToNodeSpaceAR(new Vec3(touchPos.x, touchPos.y, 0));

        let dx = localPos.x - this._centerPos.x;
        let dy = localPos.y - this._centerPos.y;
        const dist = Math.sqrt(dx * dx + dy * dy);

        if (dist < this._deadZone) {
            this.knob.setPosition(0, 0, 0);
            InputManager.instance.setMove(0, 0);
            return;
        }

        if (dist > this._maxDisplacement) {
            dx = dx / dist * this._maxDisplacement;
            dy = dy / dist * this._maxDisplacement;
        }

        this.knob.setPosition(dx, dy, 0);

        const normX = Math.round((dx / this._maxDisplacement) * 1000);
        const normY = Math.round((dy / this._maxDisplacement) * 1000);
        InputManager.instance.setMove(normX, normY);

        const knobSprite = this.knob.getComponent(Sprite);
        if (knobSprite) {
            knobSprite.color = new Color(78, 205, 196, 204);
        }
    }

    _onTouchEnd(event: EventTouch): void {
        if (event.getID() !== this._touchId) return;
        this._touchId = -1;
        this._isActive = false;

        this.knob.setPosition(0, 0, 0);
        InputManager.instance.setMove(0, 0);

        const knobSprite = this.knob.getComponent(Sprite);
        if (knobSprite) {
            knobSprite.color = new Color(255, 255, 255, 153);
        }

        const opacity = this.outerRing.getComponent(UIOpacity) || this.outerRing.addComponent(UIOpacity);
        tween(opacity).to(0.3, { opacity: 76 }, { easing: 'quadOut' }).start();
    }

    _setOpacity(value: number): void {
        let opacity = this.outerRing.getComponent(UIOpacity);
        if (!opacity) opacity = this.outerRing.addComponent(UIOpacity);
        opacity.opacity = value;
    }

    onDestroy() {
        InputManager.instance.setMove(0, 0);
    }
}
