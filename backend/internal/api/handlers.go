package api

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"atelier-canvas/internal/auth"
	"atelier-canvas/internal/models"
	"atelier-canvas/internal/store"
	"atelier-canvas/internal/ws"
)

var palette = []string{
	"#007AFF", "#34C759", "#FF9500", "#AF52DE", "#FF2D55", "#5AC8FA", "#FFCC00",
}

type Handler struct {
	store *store.Store
	auth  *auth.Service
	hub   *ws.Hub
}

func NewHandler(st *store.Store, as *auth.Service, hub *ws.Hub) *Handler {
	return &Handler{store: st, auth: as, hub: hub}
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeErr(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func (h *Handler) claimsFromRequest(r *http.Request) *auth.Claims {
	token := ""
	if hdr := r.Header.Get("Authorization"); strings.HasPrefix(hdr, "Bearer ") {
		token = strings.TrimPrefix(hdr, "Bearer ")
	} else if q := r.URL.Query().Get("token"); q != "" {
		token = q
	}
	if token == "" {
		return nil
	}
	c, err := h.auth.VerifyToken(token)
	if err != nil {
		return nil
	}
	return c
}

func (h *Handler) Register(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
		Name     string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json")
		return
	}
	body.Email = strings.TrimSpace(body.Email)
	body.Name = strings.TrimSpace(body.Name)
	if body.Email == "" || len(body.Password) < 4 || body.Name == "" {
		writeErr(w, http.StatusBadRequest, "name, email, and password (min 4 chars) required")
		return
	}
	hash, err := auth.HashPassword(body.Password)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "hash error")
		return
	}
	u := &models.User{
		ID:           "u_" + auth.RandomID(8),
		Email:        body.Email,
		Name:         body.Name,
		Color:        palette[int(time.Now().UnixNano())%len(palette)],
		PasswordHash: hash,
		CreatedAt:    time.Now().UTC(),
	}
	if err := h.store.CreateUser(u); err != nil {
		if errors.Is(err, store.ErrExists) {
			writeErr(w, http.StatusConflict, "email already registered")
			return
		}
		writeErr(w, http.StatusInternalServerError, "failed to create user")
		return
	}
	tok, err := h.auth.SignToken(auth.Claims{
		UserID: u.ID,
		Name:   u.Name,
		Email:  u.Email,
		Color:  u.Color,
	}, 7*24*time.Hour)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "token error")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"token": tok, "user": u})
}

func (h *Handler) Login(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Email    string `json:"email"`
		Password string `json:"password"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json")
		return
	}
	u, err := h.store.GetUserByEmail(body.Email)
	if err != nil || !auth.VerifyPassword(u.PasswordHash, body.Password) {
		writeErr(w, http.StatusUnauthorized, "invalid credentials")
		return
	}
	tok, err := h.auth.SignToken(auth.Claims{
		UserID: u.ID,
		Name:   u.Name,
		Email:  u.Email,
		Color:  u.Color,
	}, 7*24*time.Hour)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "token error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"token": tok, "user": u})
}

func (h *Handler) GuestAuth(w http.ResponseWriter, r *http.Request) {
	var body struct {
		Name string `json:"name"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || strings.TrimSpace(body.Name) == "" {
		writeErr(w, http.StatusBadRequest, "name required")
		return
	}
	uid := "g_" + auth.RandomID(8)
	color := palette[int(time.Now().UnixNano())%len(palette)]
	tok, err := h.auth.SignToken(auth.Claims{
		UserID:  uid,
		Name:    strings.TrimSpace(body.Name),
		Color:   color,
		IsGuest: true,
	}, 24*time.Hour)
	if err != nil {
		writeErr(w, http.StatusInternalServerError, "token error")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"token": tok,
		"user": map[string]any{
			"id":      uid,
			"name":    strings.TrimSpace(body.Name),
			"color":   color,
			"isGuest": true,
		},
	})
}

func (h *Handler) Me(w http.ResponseWriter, r *http.Request) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":      c.UserID,
		"name":    c.Name,
		"email":   c.Email,
		"color":   c.Color,
		"isGuest": c.IsGuest,
	})
}

