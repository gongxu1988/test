import { _decorator, Component, Node, Label, Color, Prefab, instantiate, tween, Vec3, Button, Sprite } from 'cc';
import { RoomResponse, RoomEvent, GameStartData } from '../../models/ApiTypes';
import { HttpManager } from '../../managers/HttpManager';
import { WebSocketManager } from '../../managers/WebSocketManager';
import { SceneManager } from '../../managers/SceneManager';
import { AuthManager } from '../../managers/AuthManager';
import { ToastManager } from '../common/ToastManager';
import { LoadingOverlay } from '../common/LoadingOverlay';
import { PlayerSlotItem } from './PlayerSlotItem';
import { TimeUtil } from '../../utils/TimeUtil';
const { ccclass, property } = _decorator;

@ccclass('RoomDetailController')
export class RoomDetailController extends Component {

    @property(Node) btnBack: Node = null!;
    @property(Label) navTitle: Label = null!;
    @property(Label) roomName: Label = null!;
    @property(Label) ownerName: Label = null!;
    @property(Label) modeLabel: Label = null!;
    @property(Label) countLabel: Label = null!;
    @property(Label) statusLabel: Label = null!;
    @property(Node) statusDot: Node = null!;
    @property(Label) createTimeLabel: Label = null!;
    @property(Label) playerCountLabel: Label = null!;
    @property(Node) playerGrid: Node = null!;
    @property(Prefab) playerSlotPrefab: Prefab = null!;
    @property(Node) btnJoinRoom: Node = null!;
    @property(Label) btnJoinLabel: Label = null!;
    @property(Node) btnStartGame: Node = null!;
    @property(Label) btnStartLabel: Label = null!;

    private _roomId: number = 0;
    private _roomData: RoomResponse | null = null;
    private _isJoined: boolean = false;
    private _isJoining: boolean = false;

    private _onPlayerJoinedCb: ((event: RoomEvent) => void) | null = null;
    private _onPlayerLeftCb: ((event: RoomEvent) => void) | null = null;
    private _onRoomStatusChangedCb: ((event: RoomEvent) => void) | null = null;
    private _onRoomClosedCb: ((event: RoomEvent) => void) | null = null;
    private _onGameStartCb: ((event: any) => void) | null = null;

    onLoad() {
        this._roomId = (window as any).__currentRoomId || 0;

        this.btnBack.on(Node.EventType.TOUCH_END, this._onBackClick, this);
        this.btnJoinRoom.on(Node.EventType.TOUCH_END, this._onJoinClick, this);

        this.btnJoinRoom.on(Node.EventType.TOUCH_START, () => {
            tween(this.btnJoinRoom).to(0.1, { scale: new Vec3(0.95, 0.95, 1) }).start();
        });
        this.btnJoinRoom.on(Node.EventType.TOUCH_CANCEL, () => {
            tween(this.btnJoinRoom).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
        });

        this.btnStartGame.on(Node.EventType.TOUCH_END, this._onStartGame, this);
        this.btnStartGame.on(Node.EventType.TOUCH_START, () => {
            tween(this.btnStartGame).to(0.1, { scale: new Vec3(0.95, 0.95, 1) }).start();
        });
        this.btnStartGame.on(Node.EventType.TOUCH_CANCEL, () => {
            tween(this.btnStartGame).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
        });
        this.btnStartGame.active = false;

        this._loadRoomDetail();
    }

    private async _loadRoomDetail() {
        LoadingOverlay.instance.show();
        try {
            this._roomData = await HttpManager.instance.request<RoomResponse>(
                'GET', `/api/rooms/${this._roomId}`
            );
            this._renderRoomInfo();
            this._renderPlayerSlots();
            this._updateJoinButton();
        } catch (err: any) {
            if (err && err.error === 'room not found') {
                ToastManager.instance.showError('房间已解散');
                this.scheduleOnce(() => {
                    SceneManager.instance.slideToScene('LobbyScene', 'left', 0.2);
                }, 2);
            } else {
                ToastManager.instance.showError('加载失败，请重试');
            }
        } finally {
            LoadingOverlay.instance.hide();
        }
    }

