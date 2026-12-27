# 14: Go live on WhatsApp

**What to build:** Clients message the Agency's WhatsApp number and get everything the Bot already does on Telegram. The WhatsApp module already exists from ticket 1; this connects it to the real Meta app and adds WhatsApp's own messaging rules. Needs the operator to have a working Meta app, and a domain name.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 09: Alert the agent, 13: Run it on the VPS

**Status:** ready-for-human (waiting for the Meta app)

- [ ] The webhook is reachable over HTTPS, and Meta's real verification succeeds
- [ ] Everything built since ticket 1, including photos and alerts, works on WhatsApp in the chat test
- [ ] The Bot does not ask for a phone number, because WhatsApp provides it
- [ ] Free-form messages are blocked if the recipient's last message is more than 24 hours old
- [ ] Agent alerts use an approved template; its wording is written down, ready to submit to Meta
- [ ] A WhatsApp message from a real phone gets a reply