func (h *Handler) ListRooms(w http.ResponseWriter, r *http.Request) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	rooms := h.store.ListRoomsForUser(c.UserID)
	type roomSummary struct {
		ID          string    `json:"id"`
		Title       string    `json:"title"`
		HasPassword bool      `json:"hasPassword"`
		NodeCount   int       `json:"nodeCount"`
		UpdatedAt   time.Time `json:"updatedAt"`
		Role        models.Role `json:"role"`
	}
	out := make([]roomSummary, 0, len(rooms))
	for _, rm := range rooms {
		role := rm.Settings.DefaultRole
		if rm.OwnerID == c.UserID {
			role = models.RoleOwner
		} else if m, ok := rm.Members[c.UserID]; ok {
			role = m.Role
		}
		out = append(out, roomSummary{
			ID:          rm.ID,
			Title:       rm.Title,
			HasPassword: rm.Settings.HasPassword,
			NodeCount:   len(rm.Nodes),
			UpdatedAt:   rm.UpdatedAt,
			Role:        role,
		})
	}
	writeJSON(w, http.StatusOK, out)
}

func (h *Handler) CreateRoom(w http.ResponseWriter, r *http.Request) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Title       string      `json:"title"`
		Password    string      `json:"password"`
		DefaultRole models.Role `json:"defaultRole"`
		AllowGuests *bool       `json:"allowGuests"`
		TTLHours    int         `json:"ttlHours"`
		MaxUses     int         `json:"maxUses"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json")
		return
	}
	title := strings.TrimSpace(body.Title)
	if title == "" {
		title = "Untitled Canvas"
	}
	defRole := body.DefaultRole
	if defRole == "" {
		defRole = models.RoleEditor
	}
	allowGuests := true
	if body.AllowGuests != nil {
		allowGuests = *body.AllowGuests
	}
	settings := models.RoomSettings{
		DefaultRole: defRole,
		AllowGuests: allowGuests,
		MaxUses:     body.MaxUses,
	}
	if body.Password != "" {
		hash, err := auth.HashPassword(body.Password)
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "hash error")
			return
		}
		settings.PasswordHash = hash
		settings.HasPassword = true
	}
	if body.TTLHours > 0 {
		exp := time.Now().UTC().Add(time.Duration(body.TTLHours) * time.Hour)
		settings.ExpiresAt = &exp
	}
	now := time.Now().UTC()
	rm := &models.Room{
		ID:       auth.RandomID(5),
		Title:    title,
		OwnerID:  c.UserID,
		Settings: settings,
		Members: map[string]models.RoomMember{
			c.UserID: {
				UserID: c.UserID,
				Name:   c.Name,
				Email:  c.Email,
				Role:   models.RoleOwner,
			},
		},
		Nodes: []models.CanvasNode{
			{
				ID:        "n_welcome",
				Type:      "text",
				X:         120,
				Y:         120,
				Width:     320,
				Height:    190,
				Color:     "#007AFF",
				Text:      "# " + title + "\n\nДобро пожаловать на общий холст.\n- [[Идеи]] и #roadmap\n- Переключайтесь в **Graph View** сверху\n- Экспортируйте в `.canvas` (Obsidian)",
				Tags:      []string{"roadmap"},
				UpdatedAt: now.UnixMilli(),
			},
		},
		Edges:     []models.CanvasEdge{},
		Snapshots: []models.Snapshot{},
		CreatedAt: now,
		UpdatedAt: now,
	}
	if err := h.store.CreateRoom(rm); err != nil {
		writeErr(w, http.StatusInternalServerError, "failed to create room")
		return
	}
	writeJSON(w, http.StatusCreated, rm)
}

func (h *Handler) resolveRole(rm *models.Room, c *auth.Claims) models.Role {
	if c == nil {
		return ""
	}
	if rm.OwnerID == c.UserID {
		return models.RoleOwner
	}
	if m, ok := rm.Members[c.UserID]; ok {
		return m.Role
	}
	return rm.Settings.DefaultRole
}

func (h *Handler) RoomAccess(w http.ResponseWriter, r *http.Request, roomID string) {
	rm, err := h.store.GetRoom(roomID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	c := h.claimsFromRequest(r)
	isOwnerOrMember := c != nil && (rm.OwnerID == c.UserID || rm.Members[c.UserID].UserID != "")
	if rm.Settings.ExpiresAt != nil && time.Now().UTC().After(*rm.Settings.ExpiresAt) && !isOwnerOrMember {
		writeErr(w, http.StatusGone, "link expired")
		return
	}
	if rm.Settings.MaxUses > 0 && rm.Settings.UseCount >= rm.Settings.MaxUses && !isOwnerOrMember {
		writeErr(w, http.StatusGone, "link usage limit reached")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"id":          rm.ID,
		"title":       rm.Title,
		"hasPassword": rm.Settings.HasPassword,
		"allowGuests": rm.Settings.AllowGuests,
		"defaultRole": rm.Settings.DefaultRole,
		"expiresAt":   rm.Settings.ExpiresAt,
	})
}

func (h *Handler) JoinRoom(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Password string `json:"password"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)

	rm, err := h.store.GetRoom(roomID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	_, isMember := rm.Members[c.UserID]
	isOwner := rm.OwnerID == c.UserID
	if !isOwner && !isMember {
		if c.IsGuest && !rm.Settings.AllowGuests {
			writeErr(w, http.StatusForbidden, "guests are not allowed in this room")
			return
		}
		if rm.Settings.ExpiresAt != nil && time.Now().UTC().After(*rm.Settings.ExpiresAt) {
			writeErr(w, http.StatusGone, "link expired")
			return
		}
		if rm.Settings.MaxUses > 0 && rm.Settings.UseCount >= rm.Settings.MaxUses {
			writeErr(w, http.StatusGone, "link usage limit reached")
			return
		}
		if rm.Settings.HasPassword && !auth.VerifyPassword(rm.Settings.PasswordHash, body.Password) {
			writeErr(w, http.StatusForbidden, "wrong room password")
			return
		}
		rm, err = h.store.UpdateRoom(roomID, func(cur *models.Room) error {
			cur.Settings.UseCount++
			cur.Members[c.UserID] = models.RoomMember{
				UserID: c.UserID,
				Name:   c.Name,
				Email:  c.Email,
				Role:   cur.Settings.DefaultRole,
			}
			return nil
		})
		if err != nil {
			writeErr(w, http.StatusInternalServerError, "failed to join")
			return
		}
	}

	role := h.resolveRole(rm, c)
	writeJSON(w, http.StatusOK, map[string]any{
		"room": rm,
		"role": role,
	})
}

