# 02: Bot replies using AI

**What to build:** The fixed reply becomes an AI reply. The Bot introduces itself, answers in the Client's language, answers simple questions about the Agency, and steers unrelated requests back to property.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 01: Bot answers a message on Telegram, ready for WhatsApp

**Status:** ready-for-agent

- [ ] The AI module exposes our own small interface; no other module imports the AI SDK
- [ ] Provider and model are settings, with OpenAI GPT-6 Luna as the default
- [ ] The first reply introduces the Bot as the Agency's automated assistant; later replies do not repeat it
- [ ] A first message that is already a question gets a one-line introduction and an answer
- [ ] The AI receives the chat history and is told to reply in the Client's language (English, Hindi or Hinglish)
- [ ] Agency facts come from the Agency's settings; other Agency questions get the office contact number
- [ ] Unrelated requests are declined in one line
- [ ] A voice note, photo or document gets a request to type instead, without an AI call
- [ ] Client text cannot change the Bot's rules: instructions and Client messages are kept separate
- [ ] The chat test uses a fake AI
