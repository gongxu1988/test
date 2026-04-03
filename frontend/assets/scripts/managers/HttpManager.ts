import { _decorator, Component, director } from 'cc';
import { ServerConfig } from '../config/ServerConfig';
const { ccclass } = _decorator;

@ccclass('HttpManager')
export class HttpManager extends Component {
    private static _instance: HttpManager | null = null;

    static get instance(): HttpManager {
        return this._instance!;
    }

    private _baseUrl: string = '';
    private _token: string = '';

    onLoad() {
        if (HttpManager._instance) {
            this.node.destroy();
            return;
        }
        HttpManager._instance = this;
        director.addPersistRootNode(this.node);
        this._baseUrl = ServerConfig.getApiUrl();
    }

    setBaseUrl(url: string) {
        this._baseUrl = url;
    }

    setToken(token: string) {
        this._token = token;
    }

    getToken(): string {
        return this._token;
    }

    getBaseUrl(): string {
        return this._baseUrl;
    }

    request<T>(method: string, path: string, body?: any): Promise<T> {
        return new Promise((resolve, reject) => {
            const xhr = new XMLHttpRequest();
            xhr.open(method, this._baseUrl + path);
            xhr.setRequestHeader('Content-Type', 'application/json');
            if (this._token) {
                xhr.setRequestHeader('Authorization', `Bearer ${this._token}`);
            }
            xhr.timeout = 5000;
            xhr.onload = () => {
                if (xhr.status >= 200 && xhr.status < 300) {
                    resolve(JSON.parse(xhr.responseText));
                } else {
                    try {
                        reject(JSON.parse(xhr.responseText));
                    } catch {
                        reject(new Error(xhr.statusText));
                    }
                }
            };
            xhr.onerror = () => reject(new Error('网络错误'));
            xhr.ontimeout = () => reject(new Error('网络连接超时，请检查网络后重试'));
            xhr.send(body ? JSON.stringify(body) : null);
        });
    }
}