    private _renderRoomInfo() {
        const data = this._roomData!;
        this.roomName.string = data.name;
        this.ownerName.string = `玩家${data.owner_id}`;
        this.modeLabel.string = '经典模式';
        this.countLabel.string = `${data.current_players}/${data.max_players} 人`;

        const statusDotSprite = this.statusDot.getComponent(Sprite);
        switch (data.status) {
            case 'waiting':
                this.statusLabel.string = '等待中';
                if (statusDotSprite) statusDotSprite.color = new Color(78, 205, 196);
                break;
            case 'playing':
                this.statusLabel.string = '游戏中';
                if (statusDotSprite) statusDotSprite.color = new Color(250, 173, 20);
                break;
            case 'finished':
                this.statusLabel.string = '已结束';
                if (statusDotSprite) statusDotSprite.color = new Color(153, 153, 153);
                break;
        }

        this.createTimeLabel.string = `创建于 ${TimeUtil.formatRelativeTime(data.created_at)}`;
        this.playerCountLabel.string = `${data.current_players}/${data.max_players} 位玩家已加入`;

        const isOwner = AuthManager.instance.userId === data.owner_id;
        const canStart = isOwner && data.status === 'waiting' && data.current_players >= 2;
        this.btnStartGame.active = canStart;
    }

    private _renderPlayerSlots() {
        this.playerGrid.removeAllChildren();
        const data = this._roomData!;
        for (let i = 0; i < data.max_players; i++) {
            const node = instantiate(this.playerSlotPrefab);
            const slot = node.getComponent(PlayerSlotItem)!;
            if (i < data.current_players) {
                slot.setPlayerData(i + 1, i === 0);
            } else {
                slot.setEmpty();
            }
            this.playerGrid.addChild(node);
        }
    }

    private _updateJoinButton() {
        const data = this._roomData!;
        const btn = this.btnJoinRoom.getComponent(Button);
        const btnSprite = this.btnJoinRoom.getComponent(Sprite);

        if (this._isJoining) {
            this.btnJoinLabel.string = '加入中...';
            if (btnSprite) btnSprite.color = new Color(54, 181, 172);
            if (btn) btn.interactable = false;
        } else if (this._isJoined) {
            this.btnJoinLabel.string = '已加入';
            if (btnSprite) btnSprite.color = new Color(204, 204, 204);
            if (btn) btn.interactable = false;
        } else if (data.current_players >= data.max_players) {
            this.btnJoinLabel.string = '房间已满';
            if (btnSprite) btnSprite.color = new Color(204, 204, 204);
            if (btn) btn.interactable = false;
        } else if (data.status === 'playing') {
            this.btnJoinLabel.string = '游戏进行中';
            if (btnSprite) btnSprite.color = new Color(250, 173, 20);
            if (btn) btn.interactable = false;
        } else {
            this.btnJoinLabel.string = '加入房间';
            if (btnSprite) btnSprite.color = new Color(78, 205, 196);
            if (btn) btn.interactable = true;
        }
    }

    private async _onJoinClick() {
        if (this._isJoining || this._isJoined) return;

        this._isJoining = true;
        this._updateJoinButton();

        try {
            this._roomData = await HttpManager.instance.request<RoomResponse>(
                'POST', `/api/rooms/${this._roomId}/join`
            );
            this._isJoined = true;
            ToastManager.instance.showSuccess('加入成功！');
            this._connectWebSocket();
            this._renderRoomInfo();
            this._renderPlayerSlots();
        } catch (err: any) {
            if (err && err.error && err.error.includes('full')) {
                ToastManager.instance.showError('房间已满，请选择其他房间');
                this.scheduleOnce(() => {
                    SceneManager.instance.slideToScene('LobbyScene', 'left', 0.2);
                }, 2);
            } else {
                ToastManager.instance.showError('网络错误，请重试');
            }
        } finally {
            this._isJoining = false;
            this._updateJoinButton();
        }
    }

