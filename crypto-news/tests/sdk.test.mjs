import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CryptoNews } from '../sdk/javascript/crypto-news.js';

const withFetch = async (impl, fn) => {
  const original = globalThis.fetch;
  globalThis.fetch = impl;
  try {
    await fn();
  } finally {
    globalThis.fetch = original;
  }
};

test('defaults to cryptocurrency.cv', () => {
  delete process.env.CRYPTO_NEWS_API_URL;
  assert.equal(new CryptoNews().baseUrl, 'https://cryptocurrency.cv');
});

test('reads CRYPTO_NEWS_API_URL and trims trailing slashes', () => {
  process.env.CRYPTO_NEWS_API_URL = 'https://news.example/';
  assert.equal(new CryptoNews().baseUrl, 'https://news.example');
  delete process.env.CRYPTO_NEWS_API_URL;
});

test('rejects http except for localhost', () => {
  assert.throws(() => new CryptoNews('http://news.example'), /https/);
  assert.equal(new CryptoNews('http://localhost:3000').baseUrl, 'http://localhost:3000');
});

test('an HTTP error names the status and the env var', async () => {
  await withFetch(async () => new Response('DEPLOYMENT_DISABLED', { status: 402 }), async () => {
    await assert.rejects(new CryptoNews().getLatest(1), /HTTP 402[\s\S]*CRYPTO_NEWS_API_URL/);
  });
});
