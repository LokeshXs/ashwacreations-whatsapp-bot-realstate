# 04: Import listings from Excel

**What to build:** The operator imports the Agency's file with one command, sees what will change, and confirms. Homes missing from the file are hidden.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 01: Bot answers a message on Telegram, ready for WhatsApp

**Status:** ready-for-agent

- [ ] A blank template with the spec's required and optional columns is provided
- [ ] The whole file is checked first; an invalid row or repeated listing code changes nothing, and every problem is listed with its row number and reason
- [ ] A valid file shows what will be added, changed and hidden, and waits for confirmation
- [ ] A confirmed import is applied all at once; declining changes nothing
- [ ] Missing Listings are hidden, not deleted, and are shown again if their code reappears
- [ ] An import only affects the chosen Agency's Listings
- [ ] Checking and saving a Listing is separate from reading Excel, so other ways of adding Listings can reuse it
- [ ] The file test covers added, changed, hidden, reappearing and rejected rows
