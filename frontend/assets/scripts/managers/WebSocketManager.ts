import { _decorator, Component, director } from 'cc';
const { ccclass } = _decorator;

@ccclass('WebSocketManager')
export class WebSocketManager extends Component {
    private static _instance: WebSocketManager | null = null;

    static get instance(): WebSocketManager {
        return this._instance!;
    }

    private _ws: WebSocket | null = null;
    private _reconnectAttempts: number = 0;
    private _maxReconnect: number = 3;
    private _listeners: Map<string, Function[]> = new Map();
    private _url: string = '';
    private _token: string = '';

    onLoad() {
        if (WebSocketManager._instance) {
            this.node.destroy();
            return;
        }
        WebSocketManager._instance = this;
        director.addPersistRootNode(this.node);
    }

    connect(url: string, token: string) {
        this._url = url;
        this._token = token;
        this._doConnect();
    }

    private _doConnect() {
        if (this._ws) {
            this._ws.close();
        }

        this._ws = new WebSocket(`${this._url}?token=${this._token}`);

        this._ws.onopen = () => {
            this._reconnectAttempts = 0;
        };

        this._ws.onmessage = (event: MessageEvent) => {
            try {
                const data = JSON.parse(event.data);
                this._dispatchEvent(data.type, data);
            } catch (e) {
                console.error('WebSocket message parse error:', e);
            }
        };

        this._ws.onclose = () => {
            this._tryReconnect();
        };

        this._ws.onerror = () => {};
    }

    get isConnected(): boolean {
        return this._ws !== null && this._ws.readyState === WebSocket.OPEN;
    }

    send(data: object): void {
        if (this._ws && this._ws.readyState === WebSocket.OPEN) {
            this._ws.send(JSON.stringify(data));
        }
    }

    disconnect() {
        this._reconnectAttempts = this._maxReconnect;
        if (this._ws) {
            this._ws.close();
            this._ws = null;
        }
        this._listeners.clear();
    }

    on(eventType: string, callback: Function) {
        if (!this._listeners.has(eventType)) {
            this._listeners.set(eventType, []);
        }
        this._listeners.get(eventType)!.push(callback);
    }

    off(eventType: string, callback: Function) {
        const callbacks = this._listeners.get(eventType);
        if (!callbacks) return;
        const idx = callbacks.indexOf(callback);
        if (idx !== -1) {
            callbacks.splice(idx, 1);
        }
    }

    private _dispatchEvent(type: string, data: any) {
        const callbacks = this._listeners.get(type);
        if (!callbacks) return;
        for (const cb of callbacks) {
            cb(data);
        }
    }

    private _tryReconnect() {
        if (this._reconnectAttempts >= this._maxReconnect) return;
        this._reconnectAttempts++;
        const delay = Math.pow(2, this._reconnectAttempts) * 1000;
        setTimeout(() => {
            this._doConnect();
        }, delay);
    }
}
