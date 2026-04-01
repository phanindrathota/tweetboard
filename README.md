# Tweetboard

A lightweight dashboard that connects to a Twitter/X account, loads the accounts that the logged-in user follows, and displays selected timelines side by side.

## Features
- Login with Twitter OAuth 2.0
- Load followed accounts and select which ones to watch
- Show tweets side by side with original text
- Manual refresh + automatic refresh every hour

## Setup
1. Create a Twitter Developer App and enable OAuth 2.0.
2. Set callback URL to `http://localhost:3000/auth/twitter/callback` (or your deployed URL).
3. Copy env file:
   ```bash
   cp .env.example .env
   ```
4. Fill in credentials in `.env`.
5. Install and run:
   ```bash
   npm install
   npm start
   ```
6. Open `http://localhost:3000`.

## Notes
- This app keeps sessions in-memory for simplicity.
- Production deployment should use persistent session storage and HTTPS.
