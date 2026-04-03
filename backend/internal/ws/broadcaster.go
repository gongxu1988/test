package ws

import (
	"encoding/json"
	"sync"
	"time"
)

type RoomEvent struct {
	Type      string    `json:"type"`
	Timestamp time.Time `json:"timestamp"`
	Data      any       `json:"data"`
}

type RoomBroadcaster struct {
	mu      sync.RWMutex
	clients map[int64]map[*Client]bool
}

func NewRoomBroadcaster() *RoomBroadcaster {
	return &RoomBroadcaster{
		clients: make(map[int64]map[*Client]bool),
	}
}

func (rb *RoomBroadcaster) Subscribe(roomID int64, client *Client) {
	rb.mu.Lock()
	defer rb.mu.Unlock()

	if rb.clients[roomID] == nil {
		rb.clients[roomID] = make(map[*Client]bool)
	}
	rb.clients[roomID][client] = true
}

func (rb *RoomBroadcaster) Unsubscribe(roomID int64, client *Client) {
	rb.mu.Lock()
	defer rb.mu.Unlock()

	if room, ok := rb.clients[roomID]; ok {
		delete(room, client)
		if len(room) == 0 {
			delete(rb.clients, roomID)
		}
	}
}

func (rb *RoomBroadcaster) Broadcast(roomID int64, event RoomEvent) {
	rb.mu.RLock()
	clients := rb.clients[roomID]
	rb.mu.RUnlock()

	data, _ := json.Marshal(event)
	for client := range clients {
		select {
		case client.send <- data:
		default:
		}
	}
}

func (rb *RoomBroadcaster) BroadcastPlayerJoined(roomID int64, playerID int64, currentPlayers int) {
	rb.Broadcast(roomID, RoomEvent{
		Type:      "player_joined",
		Timestamp: time.Now(),
		Data: map[string]any{
			"player_id":       playerID,
			"current_players": currentPlayers,
		},
	})
}

func (rb *RoomBroadcaster) BroadcastPlayerLeft(roomID int64, playerID int64, currentPlayers int) {
	rb.Broadcast(roomID, RoomEvent{
		Type:      "player_left",
		Timestamp: time.Now(),
		Data: map[string]any{
			"player_id":       playerID,
			"current_players": currentPlayers,
		},
	})
}

func (rb *RoomBroadcaster) BroadcastRoomStatusChanged(roomID int64, status string) {
	rb.Broadcast(roomID, RoomEvent{
		Type:      "room_status_changed",
		Timestamp: time.Now(),
		Data: map[string]any{
			"status": status,
		},
	})
}

func (rb *RoomBroadcaster) BroadcastRoomClosed(roomID int64) {
	rb.Broadcast(roomID, RoomEvent{
		Type:      "room_closed",
		Timestamp: time.Now(),
		Data:      map[string]any{},
	})
}

func (rb *RoomBroadcaster) BroadcastGameEvent(roomID int64, eventType string, data any) {
	rb.Broadcast(roomID, RoomEvent{
		Type:      eventType,
		Timestamp: time.Now(),
		Data:      data,
	})
}