func (h *Handler) UpdateSettings(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Title         *string      `json:"title"`
		Password      *string      `json:"password"`
		ClearPassword bool         `json:"clearPassword"`
		DefaultRole   *models.Role `json:"defaultRole"`
		AllowGuests   *bool        `json:"allowGuests"`
		TTLHours      *int         `json:"ttlHours"`
		MaxUses       *int         `json:"maxUses"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid json")
		return
	}
	rm, err := h.store.UpdateRoom(roomID, func(cur *models.Room) error {
		if h.resolveRole(cur, c) != models.RoleOwner {
			return errors.New("forbidden")
		}
		if body.Title != nil && strings.TrimSpace(*body.Title) != "" {
			cur.Title = strings.TrimSpace(*body.Title)
		}
		if body.ClearPassword {
			cur.Settings.PasswordHash = ""
			cur.Settings.HasPassword = false
		} else if body.Password != nil && *body.Password != "" {
			hash, err := auth.HashPassword(*body.Password)
			if err != nil {
				return err
			}
			cur.Settings.PasswordHash = hash
			cur.Settings.HasPassword = true
		}
		if body.DefaultRole != nil {
			cur.Settings.DefaultRole = *body.DefaultRole
		}
		if body.AllowGuests != nil {
			cur.Settings.AllowGuests = *body.AllowGuests
		}
		if body.TTLHours != nil {
			if *body.TTLHours <= 0 {
				cur.Settings.ExpiresAt = nil
			} else {
				exp := time.Now().UTC().Add(time.Duration(*body.TTLHours) * time.Hour)
				cur.Settings.ExpiresAt = &exp
			}
		}
		if body.MaxUses != nil {
			cur.Settings.MaxUses = *body.MaxUses
		}
		return nil
	})
	if err != nil {
		if err.Error() == "forbidden" {
			writeErr(w, http.StatusForbidden, "only owner can update settings")
			return
		}
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	writeJSON(w, http.StatusOK, rm)
}

func (h *Handler) UpdateMemberRole(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		UserID string      `json:"userId"`
		Role   models.Role `json:"role"`
		Remove bool        `json:"remove"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil || body.UserID == "" {
		writeErr(w, http.StatusBadRequest, "invalid payload")
		return
	}
	rm, err := h.store.UpdateRoom(roomID, func(cur *models.Room) error {
		if h.resolveRole(cur, c) != models.RoleOwner {
			return errors.New("forbidden")
		}
		if body.UserID == cur.OwnerID {
			return errors.New("cannot modify owner")
		}
		if body.Remove {
			delete(cur.Members, body.UserID)
			return nil
		}
		m, ok := cur.Members[body.UserID]
		if !ok {
			return errors.New("member not found")
		}
		m.Role = body.Role
		cur.Members[body.UserID] = m
		return nil
	})
	if err != nil {
		writeErr(w, http.StatusForbidden, err.Error())
		return
	}
	writeJSON(w, http.StatusOK, rm.Members)
}

