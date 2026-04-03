import { _decorator, Component, Node, Label, ScrollView, Prefab, instantiate, tween, UIOpacity, Vec3 } from 'cc';
import { RoomResponse } from '../../models/ApiTypes';
import { HttpManager } from '../../managers/HttpManager';
import { SceneManager } from '../../managers/SceneManager';
import { ToastManager } from '../common/ToastManager';
import { RoomCardItem } from './RoomCardItem';
const { ccclass, property } = _decorator;

@ccclass('LobbyController')
export class LobbyController extends Component {
    @property(ScrollView)
    roomScrollView: ScrollView = null!;

    @property(Node)
    contentNode: Node = null!;

    @property(Prefab)
    roomCardPrefab: Prefab = null!;

    @property(Node)
    emptyState: Node = null!;

    @property(Node)
    loadingState: Node = null!;

    @property(Node)
    errorState: Node = null!;

    @property(Node)
    btnCreateRoom: Node = null!;

    @property(Node)
    btnRetry: Node = null!;

    @property(Label)
    roomCountLabel: Label = null!;

    @property(Label)
    sectionTitle: Label = null!;

    private _page: number = 1;
    private _pageSize: number = 20;
    private _isLoading: boolean = false;
    private _hasMore: boolean = true;
    private _totalLoaded: number = 0;

    onLoad() {
        this._switchState('loading');

        this.roomScrollView.node.on('scroll-to-bottom', this._onScrollToBottom, this);
        this.btnRetry.on(Node.EventType.TOUCH_END, this._onRetryClick, this);
        this.btnCreateRoom.on(Node.EventType.TOUCH_END, this._onCreateRoomClick, this);

        this._registerButtonAnim(this.btnCreateRoom);
        this._registerButtonAnim(this.btnRetry);

        this._loadRooms();
    }

    private _registerButtonAnim(btn: Node) {
        btn.on(Node.EventType.TOUCH_START, () => {
            tween(btn).to(0.1, { scale: new Vec3(0.95, 0.95, 1) }).start();
        });
        btn.on(Node.EventType.TOUCH_END, () => {
            tween(btn).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
        });
        btn.on(Node.EventType.TOUCH_CANCEL, () => {
            tween(btn).to(0.1, { scale: new Vec3(1, 1, 1) }).start();
        });
    }

    private async _loadRooms() {
        if (this._isLoading || !this._hasMore) return;
        this._isLoading = true;

        try {
            const rooms = await HttpManager.instance.request<RoomResponse[]>(
                'GET',
                `/api/rooms?page=${this._page}&page_size=${this._pageSize}`
            );

            if (this._page === 1) {
                this._switchState('content');
            }

            for (let i = 0; i < rooms.length; i++) {
                const node = instantiate(this.roomCardPrefab);
                const cardItem = node.getComponent(RoomCardItem)!;
                cardItem.setData(rooms[i]);
                cardItem.setClickCallback((roomId: number) => {
                    this._navigateToRoomDetail(roomId);
                });
                this.contentNode.addChild(node);

                const uiOpacity = node.getComponent(UIOpacity) || node.addComponent(UIOpacity);
                uiOpacity.opacity = 0;
                node.setPosition(node.position.x, node.position.y - 30, node.position.z);

                tween(uiOpacity)
                    .delay(i * 0.05)
                    .to(0.2, { opacity: 255 })
                    .start();
                tween(node)
                    .delay(i * 0.05)
                    .to(0.2, { position: new Vec3(node.position.x, node.position.y + 30, node.position.z) }, { easing: 'quadOut' })
                    .start();
            }

            this._totalLoaded += rooms.length;
            this._hasMore = rooms.length === this._pageSize;
            this._page++;

            this.roomCountLabel.string = `共 ${this._totalLoaded} 个房间`;

            if (this._totalLoaded === 0) {
                this._switchState('empty');
            } else {
                this._switchState('content');
            }
        } catch (err) {
            if (this._page === 1) {
                this._switchState('error');
            } else {
                ToastManager.instance.showError('加载失败，请稍后重试');
            }
        } finally {
            this._isLoading = false;
        }
    }

    private _onScrollToBottom() {
        this._loadRooms();
    }

    private _onRetryClick() {
        this._page = 1;
        this._hasMore = true;
        this._totalLoaded = 0;
        this.contentNode.removeAllChildren();
        this._switchState('loading');
        this._loadRooms();
    }

    private _onCreateRoomClick() {
        ToastManager.instance.show('创建房间功能开发中');
    }

    private _navigateToRoomDetail(roomId: number) {
        (window as any).__currentRoomId = roomId;
        SceneManager.instance.slideToScene('RoomDetailScene', 'right', 0.25);
    }

    private _switchState(state: 'loading' | 'empty' | 'error' | 'content') {
        this.loadingState.active = state === 'loading';
        this.emptyState.active = state === 'empty';
        this.errorState.active = state === 'error';
        this.contentNode.active = state === 'content';
        this.roomScrollView.node.active = state === 'content';
    }
}
