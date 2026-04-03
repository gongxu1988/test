import { _decorator, Component, Label, UIOpacity, Color, tween, Vec3 } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('DamageNumber')
export class DamageNumber extends Component {
    @property(Label) label: Label = null!;

    show(damage: number, type: 'normal' | 'critical' | 'blocked'): void {
        this.label.string = `-${damage}`;

        switch (type) {
            case 'normal':   this.label.color = new Color(255, 71, 87);   break;
            case 'critical': this.label.color = new Color(250, 173, 20);  break;
            case 'blocked':  this.label.color = new Color(153, 153, 153); break;
        }

        const offsetX = (Math.random() - 0.5) * 32;
        this.node.setPosition(offsetX, 0, 0);

        let opacity = this.node.getComponent(UIOpacity);
        if (!opacity) opacity = this.node.addComponent(UIOpacity);
        opacity.opacity = 255;

        const startPos = this.node.position.clone();
        tween(this.node)
            .to(0.6, { position: new Vec3(startPos.x, startPos.y + 40, 0) }, { easing: 'quadOut' })
            .start();
        tween(opacity)
            .to(0.6, { opacity: 0 }, { easing: 'quadOut' })
            .call(() => { this.node.destroy(); })
            .start();
    }
}
