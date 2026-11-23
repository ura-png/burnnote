export class RedditAdapter {
  constructor(
    { clientId, clientSecret, username, password, userAgent },
    fetchImpl = fetch
  ) {
    this.platform = 'reddit';
    this.creds = { clientId, clientSecret, username, password, userAgent };
    this.fetchImpl = fetchImpl;
    this._token = null;
    this._tokenExpiresAt = 0;
  }

  async _getAccessToken() {
    if (this._token && Date.now() < this._tokenExpiresAt - 60_000) {
      return this._token;
    }
    const basic = Buffer.from(`${this.creds.clientId}:${this.creds.clientSecret}`).toString(
      'base64'
    );
    const body = new URLSearchParams({
      grant_type: 'password',
      username: this.creds.username,
      password: this.creds.password,
    });

    const res = await this.fetchImpl('https://www.reddit.com/api/v1/access_token', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'User-Agent': this.creds.userAgent,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body,
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.access_token) {
      const err = new Error(
        `Reddit OAuth error (${res.status}): ${data.error || res.statusText}`
      );
      err.statusCode = res.status;
      throw err;
    }

    this._token = data.access_token;
    this._tokenExpiresAt = Date.now() + (data.expires_in || 3600) * 1000;
    return this._token;
  }

  async publish({ target, title, text }) {
    const token = await this._getAccessToken();
    const subreddit = String(target).replace(/^r\//i, '');
    const form = new URLSearchParams({
      api_type: 'json',
      kind: 'self',
      sr: subreddit,
      title: (title || text.slice(0, 120)).slice(0, 300),
      text,
      resubmit: 'false',
    });

    const res = await this.fetchImpl('https://oauth.reddit.com/api/submit', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'User-Agent': this.creds.userAgent,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form,
    });

    const data = await res.json().catch(() => ({}));
    const apiErrors = data?.json?.errors || [];
    if (!res.ok || apiErrors.length > 0) {
      const errText = apiErrors.length
        ? apiErrors.map((e) => e.join(': ')).join('; ')
        : data.message || res.statusText;
      const err = new Error(`Reddit submit error (${res.status}): ${errText}`);
      err.statusCode = res.status === 200 ? 429 : res.status;
      throw err;
    }

    const postUrl = data?.json?.data?.url || `https://reddit.com/r/${subreddit}`;
    return {
      ok: true,
      externalId: data?.json?.data?.id || '',
      externalUrl: postUrl,
      preview: `${title || ''} — ${text.slice(0, 100)}`.trim(),
    };
  }
}
