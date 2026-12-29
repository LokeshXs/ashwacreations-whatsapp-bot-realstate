# 09: Alert the agent

**What to build:** When a Client needs a person, the Agency's Agent gets an alert on Telegram and the Client is told what happens next.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 08: Save leads and remember clients

**Status:** done

- [x] Alerts are sent for the four reasons in the spec, and not for new Leads alone
- [x] The alert has the Client's name, phone number, need and reason
- [x] Telegram does not give us phone numbers, so the Bot asks the Client to share theirs with Telegram's share-contact button; only the Client's own number is accepted
- [x] If the Client doesn't share a number, the alert is still sent, with their Telegram username if they have one
- [x] The Agent starts a chat with the Bot once, because a Telegram bot cannot message someone first; the setup steps say so
- [x] The Client is told that the Agent will contact them from their own number
- [x] Outside working hours, the Client is told when they'll be contacted, and the alert is sent when the next working period starts, in India time
- [x] The same Client, reason and Listing do not alert twice within 24 hours
- [x] The Bot keeps answering questions about homes after an alert

## Comments

- A visit, a price negotiation and loan advice are separate reasons, so asking for a visit and later for a loan alerts twice.
- If the phone number or name is missing, the alert waits up to 3 minutes for it, but not past closing time. A number shared after the alert sends the past day's alerts again, with the number.
- The 24 hours are counted from when the alert is due, so a closed day doesn't cause a repeat.
- A failed alert is tried again every minute within working hours, even if it may have arrived: a repeated alert is better than a missing one.
- An Agency without an Agent set (`npm run agent`) gives out its office number, as before.
- If a Client shares no number and has no username, the Agent is told so but can't reach them.
- The Agent's own messages to the Bot are answered as if from a Client.
- For ticket 10: a Client was alerted about if they have a row in `alerts` with `sent_at`.
- For ticket 14: alerts go out as plain text. On WhatsApp that only works within 24 hours of the Agent's last message, so the approved template is still needed. A WhatsApp Client who hides their number isn't asked for it.
