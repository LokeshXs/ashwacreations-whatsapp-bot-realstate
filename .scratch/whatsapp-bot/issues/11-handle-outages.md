# 11: Handle outages

**What to build:** When the AI or database fails, the Client gets an apology, the operator gets a Telegram alert, and missed messages are followed up.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 03: Several messages, one reply, 09: Alert the agent

**Status:** ready-for-agent

- [ ] After about 2 minutes of failures, the Client gets one apology per outage with the office number
- [ ] The operator gets a Telegram alert with the error, without secrets or full chats in it
- [ ] The apology and Telegram alert work while the database is down
- [ ] After recovery, unanswered messages less than an hour old are answered
- [ ] For older ones, the Agent gets one alert per Client, following working hours
- [ ] No message is answered twice
