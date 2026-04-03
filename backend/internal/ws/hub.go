package ws

import (
	"encoding/json"
	"sync"

	"github.com/gongxu/wechat-backend/internal/game"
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
