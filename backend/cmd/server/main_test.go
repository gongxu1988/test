package main

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/gongxu/wechat-backend/internal/api"
	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/ws"
)

func TestHealthEndpoint(t *testing.T) {
	mux := http.NewServeMux()
	hub := ws.NewHub()
	api.RegisterRoutes(mux, hub, "", "")

	req := httptest.NewRequest("GET", "/api/health", nil)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)

	if w.Code != http.StatusOK {
		t.Errorf("expected 200, got %d", w.Code)
	}

	var resp map[string]string
	json.NewDecoder(w.Body).Decode(&resp)
	if resp["status"] != "ok" {
		t.Errorf("expected status ok, got %s", resp["status"])
	}
}

func TestJWTGeneration(t *testing.T) {
	auth.Init("test-secret")

	token, err := auth.GenerateToken("test-openid")
	if err != nil {
		t.Fatalf("failed to generate token: %v", err)
	}

	if token == "" {
		t.Error("token is empty")
	}

	if err := auth.ValidateToken(token); err != nil {
		t.Errorf("failed to validate token: %v", err)
	}

	openid, err := auth.ExtractOpenID(token)
	if err != nil {
		t.Errorf("failed to extract openid: %v", err)
	}

	if openid != "test-openid" {
		t.Errorf("expected test-openid, got %s", openid)
	}
}

func TestLoginEndpoint(t *testing.T) {
	mux := http.NewServeMux()
	hub := ws.NewHub()
	auth.Init("test-secret")
	api.RegisterRoutes(mux, hub, "", "")

	loginReq := map[string]string{"code": "test-code"}
	body, _ := json.Marshal(loginReq)

	req := httptest.NewRequest("POST", "/api/auth/login", bytes.NewReader(body))
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)

	if w.Code == http.StatusInternalServerError {
		t.Logf("login failed (expected without real wechat credentials): %s", w.Body.String())
	}
}

func TestWebSocketUpgrade(t *testing.T) {
	mux := http.NewServeMux()
	hub := ws.NewHub()
	auth.Init("test-secret")
	api.RegisterRoutes(mux, hub, "", "")

	token, _ := auth.GenerateToken("test-openid")

	req := httptest.NewRequest("GET", "/ws?token="+token, nil)
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)

	if w.Code != http.StatusBadRequest && w.Code != http.StatusInternalServerError {
		t.Logf("websocket upgrade attempt completed with status %d", w.Code)
	}
}
