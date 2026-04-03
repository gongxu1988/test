import { _decorator, Component, Node, Label, Color } from 'cc';
const { ccclass, property } = _decorator;

@ccclass('PlayerSlotItem')
export class PlayerSlotItem extends Component {

    @property(Node) avatarNode: Node = null!;
    @property(Label) nicknameLabel: Label = null!;
    @property(Node) crownIcon: Node = null!;
    @property(Node) emptyBorder: Node = null!;
    @property(Label) emptyLabel: Label = null!;
    @property(Node) occupiedContent: Node = null!;
    @property(Node) emptyContent: Node = null!;

    setPlayerData(playerIndex: number, isOwner: boolean) {
        this.occupiedContent.active = true;
        this.emptyContent.active = false;

        this.nicknameLabel.string = `玩家${playerIndex}`;
        this.nicknameLabel.color = new Color(26, 26, 46);
        this.crownIcon.active = isOwner;
    }

    setEmpty() {
        this.occupiedContent.active = false;
        this.emptyContent.active = true;

        this.emptyLabel.string = '等待加入';
        this.emptyLabel.color = new Color(204, 204, 204);
    }
}
