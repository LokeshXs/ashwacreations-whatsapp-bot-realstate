# WhatsApp Bot for real estate agencies, version 1

Status: ready-for-agent

Terms such as Agency, Client, Agent, Bot, Listing and Lead are defined in `GLOSSARY.md`. Product behaviour is described in `docs/product.md`.

## Problem Statement

Clients message an Agency on WhatsApp at all hours, asking about homes to buy or rent. Agents answer the same questions by hand, reply late or not at all outside working hours, and lose track of who wanted what. Clients who don't hear back go elsewhere, and the Agency has no record of them.

## Solution

A Bot on the Agency's own WhatsApp number that replies at any hour, in English, Hindi or Hinglish. It answers from the Agency's own Listings, learns what the Client needs, saves them as a Lead, and alerts an Agent when a person is needed. The Agency keeps its Listings up to date with one Excel/Sheet file and receives an Excel file of its Leads every week.

Version 1 launches with one pilot Agency, on a design that lets more Agencies be added without a rewrite.

## User Stories

### Client: starting a chat

1. As a Client, I want a reply at any time of day or night, so that I can look for a home when it suits me.
2. As a Client, I want the Bot to say it is the Agency's automated assistant, so that I know I'm not talking to a person.
3. As a Client whose first message is a question, I want a one-line introduction and then the answer, so that I don't have to ask twice.
4. As a Client, I want replies in the language I write in (English, Hindi or Hinglish), so that I can chat naturally.
5. As a Client who sends several short messages quickly, I want one reply that covers all of them, so that the chat isn't cluttered.
6. As a Client, I want exactly one reply even if WhatsApp delivers my message twice, so that I'm not confused.
7. As a Client who sends a voice note, photo or document, I want to be asked to type instead, so that I know why I didn't get an answer.

### Client: finding a home

8. As a Client, I want to ask for homes by area, budget, bedrooms, and sale or rent, so that I only see homes that suit me.
9. As a Client who gives only part of my need, I want the Bot to ask for what's missing, so that it can search properly.
10. As a Client, I want to write budgets the usual way ("50 lakh", "1.2 cr", "25k rent"), so that I don't have to type long numbers.
11. As a Client, I want common misspellings of area names understood, so that a typo doesn't hide homes from me.
12. As a Client, I want up to 3 homes at a time and the option to see more, so that messages stay readable.
13. As a Client, I want to ask about a specific home by its listing code or its place in the list ("the second one"), so that I can get its details quickly.
14. As a Client, I want to know whether a specific home is still available, so that I don't waste time on it.
15. As a Client, I want to be told when a detail isn't known, so that I'm never given a guess.
16. As a Client, I want photos when I ask to see a home or show interest in it, so that I can judge it.
17. As a Client, I want to be told when a home has no photos, and offered an Agent, so that I still have a way forward.
18. As a Client whose need has no exact match, I want to be told so and shown the closest options, so that I can decide whether to be flexible.
19. As a Client looking to rent, I never want to be offered homes for sale instead (or the reverse), so that results stay relevant.
20. As a Client with no close match either, I want to be offered an Agent, so that someone can look for me.

### Client: being remembered

21. As a Client, I want to be asked my name only once, and to be able to ignore the question, so that I'm not pestered.
22. As a returning Client, I want the Bot to remember my need and check whether it's still the same, so that I don't start again.
23. As a Client who changes my mind, I want my need updated, so that new results match what I want now.

### Client: getting a person

24. As a Client, I want to ask for a person at any point, so that I'm not stuck with a Bot.
25. As a Client who wants a visit, a price negotiation or loan advice, I want to be connected to an Agent, so that someone can help me.
26. As an upset Client, I want a person to be told, so that my complaint is dealt with.
27. As a Client, I want to be told that the Agent will contact me from their own number, so that I recognise the call.
28. As a Client asking for a person outside working hours, I want to know when I'll be contacted, so that I'm not left waiting.
29. As a Client who has been connected to an Agent, I want to keep asking the Bot about homes, so that I can carry on looking.

