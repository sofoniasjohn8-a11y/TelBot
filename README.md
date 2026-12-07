# Telegram Intelligence Agent – Backend

An AI-powered system that collects information from selected Telegram sources, analyses discussions, and generates overnight, daily, and weekly intelligence reports.

This is **Milestone 1**: the Telegram bot foundation and Express backend.

---

## Prerequisites

| Requirement | Version |
|-------------|---------|
| Node.js | ≥ 18.0.0 |
| npm | ≥ 9.0.0 |
| A Telegram bot token | Obtained from [@BotFather](https://t.me/BotFather) |

---

## Installation

```bash
cd backend
npm install
```

---

## Environment variable configuration

1. The file `backend/.env` already exists (it is listed in `.gitignore`).
2. Open `backend/.env` in your editor.
3. Paste your bot token on the `TELEGRAM_BOT_TOKEN=` line:

```
TELEGRAM_BOT_TOKEN=123456789:ABCDefGhIJKlmNoPQRsTUVwxyZ
```

4. Leave `PORT` and `NODE_ENV` at their defaults unless you have a reason to change them.

> The token is never written to source code, logged, or exposed through the API.  
> See `.env.example` for a full list of supported variables.

---

## Running the backend

### Development (auto-restart on file changes)

```bash
cd backend
npm run dev
```

### Production

```bash
cd backend
npm start
```

The server starts on **http://localhost:3000** by default.

---

## Testing the health endpoint

```bash
curl http://localhost:3000/api/health
```

Expected response:

```json
{
  "application": "Telegram Intelligence Agent",
  "status": "ok",
  "timestamp": "2026-11-20T19:00:00.000Z"
}
```

---

## Testing the Telegram bot

1. Add your token to `backend/.env` (see above).
2. Start the server with `npm run dev`.
3. Open Telegram and search for **@Ictus7337Bot**.
4. Send `/start` – you should receive the welcome message.
5. Test each command: `/help`, `/overnight`, `/today`, `/weekly`, `/sources`, `/topics`, `/ask`.
6. Send a plain text message – the bot should reply with a "coming soon" notice.

---

## Project structure

```
backend/
├── src/
│   ├── bot/
│   │   ├── bot.js          # Bot instance, polling setup, shutdown
│   │   └── commands.js     # Command handlers + Telegram menu registration
│   ├── config/
│   │   └── env.js          # dotenv loader + startup validation
│   ├── routes/
│   │   └── health.routes.js
│   ├── services/           # Reserved for future business logic
│   ├── app.js              # Express app (middleware + routes)
│   └── server.js           # Entry point: starts server + bot
├── .env                    # Local secrets (git-ignored)
├── .env.example            # Template for environment variables
├── .gitignore
├── package.json
└── README.md
```

---

## Implemented commands (Milestone 1)

| Command | Description |
|---------|-------------|
| `/start` | Welcome message |
| `/help` | Command list |
| `/overnight` | Placeholder – overnight report |
| `/today` | Placeholder – daily report |
| `/weekly` | Placeholder – weekly report |
| `/sources` | Placeholder – source management |
| `/topics` | Placeholder – topic explorer |
| `/ask` | Placeholder – natural-language queries |

---

## Roadmap

- **Milestone 2** – Telegram source ingestion (channel/group listener)
- **Milestone 3** – Message storage (database layer)
- **Milestone 4** – AI analysis and report generation
- **Milestone 5** – Scheduled overnight / daily / weekly delivery
