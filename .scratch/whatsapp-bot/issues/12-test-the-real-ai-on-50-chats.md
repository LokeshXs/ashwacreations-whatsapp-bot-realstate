# 12: Test the real AI on 50 chats

**What to build:** The operator runs one command and gets a pass or fail report on how well the chosen model handles real conversations.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 06: Closest options when nothing matches, 07: Photos on request, 09: Alert the agent

**Status:** ready-for-agent

- [ ] About 50 sample chats cover English, Hindi and Hinglish, including misspelled areas, budgets, off-topic requests, and attempts to change the Bot's rules
- [ ] The report shows results for understanding the need, invented facts, alerts, and reply language
- [ ] Any invented home, price or detail fails the run
- [ ] The model can be changed by a setting and the same test run again
- [ ] It runs only on request, not with the normal tests
- [ ] GPT-6 Luna has been run and the result recorded; if it fails, GPT-6.1 Terra has been run too
