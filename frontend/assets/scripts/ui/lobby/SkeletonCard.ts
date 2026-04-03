import { _decorator, Component, UIOpacity, tween, Tween } from 'cc';
const { ccclass } = _decorator;

@ccclass('SkeletonCard')
export class SkeletonCard extends Component {
    private _tween: Tween<UIOpacity> | null = null;

    onLoad() {
        const opacity = this.node.getComponent(UIOpacity) || this.node.addComponent(UIOpacity);
        this._tween = tween(opacity)
            .to(0.6, { opacity: 77 }, { easing: 'sineInOut' })
            .to(0.6, { opacity: 255 }, { easing: 'sineInOut' })
            .union()
            .repeatForever()
            .start();
    }

    stopAnimation() {
        if (this._tween) {
            this._tween.stop();
            this._tween = null;
        }
    }
}
