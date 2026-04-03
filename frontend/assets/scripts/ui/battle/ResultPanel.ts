import { _decorator, Component, Node, Label, Color, tween, Vec3, UIOpacity } from 'cc';
import { SceneManager } from '../../managers/SceneManager';
import { GameConfig } from '../../game/GameConfig';
const { ccclass, property } = _decorator;

@ccclass('ResultPanel')
export class ResultPanel extends Component {
    @property(Label) titleLabel: Label = null!;
    @property(Node) rankingsContainer: Node = null!;
    @property([Node]) rankRows: Node[] = [];
    @property(Node) btnReturnLobby: Node = null!;
    @property(Label) btnReturnLabel: Label = null!;

    private _localPlayerId: number = 0;

    show(winnerId: number | null, players: any[], localPlayerId: number): void {
        this._localPlayerId = localPlayerId;
        this.node.active = true;

        const bgOpacity = this.node.getComponent(UIOpacity) || this.node.addComponent(UIOpacity);
        bgOpacity.opacity = 0;
        tween(bgOpacity).to(0.5, { opacity: 255 }).start();

        if (winnerId === localPlayerId) {
            this.titleLabel.string = '胜利！';
            this.titleLabel.color = new Color(78, 205, 196);
        } else if (winnerId === null) {
            this.titleLabel.string = '平局';
            this.titleLabel.color = new Color(250, 173, 20);
        } else {
            this.titleLabel.string = '失败';
            this.titleLabel.color = new Color(255, 71, 87);
        }

        this.titleLabel.node.setScale(0, 0, 1);
        tween(this.titleLabel.node)
            .to(0.4, { scale: new Vec3(1.2, 1.2, 1) }, { easing: 'backOut' })
            .to(0.15, { scale: new Vec3(1, 1, 1) })
            .start();

        for (let i = 0; i < this.rankRows.length; i++) {
            if (i < players.length) {
                this.rankRows[i].active = true;
                const player = players[i];

                const rankLabel = this.rankRows[i].getChildByName('RankLabel')?.getComponent(Label);
                const nameLabel = this.rankRows[i].getChildByName('NameLabel')?.getComponent(Label);
                const damageLabel = this.rankRows[i].getChildByName('DamageLabel')?.getComponent(Label);
                const timeLabel = this.rankRows[i].getChildByName('TimeLabel')?.getComponent(Label);

                if (rankLabel) {
                    rankLabel.string = `#${player.rank}`;
                    if (player.rank === 1) rankLabel.color = new Color(78, 205, 196);
                    else if (player.rank === 2) rankLabel.color = new Color(255, 255, 255);
                    else rankLabel.color = new Color(153, 153, 153);
                }
                if (nameLabel) nameLabel.string = `玩家${player.playerId}`;
                if (damageLabel) damageLabel.string = `${player.damageDealt}`;
                if (timeLabel) {
                    const totalSeconds = Math.floor(player.survivalTime / GameConfig.LOGIC_FPS);
                    const m = Math.floor(totalSeconds / 60);
                    const s = totalSeconds % 60;
                    timeLabel.string = `${m}:${s.toString().padStart(2, '0')}`;
                }
            } else {
                this.rankRows[i].active = false;
            }
        }

        this.btnReturnLobby.active = false;
        this.scheduleOnce(() => {
            this.btnReturnLobby.active = true;
            const btnOpacity = this.btnReturnLobby.getComponent(UIOpacity) || this.btnReturnLobby.addComponent(UIOpacity);
            btnOpacity.opacity = 0;
            tween(btnOpacity).to(0.3, { opacity: 255 }).start();
        }, 1.0);

        this.btnReturnLabel.string = '返回大厅';
        this.btnReturnLobby.on(Node.EventType.TOUCH_END, this._onReturnLobby, this);
    }

    hide(): void {
        this.node.active = false;
    }

    private _onReturnLobby(): void {
        SceneManager.instance.fadeToScene('LobbyScene', 0.3);
    }

    onDestroy() {
        this.btnReturnLobby.off(Node.EventType.TOUCH_END, this._onReturnLobby, this);
    }
}
