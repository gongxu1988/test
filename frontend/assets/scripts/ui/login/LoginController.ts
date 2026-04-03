import { _decorator, Component, Node, Label, UIOpacity, tween, Vec3 } from 'cc';
import { AuthManager } from '../../managers/AuthManager';
import { SceneManager } from '../../managers/SceneManager';
import { ToastManager } from '../common/ToastManager';
const { ccclass, property } = _decorator;

@ccclass('LoginController')
export class LoginController extends Component {

    @property(Node)
    btnWechatLogin: Node = null!;

    @property(Label)
    btnLabel: Label = null!;

    @property(Node)
    loadingSpinner: Node = null!;

    @property(Node)
    logoNode: Node = null!;

    @property(Node)
    contentLayer: Node = null!;

    private _isLoading: boolean = false;
    private _btnOriginalY: number = 0;

    onLoad() {
        this.loadingSpinner.active = false;

        this._playEntranceAnimation();
        this._registerButtonEvents();
    }

    private _playEntranceAnimation() {
        const logoOpacity = this.logoNode.getComponent(UIOpacity) || this.logoNode.addComponent(UIOpacity);
        logoOpacity.opacity = 0;
        const logoPos = this.logoNode.position;
        this.logoNode.setPosition(logoPos.x, logoPos.y + 50, logoPos.z);
        tween(this.logoNode)
            .delay(0.2)
            .to(0.5, { position: new Vec3(logoPos.x, logoPos.y, logoPos.z) }, { easing: 'quadOut' })
            .start();
        tween(logoOpacity)
            .delay(0.2)
            .to(0.5, { opacity: 255 }, { easing: 'quadOut' })
            .start();

        const btnOpacity = this.btnWechatLogin.getComponent(UIOpacity) || this.btnWechatLogin.addComponent(UIOpacity);
        btnOpacity.opacity = 0;
        const btnPos = this.btnWechatLogin.position;
        this._btnOriginalY = btnPos.y;
        this.btnWechatLogin.setPosition(btnPos.x, btnPos.y - 30, btnPos.z);
        tween(this.btnWechatLogin)
            .delay(0.4)
            .to(0.4, { position: new Vec3(btnPos.x, btnPos.y, btnPos.z) }, { easing: 'quadOut' })
            .start();
        tween(btnOpacity)
            .delay(0.4)
            .to(0.4, { opacity: 255 })
            .start();
    }

    private _registerButtonEvents() {
        this.btnWechatLogin.on(Node.EventType.TOUCH_START, this._onBtnTouchStart, this);
        this.btnWechatLogin.on(Node.EventType.TOUCH_END, this._onBtnTouchEnd, this);
        this.btnWechatLogin.on(Node.EventType.TOUCH_CANCEL, this._onBtnTouchCancel, this);
    }

    private _onBtnTouchStart() {
        tween(this.btnWechatLogin)
            .to(0.08, { scale: new Vec3(0.95, 0.95, 1) })
            .start();
    }

    private _onBtnTouchEnd() {
        tween(this.btnWechatLogin)
            .to(0.08, { scale: new Vec3(1, 1, 1) })
            .start();
        this._onLoginBtnClick();
    }

    private _onBtnTouchCancel() {
        tween(this.btnWechatLogin)
            .to(0.08, { scale: new Vec3(1, 1, 1) })
            .start();
    }

    private async _onLoginBtnClick() {
        if (this._isLoading) return;
        this._isLoading = true;

        this.btnLabel.string = '登录中...';
        this.loadingSpinner.active = true;

        try {
            await AuthManager.instance.loginWithWeChat();
            SceneManager.instance.fadeToScene('LobbyScene', 0.3);
        } catch (err: any) {
            this.btnLabel.string = '微信登录';
            this.loadingSpinner.active = false;
            ToastManager.instance.showError(err.message || '登录失败');
        } finally {
            this._isLoading = false;
        }
    }

    onDestroy() {
        if (this.btnWechatLogin) {
            this.btnWechatLogin.off(Node.EventType.TOUCH_START, this._onBtnTouchStart, this);
            this.btnWechatLogin.off(Node.EventType.TOUCH_END, this._onBtnTouchEnd, this);
            this.btnWechatLogin.off(Node.EventType.TOUCH_CANCEL, this._onBtnTouchCancel, this);
        }
    }
}
