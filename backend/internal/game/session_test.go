package game

import (
	"sync"
	"testing"
	"time"
)

type broadcastRecord struct {
	roomID  int64
	msgType string
	data    any
}

func mockBroadcastFn() (func(int64, string, any), *[]broadcastRecord) {
	var mu sync.Mutex
	var records []broadcastRecord
	fn := func(roomID int64, msgType string, data any) {
		mu.Lock()
		defer mu.Unlock()
		records = append(records, broadcastRecord{roomID, msgType, data})
	}
	return fn, &records
}

func TestNewGameSession(t *testing.T) {
	broadcastFn, _ := mockBroadcastFn()
	players := []int64{1, 2}
	session := NewGameSession(100, players, 42, broadcastFn)

	if session == nil {
		t.Fatal("NewGameSession returned nil")
	}
	if session.GetCurrentFrame() != 0 {
		t.Errorf("expected currentFrame 0, got %d", session.GetCurrentFrame())
	}
	if session.GetState() != StateCountdown {
		t.Errorf("expected state StateCountdown, got %d", session.GetState())
	}
	if !session.HasPlayer(1) || !session.HasPlayer(2) {
		t.Error("session should contain players 1 and 2")
	}
	if session.HasPlayer(999) {
		t.Error("session should not contain player 999")
	}
}

func TestReceiveInput(t *testing.T) {
	broadcastFn, _ := mockBroadcastFn()
	players := []int64{1, 2}
	session := NewGameSession(100, players, 42, broadcastFn)
	session.state = StatePlaying

	input := PlayerInput{
		PlayerID: 1,
		MoveX:    500,
		MoveY:    -300,
		Actions:  []string{"attack"},
	}
	session.ReceiveInput(1, input)

	session.mu.Lock()
	stored, ok := session.inputs[int64(1)]
	session.mu.Unlock()

	if !ok {
		t.Fatal("input not stored for player 1")
	}
	if stored.MoveX != 500 || stored.MoveY != -300 {
		t.Errorf("input values mismatch: got MoveX=%d, MoveY=%d", stored.MoveX, stored.MoveY)
	}
}

func TestFrameLoop(t *testing.T) {
	broadcastFn, records := mockBroadcastFn()
	players := []int64{1, 2}
	session := NewGameSession(100, players, 42, broadcastFn)
	session.state = StatePlaying
	go session.runFrameLoop()

	time.Sleep(200 * time.Millisecond)
	session.Stop()

	frameCount := 0
	for _, r := range *records {
		if r.msgType == "frame_data" {
			frameCount++
		}
	}
	if frameCount < 2 {
		t.Errorf("expected at least 2 frame_data broadcasts in 200ms, got %d", frameCount)
	}
}

func TestTimeout(t *testing.T) {
	broadcastFn, records := mockBroadcastFn()
	players := []int64{1, 2}
	session := NewGameSession(100, players, 42, broadcastFn)

	session.mu.Lock()
	session.state = StatePlaying
	session.currentFrame = MaxFrames - 2
	session.mu.Unlock()

	go session.runFrameLoop()
	time.Sleep(300 * time.Millisecond)

	hasGameOver := false
	for _, r := range *records {
		if r.msgType == "game_over" {
			hasGameOver = true
			break
		}
	}
	if !hasGameOver {
		t.Error("expected game_over broadcast when reaching MaxFrames")
	}
	if session.GetState() != StateFinished {
		t.Errorf("expected state StateFinished, got %d", session.GetState())
	}
}

func TestFrameBuffer(t *testing.T) {
	fb := NewFrameBuffer(150)

	for i := 0; i < 200; i++ {
		fb.Push(FrameData{
			FrameID: i,
			Inputs:  []PlayerInput{{PlayerID: 1, MoveX: i}},
		})
	}

	frames := fb.GetFramesSince(150)
	if len(frames) != 50 {
		t.Errorf("expected 50 frames since frame 150, got %d", len(frames))
	}
	if frames[0].FrameID != 150 {
		t.Errorf("expected first frame ID 150, got %d", frames[0].FrameID)
	}
	if frames[len(frames)-1].FrameID != 199 {
		t.Errorf("expected last frame ID 199, got %d", frames[len(frames)-1].FrameID)
	}

	earlyFrames := fb.GetFramesSince(10)
	if len(earlyFrames) != 150 {
		t.Errorf("expected 150 frames (buffer full), got %d", len(earlyFrames))
	}
}

func TestInputValidation(t *testing.T) {
	input := PlayerInput{
		PlayerID: 1,
		MoveX:    2000,
		MoveY:    -1500,
		Actions:  []string{"attack", "weapon", "skill1", "skill2", "skill3", "skill4", "switch_weapon", "jump", "fly", "dodge"},
	}
	input.Validate()

	if input.MoveX != 1000 {
		t.Errorf("expected MoveX clamped to 1000, got %d", input.MoveX)
	}
	if input.MoveY != -1000 {
		t.Errorf("expected MoveY clamped to -1000, got %d", input.MoveY)
	}

	validActions := map[string]bool{
		"attack": true, "weapon": true, "skill": true, "skill1": true, "skill2": true, "skill3": true, "skill4": true,
		"switch_weapon": true, "jump": true, "dodge": true, "block": true,
	}
	for _, a := range input.Actions {
		if !validActions[a] {
			t.Errorf("invalid action %q should have been filtered", a)
		}
	}
	if len(input.Actions) != 9 {
		t.Errorf("expected 9 valid actions, got %d", len(input.Actions))
	}
}
