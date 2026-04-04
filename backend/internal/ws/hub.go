package ws

import (
	"context"
	"encoding/json"
	"log"
	"sync"
	"time"

	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gongxu/wechat-backend/internal/game"
	"github.com/gongxu/wechat-backend/pkg/models"
)

type Hub struct {
	clients     map[*Client]bool
	broadcast   chan []byte
	register    chan *Client
	unregister  chan *Client
	mu          sync.RWMutex
	broadcaster *RoomBroadcaster
	gameManager *game.GameManager
}

func NewHub() *Hub {
	return &Hub{
		clients:     make(map[*Client]bool),
		broadcast:   make(chan []byte, 256),
		register:    make(chan *Client),
		unregister:  make(chan *Client),
		broadcaster: NewRoomBroadcaster(),
	}
}

func (h *Hub) Run() {
	for {
		select {
		case client := <-h.register:
			h.mu.Lock()
			h.clients[client] = true
			h.mu.Unlock()

		case client := <-h.unregister:
			h.mu.Lock()
			if _, ok := h.clients[client]; ok {
				delete(h.clients, client)
				close(client.send)
			}
			h.mu.Unlock()

		case message := <-h.broadcast:
			h.mu.RLock()
			for client := range h.clients {
				select {
				case client.send <- message:
				default:
					go func(c *Client) {
						h.unregister <- c
					}(client)
				}
			}
			h.mu.RUnlock()
		}
	}
}

func (h *Hub) Broadcast(message []byte) {
	h.broadcast <- message
}

func (h *Hub) Register(client *Client) {
	h.register <- client
}

func (h *Hub) Unregister(client *Client) {
	h.unregister <- client
}

func (h *Hub) ClientCount() int {
	h.mu.RLock()
	defer h.mu.RUnlock()
	return len(h.clients)
}

func (h *Hub) GetBroadcaster() *RoomBroadcaster {
	return h.broadcaster
}

func (h *Hub) SetGameManager(gm *game.GameManager) {
	h.gameManager = gm
}

func (h *Hub) GetGameManager() *game.GameManager {
	return h.gameManager
}

func (h *Hub) HandleMessage(client *Client, message []byte) {
	var msg struct {
		Type string `json:"type"`
	}
	if err := json.Unmarshal(message, &msg); err != nil {
		return
	}

	switch msg.Type {
	case "subscribe_room":
		var subscribeMsg struct {
			Type string `json:"type"`
			Data struct {
				RoomID int64 `json:"room_id"`
			} `json:"data"`
		}
		if err := json.Unmarshal(message, &subscribeMsg); err != nil {
			return
		}

		roomID := subscribeMsg.Data.RoomID
		if roomID <= 0 || !h.canSubscribeRoom(client.userID, roomID) {
			client.SendJSON(map[string]any{
				"type": "room_subscribe_failed",
				"data": map[string]any{
					"room_id": roomID,
				},
			})
			return
		}

		if client.roomID > 0 && client.roomID != roomID {
			h.broadcaster.Unsubscribe(client.roomID, client)
		}

		client.SetRoomID(roomID)
		h.broadcaster.Subscribe(roomID, client)
		client.SendJSON(map[string]any{
			"type": "room_subscribed",
			"data": map[string]any{
				"room_id": roomID,
			},
		})
	case "unsubscribe_room":
		if client.roomID > 0 {
			roomID := client.roomID
			h.broadcaster.Unsubscribe(roomID, client)
			client.SetRoomID(0)
			client.SendJSON(map[string]any{
				"type": "room_unsubscribed",
				"data": map[string]any{
					"room_id": roomID,
				},
			})
		}
	case "frame_input":
		if h.gameManager != nil && client.userID > 0 {
			var inputMsg struct {
				Type string           `json:"type"`
				Data game.PlayerInput `json:"data"`
			}
			if err := json.Unmarshal(message, &inputMsg); err != nil {
				return
			}
			inputMsg.Data.PlayerID = client.userID
			h.gameManager.HandleInput(client.userID, inputMsg.Data)
		}
	case "player_dead":
		if h.gameManager != nil && client.userID > 0 {
			var deadMsg struct {
				Type string `json:"type"`
				Data struct {
					KillerID int64 `json:"killer_id"`
					FrameID  int   `json:"frame_id"`
				} `json:"data"`
			}
			if err := json.Unmarshal(message, &deadMsg); err != nil {
				return
			}
			h.gameManager.NotifyPlayerDead(client.userID, deadMsg.Data.KillerID, deadMsg.Data.FrameID)
		}
	default:
		h.Broadcast(message)
	}
}

func (h *Hub) canSubscribeRoom(userID, roomID int64) bool {
	playerIDs, err := db.GetRoomService().GetRoomPlayerIDs(context.Background(), roomID)
	if err != nil {
		return false
	}

	for _, playerID := range playerIDs {
		if playerID == userID {
			return true
		}
	}

	return false
}

func (h *Hub) HandleDisconnect(client *Client) {
	if client == nil || client.roomID <= 0 || client.userID <= 0 {
		return
	}

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	roomID := client.roomID
	userID := client.userID

	if err := db.GetRoomService().LeaveRoom(ctx, roomID, userID); err != nil {
		return
	}

	room, err := db.GetRoomService().GetRoom(ctx, roomID)
	h.FinalizeRoomAfterPlayerLeft(ctx, roomID, userID, room, err)

	h.broadcaster.Unsubscribe(roomID, client)
	client.SetRoomID(0)
}

func (h *Hub) FinalizeRoomAfterPlayerLeft(ctx context.Context, roomID int64, playerID int64, room *models.Room, roomErr error) {
	if roomErr != nil {
		if h.gameManager != nil {
			h.gameManager.StopGame(roomID)
		}
		h.broadcaster.BroadcastRoomClosed(roomID)
		return
	}

	h.broadcaster.BroadcastPlayerLeft(roomID, playerID, room.CurrentPlayers)

	switch room.Status {
	case models.RoomStatusPlaying:
		if h.gameManager != nil {
			h.gameManager.StopGame(roomID)
		}
		if err := db.GetRoomService().UpdateRoomStatus(ctx, roomID, models.RoomStatusWaiting); err != nil {
			log.Printf("room leave recovery update failed: room_id=%d err=%v", roomID, err)
			return
		}
		h.broadcaster.BroadcastRoomStatusChanged(roomID, models.RoomStatusWaiting)
	case models.RoomStatusFinished:
		if h.gameManager != nil {
			h.gameManager.StopGame(roomID)
		}
		h.broadcaster.BroadcastRoomClosed(roomID)
	}
}
