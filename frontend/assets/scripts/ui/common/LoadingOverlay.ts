import { _decorator, Component, director, Node, UIOpacity, UITransform, Color, Sprite, SpriteFrame, tween } from 'cc';
const { ccclass } = _decorator;

@ccclass('LoadingOverlay')
export class LoadingOverlay extends Component {
    private static _instance: LoadingOverlay | null = null;

    static get instance(): LoadingOverlay {
        return this._instance!;
    }

    private _overlayNode: Node | null = null;
    private _spinnerNode: Node | null = null;

    onLoad() {
        if (LoadingOverlay._instance) {
            this.node.destroy();
            return;
        }
        LoadingOverlay._instance = this;
        director.addPersistRootNode(this.node);
        this._createOverlay();
    }

    private _createOverlay() {
        this._overlayNode = new Node('LoadingOverlay');
        this.node.addChild(this._overlayNode);

        const maskNode = new Node('Mask');
        const maskTransform = maskNode.addComponent(UITransform);
        maskTransform.width = 720;
        maskTransform.height = 1280;
        const maskSprite = maskNode.addComponent(Sprite);
        maskSprite.color = new Color(0, 0, 0, 100);
        this._overlayNode.addChild(maskNode);

        this._spinnerNode = new Node('Spinner');
        const spinnerTransform = this._spinnerNode.addComponent(UITransform);
        spinnerTransform.width = 64;
        spinnerTransform.height = 64;
        this._overlayNode.addChild(this._spinnerNode);

        this._overlayNode.active = false;
    }

    show() {
        if (!this._overlayNode) return;

        const scene = director.getScene();
        if (scene && this._overlayNode.parent !== scene) {
            scene.addChild(this._overlayNode);
        }

        this._overlayNode.active = true;

        if (this._spinnerNode) {
            tween(this._spinnerNode)
                .by(1.0, { angle: -360 })
                .repeatForever()
                .start();
        }
    }

    hide() {
        if (!this._overlayNode) return;
        this._overlayNode.active = false;

        if (this._spinnerNode) {
            tween(this._spinnerNode).stop();
        }
    }
}
