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

7. Choose the Agent who gets the alerts when a Client needs a person. A Telegram bot can't message someone first, so the
   Agent must open the bot in Telegram, press Start and wait for its reply. Then set their username, and the days and
   hours when they want alerts, in India time:

   ```sh
   npm run agent -- "Sunrise Homes" @asha_rao Mon,Tue,Wed,Thu,Fri,Sat 10:00 19:00
   ```

   For an Agent without a username, give their numeric Telegram ID instead. On WhatsApp, give the Agent's number in digits only,
   such as 919800000001. Without an Agent, the Bot gives Clients the
   office contact number.

Database changes are applied on start.

For WhatsApp, set `CHANNEL=whatsapp` and its keys, and connect the Agency with the phone number ID from the Meta app
dashboard. Meta's webhook goes to `/webhook`.

To change the AI, set `AI_PROVIDER` (`openai` or `anthropic`), `AI_MODEL` and that provider's `AI_API_KEY`.

To change how long the Bot waits for more messages before replying, set `REPLY_AFTER_SECONDS` and
`REPLY_AT_MOST_AFTER_SECONDS`.

## Import an Agency's Listings

Give the Agency `docs/listings-template.xlsx` to fill in. Its second sheet explains the columns. Then run:

```sh
npm run import-listings -- "Sunrise Homes" listings.xlsx
```

It checks the whole file, shows what will be added, changed and hidden, and applies it when you type `yes`. The file must
list every home the Agency offers, as homes missing from it are hidden from Clients.

## Every week: the Leads file and the chat sample

```sh
npm run leads -- "Sunrise Homes"
npm run chat-sample -- "Sunrise Homes"
```

The first saves an Excel file with all the Agency's Leads, to send to the Agency. The second saves 50 random chats from the past
week for us to read, or all of them if there are fewer. Each command prints where its file is, in `exports/`. The files
contain Clients' personal details, so git ignores that folder.

## Develop

- `npm test` runs the chat test and the file test. They need the local database, and create their own `chat_test_*` and
  `file_test_*` databases there.
- `npm run typecheck`
- `npm run db:generate` creates a migration after a change to `src/schema.ts`.
