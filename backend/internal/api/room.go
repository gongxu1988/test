package api

import (
	"context"
	"encoding/json"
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
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusUnauthorized)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "missing auth context"})
		return
	}
	ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
	defer cancel()

	room, err := db.GetRoomService().CreateRoom(ctx, ownerID, req.Name, req.MaxPlayers)
	if err != nil {
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusBadRequest)
		json.NewEncoder(w).Encode(ErrorResponse{Error: err.Error()})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusCreated)
	json.NewEncoder(w).Encode(toRoomResponse(room))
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
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusNotFound)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "room not found"})
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(toRoomResponse(room))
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
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(ErrorResponse{Error: "failed to list rooms"})
		return
	}

	responses := make([]RoomResponse, len(rooms))
	for i, room := range rooms {
		responses[i] = toRoomResponse(&room)
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(responses)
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
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "missing auth context"})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
		defer cancel()

		err = db.GetRoomService().JoinRoom(ctx, roomID, playerID)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusConflict)
			json.NewEncoder(w).Encode(ErrorResponse{Error: err.Error()})
			return
		}

		room, _ := db.GetRoomService().GetRoom(ctx, roomID)
		hub.GetBroadcaster().BroadcastPlayerJoined(roomID, playerID, room.CurrentPlayers)
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(toRoomResponse(room))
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
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "missing auth context"})
			return
		}

		ctx, cancel := context.WithTimeout(r.Context(), roomDBTimeout)
		defer cancel()

		err = db.GetRoomService().LeaveRoom(ctx, roomID, playerID)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(ErrorResponse{Error: err.Error()})
			return
		}

		room, roomErr := db.GetRoomService().GetRoom(ctx, roomID)
		if roomErr == nil {
			hub.GetBroadcaster().BroadcastPlayerLeft(roomID, playerID, room.CurrentPlayers)
			if room.Status == models.RoomStatusFinished {
				hub.GetBroadcaster().BroadcastRoomClosed(roomID)
			}
		}

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "ok"})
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
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusNotFound)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "room not found"})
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
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "failed to get players"})
			return
		}

		err = db.GetRoomService().UpdateRoomStatus(ctx, roomID, models.RoomStatusPlaying)
		if err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "failed to update room status"})
			return
		}

		gm := hub.GetGameManager()
		if gm == nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(ErrorResponse{Error: "game manager not initialized"})
			return
		}

		if err := gm.StartGame(roomID, playerIDs); err != nil {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusInternalServerError)
			json.NewEncoder(w).Encode(ErrorResponse{Error: err.Error()})
			return
		}

		hub.GetBroadcaster().BroadcastRoomStatusChanged(roomID, models.RoomStatusPlaying)

		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]string{"status": "playing"})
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
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusInternalServerError)
		json.NewEncoder(w).Encode(ErrorResponse{Error: err.Error()})
		return
	}

	room, _ := db.GetRoomService().GetRoom(ctx, roomID)
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(toRoomResponse(room))
}
