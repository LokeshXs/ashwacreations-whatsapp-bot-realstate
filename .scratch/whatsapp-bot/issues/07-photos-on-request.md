# 07: Photos on request

**What to build:** A Client who asks to see a home, or shows interest in it, receives its photos.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 05: Client finds homes in chat

**Status:** done

- [x] Up to 5 photos are sent with the main details
- [x] Photos are not sent with ordinary search results
- [x] A Listing without photos gets an honest reply and an offer to connect an Agent
- [x] A photo that fails to send does not stop the rest of the reply

## Comments

Photos go out one by one after the reply, as neither channel's docs say what one bad link does to an album. A reply has the photos of one home at most; a Client who wants more homes' photos gets the next one on request. If none of the photos can be sent, the Client is told and given the office number.

After trying it on Telegram: the reply is one short line and does not repeat details the Client already has, "typing" shows again before each photo, and a photo is sent once more if the connection drops.

For ticket 14: Meta's docs don't say whether a photo link that doesn't work is refused straight away or reported later by a webhook, which we ignore. Check this with the test number.
