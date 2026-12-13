# WA_APP (backend) + WA_WEBAPP (frontend)

CRM for a DSA agent: customers, groups, templates with `{name}` / `{offer}`, safe bulk WhatsApp
campaigns (random delay, daily cap, pause/resume, STOP opt-out) and lead tracking.
WhatsApp itself runs in **WA-AKG** (`../WA-AKG`), this backend calls its API.

## Run (PC)
1. Start WA-AKG:        `cd ../WA-AKG && npm run dev`        (port 3000)
2. Build the web app:   `cd ../WA_WEBAPP && npm install && npm run build`
3. Start this backend:  `npm install && npx prisma db push && npm run create-agent -- you@mail.com Password123 "Name" && npm start`
4. Open `http://<PC-IP>:4000` on the phone (same Wi-Fi) → Add to Home Screen.

Needs `.env` (copy `.env.example`): `WA_API_KEY` is the API key of a WA-AKG user.
Data lives in Postgres schema `fin_crm`.
