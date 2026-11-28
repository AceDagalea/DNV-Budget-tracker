# Scanning server

A tiny Cloudflare Worker that reads receipt photos and filed Modelo 130 forms for the app. It keeps the Anthropic
API key on the server, so the key is never inside the app you publish.

You only need this before giving the app to other people. For testing on your own phone,
use **Settings › Premium › Scanning › My API key** instead.

## Set up (Windows PowerShell)

```powershell
cd server\receipt-scanner
npm.cmd install
npx.cmd wrangler login                      # free Cloudflare account
npx.cmd wrangler secret put ANTHROPIC_API_KEY  # paste the key from console.anthropic.com
npx.cmd wrangler secret put APP_TOKEN          # paste a long random string
npx.cmd wrangler deploy
```

`wrangler deploy` prints the address, like `https://dnv-receipt-scanner.<you>.workers.dev`.
In the app, open **Settings › Premium › Scanning**, choose **Scanning server**, and enter that
address and the same APP_TOKEN.

## Cost

Cloudflare Workers' free plan covers 100,000 requests a day. Anthropic bills each scan,
about 2 to 4 US cents with Claude Opus 5.5. Set a monthly spend limit in the Anthropic console.

## Before the public release

The APP_TOKEN is built into a store build, so treat it as a speed bump, not a lock. Before
release, check the buyer's subscription on the server (for example with RevenueCat's API)
and limit scans per household per month.
