import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import cookieParser from 'cookie-parser';
import dotenv from 'dotenv';
import express from 'express';
import { TwitterApi } from 'twitter-api-v2';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const {
  PORT = 3000,
  TWITTER_CLIENT_ID,
  TWITTER_CLIENT_SECRET,
  TWITTER_CALLBACK_URL = 'http://localhost:3000/auth/twitter/callback',
} = process.env;

const app = express();
app.use(express.json());
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

const sessions = new Map();

const callbackURL = new URL(TWITTER_CALLBACK_URL);
const callbackPath = callbackURL.pathname;

const getAnonymousClient = () =>
  new TwitterApi({
    clientId: TWITTER_CLIENT_ID,
    clientSecret: TWITTER_CLIENT_SECRET,
  });

function requireSession(req, res, next) {
  const sid = req.cookies.sid;
  if (!sid || !sessions.has(sid)) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  req.session = sessions.get(sid);
  req.sid = sid;
  return next();
}

function getUserClient(session) {
  return new TwitterApi(session.accessToken);
}

app.get('/auth/twitter', (req, res) => {
  if (!TWITTER_CLIENT_ID || !TWITTER_CLIENT_SECRET) {
    return res.status(500).send('Twitter OAuth credentials are missing. Configure .env first.');
  }

  const anonClient = getAnonymousClient();
  const state = crypto.randomBytes(16).toString('hex');
  const codeVerifier = crypto.randomBytes(32).toString('hex');

  const { url, codeChallenge } = anonClient.generateOAuth2AuthLink(TWITTER_CALLBACK_URL, {
    scope: ['tweet.read', 'users.read', 'follows.read', 'offline.access'],
    state,
    code_challenge_method: 's256',
    code_challenge: codeVerifier,
  });

  sessions.set(state, { codeVerifier, isLoginState: true, createdAt: Date.now() });
  return res.redirect(url);
});

app.get(callbackPath, async (req, res) => {
  const { state, code } = req.query;
  if (!state || !code || typeof state !== 'string' || typeof code !== 'string') {
    return res.status(400).send('Invalid OAuth callback query params.');
  }

  const stateRecord = sessions.get(state);
  if (!stateRecord?.isLoginState) {
    return res.status(400).send('OAuth state is invalid or expired.');
  }

  try {
    const anonClient = getAnonymousClient();
    const { client: loggedClient, accessToken, refreshToken, expiresIn } =
      await anonClient.loginWithOAuth2({
        code,
        codeVerifier: stateRecord.codeVerifier,
        redirectUri: TWITTER_CALLBACK_URL,
      });

    const me = await loggedClient.v2.me();

    const sid = crypto.randomBytes(24).toString('hex');
    sessions.set(sid, {
      accessToken,
      refreshToken,
      expiresAt: Date.now() + expiresIn * 1000,
      me: me.data,
    });

    sessions.delete(state);

    res.cookie('sid', sid, {
      httpOnly: true,
      sameSite: 'lax',
      secure: false,
      maxAge: 1000 * 60 * 60 * 24,
    });

    return res.redirect('/');
  } catch (error) {
    console.error(error);
    return res.status(500).send('Twitter login failed.');
  }
});

app.post('/api/logout', requireSession, (req, res) => {
  sessions.delete(req.sid);
  res.clearCookie('sid');
  return res.json({ ok: true });
});

app.get('/api/me', requireSession, (req, res) => {
  return res.json({ user: req.session.me });
});

app.get('/api/following', requireSession, async (req, res) => {
  try {
    const client = getUserClient(req.session);
    const following = await client.v2.following(req.session.me.id, {
      asPaginator: true,
      'user.fields': ['username', 'profile_image_url', 'name'],
      max_results: 100,
    });

    const users = [];
    for await (const user of following) {
      users.push(user);
      if (users.length >= 100) break;
    }

    return res.json({ users });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Unable to load following list.' });
  }
});

app.post('/api/tweets', requireSession, async (req, res) => {
  const { userIds } = req.body;

  if (!Array.isArray(userIds) || userIds.length === 0) {
    return res.status(400).json({ error: 'userIds must be a non-empty array.' });
  }

  const uniqueUserIds = [...new Set(userIds)].slice(0, 8);

  try {
    const client = getUserClient(req.session);

    const timelinePromises = uniqueUserIds.map(async (userId) => {
      const tweets = await client.v2.userTimeline(userId, {
        max_results: 10,
        'tweet.fields': ['created_at', 'text', 'author_id'],
        exclude: ['replies'],
      });

      return {
        userId,
        tweets: tweets.data?.data ?? [],
      };
    });

    const timelines = await Promise.all(timelinePromises);
    return res.json({ timelines, fetchedAt: new Date().toISOString() });
  } catch (error) {
    console.error(error);
    return res.status(500).json({ error: 'Unable to load tweets.' });
  }
});

app.listen(PORT, () => {
  console.log(`Tweetboard is running at http://localhost:${PORT}`);
});
