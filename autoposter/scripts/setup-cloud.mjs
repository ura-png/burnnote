import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { AUTOPOSTER_ROOT, loadConfig } from '../src/config.mjs';

const args = new Set(process.argv.slice(2));
const registerWebhook = args.has('--register-webhook');

const envPath = path.join(AUTOPOSTER_ROOT, '.env');
let envContent = fs.existsSync(envPath) ? fs.readFileSync(envPath, 'utf8') : '';

function ensureSecret(key) {
  const re = new RegExp(`^${key}=(.*)$`, 'm');
  const match = envContent.match(re);
  if (match && match[1].trim().length >= 24) {
    return match[1].trim();
  }
  const value = crypto.randomBytes(24).toString('hex');
  if (match) {
    envContent = envContent.replace(re, `${key}=${value}`);
  } else {
    envContent += `\n${key}=${value}\n`;
  }
  fs.writeFileSync(envPath, envContent, 'utf8');
  return value;
}

const webhookSecret = ensureSecret('TELEGRAM_WEBHOOK_SECRET');
const cronSecret = ensureSecret('CRON_SECRET');
const cfg = loadConfig();

if (registerWebhook) {
  if (!cfg.telegram.botToken) {
    console.error('Missing TELEGRAM_BOT_TOKEN in autoposter/.env');
    process.exit(1);
  }
  const webhookUrl = `${cfg.siteUrl}/api/autoposter/webhook`;
  const res = await fetch(`https://api.telegram.org/bot${cfg.telegram.botToken}/setWebhook`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      url: webhookUrl,
      secret_token: webhookSecret,
      allowed_updates: ['message'],
    }),
  });
  const data = await res.json();
  console.log('setWebhook response:', JSON.stringify(data, null, 2));
  if (!data.ok) process.exit(1);
} else {
  console.log('Generated/verified cloud secrets in autoposter/.env:');
  console.log(`TELEGRAM_WEBHOOK_SECRET=${webhookSecret}`);
  console.log(`CRON_SECRET=${cronSecret}`);
  console.log(`Webhook URL: ${cfg.siteUrl}/api/autoposter/webhook`);
  console.log(`Cron URL:    ${cfg.siteUrl}/api/cron/autoposter`);
}
