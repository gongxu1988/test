package db

import (
	"context"
	"fmt"
	"sync"

	"github.com/gongxu/wechat-backend/pkg/models"
)

type RoomService struct {
	mu sync.RWMutex
}

var roomService *RoomService

func InitRoomService() {
	roomService = &RoomService{}
}

func GetRoomService() *RoomService {
	return roomService
}

func (rs *RoomService) CreateRoom(ctx context.Context, ownerID int64, name string, maxPlayers int) (*models.Room, error) {
	if len(name) < 1 || len(name) > 50 {
		return nil, fmt.Errorf("room name must be 1-50 characters")
	}
	if maxPlayers < 2 || maxPlayers > 4 {
		return nil, fmt.Errorf("max_players must be 2-4")
	}

	rs.mu.Lock()
	defer rs.mu.Unlock()

	result, err := DB.ExecContext(ctx,
		"INSERT INTO rooms (name, owner_id, max_players, current_players, status) VALUES (?, ?, ?, 1, ?)",
		name, ownerID, maxPlayers, models.RoomStatusWaiting)
	if err != nil {
		return nil, err
	}

	roomID, err := result.LastInsertId()
	if err != nil {
		return nil, err
	}

	_, err = DB.ExecContext(ctx,
		"INSERT INTO room_players (room_id, player_id) VALUES (?, ?)",
		roomID, ownerID)
	if err != nil {
		return nil, err
	}

	return rs.GetRoom(ctx, roomID)
}

func (rs *RoomService) GetRoom(ctx context.Context, roomID int64) (*models.Room, error) {
	rs.mu.RLock()
	defer rs.mu.RUnlock()

	room := &models.Room{}
	err := DB.QueryRowContext(ctx,
		"SELECT id, name, owner_id, max_players, current_players, status, created_at, updated_at FROM rooms WHERE id = ?",
		roomID).Scan(&room.ID, &room.Name, &room.OwnerID, &room.MaxPlayers, &room.CurrentPlayers, &room.Status, &room.CreatedAt, &room.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return room, nil
}

func (rs *RoomService) JoinRoom(ctx context.Context, roomID, playerID int64) error {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	room := &models.Room{}
	err := DB.QueryRowContext(ctx,
		"SELECT id, current_players, max_players, status FROM rooms WHERE id = ?",
		roomID).Scan(&room.ID, &room.CurrentPlayers, &room.MaxPlayers, &room.Status)
	if err != nil {
		return err
	}

	if room.Status != models.RoomStatusWaiting {
		return fmt.Errorf("can only join rooms in waiting status")
	}
	if room.CurrentPlayers >= room.MaxPlayers {
		return fmt.Errorf("room is full")
	}

	tx, err := DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	_, err = tx.ExecContext(ctx,
		"INSERT INTO room_players (room_id, player_id) VALUES (?, ?)",
		roomID, playerID)
	if err != nil {
		return err
	}

	_, err = tx.ExecContext(ctx,
		"UPDATE rooms SET current_players = current_players + 1 WHERE id = ?",
		roomID)
	if err != nil {
		return err
	}

	return tx.Commit()
}

func (rs *RoomService) LeaveRoom(ctx context.Context, roomID, playerID int64) error {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	room := &models.Room{}
	err := DB.QueryRowContext(ctx,
		"SELECT id, owner_id FROM rooms WHERE id = ?",
		roomID).Scan(&room.ID, &room.OwnerID)
	if err != nil {
		return err
	}

	tx, err := DB.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()

	result, err := tx.ExecContext(ctx,
		"UPDATE room_players SET left_at = NOW() WHERE room_id = ? AND player_id = ? AND left_at IS NULL",
		roomID, playerID)
	if err != nil {
		return err
	}

	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return tx.Commit()
	}

	_, err = tx.ExecContext(ctx,
		"UPDATE rooms SET current_players = CASE WHEN current_players > 0 THEN current_players - 1 ELSE 0 END WHERE id = ?",
		roomID)
	if err != nil {
		return err
	}

	if room.OwnerID == playerID {
		_, err = tx.ExecContext(ctx,
			"UPDATE rooms SET status = ? WHERE id = ?",
			models.RoomStatusFinished, roomID)
		if err != nil {
			return err
		}
	}

	return tx.Commit()
}

func (rs *RoomService) ListRooms(ctx context.Context, status string, page, pageSize int) ([]models.Room, error) {
	rs.mu.RLock()
	defer rs.mu.RUnlock()

	if page < 1 {
		page = 1
	}
	if pageSize < 1 || pageSize > 100 {
		pageSize = 20
	}

	offset := (page - 1) * pageSize
	query := "SELECT id, name, owner_id, max_players, current_players, status, created_at, updated_at FROM rooms"
	args := []interface{}{}

	if status != "" {
		query += " WHERE status = ?"
		args = append(args, status)
	}

	query += " ORDER BY created_at DESC LIMIT ? OFFSET ?"
	args = append(args, pageSize, offset)

	rows, err := DB.QueryContext(ctx, query, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var rooms []models.Room
	for rows.Next() {
		room := models.Room{}
		err := rows.Scan(&room.ID, &room.Name, &room.OwnerID, &room.MaxPlayers, &room.CurrentPlayers, &room.Status, &room.CreatedAt, &room.UpdatedAt)
		if err != nil {
			return nil, err
		}
		rooms = append(rooms, room)
	}

	return rooms, rows.Err()
}

func (rs *RoomService) GetRoomPlayerIDs(ctx context.Context, roomID int64) ([]int64, error) {
	rs.mu.RLock()
	defer rs.mu.RUnlock()

	rows, err := DB.QueryContext(ctx,
		"SELECT player_id FROM room_players WHERE room_id = ? AND left_at IS NULL",
		roomID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var ids []int64
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func (rs *RoomService) UpdateRoomStatus(ctx context.Context, roomID int64, status string) error {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	_, err := DB.ExecContext(ctx,
		"UPDATE rooms SET status = ? WHERE id = ?",
		status, roomID)
	return err
}

func (rs *RoomService) CleanupFinishedRooms(ctx context.Context) error {
	rs.mu.Lock()
	defer rs.mu.Unlock()

	_, err := DB.ExecContext(ctx,
		"DELETE FROM rooms WHERE status = ? AND updated_at < DATE_SUB(NOW(), INTERVAL 1 HOUR)",
		models.RoomStatusFinished)
	return err
}
