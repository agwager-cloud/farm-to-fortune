# Farm to Fortune v0.1.35

A classroom multiplayer farming, fishing, cooking and business game for up to 40 players.

## Technology

- Phaser 3 and Vite client
- Node.js WebSocket server
- Render Web Service deployment
- itch.io HTML5 client deployment

## Local testing

```powershell
cd C:\Projects\farm
npm --prefix client install
npm --prefix server install
.\start-local.ps1
```

Open `http://localhost:5173` on the host computer.

## Online deployment

Read `ONLINE-DEPLOYMENT-GUIDE.md` for the complete Render, GitHub and itch.io process.

The production client connects directly by secure WebSocket. It does not send a separate HTTP health request before connecting. A sleeping Render Free service can take about one minute to wake, so the login screen disables Host and Join and retries automatically without an overall production timeout.

## Build the itch.io client

After Render is live:

```powershell
cd C:\Projects\farm
.\build-itch.ps1 -ServerUrl "https://YOUR-SERVICE.onrender.com"
```

Output:

```text
release\Farm-to-Fortune-v0.1.35-itch.zip
```

## Important files

- `render.yaml` — Render Blueprint
- `ONLINE-DEPLOYMENT-GUIDE.md` — step-by-step publishing instructions
- `build-itch.ps1` — validated itch.io production build
- `client/src/net/GameSocket.js` — direct WebSocket wake/retry logic
- `client/src/scenes/StartScene.js` — login and connection messaging
- `server/src/index.js` — authoritative multiplayer server
