# 03: Several messages, one reply

**What to build:** A Client who sends several short messages quickly gets one reply that covers all of them.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 01: Bot answers a message on Telegram, ready for WhatsApp

**Status:** done

- [x] The Bot replies 5 seconds after the Client's last message
- [x] If the Client keeps typing, the Bot replies 15 seconds after the first unanswered message
- [x] Both times are settings
- [x] Only one reply per Client is worked on at a time; messages that arrive meanwhile go into the next reply
- [x] Different Clients do not hold each other up
