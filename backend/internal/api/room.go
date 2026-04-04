package api

import (
	"context"
	"encoding/json"
	"errors"
	"log"
	"net/http"
	"strconv"
	"time"

	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gongxu/wechat-backend/internal/ws"
	"github.com/gongxu/wechat-backend/pkg/models"
)

type CreateRoomRequest struct {
	Name       string `json:"name"`
	MaxPlayers int    `json:"max_players"`
}

type JoinRoomRequest struct {
	PlayerID int64 `json:"player_id"`
}

type RoomResponse struct {
	ID             int64  `json:"id"`
	Name           string `json:"name"`
	OwnerID        int64  `json:"owner_id"`
	MaxPlayers     int    `json:"max_players"`
	CurrentPlayers int    `json:"current_players"`
	Status         string `json:"status"`
	CreatedAt      string `json:"created_at"`
	UpdatedAt      string `json:"updated_at"`
}

type ErrorResponse struct {
	Error string `json:"error"`
}

const roomDBTimeout = 5 * time.Second

func writeJSONError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(ErrorResponse{Error: message})
}

func writeRoomServiceError(w http.ResponseWriter, operation string, err error) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled) {
		log.Printf("room api timeout operation=%s err=%v", operation, err)
		writeJSONError(w, http.StatusGatewayTimeout, "request timeout")
		return true
	}
	return false
}

func toRoomResponse(room *models.Room) RoomResponse {
	return RoomResponse{
		ID:             room.ID,
		Name:           room.Name,
		OwnerID:        room.OwnerID,
		MaxPlayers:     room.MaxPlayers,
		CurrentPlayers: room.CurrentPlayers,
		Status:         room.Status,
		CreatedAt:      room.CreatedAt.Format("2006-01-02T15:04:05Z"),
		UpdatedAt:      room.UpdatedAt.Format("2006-01-02T15:04:05Z"),
	}
}

func HandleCreateRoom(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	var req CreateRoomRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid request"})
		return
	}

	ownerID, ok := getUserID(r)
	if !ok {
		writeJSONError(w, http.StatusUnauthorized, "missing auth context")
		return
	}

	log.Printf("create room start owner_id=%d name=%q max_players=%d", ownerID, req.Name, req.MaxPlayers)

	ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
	defer cancel()

	room, err := db.GetRoomService().CreateRoom(ctx, ownerID, req.Name, req.MaxPlayers)
	if err != nil {
		if writeRoomServiceError(w, "create_room", err) {
			return
		}
		log.Printf("create room failed owner_id=%d name=%q max_players=%d err=%v", ownerID, req.Name, req.MaxPlayers, err)
		writeJSONError(w, http.StatusBadRequest, err.Error())
		return
	}

	log.Printf("create room success owner_id=%d room_id=%d", ownerID, room.ID)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	_ = json.NewEncoder(w).Encode(toRoomResponse(room))
}

