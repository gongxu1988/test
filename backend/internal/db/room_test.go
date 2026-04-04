package db

import (
	"context"
	"testing"
	"time"

	"github.com/gongxu/wechat-backend/pkg/models"
)

func TestCreateRoom(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, err := rs.CreateRoom(ctx, 1, "Test Room", 2)
	if err != nil {
		t.Fatalf("CreateRoom failed: %v", err)
	}

	if room.Name != "Test Room" || room.MaxPlayers != 2 || room.OwnerID != 1 {
		t.Errorf("Room data mismatch: %+v", room)
	}
}

func TestCreateRoomInvalidName(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	_, err := rs.CreateRoom(ctx, 1, "", 2)
	if err == nil {
		t.Error("Expected error for empty name")
	}

	_, err = rs.CreateRoom(ctx, 1, string(make([]byte, 51)), 2)
	if err == nil {
		t.Error("Expected error for name > 50 chars")
	}
}

func TestCreateRoomInvalidMaxPlayers(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	_, err := rs.CreateRoom(ctx, 1, "Test", 1)
	if err == nil {
		t.Error("Expected error for max_players < 2")
	}

	_, err = rs.CreateRoom(ctx, 1, "Test", 5)
	if err == nil {
		t.Error("Expected error for max_players > 4")
	}
}

func TestJoinRoom(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	err := rs.JoinRoom(ctx, room.ID, 2)
	if err != nil {
		t.Fatalf("JoinRoom failed: %v", err)
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.CurrentPlayers != 2 {
		t.Errorf("Expected 2 players, got %d", updated.CurrentPlayers)
	}
}

func TestJoinPlayingRoomWithAvailableSlot(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 3)
	if err := rs.UpdateRoomStatus(ctx, room.ID, models.RoomStatusPlaying); err != nil {
		t.Fatalf("UpdateRoomStatus failed: %v", err)
	}

	err := rs.JoinRoom(ctx, room.ID, 2)
	if err != nil {
		t.Fatalf("JoinRoom playing failed: %v", err)
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.CurrentPlayers != 2 {
		t.Errorf("Expected 2 players, got %d", updated.CurrentPlayers)
	}
}

func TestJoinRoomFull(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	rs.JoinRoom(ctx, room.ID, 2)

	err := rs.JoinRoom(ctx, room.ID, 3)
	if err == nil {
		t.Error("Expected error when room is full")
	}
}

func TestLeaveRoom(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	rs.JoinRoom(ctx, room.ID, 2)

	err := rs.LeaveRoom(ctx, room.ID, 2)
	if err != nil {
		t.Fatalf("LeaveRoom failed: %v", err)
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.CurrentPlayers != 1 {
		t.Errorf("Expected 1 player, got %d", updated.CurrentPlayers)
	}
}

func TestLeaveRoomOwner(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	err := rs.LeaveRoom(ctx, room.ID, 1)
	if err != nil {
		t.Fatalf("LeaveRoom failed: %v", err)
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.Status != models.RoomStatusFinished {
		t.Errorf("Expected status finished, got %s", updated.Status)
	}
}

func TestListRooms(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	rs.CreateRoom(ctx, 1, "Room1", 2)
	rs.CreateRoom(ctx, 2, "Room2", 3)

	rooms, err := rs.ListRooms(ctx, "", 1, 10)
	if err != nil {
		t.Fatalf("ListRooms failed: %v", err)
	}

	if len(rooms) < 2 {
		t.Errorf("Expected at least 2 rooms, got %d", len(rooms))
	}
}

func TestListRoomsByStatus(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	rs.UpdateRoomStatus(ctx, room.ID, models.RoomStatusPlaying)

	rooms, err := rs.ListRooms(ctx, models.RoomStatusPlaying, 1, 10)
	if err != nil {
		t.Fatalf("ListRooms failed: %v", err)
	}

	found := false
	for _, r := range rooms {
		if r.ID == room.ID && r.Status == models.RoomStatusPlaying {
			found = true
			break
		}
	}

	if !found {
		t.Error("Expected to find playing room")
	}
}

func TestUpdateRoomStatus(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	err := rs.UpdateRoomStatus(ctx, room.ID, models.RoomStatusPlaying)
	if err != nil {
		t.Fatalf("UpdateRoomStatus failed: %v", err)
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.Status != models.RoomStatusPlaying {
		t.Errorf("Expected status playing, got %s", updated.Status)
	}
}

func TestCleanupFinishedRooms(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 2)
	rs.UpdateRoomStatus(ctx, room.ID, models.RoomStatusFinished)

	err := rs.CleanupFinishedRooms(ctx)
	if err != nil {
		t.Fatalf("CleanupFinishedRooms failed: %v", err)
	}
}

func TestConcurrentOperations(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	room, _ := rs.CreateRoom(ctx, 1, "Test", 4)

	done := make(chan bool, 3)
	for i := 2; i <= 4; i++ {
		go func(playerID int64) {
			rs.JoinRoom(ctx, room.ID, playerID)
			done <- true
		}(int64(i))
	}

	for i := 0; i < 3; i++ {
		<-done
	}

	updated, _ := rs.GetRoom(ctx, room.ID)
	if updated.CurrentPlayers != 4 {
		t.Errorf("Expected 4 players after concurrent joins, got %d", updated.CurrentPlayers)
	}
}

func TestPagination(t *testing.T) {
	ctx := context.Background()
	rs := &RoomService{}

	for i := 0; i < 25; i++ {
		rs.CreateRoom(ctx, 1, "Room"+string(rune(i)), 2)
	}

	page1, _ := rs.ListRooms(ctx, "", 1, 10)
	page2, _ := rs.ListRooms(ctx, "", 2, 10)

	if len(page1) != 10 || len(page2) != 10 {
		t.Errorf("Pagination failed: page1=%d, page2=%d", len(page1), len(page2))
	}

	if page1[0].ID == page2[0].ID {
		t.Error("Pages should have different rooms")
	}
}

func TestCleanupService(t *testing.T) {
	cs := NewCleanupService()
	cs.Start(100 * time.Millisecond)

	time.Sleep(250 * time.Millisecond)
	cs.Stop()
}
