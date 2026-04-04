package api

import (
	"context"
	"encoding/json"
	"net/http"
	"strings"

	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/db"
)

type contextKey string

const userIDContextKey contextKey = "user_id"

func writeAuthError(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(ErrorResponse{Error: message})
}

func RequireAuth(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		token := r.Header.Get("Authorization")
		if token == "" {
			writeAuthError(w, http.StatusUnauthorized, "missing token")
			return
		}

		token = strings.TrimPrefix(token, "Bearer ")
		if err := auth.ValidateToken(token); err != nil {
			writeAuthError(w, http.StatusUnauthorized, "invalid token")
			return
		}

		openid, err := auth.ExtractOpenID(token)
		if err != nil {
			writeAuthError(w, http.StatusUnauthorized, "failed to extract openid")
			return
		}

		user, err := db.GetUserByOpenID(openid)
		if err != nil {
			writeAuthError(w, http.StatusUnauthorized, "user not found")
			return
		}

		ctx := context.WithValue(r.Context(), userIDContextKey, user.ID)
		next(w, r.WithContext(ctx))
	}
}

func getUserID(r *http.Request) (int64, bool) {
	userID, ok := r.Context().Value(userIDContextKey).(int64)
	return userID, ok
}
