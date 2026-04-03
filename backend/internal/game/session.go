package game

import (
	"sync"
	"time"
)

type SessionState int

const (
	StateCountdown SessionState = iota
	StatePlaying
	StateFinished
)

const MaxFrames = 2700
const FrameBufferSize = 150
const FrameInterval = 66 * time.Millisecond

type GameSession struct {
	mu           sync.Mutex
	roomID       int64
	playerIDs    []int64
	state        SessionState
	currentFrame int
	inputs       map[int64]*PlayerInput
	frameBuffer  *FrameBuffer
	broadcastFn  func(roomID int64, msgType string, data any)
	done         chan struct{}
	seed         int64
}

func NewGameSession(roomID int64, playerIDs []int64, seed int64, broadcastFn func(int64, string, any)) *GameSession {
	ids := make([]int64, len(playerIDs))
	copy(ids, playerIDs)

	return &GameSession{
		roomID:      roomID,
		playerIDs:   ids,
		state:       StateCountdown,
		inputs:      make(map[int64]*PlayerInput),
		frameBuffer: NewFrameBuffer(FrameBufferSize),
		broadcastFn: broadcastFn,
		done:        make(chan struct{}),
		seed:        seed,
	}
}

func (s *GameSession) Start() {
	go func() {
		s.runCountdown()

		select {
		case <-s.done:
			return
		default:
		}

		s.mu.Lock()
		s.state = StatePlaying
		s.mu.Unlock()

		s.runFrameLoop()
	}()
}

func (s *GameSession) Stop() {
	s.mu.Lock()
	defer s.mu.Unlock()

	if s.state == StateFinished {
		return
	}
	s.state = StateFinished
	select {
	case <-s.done:
	default:
		close(s.done)
	}
}

func (s *GameSession) ReceiveInput(playerID int64, input PlayerInput) {
	input.Validate()

	s.mu.Lock()
	defer s.mu.Unlock()

	if s.state != StatePlaying {
		return
	}

	stored := input
	stored.PlayerID = playerID
	s.inputs[playerID] = &stored
}

func (s *GameSession) GetFramesSince(frameID int) []FrameData {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.frameBuffer.GetFramesSince(frameID)
}

func (s *GameSession) HasPlayer(playerID int64) bool {
	for _, id := range s.playerIDs {
		if id == playerID {
			return true
		}
	}
	return false
}

func (s *GameSession) GetState() SessionState {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.state
}

func (s *GameSession) GetCurrentFrame() int {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.currentFrame
}

func (s *GameSession) runCountdown() {
	for i := 3; i >= 0; i-- {
		select {
		case <-s.done:
			return
		default:
		}

		s.broadcastFn(s.roomID, "game_countdown", map[string]any{
			"count": i,
		})

		if i > 0 {
			select {
			case <-s.done:
				return
			case <-time.After(1 * time.Second):
			}
		}
	}
}

func (s *GameSession) runFrameLoop() {
	ticker := time.NewTicker(FrameInterval)
	defer ticker.Stop()

	for {
		select {
		case <-s.done:
			return
		case <-ticker.C:
			s.mu.Lock()

			if s.state != StatePlaying {
				s.mu.Unlock()
				return
			}

			inputs := s.collectInputs()
			frame := FrameData{
				FrameID: s.currentFrame,
				Inputs:  inputs,
			}
			s.frameBuffer.Push(frame)
			s.currentFrame++
			currentFrame := s.currentFrame

			s.inputs = make(map[int64]*PlayerInput)
			s.mu.Unlock()

			s.broadcastFn(s.roomID, "frame_data", frame)

			if currentFrame >= MaxFrames {
				s.broadcastFn(s.roomID, "game_over", map[string]any{
					"reason":   "timeout",
					"frame_id": currentFrame,
				})
				s.Stop()
				return
			}
		}
	}
}

func (s *GameSession) collectInputs() []PlayerInput {
	collected := make([]PlayerInput, 0, len(s.playerIDs))
	for _, pid := range s.playerIDs {
		if input, ok := s.inputs[pid]; ok {
			collected = append(collected, *input)
		} else {
			collected = append(collected, PlayerInput{
				PlayerID: pid,
				MoveX:    0,
				MoveY:    0,
				Actions:  []string{},
			})
		}
	}
	return collected
}
