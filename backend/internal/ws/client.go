package ws

import (
	"encoding/json"
	"log"
	"time"

	"github.com/gorilla/websocket"
)

type Client struct {
	hub      *Hub
	conn     *websocket.Conn
	send     chan []byte
	openid   string
	userID   int64
	roomID   int64
	lastPong time.Time
}

func NewClient(hub *Hub, conn *websocket.Conn, openid string, userID int64) *Client {
	return &Client{
		hub:      hub,
		conn:     conn,
		send:     make(chan []byte, 256),
		openid:   openid,
		userID:   userID,
		lastPong: time.Now(),
	}
}

func (c *Client) GetUserID() int64 {
	return c.userID
}

func (c *Client) GetOpenID() string {
	return c.openid
}

func (c *Client) SetRoomID(roomID int64) {
	c.roomID = roomID
}

func (c *Client) GetRoomID() int64 {
	return c.roomID
}

func (c *Client) ReadPump() {
	defer func() {
		if c.roomID > 0 {
			c.hub.GetBroadcaster().Unsubscribe(c.roomID, c)
		}
		c.hub.Unregister(c)
		c.conn.Close()
	}()

	c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		c.lastPong = time.Now()
		c.conn.SetReadDeadline(time.Now().Add(60 * time.Second))
		return nil
	})

	for {
		_, message, err := c.conn.ReadMessage()
		if err != nil {
			if websocket.IsUnexpectedCloseError(err, websocket.CloseGoingAway, websocket.CloseAbnormalClosure) {
				log.Printf("websocket error: %v", err)
			}
			return
		}
		c.hub.HandleMessage(c, message)
	}
}

func (c *Client) SendJSON(payload any) {
	data, err := json.Marshal(payload)
	if err != nil {
		return
	}

	select {
	case c.send <- data:
	default:
	}
}

func (c *Client) WritePump() {
	ticker := time.NewTicker(30 * time.Second)
	defer func() {
		ticker.Stop()
		c.conn.Close()
	}()

	for {
		select {
		case message, ok := <-c.send:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}

			if err := c.conn.WriteMessage(websocket.TextMessage, message); err != nil {
				return
			}

		case <-ticker.C:
			c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}

			if time.Since(c.lastPong) > 5*time.Minute {
				c.conn.Close()
				return
			}
		}
	}
}
