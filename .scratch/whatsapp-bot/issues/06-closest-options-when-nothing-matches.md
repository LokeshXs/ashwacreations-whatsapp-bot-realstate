# 06: Closest options when nothing matches

**What to build:** A Client whose need has no exact match is told so and offered the closest homes.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 05: Client finds homes in chat

**Status:** done

- [x] Closest options appear only when there is no exact match, and are described as not exact
- [x] Closest means up to 10% over budget, or in an area the Agency listed as nearby
- [x] Sale and rent are never mixed
- [x] If nothing is close either, the Bot offers to connect an Agent

## Comments

A closest option differs in one way only: over budget in a wanted area, or within budget in a nearby one. Bedrooms always match.

Nearby areas are set with `npm run nearby-areas`. A Client can also ask for a nearby area where the Agency has no homes at the moment.
