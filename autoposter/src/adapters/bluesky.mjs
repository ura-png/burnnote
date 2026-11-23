/**
 * Builds AT Protocol UTF-8 byte-indexed facets so URLs and #hashtags are clickable on Bluesky.
 */
function extractBlueskyFacets(text) {
  const facets = [];
  const encoder = new TextEncoder();

  const addMatches = (regex, featureBuilder) => {
    for (const match of text.matchAll(regex)) {
      const value = match[0];
      const startChar = match.index;
      const byteStart = encoder.encode(text.slice(0, startChar)).length;
      const byteEnd = byteStart + encoder.encode(value).length;
      facets.push({
        index: { byteStart, byteEnd },
        features: [featureBuilder(value)],
      });
    }
  };

  addMatches(/https?:\/\/[^\s]+/g, (uri) => ({
    $type: 'app.bsky.richtext.facet#link',
    uri,
  }));

  addMatches(/(^|\s)(#[a-zA-Z0-9_]+)/g, (full) => {
    const tag = full.trim().slice(1);
    return {
      $type: 'app.bsky.richtext.facet#tag',
      tag,
    };
  });

  return facets;
}

export class BlueskyAdapter {
  constructor({ handle, appPassword }, fetchImpl = fetch) {
    this.platform = 'bluesky';
    this.handle = handle;
    this.appPassword = appPassword;
    this.fetchImpl = fetchImpl;
  }

  async publish({ text }) {
    const sessionRes = await this.fetchImpl(
      'https://bsky.social/xrpc/com.atproto.server.createSession',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: this.handle,
          password: this.appPassword,
        }),
      }
    );

    const session = await sessionRes.json().catch(() => ({}));
    if (!sessionRes.ok || !session.accessJwt) {
      const err = new Error(
        `Bluesky auth error (${sessionRes.status}): ${session.message || sessionRes.statusText}`
      );
      err.statusCode = sessionRes.status;
      throw err;
    }

    const bodyText = text.slice(0, 300);
    const record = {
      $type: 'app.bsky.feed.post',
      text: bodyText,
      createdAt: new Date().toISOString(),
    };
    const facets = extractBlueskyFacets(bodyText);
    if (facets.length > 0) record.facets = facets;

    const postRes = await this.fetchImpl(
      'https://bsky.social/xrpc/com.atproto.repo.createRecord',
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessJwt}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          repo: session.did,
          collection: 'app.bsky.feed.post',
          record,
        }),
      }
    );

    const postData = await postRes.json().catch(() => ({}));
    if (!postRes.ok) {
      const err = new Error(
        `Bluesky post error (${postRes.status}): ${postData.message || postRes.statusText}`
      );
      err.statusCode = postRes.status;
      throw err;
    }

    const rkey = String(postData.uri || '').split('/').pop() || 'post';
    return {
      ok: true,
      externalId: postData.cid || rkey,
      externalUrl: `https://bsky.app/profile/${this.handle}/post/${rkey}`,
      preview: bodyText.slice(0, 140),
    };
  }
}
