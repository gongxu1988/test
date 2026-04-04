package game

import (
	"crypto/rand"
	"encoding/binary"
	"fmt"
	"sync"
)

var spawnPositions = [][2]int{
	{360000, 1020000},
	{2200000, 1020000},
	{760000, 420000},
	{1800000, 420000},
}

var weaponRotation = []struct {
	roleKey   string
	weaponKey string
}{
	{roleKey: "warrior", weaponKey: "sword"},
	{roleKey: "mage", weaponKey: "wand"},
	{roleKey: "archer", weaponKey: "bow"},
	{roleKey: "warrior", weaponKey: "sword"},
}

type GameManager struct {
	mu           sync.RWMutex
	sessions     map[int64]*GameSession
	playerToRoom map[int64]int64
	broadcastFn  func(roomID int64, msgType string, data any)
}

func NewGameManager(broadcastFn func(int64, string, any)) *GameManager {
	return &GameManager{
		sessions:     make(map[int64]*GameSession),
		playerToRoom: make(map[int64]int64),
		broadcastFn:  broadcastFn,
	}
}

func (gm *GameManager) StartGame(roomID int64, playerIDs []int64) error {
	gm.mu.Lock()
	defer gm.mu.Unlock()

	if _, exists := gm.sessions[roomID]; exists {
		return fmt.Errorf("game already running for room %d", roomID)
	}

	seed := generateSeed()
	session := NewGameSession(roomID, playerIDs, seed, gm.broadcastFn)
	gm.sessions[roomID] = session

	for _, pid := range playerIDs {
		gm.playerToRoom[pid] = roomID
	}

	players := make([]map[string]any, len(playerIDs))
	for i, pid := range playerIDs {
		pos := spawnPositions[i%len(spawnPositions)]
		loadout := weaponRotation[i%len(weaponRotation)]
		players[i] = map[string]any{
			"id":         pid,
			"spawn_x":    pos[0],
			"spawn_y":    pos[1],
			"role_key":   loadout.roleKey,
			"weapon_key": loadout.weaponKey,
		}
	}

	gm.broadcastFn(roomID, "game_start", map[string]any{
		"seed":       seed,
		"players":    players,
		"map_width":  2560000,
		"map_height": 1440000,
	})

	session.Start()
	return nil
}

func (gm *GameManager) StopGame(roomID int64) {
	gm.mu.Lock()
	defer gm.mu.Unlock()

	session, ok := gm.sessions[roomID]
	if !ok {
		return
	}

	session.Stop()

	for _, pid := range session.playerIDs {
		delete(gm.playerToRoom, pid)
	}
	delete(gm.sessions, roomID)
}

func (gm *GameManager) HandleInput(playerID int64, input PlayerInput) error {
	gm.mu.RLock()
	roomID, ok := gm.playerToRoom[playerID]
	if !ok {
		gm.mu.RUnlock()
		return fmt.Errorf("player %d not in any game", playerID)
	}
	session := gm.sessions[roomID]
	gm.mu.RUnlock()

	if session == nil {
		return fmt.Errorf("session not found for room %d", roomID)
	}

	session.ReceiveInput(playerID, input)
	return nil
}

func (gm *GameManager) NotifyPlayerDead(playerID int64, killerID int64, frameID int) error {
	gm.mu.RLock()
	roomID, ok := gm.playerToRoom[playerID]
	if !ok {
		gm.mu.RUnlock()
		return fmt.Errorf("player %d not in any game", playerID)
	}
	session := gm.sessions[roomID]
	gm.mu.RUnlock()

	if session == nil {
		return fmt.Errorf("session not found for room %d", roomID)
	}

	gm.broadcastFn(roomID, "player_dead", map[string]any{
		"player_id": playerID,
		"killer_id": killerID,
		"frame_id":  frameID,
	})

	alive := 0
	session.mu.Lock()
	for range session.playerIDs {
		alive++
	}
	session.mu.Unlock()

	// In a real implementation we'd track dead players; for now broadcast only
	_ = alive
	return nil
}

func (gm *GameManager) GetSessionForReconnect(playerID int64) (*GameSession, error) {
	gm.mu.RLock()
	defer gm.mu.RUnlock()

	roomID, ok := gm.playerToRoom[playerID]
	if !ok {
		return nil, fmt.Errorf("player %d not in any game", playerID)
	}
	session, ok := gm.sessions[roomID]
	if !ok {
		return nil, fmt.Errorf("session not found for room %d", roomID)
	}
	return session, nil
}

func generateSeed() int64 {
	var buf [8]byte
	_, _ = rand.Read(buf[:])
	return int64(binary.LittleEndian.Uint64(buf[:]))
}
