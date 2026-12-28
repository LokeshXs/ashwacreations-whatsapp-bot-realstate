# 05: Client finds homes in chat

**What to build:** A Client describes what they want and gets matching homes from the Agency's own Listings, then asks about one of them.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 02: Bot replies using AI, 04: Import listings from Excel

**Status:** done

- [x] The AI searches through a tool limited by our code to the current Agency
- [x] Exact matches share sale/rent type, area and bedrooms, and are at or under budget
- [x] The Bot asks for missing needs before searching
- [x] Up to 3 homes are shown at a time, with more on request
- [x] A Client can ask about a home by listing code or by its place in the list
- [x] Known area names are given to the AI so that misspellings can be matched
- [x] Budgets such as "50 lakh", "1.2 cr" and "25k" are understood
- [x] A blank detail is reported as not known, with an offer to connect an Agent
- [x] Hidden Listings are never offered; asking for one by code gets "no longer available"
- [x] Listings from another Agency can never appear

## Comments

From ticket 04: areas and cities are saved as the Agency typed them, so "Baner" and "baner" can both exist. Compare them ignoring capitals, and give the AI each area name once.

Built: the AI gets two tools (`src/tools.ts`), one to search and one to look up a home by code. The Bot can't connect an Agent until ticket 09 or send photos until ticket 07, so for now it gives the office number instead. Both tickets need to change that line in `src/instructions.ts`, and ticket 06 the one about nothing matching.

A Client who asks for a villa gets every matching home with its type shown, as the spec's exact match doesn't include home type.
