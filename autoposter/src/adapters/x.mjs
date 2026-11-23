import crypto from 'node:crypto';

function percentEncode(str) {
  return encodeURIComponent(String(str)).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
}

/**
 * Generates an RFC 5849 OAuth 1.0a Authorization header (HMAC-SHA1)
 * for X (Twitter) API v2 POST /2/tweets.
 */
export function buildOAuth1Header({
  method,
  url,
  apiKey,
  apiSecret,
  accessToken,
  accessTokenSecret,
}) {
  const oauthParams = {
    oauth_consumer_key: apiKey,
    oauth_nonce: crypto.randomBytes(16).toString('hex'),
    oauth_signature_method: 'HMAC-SHA1',
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: accessToken,
    oauth_version: '1.0',
  };

  const paramString = Object.keys(oauthParams)
    .sort()
    .map((k) => `${percentEncode(k)}=${percentEncode(oauthParams[k])}`)
    .join('&');

  const baseString = [
    method.toUpperCase(),
    percentEncode(url),
    percentEncode(paramString),
  ].join('&');

  const signingKey = `${percentEncode(apiSecret)}&${percentEncode(accessTokenSecret)}`;
  const signature = crypto
    .createHmac('sha1', signingKey)
    .update(baseString)
    .digest('base64');

  const headerParams = { ...oauthParams, oauth_signature: signature };
  const headerValue = Object.keys(headerParams)
    .sort()
    .map((k) => `${percentEncode(k)}="${percentEncode(headerParams[k])}"`)
    .join(', ');

  return `OAuth ${headerValue}`;
}

export class XAdapter {
  constructor({ apiKey, apiSecret, accessToken, accessTokenSecret }, fetchImpl = fetch) {
    this.platform = 'x';
    this.creds = { apiKey, apiSecret, accessToken, accessTokenSecret };
    this.fetchImpl = fetchImpl;
  }

  async publish({ text }) {
    const endpoint = 'https://api.x.com/2/tweets';
    const authHeader = buildOAuth1Header({
      method: 'POST',
      url: endpoint,
      ...this.creds,
    });

    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ text: text.slice(0, 280) }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const detail = data.detail || data.title || JSON.stringify(data.errors || res.statusText);
      const err = new Error(`X API error (${res.status}): ${detail}`);
      err.statusCode = res.status;
      throw err;
    }

    const tweetId = data?.data?.id || 'unknown';
    return {
      ok: true,
      externalId: tweetId,
      externalUrl: `https://x.com/i/web/status/${tweetId}`,
      preview: text.slice(0, 140),
    };
  }
}
