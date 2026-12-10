package store

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"atelier-canvas/internal/models"
)

var (
	ErrNotFound = errors.New("not found")
	ErrExists   = errors.New("already exists")
)

type persistedData struct {
	Users map[string]*models.User `json:"users"`
	Rooms map[string]*models.Room `json:"rooms"`
}

type Store struct {
	mu       sync.RWMutex
	filePath string
	users    map[string]*models.User
	rooms    map[string]*models.Room
}

func New(dataDir string) (*Store, error) {
	if err := os.MkdirAll(dataDir, 0o755); err != nil {
		return nil, err
	}
	s := &Store{
		filePath: filepath.Join(dataDir, "atelier.json"),
		users:    make(map[string]*models.User),
		rooms:    make(map[string]*models.Room),
	}
	if err := s.load(); err != nil {
		return nil, err
	}
	return s, nil
}

func (s *Store) load() error {
	raw, err := os.ReadFile(s.filePath)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return err
	}
	var d persistedData
	if err := json.Unmarshal(raw, &d); err != nil {
		return err
	}
	if d.Users != nil {
		s.users = d.Users
	}
	if d.Rooms != nil {
		s.rooms = d.Rooms
	}
	return nil
}

func (s *Store) saveLocked() error {
	d := persistedData{
		Users: s.users,
		Rooms: s.rooms,
	}
	raw, err := json.MarshalIndent(d, "", "  ")
	if err != nil {
		return err
	}
	tmp := s.filePath + ".tmp"
	if err := os.WriteFile(tmp, raw, 0o644); err != nil {
		return err
	}
	return os.Rename(tmp, s.filePath)
}

func (s *Store) CreateUser(u *models.User) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	email := strings.ToLower(strings.TrimSpace(u.Email))
	for _, existing := range s.users {
		if strings.ToLower(existing.Email) == email {
			return ErrExists
		}
	}
	u.Email = email
	s.users[u.ID] = u
	return s.saveLocked()
}

func (s *Store) GetUserByEmail(email string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	target := strings.ToLower(strings.TrimSpace(email))
	for _, u := range s.users {
		if strings.ToLower(u.Email) == target {
			return u, nil
		}
	}
	return nil, ErrNotFound
}

func (s *Store) GetUserByID(id string) (*models.User, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	u, ok := s.users[id]
	if !ok {
		return nil, ErrNotFound
	}
	return u, nil
}

func (s *Store) CreateRoom(r *models.Room) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.rooms[r.ID] = r
	return s.saveLocked()
}

func (s *Store) GetRoom(id string) (*models.Room, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.rooms[id]
	if !ok {
		return nil, ErrNotFound
	}
	return r, nil
}

func (s *Store) ListRoomsForUser(userID string) []*models.Room {
	s.mu.RLock()
	defer s.mu.RUnlock()
	var out []*models.Room
	for _, r := range s.rooms {
		if r.OwnerID == userID {
			out = append(out, r)
			continue
		}
		if _, ok := r.Members[userID]; ok {
			out = append(out, r)
		}
	}
	return out
}

func (s *Store) UpdateRoom(id string, fn func(r *models.Room) error) (*models.Room, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	r, ok := s.rooms[id]
	if !ok {
		return nil, ErrNotFound
	}
	if err := fn(r); err != nil {
		return nil, err
	}
	r.UpdatedAt = time.Now().UTC()
	if err := s.saveLocked(); err != nil {
		return nil, err
	}
	return r, nil
}
