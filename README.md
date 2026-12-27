# Real estate Bot

Answers an Agency's Clients on Telegram or WhatsApp. See `docs/product.md` for what it does and `GLOSSARY.md` for terms.

## Start it locally

Needs Node.js 22.18 or newer, and Docker.

1. Install and start the database:

   ```sh
   npm install
   docker compose up -d --wait
   ```

2. Create a bot: message [@BotFather](https://t.me/BotFather) on Telegram, send `/newbot`, and copy the token.
3. Run `cp .env.example .env`, put the token in `TELEGRAM_BOT_TOKEN` and an OpenAI API key in `AI_API_KEY`.
4. Connect the bot to an Agency. The bot's ID is the number before the colon in its token:

   ```sh
   npm run agency -- "Sunrise Homes" 1234567890
   ```

5. Tell the Bot about the Agency. Run it again to replace the details:

   ```sh
   npm run agency-facts -- "Sunrise Homes" "+91 20 5555 0100" "Office: 12 Baner Road, Pune. Open 10 am to 7 pm, closed on Sundays."
   ```

6. Run `npm start`, then message your bot on Telegram.

Database changes are applied on start.

For WhatsApp, set `CHANNEL=whatsapp` and its keys, and connect the Agency with the phone number ID from the Meta app
dashboard. Meta's webhook goes to `/webhook`.

To change the AI, set `AI_PROVIDER` (`openai` or `anthropic`), `AI_MODEL` and that provider's `AI_API_KEY`.

To change how long the Bot waits for more messages before replying, set `REPLY_AFTER_SECONDS` and
`REPLY_AT_MOST_AFTER_SECONDS`.

## Develop

- `npm test` runs the chat test. It needs the local database, and creates its own `chat_test_*` databases there.
- `npm run typecheck`
- `npm run db:generate` creates a migration after a change to `src/schema.ts`.
