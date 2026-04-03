import { _decorator, Component, director, Node, Label, UIOpacity, UITransform, tween, Color, Vec3 } from 'cc';
const { ccclass } = _decorator;

@ccclass('ToastManager')
export class ToastManager extends Component {
    private static _instance: ToastManager | null = null;

    static get instance(): ToastManager {
        return this._instance!;
    }

    onLoad() {
        if (ToastManager._instance) {
            this.node.destroy();
            return;
        }
        ToastManager._instance = this;
        director.addPersistRootNode(this.node);
    }

    show(message: string, duration: number = 2) {
        const toastNode = new Node('Toast');
        const scene = director.getScene();
        if (!scene) return;
        scene.addChild(toastNode);

        const bgNode = new Node('ToastBg');
        toastNode.addChild(bgNode);

        const labelNode = new Node('ToastLabel');
        const label = labelNode.addComponent(Label);
        label.string = message;
        label.fontSize = 24;
        label.color = new Color(255, 255, 255, 255);
        label.lineHeight = 36;
        bgNode.addChild(labelNode);

        const bgTransform = bgNode.addComponent(UITransform);
        bgTransform.width = label.string.length * 24 + 48;
        bgTransform.height = 52;

        toastNode.setPosition(0, -440, 0);

        const opacity = toastNode.addComponent(UIOpacity);
        opacity.opacity = 0;

        tween(toastNode)
            .to(0.2, { position: new Vec3(0, -410, 0) })
            .start();

        tween(opacity)
            .to(0.2, { opacity: 255 })
            .delay(duration)
            .to(0.2, { opacity: 0 })
            .call(() => toastNode.destroy())
            .start();
    }

    showSuccess(message: string) {
        this.show(message, 1.5);
    }

    showError(message: string) {
        this.show(message, 2);
    }
}
