export class MastodonAdapter {
  constructor({ instanceUrl, accessToken }, fetchImpl = fetch) {
    this.platform = 'mastodon';
    this.instanceUrl = instanceUrl.replace(/\/$/, '');
    this.accessToken = accessToken;
    this.fetchImpl = fetchImpl;
  }

  async publish({ text }) {
    const endpoint = `${this.instanceUrl}/api/v1/statuses`;
    const res = await this.fetchImpl(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${this.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        status: text.slice(0, 500),
        visibility: 'public',
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        `Mastodon API error (${res.status}): ${data.error || res.statusText}`
      );
      err.statusCode = res.status;
      throw err;
    }

    return {
      ok: true,
      externalId: String(data.id || ''),
      externalUrl: data.url || `${this.instanceUrl}/statuses/${data.id}`,
      preview: text.slice(0, 140),
    };
  }
}
