package models

import "time"

type Role string

const (
	RoleOwner     Role = "owner"
	RoleEditor    Role = "editor"
	RoleCommenter Role = "commenter"
	RoleViewer    Role = "viewer"
)

func (r Role) CanEdit() bool {
	return r == RoleOwner || r == RoleEditor
}

func (r Role) CanComment() bool {
	return r == RoleOwner || r == RoleEditor || r == RoleCommenter
}

type User struct {
	ID           string    `json:"id"`
	Email        string    `json:"email"`
	Name         string    `json:"name"`
	Color        string    `json:"color"`
	PasswordHash string    `json:"-"`
	CreatedAt    time.Time `json:"createdAt"`
}

type DrawPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

type DrawStroke struct {
	ID       string      `json:"id"`
	Color    string      `json:"color"`
	Width    float64     `json:"width"`
	Points   []DrawPoint `json:"points"`
	AuthorID string      `json:"authorId,omitempty"`
}

type CanvasNode struct {
	ID        string            `json:"id"`
	Type      string            `json:"type"`
	Shape     string            `json:"shape,omitempty"`
	X         float64           `json:"x"`
	Y         float64           `json:"y"`
	Width     float64           `json:"width"`
	Height    float64           `json:"height"`
	Color     string            `json:"color,omitempty"`
	Text      string            `json:"text,omitempty"`
	Label     string            `json:"label,omitempty"`
	URL       string            `json:"url,omitempty"`
	Tags      []string          `json:"tags,omitempty"`
	Comments  []NodeComment     `json:"comments,omitempty"`
	Meta      map[string]string `json:"meta,omitempty"`
	UpdatedAt int64             `json:"updatedAt"`
}

type NodeComment struct {
	ID        string `json:"id"`
	Author    string `json:"author"`
	Color     string `json:"color"`
	Text      string `json:"text"`
	CreatedAt int64  `json:"createdAt"`
}

type CanvasEdge struct {
	ID       string `json:"id"`
	FromNode string `json:"fromNode"`
	FromSide string `json:"fromSide,omitempty"`
	ToNode   string `json:"toNode"`
	ToSide   string `json:"toSide,omitempty"`
	Color    string `json:"color,omitempty"`
	Label    string `json:"label,omitempty"`
	ToEnd    string `json:"toEnd,omitempty"`
}

type Snapshot struct {
	ID        string       `json:"id"`
	Label     string       `json:"label"`
	Author    string       `json:"author"`
	CreatedAt time.Time    `json:"createdAt"`
	Nodes     []CanvasNode `json:"nodes"`
	Edges     []CanvasEdge `json:"edges"`
}

type RoomMember struct {
	UserID string `json:"userId"`
	Name   string `json:"name"`
	Email  string `json:"email"`
	Role   Role   `json:"role"`
}

type RoomSettings struct {
	PasswordHash string     `json:"-"`
	HasPassword  bool       `json:"hasPassword"`
	DefaultRole  Role       `json:"defaultRole"`
	ExpiresAt    *time.Time `json:"expiresAt,omitempty"`
	MaxUses      int        `json:"maxUses,omitempty"`
	UseCount     int        `json:"useCount"`
	AllowGuests  bool       `json:"allowGuests"`
}

type Room struct {
	ID        string                `json:"id"`
	Title     string                `json:"title"`
	OwnerID   string                `json:"ownerId"`
	Settings  RoomSettings          `json:"settings"`
	Members   map[string]RoomMember `json:"members"`
	Nodes     []CanvasNode          `json:"nodes"`
	Edges     []CanvasEdge          `json:"edges"`
	Strokes   []DrawStroke          `json:"strokes"`
	Snapshots []Snapshot            `json:"snapshots"`
	CreatedAt time.Time             `json:"createdAt"`
	UpdatedAt time.Time             `json:"updatedAt"`
}

type ObsidianCanvas struct {
	Nodes []ObsidianNode `json:"nodes"`
	Edges []ObsidianEdge `json:"edges"`
}

type ObsidianNode struct {
	ID     string  `json:"id"`
	Type   string  `json:"type"`
	X      float64 `json:"x"`
	Y      float64 `json:"y"`
	Width  float64 `json:"width"`
	Height float64 `json:"height"`
	Color  string  `json:"color,omitempty"`
	Text   string  `json:"text,omitempty"`
	Label  string  `json:"label,omitempty"`
	URL    string  `json:"url,omitempty"`
}

type ObsidianEdge struct {
	ID       string `json:"id"`
	FromNode string `json:"fromNode"`
	FromSide string `json:"fromSide,omitempty"`
	ToNode   string `json:"toNode"`
	ToSide   string `json:"toSide,omitempty"`
	Color    string `json:"color,omitempty"`
	Label    string `json:"label,omitempty"`
	ToEnd    string `json:"toEnd,omitempty"`
}