func HandleGetRoom(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	roomID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid room id"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
	defer cancel()

	room, err := db.GetRoomService().GetRoom(ctx, roomID)
	if err != nil {
		if writeRoomServiceError(w, "get_room", err) {
			return
		}
		writeJSONError(w, http.StatusNotFound, "room not found")
		return
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(toRoomResponse(room))
}

func HandleListRooms(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodGet {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	status := r.URL.Query().Get("status")
	page := 1
	pageSize := 20

	if p := r.URL.Query().Get("page"); p != "" {
		if parsed, err := strconv.Atoi(p); err == nil && parsed > 0 {
			page = parsed
		}
	}
	if ps := r.URL.Query().Get("page_size"); ps != "" {
		if parsed, err := strconv.Atoi(ps); err == nil && parsed > 0 && parsed <= 100 {
			pageSize = parsed
		}
	}

	ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
	defer cancel()

	rooms, err := db.GetRoomService().ListRooms(ctx, status, page, pageSize)
	if err != nil {
		if writeRoomServiceError(w, "list_rooms", err) {
			return
		}
		writeJSONError(w, http.StatusInternalServerError, "failed to list rooms")
		return
	}

	responses := make([]RoomResponse, len(rooms))
	for i, room := range rooms {
		responses[i] = toRoomResponse(&room)
	}

	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(responses)
}

func HandleJoinRoom(hub *ws.Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		roomID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid room id"})
			return
		}

		playerID, ok := getUserID(r)
		if !ok {
			writeJSONError(w, http.StatusUnauthorized, "missing auth context")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
		defer cancel()

		err = db.GetRoomService().JoinRoom(ctx, roomID, playerID)
		if err != nil {
			if writeRoomServiceError(w, "join_room", err) {
				return
			}
			writeJSONError(w, http.StatusConflict, err.Error())
			return
		}

		room, _ := db.GetRoomService().GetRoom(ctx, roomID)
		hub.GetBroadcaster().BroadcastPlayerJoined(roomID, playerID, room.CurrentPlayers)
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(toRoomResponse(room))
	}
}

func HandleLeaveRoom(hub *ws.Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
			return
		}

		roomID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid room id"})
			return
		}

		playerID, ok := getUserID(r)
		if !ok {
			writeJSONError(w, http.StatusUnauthorized, "missing auth context")
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
		defer cancel()

		err = db.GetRoomService().LeaveRoom(ctx, roomID, playerID)
		if err != nil {
			if writeRoomServiceError(w, "leave_room", err) {
				return
			}
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}

		room, roomErr := db.GetRoomService().GetRoom(ctx, roomID)
		hub.FinalizeRoomAfterPlayerLeft(ctx, roomID, playerID, room, roomErr)

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
	}
}

func HandleStartGame(hub *ws.Hub) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		roomID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid room id"})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
		defer cancel()

		room, err := db.GetRoomService().GetRoom(ctx, roomID)
		if err != nil {
			if writeRoomServiceError(w, "start_game_get_room", err) {
				return
			}
			writeJSONError(w, http.StatusNotFound, "room not found")
			return
		}

		if room.Status != models.RoomStatusWaiting {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "room is not in waiting status"})
			return
		}

		if room.CurrentPlayers < 2 {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusBadRequest)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "至少需要 2 名玩家"})
			return
		}

		playerIDs, err := db.GetRoomService().GetRoomPlayerIDs(ctx, roomID)
		if err != nil {
			if writeRoomServiceError(w, "start_game_get_players", err) {
				return
			}
			writeJSONError(w, http.StatusInternalServerError, "failed to get players")
			return
		}

		err = db.GetRoomService().UpdateRoomStatus(ctx, roomID, models.RoomStatusPlaying)
		if err != nil {
			if writeRoomServiceError(w, "start_game_update_status", err) {
				return
			}
			writeJSONError(w, http.StatusInternalServerError, "failed to update room status")
			return
		}

		gm := hub.GetGameManager()
		if gm == nil {
			writeJSONError(w, http.StatusInternalServerError, "game manager not initialized")
			return
		}

		if err := gm.StartGame(roomID, playerIDs); err != nil {
			if rollbackErr := db.GetRoomService().UpdateRoomStatus(ctx, roomID, models.RoomStatusWaiting); rollbackErr != nil {
				log.Printf("start game rollback failed: room_id=%d err=%v", roomID, rollbackErr)
			}
			writeJSONError(w, http.StatusInternalServerError, err.Error())
			return
		}

		hub.GetBroadcaster().BroadcastRoomStatusChanged(roomID, models.RoomStatusPlaying)

		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]string{"status": "playing"})
	}
}

func HandleUpdateRoomStatus(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPatch {
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}

	roomID, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid room id"})
		return
	}

	var req map[string]string
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "invalid request"})
		return
	}

	status, ok := req["status"]
	if !ok {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "status required"})
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
	defer cancel()

	err = db.GetRoomService().UpdateRoomStatus(ctx, roomID, status)
	if err != nil {
		if writeRoomServiceError(w, "update_room_status", err) {
			return
		}
		writeJSONError(w, http.StatusInternalServerError, err.Error())
		return
	}

	room, _ := db.GetRoomService().GetRoom(ctx, roomID)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(toRoomResponse(room))
}
