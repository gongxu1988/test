package models

import "time"

const (
	RoomStatusWaiting  = "waiting"
	RoomStatusPlaying  = "playing"
	RoomStatusFinished = "finished"
)

type Room struct {
	ID             int64     `db:"id" json:"id"`
	Name           string    `db:"name" json:"name"`
	OwnerID        int64     `db:"owner_id" json:"owner_id"`
	MaxPlayers     int       `db:"max_players" json:"max_players"`
	CurrentPlayers int       `db:"current_players" json:"current_players"`
	Status         string    `db:"status" json:"status"`
	CreatedAt      time.Time `db:"created_at" json:"created_at"`
	UpdatedAt      time.Time `db:"updated_at" json:"updated_at"`
}

type RoomPlayer struct {
	ID        int64      `db:"id" json:"id"`
	RoomID    int64      `db:"room_id" json:"room_id"`
	PlayerID  int64      `db:"player_id" json:"player_id"`
	JoinedAt  time.Time  `db:"joined_at" json:"joined_at"`
	LeftAt    *time.Time `db:"left_at" json:"left_at"`
}
