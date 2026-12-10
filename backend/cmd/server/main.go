package main

import (
	"log"
	"net/http"
	"os"
	"strings"

	"atelier-canvas/internal/api"
	"atelier-canvas/internal/auth"
	"atelier-canvas/internal/store"
	"atelier-canvas/internal/ws"
)

func withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin == "" {
			origin = "*"
		}
		w.Header().Set("Access-Control-Allow-Origin", origin)
		w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PATCH, PUT, DELETE, OPTIONS")
		w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func main() {
	dataDir := os.Getenv("DATA_DIR")
	if dataDir == "" {
		dataDir = "./data"
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	secret := os.Getenv("JWT_SECRET")

	st, err := store.New(dataDir)
	if err != nil {
		log.Fatalf("store init: %v", err)
	}
	as := auth.NewService(secret)
	hub := ws.NewHub(st)
	h := api.NewHandler(st, as, hub)

	mux := http.NewServeMux()
	mux.HandleFunc("/health", func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok"))
	})

	mux.HandleFunc("/api/auth/register", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			h.Register(w, r)
		}
	})
	mux.HandleFunc("/api/auth/login", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			h.Login(w, r)
		}
	})
	mux.HandleFunc("/api/auth/guest", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			h.GuestAuth(w, r)
		}
	})
	mux.HandleFunc("/api/auth/me", func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodGet {
			h.Me(w, r)
		}
	})

	mux.HandleFunc("/api/rooms", func(w http.ResponseWriter, r *http.Request) {
		switch r.Method {
		case http.MethodGet:
			h.ListRooms(w, r)
		case http.MethodPost:
			h.CreateRoom(w, r)
		default:
			w.WriteHeader(http.StatusMethodNotAllowed)
		}
	})

	mux.HandleFunc("/api/rooms/", func(w http.ResponseWriter, r *http.Request) {
		trimmed := strings.TrimPrefix(r.URL.Path, "/api/rooms/")
		parts := strings.Split(strings.Trim(trimmed, "/"), "/")
		if len(parts) == 0 || parts[0] == "" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		roomID := parts[0]
		if len(parts) == 1 && r.Method == http.MethodGet {
			h.RoomAccess(w, r, roomID)
			return
		}
		if len(parts) == 2 {
			switch parts[1] {
			case "join":
				if r.Method == http.MethodPost {
					h.JoinRoom(w, r, roomID)
					return
				}
			case "public":
				if r.Method == http.MethodGet {
					h.PublicEmbed(w, r, roomID)
					return
				}
			case "settings":
				if r.Method == http.MethodPatch {
					h.UpdateSettings(w, r, roomID)
					return
				}
			case "members":
				if r.Method == http.MethodPatch {
					h.UpdateMemberRole(w, r, roomID)
					return
				}
			case "snapshots":
				if r.Method == http.MethodPost {
					h.CreateSnapshot(w, r, roomID)
					return
				}
			case "export":
				if r.Method == http.MethodGet {
					h.ExportCanvas(w, r, roomID)
					return
				}
			case "import":
				if r.Method == http.MethodPost {
					h.ImportCanvas(w, r, roomID)
					return
				}
			}
		}
		if len(parts) == 4 && parts[1] == "snapshots" && parts[3] == "restore" && r.Method == http.MethodPost {
			h.RestoreSnapshot(w, r, roomID, parts[2])
			return
		}
		w.WriteHeader(http.StatusNotFound)
	})

	mux.HandleFunc("/ws/rooms/", func(w http.ResponseWriter, r *http.Request) {
		roomID := strings.Trim(strings.TrimPrefix(r.URL.Path, "/ws/rooms/"), "/")
		if roomID == "" {
			w.WriteHeader(http.StatusNotFound)
			return
		}
		h.WebSocket(w, r, roomID)
	})

	log.Printf("Atelier Canvas Go backend listening on :%s", port)
	if err := http.ListenAndServe(":"+port, withCORS(mux)); err != nil {
		log.Fatal(err)
	}
}
