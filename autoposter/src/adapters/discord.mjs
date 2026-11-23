export class DiscordWebhookAdapter {
  constructor(webhookUrl, fetchImpl = fetch) {
    this.platform = 'discord';
    this.webhookUrl = webhookUrl;
    this.fetchImpl = fetchImpl;
  }

  async publish({ text }) {
    const url = this.webhookUrl.includes('?')
      ? `${this.webhookUrl}&wait=true`
      : `${this.webhookUrl}?wait=true`;

    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        content: text.slice(0, 2000),
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(
        `Discord webhook error (${res.status}): ${data.message || res.statusText}`
      );
      err.statusCode = res.status;
      throw err;
    }

    return {
      ok: true,
      externalId: String(data.id || ''),
      externalUrl: data.channel_id
        ? `https://discord.com/channels/@me/${data.channel_id}/${data.id}`
        : 'discord://webhook',
      preview: text.slice(0, 140),
    };
  }
}
