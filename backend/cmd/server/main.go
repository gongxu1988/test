package main

import (
	"context"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/gongxu/wechat-backend/internal/api"
	"github.com/gongxu/wechat-backend/internal/auth"
	"github.com/gongxu/wechat-backend/internal/config"
	"github.com/gongxu/wechat-backend/internal/db"
	"github.com/gongxu/wechat-backend/internal/ws"
)

func main() {
	cfg := config.Load()

	if err := db.Init(cfg.DBHost, cfg.DBPort, cfg.DBUser, cfg.DBPassword, cfg.DBName); err != nil {
		log.Fatalf("failed to init db: %v", err)
	}
	defer db.Close()

	auth.Init(cfg.JWTSecret)
	db.InitRoomService()

	cleanup := db.NewCleanupService()
	cleanup.Start(5 * time.Minute)

	hub := ws.NewHub()
	go hub.Run()

	mux := http.NewServeMux()
	api.RegisterRoutes(mux, hub, cfg.WeChatAppID, cfg.WeChatAppSecret)

	server := &http.Server{
		Addr:              ":" + cfg.ServerPort,
		Handler:           mux,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      15 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		log.Printf("Server starting on %s", server.Addr)
		if err := server.ListenAndServe(); err != nil && err != http.ErrServerClosed {
			log.Fatalf("server error: %v", err)
		}
	}()

	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)
	<-sigChan

	cleanup.Stop()

	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()

	if err := server.Shutdown(ctx); err != nil {
		log.Fatalf("shutdown error: %v", err)
	}

	log.Println("Server stopped")
}
