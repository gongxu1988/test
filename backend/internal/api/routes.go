package api

import (
	"encoding/json"
	"log"
	"net/http"

	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gongxu/wechat-backend/internal/game"
	"github.com/gongxu/wechat-backend/internal/ws"
)

type LoginRequest struct {
	Code string `json:"code"`
}

type LoginResponse struct {
	Token  string `json:"token"`
	UserID int64  `json:"user_id"`
}

func HandleLogin(appID, appSecret string) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		var req LoginRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			http.Error(w, "invalid request", http.StatusBadRequest)
			return
		}
		if req.Code == "" {
			http.Error(w, "missing login code", http.StatusBadRequest)
			return
		}

		session, err := auth.ExchangeCodeForSession(req.Code, appID, appSecret)
		if err != nil {
			log.Printf("login exchange failed: %v", err)
			http.Error(w, "failed to exchange code", http.StatusInternalServerError)
			return
		}

		user, err := db.GetUserByOpenID(session.OpenID)
		if err != nil {
			user, err = db.CreateUser(session.OpenID, "", "")
			if err != nil {
				log.Printf("login create user failed: openid=%s err=%v", session.OpenID, err)
				http.Error(w, "failed to create user", http.StatusInternalServerError)
				return
			}
		}

		token, err := auth.GenerateToken(user.OpenID)
		if err != nil {
			log.Printf("login generate token failed: openid=%s err=%v", user.OpenID, err)
			http.Error(w, "failed to generate token", http.StatusInternalServerError)
			return
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(LoginResponse{Token: token, UserID: user.ID})
	}
}

func HandleHealth(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	if err := db.DB.Ping(); err != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		json.NewEncoder(w).Encode(map[string]string{"status": "degraded"})
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

func RegisterRoutes(mux *http.ServeMux, hub *ws.Hub, appID, appSecret string) {
	broadcaster := hub.GetBroadcaster()
	broadcastFn := func(roomID int64, msgType string, data any) {
		broadcaster.BroadcastGameEvent(roomID, msgType, data)
	}
	gm := game.NewGameManager(broadcastFn)
	hub.SetGameManager(gm)

	mux.HandleFunc("/api/health", HandleHealth)
	mux.HandleFunc("/api/auth/login", HandleLogin(appID, appSecret))
	mux.HandleFunc("/api/rooms", HandleListRooms)
	mux.HandleFunc("POST /api/rooms", RequireAuth(HandleCreateRoom))
	mux.HandleFunc("GET /api/rooms/{id}", HandleGetRoom)
	mux.HandleFunc("POST /api/rooms/{id}/join", RequireAuth(HandleJoinRoom(hub)))
	mux.HandleFunc("POST /api/rooms/{id}/leave", RequireAuth(HandleLeaveRoom(hub)))
	mux.HandleFunc("PATCH /api/rooms/{id}/status", RequireAuth(HandleUpdateRoomStatus))
	mux.HandleFunc("POST /api/rooms/{id}/start", RequireAuth(HandleStartGame(hub)))
	mux.HandleFunc("/ws", ws.HandleWebSocket(hub))
}
