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

func TestSpawnPositionsStayNearMapCenter(t *testing.T) {
	for _, pos := range spawnPositions {
		if pos[0] < 1180000 || pos[0] > 1380000 {
			t.Fatalf("spawn x out of central range: %d", pos[0])
		}
		if pos[1] < 640000 || pos[1] > 760000 {
			t.Fatalf("spawn y out of central range: %d", pos[1])
		}
	}
}