### Client: other questions and problems

30. As a Client, I want simple questions about the Agency (address, opening hours) answered, so that I don't have to call.
31. As a person asking about something else, such as jobs, I want the office contact number, so that I reach the right place.
32. As a Client during an outage, I want a short apology and the office number, so that I know my message wasn't ignored.
33. As a Client whose recent message was missed in an outage, I want it answered once the Bot is back, so that I don't have to resend it.

### Agent

34. As an Agent, I want alerts on my personal WhatsApp, so that I don't need another app.
35. As an Agent, I want each alert to include the Client's name, phone number, need and the reason, so that I can call prepared.
36. As an Agent, I want alerts only when a person is needed, so that I don't start ignoring them.
37. As an Agent, I want alerts only during working hours, with overnight ones arriving when the day starts, so that I'm not woken up.
38. As an Agent, I want one alert per request, so that repeat messages from a Client don't flood me.
39. As an Agent, I want to be told which Clients were missed in an outage, so that I can contact them.

### Agency

40. As an Agency, I want clients to see my own name and number, so that the Bot represents my business.
41. As an Agency, I want to own the number and Meta business account, so that I keep them if I change supplier.
42. As an Agency, I want to maintain Listings in one Excel/Sheet file, so that my staff can use a tool they know.
43. As an Agency, I want homes I remove from the file to stop being offered, so that Clients don't ask about homes that are gone.
44. As an Agency, I want the Bot to use only my Listings and facts, so that it never misleads people in my name.
45. As an Agency, I want unrelated requests politely declined, so that my number isn't used as a free chatbot.
46. As an Agency, I want an Excel file of all my Leads every week, so that I can follow up with people who are only browsing.
47. As an Agency, I want my Listings, Leads and chats kept separate from other Agencies', so that nobody else sees them.

### Operator (us)

48. As the operator, I want to see what an import will add, change and hide before confirming it, so that a half-filled file can't wipe out the Listings.
49. As the operator, I want bad rows reported with their row number and reason, so that I can tell the Agency what to fix.
50. As the operator, I want to create the Leads file with one command, so that the weekly task takes a minute.
51. As the operator, I want a Telegram alert with the error when something breaks, so that I can fix it before the Agency calls.
52. As the operator, I want an outside check on the server, so that I hear about it when the whole server is down.
53. As the operator, I want to switch AI model or provider with a setting, so that I'm not tied to one company.
54. As the operator, I want a repeatable test of the real AI on sample chats, so that I can judge a model before clients use it.
55. As the operator, I want to pull 50 random chats a week, so that I can measure the pilot's targets.
56. As the operator, I want each Agency's working hours, facts, nearby areas and Agent number to be settings, so that adding an Agency needs no code change.

## Building on Telegram first

The Meta app isn't available yet and there is no VPS, so the Bot runs on Telegram, on a local computer. WhatsApp is still the channel for the pilot. Its module is built alongside Telegram's in ticket 1 and tested with fake requests, and a setting chooses between them. Until ticket 14 goes live on WhatsApp, this section overrides the WhatsApp, hosting and database hosting details below.

- Telegram messages are fetched by long polling, so no web server, domain or HTTPS is needed. The Express server runs only when WhatsApp is chosen.
- The app runs as one process, with a local Postgres in Docker. Supabase arrives with the VPS.
- Only the channel module knows whether a message came from Telegram or WhatsApp.
- A Client is identified by a channel and that channel's ID for them. The phone number is separate and can be missing, because Telegram doesn't provide it.
- The Telegram bot that received a message identifies the Agency.
- The 24-hour rule and approved templates apply only to WhatsApp.

## Implementation Decisions

### Shape of the system

