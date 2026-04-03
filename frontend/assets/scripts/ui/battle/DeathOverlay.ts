import { _decorator, Component, Node, Label, UIOpacity, tween } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('DeathOverlay')
export class DeathOverlay extends Component {
    @property(Node) overlayBg: Node = null!;
    @property(Label) titleLabel: Label = null!;
    @property(Label) subtitleLabel: Label = null!;
    @property(Node) miniBar: Node = null!;

    show(): void {
        this.node.active = true;
        this.miniBar.active = false;
        this.overlayBg.active = true;
        this.titleLabel.node.active = true;
        this.subtitleLabel.node.active = true;

        const bgOpacity = this.overlayBg.getComponent(UIOpacity) || this.overlayBg.addComponent(UIOpacity);
        bgOpacity.opacity = 0;
        tween(bgOpacity).to(0.5, { opacity: 128 }).start();

        this.titleLabel.string = '你已阵亡';
        this.subtitleLabel.string = '观战中...';

        this.scheduleOnce(() => {
            tween(bgOpacity)
                .to(0.3, { opacity: 0 })
                .call(() => {
                    this.overlayBg.active = false;
                    this.titleLabel.node.active = false;
                    this.subtitleLabel.node.active = false;
                    this.miniBar.active = true;
                })
                .start();
        }, 2);
    }

    hide(): void {
        this.node.active = false;
        this.miniBar.active = false;
    }
}
