import { _decorator, Component, director } from 'cc';
import { HttpManager } from './HttpManager';
import { LoginResponse } from '../models/ApiTypes';
const { ccclass } = _decorator;

@ccclass('AuthManager')
export class AuthManager extends Component {
    private static _instance: AuthManager | null = null;
    private _userId: number = 0;

    static get instance(): AuthManager {
        return this._instance!;
    }

    get userId(): number { return this._userId; }

    onLoad() {
        if (AuthManager._instance) {
            this.node.destroy();
            return;
        }
        AuthManager._instance = this;
        director.addPersistRootNode(this.node);
    }

    async loginWithWeChat(): Promise<void> {
        const wx = (window as any).wx;
        if (!wx) {
            throw new Error('非微信环境');
        }

        const code = await new Promise<string>((resolve, reject) => {
            wx.login({
                timeout: 5000,
                success: (res: any) => resolve(res.code),
                fail: (err: any) => reject(new Error(err.errMsg || '微信登录失败')),
            });
        });

        const result = await HttpManager.instance.request<LoginResponse>(
            'POST', '/api/auth/login', { code }
        );
        HttpManager.instance.setToken(result.token);
        if (result.user_id) {
            this._userId = result.user_id;
        }
    }

    getToken(): string {
        return HttpManager.instance.getToken();
    }

    isLoggedIn(): boolean {
        return !!HttpManager.instance.getToken();
    }
}
