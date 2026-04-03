package db

import (
	"github.com/gongxu/wechat-backend/pkg/models"
)

func GetUserByOpenID(openid string) (*models.User, error) {
	user := &models.User{}
	err := DB.QueryRow("SELECT id, openid, nickname, avatar_url, created_at, updated_at FROM users WHERE openid = ?", openid).
		Scan(&user.ID, &user.OpenID, &user.Nickname, &user.AvatarURL, &user.CreatedAt, &user.UpdatedAt)
	if err != nil {
		return nil, err
	}
	return user, nil
}

func CreateUser(openid, nickname, avatarURL string) (*models.User, error) {
	result, err := DB.Exec("INSERT INTO users (openid, nickname, avatar_url) VALUES (?, ?, ?)", openid, nickname, avatarURL)
	if err != nil {
		return nil, err
	}

	id, err := result.LastInsertId()
	if err != nil {
		return nil, err
	}

	return &models.User{
		ID:        id,
		OpenID:    openid,
		Nickname:  nickname,
		AvatarURL: avatarURL,
	}, nil
}

func UpdateUser(openid, nickname, avatarURL string) error {
	_, err := DB.Exec("UPDATE users SET nickname = ?, avatar_url = ? WHERE openid = ?", nickname, avatarURL, openid)
	return err
}
