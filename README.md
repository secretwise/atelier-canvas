# atelier-canvas

совместный бесконечный холст в реальном времени.

## стек

- backend: Go 1.22+ (`net/http`, `gorilla/websocket`, `bcrypt`, HMAC-SHA256)
- frontend: Next.js 15 (App Router, React 19, TypeScript, Tailwind CSS v4)

## запуск

docker:
```bash
docker compose up --build
```

локально:

```bash
cd backend
go mod tidy
go run ./cmd/server
```

во втором терминале:
```bash
cd frontend
npm install
npm run dev
```

