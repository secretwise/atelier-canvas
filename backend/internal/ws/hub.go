package ws

import (
	"encoding/json"
	"net/http"
	"sync"
	"time"

	"atelier-canvas/internal/models"
	"atelier-canvas/internal/store"

	"github.com/gorilla/websocket"
)

var upgrader = websocket.Upgrader{
	CheckOrigin: func(r *http.Request) bool { return true },
}

type ClientInfo struct {
	ClientID string      `json:"clientId"`
	UserID   string      `json:"userId"`
	Name     string      `json:"name"`
	Color    string      `json:"color"`
	Role     models.Role `json:"role"`
}

type Envelope struct {
	Type     string          `json:"type"`
	RoomID   string          `json:"roomId,omitempty"`
	ClientID string          `json:"clientId,omitempty"`
	Sender   *ClientInfo     `json:"sender,omitempty"`
	Payload  json.RawMessage `json:"payload,omitempty"`
}

type Client struct {
	hub    *Hub
	roomID string
	info   ClientInfo
	conn   *websocket.Conn
	send   chan []byte
}

type Hub struct {
	mu    sync.RWMutex
	rooms map[string]map[*Client]bool
	store *store.Store
}

func NewHub(st *store.Store) *Hub {
	return &Hub{
		rooms: make(map[string]map[*Client]bool),
		store: st,
	}
}

func (h *Hub) ServeWS(w http.ResponseWriter, r *http.Request, roomID string, info ClientInfo) {
	conn, err := upgrader.Upgrade(w, r, nil)
	if err != nil {
		return
	}
	c := &Client{
		hub:    h,
		roomID: roomID,
		info:   info,
		conn:   conn,
		send:   make(chan []byte, 64),
	}
	h.register(c)
	go c.writePump()
	c.readPump()
}

func (h *Hub) register(c *Client) {
	h.mu.Lock()
	if h.rooms[c.roomID] == nil {
		h.rooms[c.roomID] = make(map[*Client]bool)
	}
	h.rooms[c.roomID][c] = true
	peers := make([]ClientInfo, 0, len(h.rooms[c.roomID]))
	for peer := range h.rooms[c.roomID] {
		peers = append(peers, peer.info)
	}
	h.mu.Unlock()

	if raw, err := json.Marshal(peers); err == nil {
		b, _ := json.Marshal(Envelope{
			Type:     "presence_state",
			RoomID:   c.roomID,
			ClientID: c.info.ClientID,
			Payload:  raw,
		})
		c.send <- b
	}

	h.broadcast(c.roomID, Envelope{
		Type:     "presence_join",
		RoomID:   c.roomID,
		ClientID: c.info.ClientID,
		Sender:   &c.info,
	}, c)
}

func (h *Hub) unregister(c *Client) {
	h.mu.Lock()
	if clients, ok := h.rooms[c.roomID]; ok {
		if _, exists := clients[c]; exists {
			delete(clients, c)
			close(c.send)
			if len(clients) == 0 {
				delete(h.rooms, c.roomID)
			}
		}
	}
	h.mu.Unlock()

	h.broadcast(c.roomID, Envelope{
		Type:     "presence_leave",
		RoomID:   c.roomID,
		ClientID: c.info.ClientID,
		Sender:   &c.info,
	}, nil)
}

func (h *Hub) BroadcastRaw(roomID string, env Envelope) {
	h.broadcast(roomID, env, nil)
}

func (h *Hub) broadcast(roomID string, env Envelope, exclude *Client) {
	b, err := json.Marshal(env)
	if err != nil {
		return
	}
	h.mu.RLock()
	clients := h.rooms[roomID]
	targets := make([]*Client, 0, len(clients))
	for cl := range clients {
		if cl != exclude {
			targets = append(targets, cl)
		}
	}
	h.mu.RUnlock()

	for _, cl := range targets {
		select {
		case cl.send <- b:
		default:
		}
	}
}

