package api

import (
	"bytes"
	"context"
	"encoding/json"
	"log"
	"net/http"
	"time"

	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gongxu/wechat-backend/internal/game"
	"github.com/gongxu/wechat-backend/internal/ws"
	"github.com/gongxu/wechat-backend/pkg/models"
)

const apiRequestTimeout = 8 * time.Second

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
	if db.DB == nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "degraded"})
		return
	}
	if err := db.DB.Ping(); err != nil {
		w.WriteHeader(http.StatusServiceUnavailable)
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "degraded"})
		return
	}
	_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
}

type bufferedResponseWriter struct {
	header     http.Header
	body       bytes.Buffer
	statusCode int
}

func newBufferedResponseWriter() *bufferedResponseWriter {
	return &bufferedResponseWriter{
		header:     make(http.Header),
		statusCode: http.StatusOK,
	}
}

func (w *bufferedResponseWriter) Header() http.Header {
	return w.header
}

func (w *bufferedResponseWriter) WriteHeader(statusCode int) {
	w.statusCode = statusCode
}

func (w *bufferedResponseWriter) Write(data []byte) (int, error) {
	return w.body.Write(data)
}

func (w *bufferedResponseWriter) FlushTo(dst http.ResponseWriter) {
	headers := dst.Header()
	for key := range headers {
		headers.Del(key)
	}
	for key, values := range w.header {
		for _, value := range values {
			headers.Add(key, value)
		}
	}
	dst.WriteHeader(w.statusCode)
	_, _ = dst.Write(w.body.Bytes())
}

type statusResponseWriter struct {
	http.ResponseWriter
	statusCode int
}

func newStatusResponseWriter(w http.ResponseWriter) *statusResponseWriter {
	return &statusResponseWriter{
		ResponseWriter: w,
		statusCode:     http.StatusOK,
	}
}

func (w *statusResponseWriter) WriteHeader(statusCode int) {
	w.statusCode = statusCode
	w.ResponseWriter.WriteHeader(statusCode)
}

func (w *statusResponseWriter) Write(data []byte) (int, error) {
	if w.statusCode == 0 {
		w.statusCode = http.StatusOK
	}
	return w.ResponseWriter.Write(data)
}

func withAPILogging(handler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		startedAt := time.Now()
		recorder := newStatusResponseWriter(w)
		handler.ServeHTTP(recorder, r)
		log.Printf("api request method=%s path=%s status=%d duration=%s remote=%s",
			r.Method,
			r.URL.Path,
			recorder.statusCode,
			time.Since(startedAt).Round(time.Millisecond),
			r.RemoteAddr,
		)
	})
}

func withAPITimeout(handler http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		ctx, cancel := context.WithTimeout(r.Context(), apiRequestTimeout)
		defer cancel()

		done := make(chan *bufferedResponseWriter, 1)
		panicChan := make(chan any, 1)

		go func() {
			recorder := newBufferedResponseWriter()
			defer func() {
				if recovered := recover(); recovered != nil {
					panicChan <- recovered
				}
			}()
			handler.ServeHTTP(recorder, r.WithContext(ctx))
			done <- recorder
		}()

		select {
		case recorder := <-done:
			recorder.FlushTo(w)
		case recovered := <-panicChan:
			panic(recovered)
		case <-ctx.Done():
			log.Printf("api timeout method=%s path=%s timeout=%s", r.Method, r.URL.Path, apiRequestTimeout)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusGatewayTimeout)
			_ = json.NewEncoder(w).Encode(ErrorResponse{Error: "request timeout"})
		}
	})
}

func withAPIMiddleware(handler http.HandlerFunc) http.Handler {
	return withAPILogging(withAPITimeout(handler))
}

type roomCleanupStore interface {
	GetRoom(ctx context.Context, roomID int64) (*models.Room, error)
	UpdateRoomStatus(ctx context.Context, roomID int64, status string) error
}

type roomCleanupBroadcaster interface {
	BroadcastRoomClosed(roomID int64)
	BroadcastRoomStatusChanged(roomID int64, status string)
}

type roomGameStopper interface {
	StopGame(roomID int64)
}

func cleanupRoomAfterGame(ctx context.Context, roomID int64, store roomCleanupStore, broadcaster roomCleanupBroadcaster, gm roomGameStopper) {
	if gm != nil {
		defer gm.StopGame(roomID)
	}

	if store == nil || broadcaster == nil {
		return
	}

	room, err := store.GetRoom(ctx, roomID)
	if err != nil {
		broadcaster.BroadcastRoomClosed(roomID)
		return
	}

	if room.CurrentPlayers <= 0 || room.Status == models.RoomStatusFinished {
		broadcaster.BroadcastRoomClosed(roomID)
		return
	}

	if room.Status != models.RoomStatusPlaying {
		return
	}

	if err := store.UpdateRoomStatus(ctx, roomID, models.RoomStatusWaiting); err != nil {
		log.Printf("game cleanup update room status failed: room_id=%d err=%v", roomID, err)
		return
	}

	broadcaster.BroadcastRoomStatusChanged(roomID, models.RoomStatusWaiting)
}

func RegisterRoutes(mux *http.ServeMux, hub *ws.Hub, appID, appSecret string) {
	broadcaster := hub.GetBroadcaster()
	var gm *game.GameManager
	broadcastFn := func(roomID int64, msgType string, data any) {
		broadcaster.BroadcastGameEvent(roomID, msgType, data)
		if msgType == "game_over" {
			go func() {
				ctx, cancel := context.WithTimeout(context.Background(), roomDBTimeout)
				defer cancel()
				cleanupRoomAfterGame(ctx, roomID, db.GetRoomService(), broadcaster, gm)
			}()
		}
	}
	gm = game.NewGameManager(broadcastFn)
	hub.SetGameManager(gm)

	mux.Handle("/api/health", withAPIMiddleware(HandleHealth))
	mux.Handle("/api/auth/login", withAPIMiddleware(HandleLogin(appID, appSecret)))
	mux.Handle("/api/rooms", withAPIMiddleware(HandleListRooms))
	mux.Handle("POST /api/rooms", withAPIMiddleware(RequireAuth(HandleCreateRoom)))
	mux.Handle("GET /api/rooms/{id}", withAPIMiddleware(HandleGetRoom))
	mux.Handle("POST /api/rooms/{id}/join", withAPIMiddleware(RequireAuth(HandleJoinRoom(hub))))
	mux.Handle("POST /api/rooms/{id}/leave", withAPIMiddleware(RequireAuth(HandleLeaveRoom(hub))))
	mux.Handle("PATCH /api/rooms/{id}/status", withAPIMiddleware(RequireAuth(HandleUpdateRoomStatus)))
	mux.Handle("POST /api/rooms/{id}/start", withAPIMiddleware(RequireAuth(HandleStartGame(hub))))
	mux.HandleFunc("/ws", ws.HandleWebSocket(hub))
}
