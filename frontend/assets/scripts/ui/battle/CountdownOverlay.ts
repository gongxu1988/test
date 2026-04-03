import { _decorator, Component, Node, Label, UIOpacity, Color, tween, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('CountdownOverlay')
export class CountdownOverlay extends Component {
    @property(Label) countLabel: Label = null!;
    @property(Node) bgMask: Node = null!;

    private _onCompleteCb: Function | null = null;

    show(onComplete: Function): void {
        this._onCompleteCb = onComplete;
        this.node.active = true;

        this._showCount('3', false, () => {
            this._showCount('2', false, () => {
                this._showCount('1', false, () => {
                    this._showCount('开始!', true, () => {
                        const bgOpacity = this.bgMask.getComponent(UIOpacity) || this.bgMask.addComponent(UIOpacity);
                        tween(bgOpacity)
                            .to(0.3, { opacity: 0 })
                            .call(() => {
                                this.node.active = false;
                                if (this._onCompleteCb) this._onCompleteCb();
                            })
                            .start();
                    });
                });
            });
        });
    }

    private _showCount(text: string, isGo: boolean, onDone: Function): void {
        this.countLabel.string = text;

        if (isGo) {
            this.countLabel.color = new Color(78, 205, 196);
            this.countLabel.node.setScale(2.0, 2.0, 1);
            const labelOpacity = this.countLabel.node.getComponent(UIOpacity) || this.countLabel.node.addComponent(UIOpacity);
            labelOpacity.opacity = 255;

            tween(this.countLabel.node)
                .to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
                .delay(0.2)
                .start();
            tween(labelOpacity)
                .delay(0.5)
                .to(0.3, { opacity: 0 })
                .call(() => onDone())
                .start();
        } else {
            this.countLabel.color = new Color(255, 255, 255);
            this.countLabel.node.setScale(1.5, 1.5, 1);
            const labelOpacity = this.countLabel.node.getComponent(UIOpacity) || this.countLabel.node.addComponent(UIOpacity);
            labelOpacity.opacity = 0;

            tween(this.countLabel.node)
                .to(0.3, { scale: new Vec3(1, 1, 1) }, { easing: 'quadOut' })
                .start();
            tween(labelOpacity)
                .to(0.3, { opacity: 255 }, { easing: 'quadOut' })
                .delay(0.7)
                .call(() => onDone())
                .start();
        }
    }
}
