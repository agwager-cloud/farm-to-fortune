# Farm to Fortune v0.1.35 — Online Deployment Guide

This project is prepared for:

- Render Free Web Service for the Node/WebSocket server
- itch.io HTML5 hosting for the browser client
- Direct secure WebSocket connection from itch.io to Render
- Automatic retry while a sleeping free server wakes

The game client does not perform an HTTP `/health` request before connecting. It opens a secure WebSocket directly and retries until connected.

## Part 1 — Apply the hotfix locally

Extract the v0.1.35 hotfix directly over:

```text
C:\Projects\farm
```

Allow Windows to replace the changed files.

## Part 2 — Test locally before publishing

Open PowerShell:

```powershell
cd C:\Projects\farm
npm --prefix client install
npm --prefix server install
.\start-local.ps1
```

Test hosting, joining, the tutorial, a 5-minute Basic match and a 10-minute Full match.

## Part 3 — Create a GitHub repository

On GitHub:

1. Create a new repository named `farm-to-fortune`.
2. Do not add a README, licence or `.gitignore` on GitHub because the local project already contains them.
3. Copy the repository HTTPS address.

In PowerShell:

```powershell
cd C:\Projects\farm
git init
git add .
git commit -m "Prepare Farm to Fortune v0.1.35 for online testing"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/farm-to-fortune.git
git push -u origin main
```

If the folder is already linked to GitHub:

```powershell
cd C:\Projects\farm
git add .
git commit -m "Prepare v0.1.35 for Render and itch.io"
git push
```

## Part 4 — Deploy the server on Render

### Recommended Blueprint method

1. Sign in to Render.
2. Open **New** and choose **Blueprint**.
3. Connect GitHub if requested.
4. Select the `farm-to-fortune` repository.
5. Render reads the included `render.yaml`.
6. Confirm the service:
   - Name: `farm-to-fortune-server`
   - Type: Web Service
   - Plan: Free
   - Region: Singapore
   - Root directory: `server`
   - Build command: `npm ci --omit=dev`
   - Start command: `npm start`
7. Create/apply the Blueprint.
8. Wait until the deploy status is **Live**.

The Render service page will show an address such as:

```text
https://farm-to-fortune-server.onrender.com
```

Copy the exact address shown in your own Render dashboard. If Render adds a suffix, use that full address.

### Manual Web Service method

Use this only if you do not use the Blueprint:

- New → Web Service
- Source: your GitHub repository
- Language/runtime: Node
- Branch: `main`
- Root Directory: `server`
- Region: Singapore
- Build Command: `npm ci --omit=dev`
- Start Command: `npm start`
- Instance Type: Free
- Environment variable: `NODE_VERSION` = `22.12.0`
- Environment variable: `MAX_PLAYERS` = `40`
- Health Check Path: `/`

After deployment, open the Render service URL once. You should see JSON containing `Farm to Fortune server` and `status: online`.

## Part 5 — Build the itch.io ZIP

Use the exact Render address from the dashboard:

```powershell
cd C:\Projects\farm
.\build-itch.ps1 -ServerUrl "https://YOUR-SERVICE.onrender.com"
```

The script automatically converts `https://` to `wss://`, validates the URL, builds the client, checks that `index.html` is at the ZIP root, and creates:

```text
C:\Projects\farm\release\Farm-to-Fortune-v0.1.35-itch.zip
```

It also creates a SHA-256 checksum file in the same folder.

Do not upload the whole project or the `client` folder. Upload only the generated ZIP from the `release` folder.

## Part 6 — Create the itch.io page

1. Sign in to itch.io.
2. Open Dashboard → Create new project/game.
3. Title: `Farm to Fortune`.
4. Kind of project/game: **HTML** or **HTML Game**.
5. Pricing: choose `No payments` for classroom testing, or your preferred setting.
6. Upload `Farm-to-Fortune-v0.1.35-itch.zip`.
7. Mark the uploaded file as playable in the browser if itch.io asks.
8. Embed option: **Embed in page**.
9. Viewport width: `1280`.
10. Viewport height: `720`.
11. Enable the fullscreen button.
12. Enable **Mobile Friendly**.
13. Keep scrollbars disabled.
14. Save the page as Draft/Restricted while testing.

Recommended test description:

```text
A classroom multiplayer farming and cooking game for up to 40 players.
The multiplayer server uses a free hosting service and may take up to 60 seconds to wake on the first connection.
```

## Part 7 — Online test checklist

Test in this order:

1. Open the itch.io game on the host computer.
2. Enter a name and press Host Game.
3. Confirm Host and Join disable while connecting.
4. Allow up to 60 seconds for the first free-server wake.
5. Confirm the lobby appears and displays a five-digit room code.
6. Join from another computer, phone and iPad.
7. Test portrait login and keyboard closing on a phone.
8. Start a 5-minute Basic match.
9. Test a 10-minute Full match.
10. Confirm the timer, orders, cooking, reputation, special deals and final results stay synchronized.
11. Leave the service idle for more than 15 minutes, then repeat the first-connection test.

## Updating the game later

For server changes:

```powershell
cd C:\Projects\farm
git add .
git commit -m "Describe the server update"
git push
```

Render automatically redeploys from the linked branch.

For client changes, rebuild and upload a replacement itch.io ZIP:

```powershell
cd C:\Projects\farm
.\build-itch.ps1
```

The script remembers the last Render WebSocket URL in `client\.env.production`, which is excluded from Git.
