package ws

import (
	"log"
	"net/http"
	"strings"

	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	ReadBufferSize:  1024,
	WriteBufferSize: 1024,
	CheckOrigin: func(r *http.Request) bool {
		return true
	},
}

func HandleWebSocket(hub *Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get("Authorization")
		if token == "" {
			token = r.URL.Query().Get("token")
		}

		if token == "" {
			http.Error(w, "missing token", http.StatusUnauthorized)
			return
		}

		token = strings.TrimPrefix(token, "Bearer ")

		if err := auth.ValidateToken(token); err != nil {
			http.Error(w, "invalid token", http.StatusUnauthorized)
			return
		}

		openid, err := auth.ExtractOpenID(token)
		if err != nil {
			http.Error(w, "failed to extract openid", http.StatusUnauthorized)
			return
		}

		user, err := db.GetUserByOpenID(openid)
		if err != nil {
			http.Error(w, "user not found", http.StatusUnauthorized)
			return
		}

		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			log.Printf("upgrade error: %v", err)
			return
		}

		client := NewClient(hub, conn, openid, user.ID)
		hub.Register(client)

		go client.WritePump()
		go client.ReadPump()
	}
}