    private _connectWebSocket() {
        const baseUrl = HttpManager.instance.getBaseUrl();
        const wsUrl = baseUrl.replace(/^http/, 'ws') + '/ws';
        const token = HttpManager.instance.getToken();
        WebSocketManager.instance.connect(wsUrl, token);

        this._onPlayerJoinedCb = this._onPlayerJoined.bind(this);
        this._onPlayerLeftCb = this._onPlayerLeft.bind(this);
        this._onRoomStatusChangedCb = this._onRoomStatusChanged.bind(this);
        this._onRoomClosedCb = this._onRoomClosed.bind(this);

        WebSocketManager.instance.on('player_joined', this._onPlayerJoinedCb);
        WebSocketManager.instance.on('player_left', this._onPlayerLeftCb);
        WebSocketManager.instance.on('room_status_changed', this._onRoomStatusChangedCb);
        WebSocketManager.instance.on('room_closed', this._onRoomClosedCb);

        this._onGameStartCb = (event: any) => {
            if (event.data) {
                (window as any).__gameStartData = event.data as GameStartData;
                (window as any).__localPlayerId = AuthManager.instance.userId;
                SceneManager.instance.fadeToScene('BattleScene', 0.5);
            }
        };
        WebSocketManager.instance.on('game_start', this._onGameStartCb);
    }

    private _onPlayerJoined(event: RoomEvent) {
        if (event.data.current_players != null) {
            this._roomData!.current_players = event.data.current_players;
        }
        this._renderRoomInfo();
        this._renderPlayerSlots();
        ToastManager.instance.show('新玩家加入');
    }

    private _onPlayerLeft(event: RoomEvent) {
        if (event.data.current_players != null) {
            this._roomData!.current_players = event.data.current_players;
        }
        this._renderRoomInfo();
        this._renderPlayerSlots();
    }

    private _onRoomStatusChanged(event: RoomEvent) {
        if (event.data.status) {
            this._roomData!.status = event.data.status as RoomResponse['status'];
        }
        this._renderRoomInfo();
        this._updateJoinButton();
    }

    private _onRoomClosed(_event: RoomEvent) {
        ToastManager.instance.showError('房间已关闭');
        this.scheduleOnce(() => {
            SceneManager.instance.slideToScene('LobbyScene', 'left', 0.2);
        }, 2);
    }

    private async _onStartGame() {
        try {
            LoadingOverlay.instance.show();
            await HttpManager.instance.request('POST', `/api/rooms/${this._roomId}/start`);
        } catch (err: any) {
            if (err && err.error) {
                ToastManager.instance.showError(err.error);
            } else {
                ToastManager.instance.showError('开始游戏失败');
            }
        } finally {
            LoadingOverlay.instance.hide();
        }
    }

    private _onBackClick() {
        SceneManager.instance.slideToScene('LobbyScene', 'left', 0.2);
    }

    onDestroy() {
        if (this._onPlayerJoinedCb) {
            WebSocketManager.instance.off('player_joined', this._onPlayerJoinedCb);
        }
        if (this._onPlayerLeftCb) {
            WebSocketManager.instance.off('player_left', this._onPlayerLeftCb);
        }
        if (this._onRoomStatusChangedCb) {
            WebSocketManager.instance.off('room_status_changed', this._onRoomStatusChangedCb);
        }
        if (this._onRoomClosedCb) {
            WebSocketManager.instance.off('room_closed', this._onRoomClosedCb);
        }
        if (this._onGameStartCb) {
            WebSocketManager.instance.off('game_start', this._onGameStartCb);
        }
    }
}
