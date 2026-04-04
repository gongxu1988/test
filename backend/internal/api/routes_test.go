package api

import (
	"context"
	"errors"
	"testing"

	"github.com/gongxu/wechat-backend/pkg/models"
)

type fakeRoomCleanupStore struct {
	room        *models.Room
	getErr      error
	updateErr   error
	updateCalls int
	updatedTo   string
	lastRoomID  int64
}

func (f *fakeRoomCleanupStore) GetRoom(_ context.Context, roomID int64) (*models.Room, error) {
	f.lastRoomID = roomID
	if f.getErr != nil {
		return nil, f.getErr
	}
	return f.room, nil
}

func (f *fakeRoomCleanupStore) UpdateRoomStatus(_ context.Context, roomID int64, status string) error {
	f.lastRoomID = roomID
	f.updateCalls += 1
	f.updatedTo = status
	return f.updateErr
}

type fakeRoomCleanupBroadcaster struct {
	statusChanges []string
	closedRooms   []int64
}

func (f *fakeRoomCleanupBroadcaster) BroadcastRoomClosed(roomID int64) {
	f.closedRooms = append(f.closedRooms, roomID)
}

func (f *fakeRoomCleanupBroadcaster) BroadcastRoomStatusChanged(_ int64, status string) {
	f.statusChanges = append(f.statusChanges, status)
}

type fakeRoomGameStopper struct {
	stoppedRooms []int64
}

func (f *fakeRoomGameStopper) StopGame(roomID int64) {
	f.stoppedRooms = append(f.stoppedRooms, roomID)
}

func TestCleanupRoomAfterGameResetsPlayingRoomToWaiting(t *testing.T) {
	store := &fakeRoomCleanupStore{
		room: &models.Room{
			ID:             7,
			CurrentPlayers: 2,
			Status:         models.RoomStatusPlaying,
		},
	}
	broadcaster := &fakeRoomCleanupBroadcaster{}
	gm := &fakeRoomGameStopper{}

	cleanupRoomAfterGame(context.Background(), 7, store, broadcaster, gm)

	if store.updateCalls != 1 {
		t.Fatalf("expected one status update, got %d", store.updateCalls)
	}
	if store.updatedTo != models.RoomStatusWaiting {
		t.Fatalf("expected room status update to waiting, got %q", store.updatedTo)
	}
	if len(broadcaster.statusChanges) != 1 || broadcaster.statusChanges[0] != models.RoomStatusWaiting {
		t.Fatalf("expected waiting status broadcast, got %#v", broadcaster.statusChanges)
	}
	if len(broadcaster.closedRooms) != 0 {
		t.Fatalf("expected room to remain open, got closed rooms %#v", broadcaster.closedRooms)
	}
	if len(gm.stoppedRooms) != 1 || gm.stoppedRooms[0] != 7 {
		t.Fatalf("expected StopGame for room 7, got %#v", gm.stoppedRooms)
	}
}

func TestCleanupRoomAfterGameClosesMissingOrFinishedRoom(t *testing.T) {
	tests := []struct {
		name  string
		store *fakeRoomCleanupStore
	}{
		{
			name: "missing room",
			store: &fakeRoomCleanupStore{
				getErr: errors.New("not found"),
			},
		},
		{
			name: "finished room",
			store: &fakeRoomCleanupStore{
				room: &models.Room{
					ID:             8,
					CurrentPlayers: 1,
					Status:         models.RoomStatusFinished,
				},
			},
		},
	}

	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			broadcaster := &fakeRoomCleanupBroadcaster{}
			gm := &fakeRoomGameStopper{}

			cleanupRoomAfterGame(context.Background(), 8, tt.store, broadcaster, gm)

			if tt.store.updateCalls != 0 {
				t.Fatalf("expected no status updates, got %d", tt.store.updateCalls)
			}
			if len(broadcaster.statusChanges) != 0 {
				t.Fatalf("expected no status change broadcasts, got %#v", broadcaster.statusChanges)
			}
			if len(broadcaster.closedRooms) != 1 || broadcaster.closedRooms[0] != 8 {
				t.Fatalf("expected room 8 to be closed, got %#v", broadcaster.closedRooms)
			}
			if len(gm.stoppedRooms) != 1 || gm.stoppedRooms[0] != 8 {
				t.Fatalf("expected StopGame for room 8, got %#v", gm.stoppedRooms)
			}
		})
	}
}