func (h *Handler) CreateSnapshot(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Label string `json:"label"`
	}
	_ = json.NewDecoder(r.Body).Decode(&body)
	label := strings.TrimSpace(body.Label)
	if label == "" {
		label = "Snapshot " + time.Now().Format("15:04:05")
	}
	var created models.Snapshot
	_, err := h.store.UpdateRoom(roomID, func(cur *models.Room) error {
		if !h.resolveRole(cur, c).CanEdit() {
			return errors.New("forbidden")
		}
		nodesCopy := append([]models.CanvasNode(nil), cur.Nodes...)
		edgesCopy := append([]models.CanvasEdge(nil), cur.Edges...)
		created = models.Snapshot{
			ID:        "snap_" + auth.RandomID(4),
			Label:     label,
			Author:    c.Name,
			CreatedAt: time.Now().UTC(),
			Nodes:     nodesCopy,
			Edges:     edgesCopy,
		}
		cur.Snapshots = append([]models.Snapshot{created}, cur.Snapshots...)
		if len(cur.Snapshots) > 30 {
			cur.Snapshots = cur.Snapshots[:30]
		}
		return nil
	})
	if err != nil {
		writeErr(w, http.StatusForbidden, err.Error())
		return
	}
	writeJSON(w, http.StatusCreated, created)
}

func (h *Handler) RestoreSnapshot(w http.ResponseWriter, r *http.Request, roomID, snapID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	rm, err := h.store.UpdateRoom(roomID, func(cur *models.Room) error {
		if !h.resolveRole(cur, c).CanEdit() {
			return errors.New("forbidden")
		}
		for _, s := range cur.Snapshots {
			if s.ID == snapID {
				cur.Nodes = append([]models.CanvasNode(nil), s.Nodes...)
				cur.Edges = append([]models.CanvasEdge(nil), s.Edges...)
				return nil
			}
		}
		return errors.New("snapshot not found")
	})
	if err != nil {
		writeErr(w, http.StatusBadRequest, err.Error())
		return
	}
	raw, _ := json.Marshal(map[string]any{
		"nodes": rm.Nodes,
		"edges": rm.Edges,
	})
	h.hub.BroadcastRaw(roomID, ws.Envelope{
		Type:    "canvas_replace",
		RoomID:  roomID,
		Payload: raw,
	})
	writeJSON(w, http.StatusOK, rm)
}

