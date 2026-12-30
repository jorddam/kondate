# Kroger helper

A Cloudflare Worker that lets Kondate search Kroger and add to one Kroger account's cart.

1. Cloudflare dashboard, Workers & Pages: create a Worker named `kondate-kroger`, deploy it, choose Edit code, replace everything with `kroger-worker.js`, deploy.
2. Workers KV: create a namespace named `kondate`. On the Worker, Bindings: add a KV namespace binding named `STORE` pointing at it.
3. developer.kroger.com: register an application, environment Production, API products Products, Locations and Cart, redirect URI `https://<the worker's address>/callback`.
4. On the Worker, Settings, Variables and secrets, add three of type Secret: `KROGER_CLIENT_ID`, `KROGER_CLIENT_SECRET`, `APP_KEY` (the passphrase made in Kondate's Settings).
5. Kondate, Settings, Kroger: enter the address and the passphrase.
