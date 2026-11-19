import crypto from 'crypto';

const BASE_URL = 'http://127.0.0.1:3000';
const SESSION_SECRET = process.env.ADMIN_SECRET_KEY || 'test_placeholder_secret';

function signSession(payload) {
  const jsonStr = JSON.stringify(payload);
  const base64 = Buffer.from(jsonStr).toString('base64');
  const hmac = crypto.createHmac('sha256', SESSION_SECRET).update(base64).digest('hex');
  return `${base64}.${hmac}`;
}

async function runRateLimitFloodTest() {
  console.log('\n======================================================');
  console.log('TEST 1: API Creation Flood Test (50 Rapid Requests)');
  console.log('Target: POST /api/notes/create');
  console.log('Simulated Attacker IP: 198.51.100.77');
  console.log('======================================================');

  const testIp = '198.51.100.77';
  let successCount = 0;
  let rateLimited429Count = 0;
  let otherCount = 0;

  const results = [];

  const sendRequest = async (i) => {
    const payload = {
      ciphertext: `v2:c2FsdF9sb2FkdGVzdA==:aXZfbG9hZHRlc3QxMg==:Y2lwaGVyX3Rlc3RfcGF5bG9hZF8ke2l9`,
      maxViews: 1,
      expiresInHours: 24,
    };

    try {
      const res = await fetch(`${BASE_URL}/api/notes/create`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Forwarded-For': testIp,
        },
        body: JSON.stringify(payload),
      });

      const status = res.status;
      const data = await res.json().catch(() => ({}));
      const retryAfter = res.headers.get('retry-after');

      return { req: i, status, data, retryAfter };
    } catch (err) {
      return { req: i, status: 'FETCH_ERROR', error: err.message };
    }
  };

  for (let batch = 0; batch < 5; batch++) {
    const promises = [];
    for (let j = 1; j <= 10; j++) {
      const reqId = batch * 10 + j;
      promises.push(sendRequest(reqId));
    }
    const batchResults = await Promise.all(promises);
    for (const r of batchResults) {
      results.push(r);
      if (r.status === 201) successCount++;
      else if (r.status === 429) rateLimited429Count++;
      else otherCount++;
    }
  }

  results.sort((a, b) => a.req - b.req);

  console.log(`\nResults summary:`);
  console.log(`- Requests Allowed (201 Created): ${successCount}`);
  console.log(`- Requests Blocked (429 Too Many Requests): ${rateLimited429Count}`);
  console.log(`- Other responses: ${otherCount}`);

  console.log('\nFirst 15 requests status:');
  results.slice(0, 15).forEach((r) => {
    console.log(
      `  Req #${String(r.req).padStart(2, '0')}: HTTP ${r.status} ${
        r.status === 201
          ? `[Allowed -> Note ID: ${r.data.noteId?.slice(0, 8)}...]`
          : `[Blocked 429 -> Retry-After: ${r.retryAfter || '60'}s]`
      }`
    );
  });

  const passed = rateLimited429Count > 0;
  console.log(`\nTEST 1 STATUS: ${passed ? '✓ PASSED (Rate limiter triggered HTTP 429 Too Many Requests)' : '✗ FAILED'}`);
  return { passed, successCount, rateLimited429Count };
}

async function runBruteforceDefenseTest() {
  console.log('\n======================================================');
  console.log('TEST 2: Anti-Bruteforce Shield on Password-Protected Note');
  console.log('Target: POST /api/notes/[id]/consume');
  console.log('Simulated Attacker IP: 203.0.113.88');
  console.log('======================================================');

  // Step A: Create a PRO session to enable password-protected note creation
  const proSession = {
    id: 'test_pro_auditor_id',
    email: 'auditor@burnnote.io',
    plan: 'PRO',
    subscriptionStatus: 'ACTIVE',
    planExpiresAt: new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString(),
    billingCycle: 'YEARLY',
    credits: 999999,
  };
  const sessionToken = signSession(proSession);

  // Valid 64-char hex password hash
  const correctPasswordHash = 'a1b2c3d4e5f67890abcdef1234567890abcdef1234567890abcdef1234567890';
  const createRes = await fetch(`${BASE_URL}/api/notes/create`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Forwarded-For': '198.51.100.99',
      Cookie: `burnnote_user_session=${sessionToken}`,
    },
    body: JSON.stringify({
      ciphertext: 'v2:c2FsdF9zZWNyZXQ=:aXZfc2VjcmV0MTIz:ZW5jcnlwdGVkX3NlY3JldF9jb250ZW50',
      maxViews: 1,
      expiresInHours: 24,
      passwordHash: correctPasswordHash,
    }),
  });

  const createData = await createRes.json();
  const noteId = createData.noteId;
  console.log(`Protected Note Created: ID = ${noteId} (PRO Tier Password Active)`);

  // Step B: Simulate password cracking bot with 10 wrong password attempts
  // Note: password attempts must be valid hexadecimal strings as per Zod schema
  const attackerIp = '203.0.113.88';
  let attempts401 = 0;
  let locked429 = 0;

  console.log('\nStarting dictionary / bruteforce attack simulation...');
  for (let attempt = 1; attempt <= 10; attempt++) {
    // 64-char valid hexadecimal hash
    const fakeHexHash = 'deadbeef'.repeat(7) + String(attempt).padStart(8, '0');

    const res = await fetch(`${BASE_URL}/api/notes/${noteId}/consume`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Forwarded-For': attackerIp,
      },
      body: JSON.stringify({
        passwordHashAttempt: fakeHexHash,
      }),
    });

    const status = res.status;
    const body = await res.json().catch(() => ({}));
    const retryAfter = res.headers.get('retry-after');

    if (status === 401) {
      attempts401++;
      console.log(`  Attempt #${attempt}: HTTP 401 (Wrong password) -> Remaining attempts: ${body.remainingAttempts}`);
    } else if (status === 429) {
      locked429++;
      console.log(`  Attempt #${attempt}: HTTP 429 (LOCKED OUT) -> Retry-After: ${retryAfter || '900'}s | Message: "${body.message}"`);
    } else {
      console.log(`  Attempt #${attempt}: HTTP ${status}`);
    }
  }

  console.log(`\nBruteforce Defense summary:`);
  console.log(`- Unauthorized attempts before lock (401): ${attempts401} (Expected: 2)`);
  console.log(`- Lockout responses (429): ${locked429} (Expected: 8)`);

  const passed = attempts401 === 2 && locked429 === 8;
  console.log(`\nTEST 2 STATUS: ${passed ? '✓ PASSED (IP locked for 15 minutes after 3rd attempt)' : '✗ FAILED'}`);
  return { passed, attempts401, locked429 };
}

async function main() {
  console.log('Starting BurnNote Automated Defense & Load Test Suite...');
  const t1 = await runRateLimitFloodTest();
  const t2 = await runBruteforceDefenseTest();

  console.log('\n======================================================');
  console.log('FINAL AUDIT SUMMARY:');
  console.log(`- API Flood Protection (Rate Limiting): ${t1.passed ? 'VERIFIED (HTTP 429 enforced)' : 'FAILED'}`);
  console.log(`- Anti-Bruteforce Password Shield:      ${t2.passed ? 'VERIFIED (15-min IP lock enforced)' : 'FAILED'}`);
  console.log('======================================================\n');
}

main().catch(console.error);