func (c *Client) readPump() {
	defer func() {
		c.hub.unregister(c)
		_ = c.conn.Close()
	}()
	c.conn.SetReadLimit(1 << 20)
	_ = c.conn.SetReadDeadline(time.Now().Add(90 * time.Second))
	c.conn.SetPongHandler(func(string) error {
		_ = c.conn.SetReadDeadline(time.Now().Add(90 * time.Second))
		return nil
	})

	for {
		_, msg, err := c.conn.ReadMessage()
		if err != nil {
			break
		}
		var env Envelope
		if err := json.Unmarshal(msg, &env); err != nil {
			continue
		}
		env.RoomID = c.roomID
		env.ClientID = c.info.ClientID
		env.Sender = &c.info

		switch env.Type {
		case "cursor_move", "viewport_spotlight", "reaction_ping":
			c.hub.broadcast(c.roomID, env, c)

		case "draw_stroke":
			if !c.info.Role.CanEdit() {
				continue
			}
			var stroke models.DrawStroke
			if err := json.Unmarshal(env.Payload, &stroke); err != nil || stroke.ID == "" {
				continue
			}
			stroke.AuthorID = c.info.UserID
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				rm.Strokes = append(rm.Strokes, stroke)
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "draw_clear":
			if !c.info.Role.CanEdit() {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				rm.Strokes = nil
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "node_upsert":
			if !c.info.Role.CanEdit() {
				continue
			}
			var node models.CanvasNode
			if err := json.Unmarshal(env.Payload, &node); err != nil || node.ID == "" {
				continue
			}
			node.UpdatedAt = time.Now().UnixMilli()
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				for i := range rm.Nodes {
					if rm.Nodes[i].ID == node.ID {
						rm.Nodes[i] = node
						return nil
					}
				}
				rm.Nodes = append(rm.Nodes, node)
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "node_delete":
			if !c.info.Role.CanEdit() {
				continue
			}
			var p struct {
				ID string `json:"id"`
			}
			if err := json.Unmarshal(env.Payload, &p); err != nil || p.ID == "" {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				nodes := make([]models.CanvasNode, 0, len(rm.Nodes))
				for _, n := range rm.Nodes {
					if n.ID != p.ID {
						nodes = append(nodes, n)
					}
				}
				rm.Nodes = nodes
				edges := make([]models.CanvasEdge, 0, len(rm.Edges))
				for _, e := range rm.Edges {
					if e.FromNode != p.ID && e.ToNode != p.ID {
						edges = append(edges, e)
					}
				}
				rm.Edges = edges
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "edge_upsert":
			if !c.info.Role.CanEdit() {
				continue
			}
			var edge models.CanvasEdge
			if err := json.Unmarshal(env.Payload, &edge); err != nil || edge.ID == "" {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				for i := range rm.Edges {
					if rm.Edges[i].ID == edge.ID {
						rm.Edges[i] = edge
						return nil
					}
				}
				rm.Edges = append(rm.Edges, edge)
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "edge_delete":
			if !c.info.Role.CanEdit() {
				continue
			}
			var p struct {
				ID string `json:"id"`
			}
			if err := json.Unmarshal(env.Payload, &p); err != nil || p.ID == "" {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				edges := make([]models.CanvasEdge, 0, len(rm.Edges))
				for _, e := range rm.Edges {
					if e.ID != p.ID {
						edges = append(edges, e)
					}
				}
				rm.Edges = edges
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "node_comment":
			if !c.info.Role.CanComment() {
				continue
			}
			var p struct {
				NodeID  string             `json:"nodeId"`
				Comment models.NodeComment `json:"comment"`
			}
			if err := json.Unmarshal(env.Payload, &p); err != nil || p.NodeID == "" {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				for i := range rm.Nodes {
					if rm.Nodes[i].ID == p.NodeID {
						rm.Nodes[i].Comments = append(rm.Nodes[i].Comments, p.Comment)
						return nil
					}
				}
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}

		case "room_title":
			if !c.info.Role.CanEdit() {
				continue
			}
			var p struct {
				Title string `json:"title"`
			}
			if err := json.Unmarshal(env.Payload, &p); err != nil || p.Title == "" {
				continue
			}
			_, err := c.hub.store.UpdateRoom(c.roomID, func(rm *models.Room) error {
				rm.Title = p.Title
				return nil
			})
			if err == nil {
				c.hub.broadcast(c.roomID, env, c)
			}
		}
	}
}

func (c *Client) writePump() {
	ticker := time.NewTicker(30 * time.Second)
	defer func() {
		ticker.Stop()
		_ = c.conn.Close()
	}()
	for {
		select {
		case msg, ok := <-c.send:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if !ok {
				_ = c.conn.WriteMessage(websocket.CloseMessage, []byte{})
				return
			}
			if err := c.conn.WriteMessage(websocket.TextMessage, msg); err != nil {
				return
			}
		case <-ticker.C:
			_ = c.conn.SetWriteDeadline(time.Now().Add(10 * time.Second))
			if err := c.conn.WriteMessage(websocket.PingMessage, nil); err != nil {
				return
			}
		}
	}
}
