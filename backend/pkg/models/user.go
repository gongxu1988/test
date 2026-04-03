package models

type User struct {
	ID        int64  `db:"id"`
	OpenID    string `db:"openid"`
	Nickname  string `db:"nickname"`
	AvatarURL string `db:"avatar_url"`
	CreatedAt string `db:"created_at"`
	UpdatedAt string `db:"updated_at"`
}
