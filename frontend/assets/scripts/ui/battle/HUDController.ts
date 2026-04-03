import { _decorator, Component, Node, Label, Prefab, instantiate, Vec3 } from 'cc';
import { HPBar } from './HPBar';
import { DamageNumber } from './DamageNumber';
import { GameConfig } from '../../game/GameConfig';
import { fpToFloat } from '../../math/FixedPoint';
const { ccclass, property } = _decorator;

@ccclass('HUDController')
export class HUDController extends Component {
    @property(HPBar) selfHPBar: HPBar = null!;
    @property([HPBar]) opponentHPBars: HPBar[] = [];
    @property(Label) timerLabel: Label = null!;
    @property(Node) damageNumberContainer: Node = null!;
    @property(Prefab) damageNumberPrefab: Prefab = null!;

    private _localPlayerId: number = 0;
    private _playerIdToHPBar: Map<number, HPBar> = new Map();
    private _remainingFrames: number = GameConfig.MAX_FRAMES;

    initHUD(localPlayerId: number, playerIds: number[]): void {
        this._localPlayerId = localPlayerId;
        this._remainingFrames = GameConfig.MAX_FRAMES;

        this.selfHPBar.setMaxHP(GameConfig.PLAYER_HP);
        this._playerIdToHPBar.set(localPlayerId, this.selfHPBar);

        let opIdx = 0;
        for (const pid of playerIds) {
            if (pid === localPlayerId) continue;
            if (opIdx < this.opponentHPBars.length) {
                this.opponentHPBars[opIdx].setMaxHP(GameConfig.PLAYER_HP);
                this._playerIdToHPBar.set(pid, this.opponentHPBars[opIdx]);
                opIdx++;
            }
        }

        this._updateTimer();
    }

    updateFrame(currentFrame: number, playerHPs: Map<number, number>): void {
        this._remainingFrames = GameConfig.MAX_FRAMES - currentFrame;
        this._updateTimer();

        for (const [pid, hp] of playerHPs) {
            const bar = this._playerIdToHPBar.get(pid);
            if (bar) bar.setHP(hp);
        }
    }

    showDamage(targetId: number, damage: number, worldX: number, worldY: number, type: 'normal' | 'critical' | 'blocked'): void {
        if (!this.damageNumberPrefab) return;
        const node = instantiate(this.damageNumberPrefab);
        this.damageNumberContainer.addChild(node);

        node.setPosition(fpToFloat(worldX), fpToFloat(worldY) + 30, 0);

        const dmgNum = node.getComponent(DamageNumber);
        if (dmgNum) dmgNum.show(damage, type);
    }

    _updateTimer(): void {
        const totalSeconds = Math.ceil(this._remainingFrames / GameConfig.LOGIC_FPS);
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        this.timerLabel.string = `${minutes}:${seconds.toString().padStart(2, '0')}`;
    }
}
