# 13: Run it on the VPS

**What to build:** The Bot runs on our VPS all the time instead of on a local computer. Needs the operator to buy a VPS and create a Supabase project.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 01: Bot answers a message on Telegram, ready for WhatsApp

**Status:** ready-for-human (waiting for the VPS)

- [ ] The app runs in Docker and restarts after a crash or reboot
- [ ] The app connects to Supabase by direct connection or session pooler, not transaction mode
- [ ] Database changes are applied as a step of deployment
- [ ] Secrets exist only on the server
- [ ] A health endpoint reports whether the app is working, and an outside uptime checker watches it
- [ ] The steps to deploy a new version are written down
- [ ] A message from a real phone gets a reply
