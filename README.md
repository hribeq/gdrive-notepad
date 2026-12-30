# DriveNote — Free Notepad for Google Drive

A fast, zero-dependency, 100% client-side Notepad web app for editing plain-text files (`.txt`, `.md`, `.csv`, `.json`, `.log`, etc.) directly in **Google Drive**.

Because it has **no backend server**, you can host it for free (GitHub Pages, Cloudflare Pages, Netlify, or just locally) and keep full control of your own data.

## Features
- **Clean Notepad experience**: light/dark mode, monospace/sans toggle, font size (`A-` / `A+`), word wrap toggle, Tab-to-spaces, line/col/word/char status bar.
- **Find & Replace** (`Ctrl+F`) with case-sensitive toggle, next/prev, Replace, and Replace All.
- **Direct Google Drive editing**: browse, search, open, create, rename, and save (`Ctrl+S`) plain-text files straight back to Drive.
- **Local fallback**: open local files (`Ctrl+O`), drag & drop into the editor, and download/save locally without signing in.
- **Drive "Open with" ready**: supports the `?state={"ids":["..."]}` launch parameter used by Google Drive UI integrations.

## Quick Start (Local)

Serve the folder over `http://localhost` (Google OAuth requires `http://` or `https://`, not `file://`):

```powershell
cd "C:\Users\Radek Hrib\.gemini\antigravity\scratch\gdrive-notepad"
python -m http.server 8080
```

Then open `http://localhost:8080`.

## Connect Your Free Google Drive OAuth Client ID

1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a free project.
2. Open **APIs & Services → Library**, search for **Google Drive API**, and click **Enable**.
3. Open **APIs & Services → OAuth consent screen**:
   - Choose **External**.
   - Fill in the app name (e.g., `DriveNote`) and your email.
   - Add yourself under **Test users** (keeps it completely private and avoids Google verification for personal use).
4. Open **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - Under **Authorized JavaScript origins**, add your origin (e.g., `http://localhost:8080` or `https://yourname.github.io`).
5. Copy the generated **Client ID** (`...apps.googleusercontent.com`).
6. In **DriveNote**, click the **⚙** button in the top-right, paste the Client ID, and click **Save Settings**.
7. Click **Sign in** and start opening/saving Drive files!

> **Privacy note:** By default `drive.js` requests the `https://www.googleapis.com/auth/drive` scope so you can browse and edit *existing* text files in your Drive. If you only want DriveNote to access files it creates or that you explicitly pick with Google Drive's "Open with" menu, change `SCOPE` in `drive.js` to `https://www.googleapis.com/auth/drive.file`.

## Free Hosting Options
- **GitHub Pages** — push these 4 files (`index.html`, `styles.css`, `drive.js`, `app.js`) to a repo and enable Pages.
- **Cloudflare Pages** or **Netlify** — drag & drop the folder, free HTTPS URL immediately.
- Just remember to add your hosted URL to **Authorized JavaScript origins** in Google Cloud Console.
