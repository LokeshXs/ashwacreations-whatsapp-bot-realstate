# 01: Bot answers a message on Telegram, ready for WhatsApp

**What to build:** A Client messages the Bot on Telegram and gets one fixed reply. The message is saved against the right Agency and Client. It all runs on a local computer. WhatsApp is built alongside Telegram and tested with fake requests, so that switching later is a change of settings. This ticket also creates the project, a local Postgres in Docker, and the chat test, which later tickets build on.

Spec: `.scratch/whatsapp-bot/spec.md` (see "Building on Telegram first")

**Blocked by:** None (can start immediately)

**Status:** ready-for-human (needs a bot token from @BotFather to check with a real Telegram account; steps in `README.md`)

### Both channels

- [x] A setting chooses the channel, Telegram or WhatsApp, and only that channel's keys are required
- [x] Telegram and WhatsApp each have one module that receives and sends messages; the rest of the app doesn't know which is in use
- [x] A message is saved with its job in one transaction, and only then confirmed to the channel
- [x] If the database is unavailable, the message is not confirmed, so the channel delivers it again
- [x] The worker sends one fixed reply
- [x] The same message delivered twice gets one reply
- [x] The Telegram bot or WhatsApp number that received the message identifies the Agency
- [x] Events that aren't Client messages are ignored
- [x] A retried job does not repeat a reply that was already sent
- [x] The chat test runs the same checks on both channels, using messages in each one's real format, with the channels and the clock faked and Postgres real
- [x] Required settings are documented in an example environment file, with no real secrets
- [x] The steps to start the app locally are written down

### Telegram

- [x] New messages are fetched by long polling, so no public address, domain or web server is needed
- [x] Group chats are ignored
- [ ] A message from a real Telegram account gets a reply

### WhatsApp (fake requests only, until ticket 14)

- [x] An Express web server receives Meta's webhooks, and the verification handshake succeeds with the right token and fails with a wrong one
- [x] A request with an invalid signature is rejected and nothing is saved
- [x] A valid request returns 200 without waiting for the reply; if the database is unavailable, it returns an error
- [x] Several messages in one request are all saved
- [x] A message to an unknown number is logged and not answered
- [x] The Client's phone number is saved from the message
