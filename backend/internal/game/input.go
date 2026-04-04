package game

var validActions = map[string]bool{
	"attack":        true,
	"weapon":        true,
	"skill":         true,
	"skill1":        true,
	"skill2":        true,
	"skill3":        true,
	"skill4":        true,
	"switch_weapon": true,
	"jump":          true,
	"dodge":         true,
	"block":         true,
}

type PlayerInput struct {
	PlayerID int64    `json:"player_id"`
	MoveX    int      `json:"move_x"`
	MoveY    int      `json:"move_y"`
	Actions  []string `json:"actions"`
}

func (pi *PlayerInput) Validate() {
	pi.MoveX = clamp(pi.MoveX, -1000, 1000)
	pi.MoveY = clamp(pi.MoveY, -1000, 1000)

	filtered := pi.Actions[:0]
	for _, a := range pi.Actions {
		if validActions[a] {
			filtered = append(filtered, a)
		}
	}
	pi.Actions = filtered
}

func clamp(v, min, max int) int {
	if v < min {
		return min
	}
	if v > max {
		return max
	}
	return v
}
