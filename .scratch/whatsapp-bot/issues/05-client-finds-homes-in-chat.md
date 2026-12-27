# 05: Client finds homes in chat

**What to build:** A Client describes what they want and gets matching homes from the Agency's own Listings, then asks about one of them.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 02: Bot replies using AI, 04: Import listings from Excel

**Status:** ready-for-agent

- [ ] The AI searches through a tool limited by our code to the current Agency
- [ ] Exact matches share sale/rent type, area and bedrooms, and are at or under budget
- [ ] The Bot asks for missing needs before searching
- [ ] Up to 3 homes are shown at a time, with more on request
- [ ] A Client can ask about a home by listing code or by its place in the list
- [ ] Known area names are given to the AI so that misspellings can be matched
- [ ] Budgets such as "50 lakh", "1.2 cr" and "25k" are understood
- [ ] A blank detail is reported as not known, with an offer to connect an Agent
- [ ] Hidden Listings are never offered; asking for one by code gets "no longer available"
- [ ] Listings from another Agency can never appear

## Comments

From ticket 04: areas and cities are saved as the Agency typed them, so "Baner" and "baner" can both exist. Compare them ignoring capitals, and give the AI each area name once.
