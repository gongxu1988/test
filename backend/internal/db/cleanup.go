package db

import (
	"context"
	"log"
	"time"
)

type CleanupService struct {
	ticker *time.Ticker
	done   chan bool
}

func NewCleanupService() *CleanupService {
	return &CleanupService{
		done: make(chan bool),
	}
}

func (cs *CleanupService) Start(interval time.Duration) {
	cs.ticker = time.NewTicker(interval)
	go func() {
		for {
			select {
			case <-cs.ticker.C:
				ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
				if err := GetRoomService().CleanupFinishedRooms(ctx); err != nil {
					log.Printf("cleanup error: %v", err)
				}
				cancel()
			case <-cs.done:
				return
			}
		}
	}()
}

func (cs *CleanupService) Stop() {
	if cs.ticker != nil {
		cs.ticker.Stop()
	}
	cs.done <- true
}
