# 10: Weekly leads file and chat sample

**What to build:** The operator creates the Agency's Leads file with one command, and a sample of chats to review with another.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 09: Alert the agent

**Status:** ready-for-agent

- [ ] The Leads file is an Excel file with name, phone number, need, Listings asked about, date of last message, and whether an Agent was alerted
- [ ] Text from Clients cannot run as an Excel formula
- [ ] The chat sample contains 50 random chats from the past week, or all of them if there are fewer
- [ ] Both contain only the chosen Agency's data, and are kept out of git
- [ ] The file test checks the Leads file's contents