func (h *Handler) ExportCanvas(w http.ResponseWriter, r *http.Request, roomID string) {
	rm, err := h.store.GetRoom(roomID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	format := r.URL.Query().Get("format")
	if format == "html" {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="`+rm.ID+`.html"`)
		_, _ = w.Write([]byte(renderStandaloneHTML(rm)))
		return
	}
	if format == "svg" {
		w.Header().Set("Content-Type", "image/svg+xml; charset=utf-8")
		w.Header().Set("Content-Disposition", `attachment; filename="`+rm.ID+`.svg"`)
		_, _ = w.Write([]byte(renderSVG(rm)))
		return
	}
	if format == "obsidian" {
		obs := models.ObsidianCanvas{
			Nodes: make([]models.ObsidianNode, 0, len(rm.Nodes)),
			Edges: make([]models.ObsidianEdge, 0, len(rm.Edges)),
		}
		for _, n := range rm.Nodes {
			t := n.Type
			if t == "" {
				t = "text"
			}
			obs.Nodes = append(obs.Nodes, models.ObsidianNode{
				ID:     n.ID,
				Type:   t,
				X:      n.X,
				Y:      n.Y,
				Width:  n.Width,
				Height: n.Height,
				Color:  n.Color,
				Text:   n.Text,
				Label:  n.Label,
				URL:    n.URL,
			})
		}
		for _, e := range rm.Edges {
			obs.Edges = append(obs.Edges, models.ObsidianEdge{
				ID:       e.ID,
				FromNode: e.FromNode,
				FromSide: e.FromSide,
				ToNode:   e.ToNode,
				ToSide:   e.ToSide,
				Color:    e.Color,
				Label:    e.Label,
				ToEnd:    e.ToEnd,
			})
		}
		w.Header().Set("Content-Disposition", `attachment; filename="`+rm.ID+`.canvas"`)
		writeJSON(w, http.StatusOK, obs)
		return
	}
	w.Header().Set("Content-Disposition", `attachment; filename="`+rm.ID+`.atelier.json"`)
	writeJSON(w, http.StatusOK, map[string]any{
		"format": "atelier-canvas-v1",
		"title":  rm.Title,
		"nodes":  rm.Nodes,
		"edges":  rm.Edges,
	})
}

func (h *Handler) ImportCanvas(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	var body struct {
		Mode  string              `json:"mode"`
		Nodes []models.CanvasNode `json:"nodes"`
		Edges []models.CanvasEdge `json:"edges"`
	}
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		writeErr(w, http.StatusBadRequest, "invalid canvas json")
		return
	}
	rm, err := h.store.UpdateRoom(roomID, func(cur *models.Room) error {
		if !h.resolveRole(cur, c).CanEdit() {
			return errors.New("forbidden")
		}
		if body.Mode == "merge" {
			idMap := make(map[string]string, len(body.Nodes))
			for _, n := range body.Nodes {
				newID := n.ID
				if newID == "" {
					newID = "n_" + auth.RandomID(4)
				} else {
					newID = newID + "_" + auth.RandomID(2)
				}
				idMap[n.ID] = newID
				n.ID = newID
				n.X += 60
				n.Y += 60
				cur.Nodes = append(cur.Nodes, n)
			}
			for _, e := range body.Edges {
				e.ID = "e_" + auth.RandomID(4)
				if mapped, ok := idMap[e.FromNode]; ok {
					e.FromNode = mapped
				}
				if mapped, ok := idMap[e.ToNode]; ok {
					e.ToNode = mapped
				}
				cur.Edges = append(cur.Edges, e)
			}
			return nil
		}
		cur.Nodes = body.Nodes
		cur.Edges = body.Edges
		return nil
	})
	if err != nil {
		writeErr(w, http.StatusForbidden, err.Error())
		return
	}
	raw, _ := json.Marshal(map[string]any{
		"nodes": rm.Nodes,
		"edges": rm.Edges,
	})
	h.hub.BroadcastRaw(roomID, ws.Envelope{
		Type:    "canvas_replace",
		RoomID:  roomID,
		Payload: raw,
	})
	writeJSON(w, http.StatusOK, rm)
}

func (h *Handler) WebSocket(w http.ResponseWriter, r *http.Request, roomID string) {
	c := h.claimsFromRequest(r)
	if c == nil {
		writeErr(w, http.StatusUnauthorized, "unauthorized")
		return
	}
	rm, err := h.store.GetRoom(roomID)
	if err != nil {
		writeErr(w, http.StatusNotFound, "room not found")
		return
	}
	role := h.resolveRole(rm, c)
	info := ws.ClientInfo{
		ClientID: "c_" + auth.RandomID(6),
		UserID:   c.UserID,
		Name:     c.Name,
		Color:    c.Color,
		Role:     role,
	}
	h.hub.ServeWS(w, r, roomID, info)
}
