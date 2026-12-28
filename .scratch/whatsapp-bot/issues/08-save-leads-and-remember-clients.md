# 08: Save leads and remember clients

**What to build:** The Bot saves interested Clients as Leads and picks up where they left off when they return.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 05: Client finds homes in chat

**Status:** done

- [x] A Client becomes a Lead on stating a need or showing interest in a specific Listing; "Hi" alone does not
- [x] The Listings a Client asked about are recorded
- [x] The Bot asks for the name once and carries on if it isn't given
- [x] Each Client has one current need, updated when they change their mind
- [x] A returning Client is asked whether their saved need is still the same
- [x] The same person messaging two Agencies is two separate Clients

## Comments

- "Returning" means more than 24 hours since the last message. The Bot is told the saved need in every reply, but asks whether it is still the same only in the first reply after such a gap.
- The name is asked for when homes are first shown (or the whole need is known, for an area without homes), not at the start, so that the Client gets something first. The code remembers that it was asked, not the AI.
- Asking about a home by listing code counts as interest, even if that home is no longer available. Homes merely shown in search results don't count.
- For ticket 10: `clients` has `name`, `need` (JSON) and `lead_since`; `client_listings` has the Listings asked about. The name and the areas in the need can be text from the Client. `describeClient` in `src/leads.ts` puts a need in words.
