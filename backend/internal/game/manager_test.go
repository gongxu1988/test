package game

import "testing"

func TestStopGameClearsRoomMappings(t *testing.T) {
	broadcastFn, _ := mockBroadcastFn()
	gm := NewGameManager(broadcastFn)

	if err := gm.StartGame(99, []int64{101, 202}); err != nil {
		t.Fatalf("StartGame failed: %v", err)
	}

	gm.StopGame(99)

	if _, ok := gm.sessions[99]; ok {
		t.Fatal("expected session to be removed after StopGame")
	}
	if _, ok := gm.playerToRoom[101]; ok {
		t.Fatal("expected player 101 room mapping to be removed")
	}
	if _, ok := gm.playerToRoom[202]; ok {
		t.Fatal("expected player 202 room mapping to be removed")
	}
}
