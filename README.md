# WST Interview Management & Monitoring System

Requirements: Node.js 22.13+ (https://nodejs.org). No `npm install` needed - SQLite is built into Node.

    node server.js          (or: npm start)
    open http://localhost:8000
    login: superadmin / admin123   (change it from the top bar)

## Structure
- `server.js`  - web server + REST API
- `public/`    - web pages (index.html, app.js, style.css, logo.png)
- `data/`      - database file `wst_interviews.db` (created on first run; copy it to back up)
- `Dockerfile` - optional: `docker build -t wst-interviews .` then `docker run -p 8000:8000 -v wst-data:/app/data wst-interviews`

## Options
Change port / allow LAN access: `PORT=3000 HOST=0.0.0.0 node server.js`
(Windows PowerShell: `$env:PORT=3000; $env:HOST="0.0.0.0"; node server.js`)

## Roles
Super Admin (everything + Settings), Admin/HR (candidates, positions, interviews, interviewer accounts), Interviewer (assigned interviews + feedback).