- TypeScript on Node.js. One codebase with two processes: a **web server** (Express) that receives webhooks, and a **worker** that does the slow work.
- Both run in Docker on our VPS, restart automatically, and sit behind a reverse proxy that provides HTTPS.
- Supabase is used only as a Postgres database, accessed with Drizzle. Connect with the direct connection, or the session pooler if the VPS has no IPv6. Do not use transaction-mode pooling.
- pg-boss provides background jobs on the same database, checking for jobs every half second. No Redis.

### Modules

- **WhatsApp**: the only module that knows Meta's formats. Verifies and parses webhooks, and sends text, photos and templates.
- **Conversations**: takes a Client's unanswered messages and produces the reply. Owns message grouping, the introduction, returning Clients and history.
- **AI**: a small interface of our own that takes instructions, chat history and tools, and returns a reply. Built on the Vercel AI SDK, which no other module imports. Provider and model are settings.
- **Listings**: search, closest-match rules, and one shared path for validating and saving a Listing. The Excel reader calls that path, so the later agent-side bot and dashboard can reuse it.
- **Leads**: saving Leads, alerts to Agents, and the Leads file.
- **Agencies**: settings, and finding the Agency from the number that received the message.

### Receiving messages

- The webhook endpoint supports Meta's verification handshake and rejects any request whose signature is invalid. The signature is checked against the raw request body.
- The server saves the message and creates its job in one database transaction, then returns 200 straight away. No AI call happens during the request.
- Meta can deliver a message more than once, and can batch several in one request. The WhatsApp message ID is unique in the database, and repeats are ignored.
- If the database is unavailable, the server returns an error so that Meta delivers the message again later.
- Delivery receipts and other events that aren't Client messages are acknowledged and ignored.
- The receiving number identifies the Agency. Messages to an unknown number are logged and not answered.

### Replying

- A reply is made 5 seconds after the Client's last message, or 15 seconds after the first unanswered one if they keep typing. Both are settings. AI time is on top of this.
- Only one reply per Client is worked on at a time. Messages that arrive meanwhile go into the next reply.
- A retried job must not send a reply that has already been sent.
- Free-form messages are allowed only within 24 hours of the recipient's last message. The WhatsApp module checks this before every send. Outside it, only an approved template can be sent.
- There is no limit on the number of replies per Client.

### AI

- First model: OpenAI GPT-6 Luna, through the Responses API. GPT-6.1 Terra is the fallback if Luna fails the AI test.
- The AI never touches the database. It works through tools: search Listings, get one Listing, send photos, update the Client's need and name, and request an Agent.
- Every tool is limited to the current Agency and Client by our code, not by anything the AI supplies.
- Prices, availability and Listing details may only come from tool results. Agency facts come from the Agency's settings.
- The AI is given the Agency's known area names, so that it can match misspellings to a real area.
- Client messages are treated as untrusted: nothing a Client writes can change the Bot's rules.

### Search rules

- Exact match: same sale/rent type, area and bedrooms, at or under budget.
- Closest match, used only when there is no exact match: up to 10% over budget, or in an area the Agency has listed as nearby. Sale and rent are never mixed.
- Up to 3 homes are shown at a time.
- Hidden Listings are never offered. A Client who asks about one by code is told it's no longer available.

### Leads and alerts

- A Client becomes a Lead when they state a need or show interest in a specific Listing.
- Each Client has one current need, which is updated in place.
- Alert reasons: asked for a person; wants a visit, negotiation or loan advice; the Bot couldn't help and the Client accepted an Agent; upset or complaining.
- Alerts are sent as an approved template to the Agency's one configured Agent. Alerts requested outside working hours are scheduled for the start of the next working period, in India time.
- Repeat alerts for the same Client, reason and Listing are suppressed for 24 hours.

### Listings import and Leads file

