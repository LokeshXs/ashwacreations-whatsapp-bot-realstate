# 06: Closest options when nothing matches

**What to build:** A Client whose need has no exact match is told so and offered the closest homes.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 05: Client finds homes in chat

**Status:** done

- [x] Closest options appear only when there is no exact match, and are described as not exact
- [x] Closest means up to 10% over budget
- [x] Sale and rent are never mixed
- [x] If nothing is close either, the Bot offers to connect an Agent

## Comments

Bedrooms and area always match. Homes in nearby areas were built from a list typed by the Agency, then removed: they come back in a later version, worked out from a map. See "Planned for later" in `docs/product.md`.
