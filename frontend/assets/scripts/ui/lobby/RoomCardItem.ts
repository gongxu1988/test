import { _decorator, Component, Node, Label, Color, Sprite, tween } from 'cc';
import { RoomResponse } from '../../models/ApiTypes';
import { TimeUtil } from '../../utils/TimeUtil';
const { ccclass, property } = _decorator;

@ccclass('RoomCardItem')
export class RoomCardItem extends Component {
    @property(Label)
    roomName: Label = null!;

    @property(Label)
    ownerName: Label = null!;

    @property(Label)
    playerCount: Label = null!;

    @property(Label)
    createTime: Label = null!;

    @property(Label)
    statusLabel: Label = null!;

    @property(Node)
    statusTag: Node = null!;

    @property(Label)
    modeTag: Label = null!;

    @property(Node)
    ownerAvatar: Node = null!;

    private _roomData: RoomResponse | null = null;
    private _clickCallback: ((roomId: number) => void) | null = null;

    onLoad() {
        this.node.on(Node.EventType.TOUCH_END, this._onCardClick, this);

        this.node.on(Node.EventType.TOUCH_START, () => {
            const bg = this.node.getComponent(Sprite);
            if (bg) {
                tween(bg).to(0.1, { color: new Color(224, 242, 240, 255) }).start();
            }
        });

        this.node.on(Node.EventType.TOUCH_CANCEL, () => {
            const bg = this.node.getComponent(Sprite);
            if (bg) {
                tween(bg).to(0.1, { color: new Color(240, 249, 247, 255) }).start();
            }
        });
    }

    setData(data: RoomResponse) {
        this._roomData = data;
        this.roomName.string = data.name;
        this.ownerName.string = `房主: 玩家${data.owner_id}`;
        this.playerCount.string = `${data.current_players}/${data.max_players} 人`;
        this.createTime.string = TimeUtil.formatRelativeTime(data.created_at);
        this.modeTag.string = '经典模式';

        this._updateStatusTag(data.status);
    }

    setClickCallback(callback: (roomId: number) => void) {
        this._clickCallback = callback;
    }

    private _updateStatusTag(status: string) {
        const tagSprite = this.statusTag.getComponent(Sprite);
        switch (status) {
            case 'waiting':
                this.statusLabel.string = '等待中';
                if (tagSprite) tagSprite.color = new Color(78, 205, 196, 255);
                this.statusLabel.color = new Color(255, 255, 255, 255);
                break;
            case 'playing':
                this.statusLabel.string = '游戏中';
                if (tagSprite) tagSprite.color = new Color(250, 173, 20, 255);
                this.statusLabel.color = new Color(255, 255, 255, 255);
                break;
            case 'finished':
                this.statusLabel.string = '已结束';
                if (tagSprite) tagSprite.color = new Color(153, 153, 153, 255);
                this.statusLabel.color = new Color(255, 255, 255, 255);
                break;
        }
    }

    private _onCardClick() {
        if (this._roomData && this._clickCallback) {
            this._clickCallback(this._roomData.id);
        }
        const bg = this.node.getComponent(Sprite);
        if (bg) {
            tween(bg).to(0.1, { color: new Color(240, 249, 247, 255) }).start();
        }
    }
}
