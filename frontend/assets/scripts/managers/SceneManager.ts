import { _decorator, Component, director, tween, UIOpacity, Node, Vec3 } from 'cc';
const { ccclass } = _decorator;

@ccclass('SceneManager')
export class SceneManager extends Component {
    private static _instance: SceneManager | null = null;

    static get instance(): SceneManager {
        return this._instance!;
    }

    onLoad() {
        if (SceneManager._instance) {
            this.node.destroy();
            return;
        }
        SceneManager._instance = this;
        director.addPersistRootNode(this.node);
    }

    fadeToScene(sceneName: string, duration: number = 0.3) {
        const scene = director.getScene();
        if (!scene) {
            director.loadScene(sceneName);
            return;
        }

        const rootNode = scene.children[0];
        if (!rootNode) {
            director.loadScene(sceneName);
            return;
        }

        let opacity = rootNode.getComponent(UIOpacity);
        if (!opacity) {
            opacity = rootNode.addComponent(UIOpacity);
        }

        tween(opacity)
            .to(duration, { opacity: 0 }, { easing: 'quadOut' })
            .call(() => director.loadScene(sceneName))
            .start();
    }

    slideToScene(sceneName: string, direction: 'left' | 'right' = 'right', duration: number = 0.25) {
        const scene = director.getScene();
        if (!scene) {
            director.loadScene(sceneName);
            return;
        }

        const rootNode = scene.children[0];
        if (!rootNode) {
            director.loadScene(sceneName);
            return;
        }

        const offsetX = direction === 'right' ? -720 : 720;
        tween(rootNode)
            .to(duration, { position: new Vec3(offsetX, rootNode.position.y, rootNode.position.z) }, { easing: 'quadOut' })
            .call(() => director.loadScene(sceneName))
            .start();
    }
}
