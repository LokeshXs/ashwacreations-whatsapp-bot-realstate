# 09: Alert the agent

**What to build:** When a Client needs a person, the Agency's Agent gets an alert on Telegram and the Client is told what happens next.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 08: Save leads and remember clients

**Status:** ready-for-agent

- [ ] Alerts are sent for the four reasons in the spec, and not for new Leads alone
- [ ] The alert has the Client's name, phone number, need and reason
- [ ] Telegram does not give us phone numbers, so the Bot asks the Client to share theirs with Telegram's share-contact button; only the Client's own number is accepted
- [ ] If the Client doesn't share a number, the alert is still sent, with their Telegram username if they have one
- [ ] The Agent starts a chat with the Bot once, because a Telegram bot cannot message someone first; the setup steps say so
- [ ] The Client is told that the Agent will contact them from their own number
- [ ] Outside working hours, the Client is told when they'll be contacted, and the alert is sent when the next working period starts, in India time
- [ ] The same Client, reason and Listing do not alert twice within 24 hours
- [ ] The Bot keeps answering questions about homes after an alert
