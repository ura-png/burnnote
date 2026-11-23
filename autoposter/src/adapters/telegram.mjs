export class TelegramChannelAdapter {
  constructor(botToken, fetchImpl = fetch) {
    this.platform = 'telegram';
    this.botToken = botToken;
    this.fetchImpl = fetchImpl;
  }

  async publish({ target, text }) {
    if (!this.botToken) {
      throw Object.assign(new Error('TELEGRAM_BOT_TOKEN is not configured'), { statusCode: 400 });
    }
    const url = `https://api.telegram.org/bot${this.botToken}/sendMessage`;
    const res = await this.fetchImpl(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: target,
        text,
        disable_web_page_preview: false,
      }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.ok) {
      const err = new Error(
        `Telegram API error (${res.status}): ${data.description || res.statusText}`
      );
      err.statusCode = data.error_code || res.status;
      throw err;
    }

    const msg = data.result;
    const username = msg?.chat?.username;
    const externalUrl = username
      ? `https://t.me/${username}/${msg.message_id}`
      : `tg://chat/${target}/message/${msg.message_id}`;

    return {
      ok: true,
      externalId: String(msg.message_id),
      externalUrl,
      preview: text.slice(0, 140),
    };
  }
}