- Both are commands run by the operator.
- Required columns: listing code, sale or rent, home type (flat, house, villa), city, area, bedrooms, price or monthly rent. Optional: size, floor, furnishing, parking, deposit, available from, notes, photo links.
- The listing code is unique within an Agency and identifies the home across imports.
- The import validates the whole file first. If any row is invalid, or a code appears twice, nothing is changed and every problem is listed.
- A valid file produces a summary of what will be added, changed and hidden. It is applied only after confirmation, all at once.
- Listings missing from the file are hidden, not deleted. A code that reappears is shown again.
- Leads file columns: name, phone number, need, Listings asked about, date of last message, whether an Agent was alerted.

### Data stored

- **Agency**: name, WhatsApp number, working hours and days, Agent's number, facts, nearby areas.
- **Listing**: the template columns, plus whether it is hidden.
- **Client**: phone number, name if given, current need, and when they became a Lead.
- **Message**: WhatsApp ID, direction, text, time, and whether it has been answered.
- **Alert**: Client, reason, Listing if any, and when it is due and was sent.
- Every record belongs to an Agency, directly or through its Client. The same person messaging two Agencies is two Clients.

### Failures

- Failed jobs are retried. After about 2 minutes of failures, the Client gets one apology per outage with the office number, and we get a Telegram alert.
- The apology and Telegram alert must work while the database is down, so they can't depend on a job or a saved record.
- After recovery, unanswered messages less than an hour old are answered. For older ones, the Agent is alerted for each Client, following working hours.
- An outside uptime checker watches a health endpoint.

### Secrets

- Keys and tokens live in environment variables on the server, never in the repository or logs.

## Testing Decisions

A good test checks what a Client, Agent or operator would see, not how the code does it. Tests should survive a rewrite of the internals. There are three seams:

1. **Chat test (most tests).** Post a webhook request in Meta's format, run the jobs, then check the messages sent and the data saved. The app and a local Postgres are real. WhatsApp, the AI, Telegram and the clock are faked at the edges. This covers grouping, duplicates, bad signatures, introductions, search and closest matches, photos, Leads, alerts, working hours, the 24-hour rule, returning Clients, Agency separation and outages.
2. **File test.** Run the import on sample Excel files and check what was added, changed, hidden or rejected. Create the Leads file and check its contents.
3. **AI test.** Run about 50 sample chats in English, Hindi and Hinglish against the real model. Check that it understands area, budget and bedrooms, invents nothing, alerts in the right cases, and replies in the Client's language. Run it when the model or instructions change, not on every code change.

With a faked AI, the chat test proves our rules and plumbing. Only the AI test shows how well the Bot understands people, so both are needed before launch.

There is no prior art: this is the first code in the repository.

## Out of Scope

- Booking visits, negotiating prices and loan advice (the Bot alerts an Agent instead)
- Understanding voice notes (first to add after version 1), photos and documents
- Spoken replies
- Follow-up campaigns
- Agents replying inside the Bot's chat, and pausing the Bot
- Sharing alerts between several Agents
- The agent-side bot and agent dashboard for maintaining Listings
- Shops, offices, plots, and markets outside India
- Regional languages
- Automatic deletion of Client data (see below)

## Further Notes

### Before real Clients use the Bot

- Decide how long Client data is kept and how it is deleted, and have someone qualified check India's data protection law (DPDP Act).
- Move Supabase to the Pro plan, because Free can pause and has no backups.
- Pass the AI test.
- The Agency registers a new number under its own Meta business account, and the alert template is approved. Start early, as the time this takes isn't in our control. Use Meta's test number until then.
- Confirm the Agency's working hours and days, facts, nearby areas and Agent.

### Agreed with the Agency

- A new Listings file at least once a week, and the same day if a home is sold or rented.
- Photo links must open without a login.
- The Agent tells us once a week which alerts were useful.

### Judging the pilot

Four weeks. Targets: at least 90% of chats handled correctly (50 random chats read each week), no invented homes, prices or details in them, and at least 7 in 10 alerts useful.

### Details filled in while writing this spec

These weren't discussed, and can be changed:

- An import with any invalid row changes nothing.
- Repeat alerts are suppressed for 24 hours.
- Missed Clients after an outage are sent as one alert each.
