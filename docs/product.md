# Product

A WhatsApp Bot for real estate agencies. It answers property questions, learns what each Client needs, and brings in an Agent when a person is needed.

Terms on this page are defined in [GLOSSARY.md](../GLOSSARY.md). Everything here describes version 1.

## Who it is for

- **Agencies** that get property questions on WhatsApp.
- **Clients** who want to buy or rent a home.

## Market

- India only.
- Homes only: flats, houses and villas.
- Both sale and rent.

## Languages

English, Hindi and Hinglish. The Bot replies in the language the Client writes in.

## Message types

The Bot understands text only, and replies in text. If a Client sends a voice note, photo or document, the Bot asks them to type their question instead.

## Launch setup

- One pilot Agency. More Agencies can be added later without a rewrite.
- Each Agency has its own WhatsApp number. The number a Client messages tells us which Agency the message is for.
- The pilot uses a new number just for the Bot, registered under the Agency's own Meta business account. The Agency keeps its existing WhatsApp number for its staff.

## Getting listings in

- The Agency fills in one fixed Excel/Sheet template that we provide.
- During the pilot, we run the import ourselves. When listings change, the Agency sends the updated file and we import it again.
- Each file is the Agency's complete current list and replaces the old one. Homes missing from the new file are hidden from Clients, not erased, so old chats and leads still make sense.
- Before an import is applied, it shows what will be added, changed and hidden, and waits for confirmation.

### Template columns

| Required | Optional |
|---|---|
| Listing code (such as "A-101") | Size in sq ft |
| Sale or rent | Floor |
| Home type (flat, house or villa) | Furnishing |
| City and area | Parking |
| Bedrooms (BHK) | Deposit (rent only) |
| Price, or monthly rent | Available from |
| | Notes |
| | Photo links |

- The Agency gives each home its own listing code and never reuses it. The code tells us whether a row is a change to an existing home or a new home.
- If an optional detail is blank and a Client asks about it, the Bot says it doesn't have that detail and offers to connect an Agent. It never guesses.

## What the Bot does

1. **Answers questions about listings**, using only the Agency's own listings.
2. **Asks what the Client needs**: area, budget and bedrooms.
3. **Saves the Client's details** for the Agency.
4. **Brings in an Agent** when needed.

### Introducing itself

- In its first message, the Bot introduces itself as the Agency's automated assistant. It never claims to be human.
- If the Client's first message is already a question, the Bot gives a one-line introduction and answers straight away.

### Several messages in a row

The Bot waits 5 seconds after the Client's last message, then replies once to all of them. It never waits more than 15 seconds in total.

### Off-topic messages

- The Bot declines unrelated requests in one line and steers back to property.
- It answers simple questions about the Agency, such as office address and opening hours, from facts the Agency gives us.
- For anything else about the Agency, such as jobs, it shares the office contact number.

### When nothing matches

- The Bot says clearly that there is no exact match, then offers the closest options.
- "Closest" means up to 10% over budget. The Bot never switches between sale and rent.
- If nothing is close either, the Bot offers to connect an Agent, and alerts the Agent if the Client accepts.

### Saving leads

- A Client becomes a Lead once they say what they're looking for, or show interest in a specific listing. "Hi" alone is not a Lead.
- WhatsApp gives us the phone number. The Bot asks for the Client's name once, when it first shows them homes or knows all they want, and carries on if they don't give it.
- Saving a Lead does not alert an Agent by itself.

### Returning Clients

- When a Client comes back after more than a day, the Bot remembers what they wanted and checks whether it's still the same.
- Each Client has one current need, updated when they change their mind. If they ask for two different things, the Lead shows the latest one. The full chat is still stored.

### Sharing leads with the Agency

During the pilot, we send the Agency an Excel file of all its Leads once a week. Each row has the Lead's name, phone number, what they want, the listings they asked about, the date of their last message, and whether an Agent was alerted.

### Alerting an Agent

The Bot alerts an Agent only when:

1. The Client asks for a person.
2. The Client wants a visit, price negotiation or loan advice.
3. The Bot can't answer a property question or has no suitable home, and the Client accepts its offer to connect an Agent.
4. The Client is upset or complaining.

For the pilot, every alert goes to one Agent's personal WhatsApp, sent from the Bot's number. It includes the Client's name and phone number, what they want, and the reason for the alert.

### Working hours

- The Bot replies to Clients 24 hours a day.
- Alerts go out only during the Agency's working hours, which are a setting for each Agency. Exact times and days are to be confirmed with the pilot Agency.
- Outside those hours, the Bot tells the Client when an Agent will contact them, and the alert is sent when working hours start.

### When an Agent takes over

- On Telegram, which doesn't give us phone numbers, the Bot shows a button to share theirs. The alert waits up to 3 minutes for the number or name, then goes without it. A number shared later is sent to the Agent too.
- The Bot tells the Client that an Agent will contact them shortly from the Agent's own number.
- The Agent calls or messages the Client from their own phone, outside the Bot's chat.
- The Bot keeps answering listing questions if the Client messages again, but does not alert the Agent again for the same request.

### Sending photos

- The Bot sends photos only when a Client asks to see a home or shows interest in it: up to 5, with the main details if the Client has not had them yet.
- If a listing has no photos, the Bot says so and offers to connect an Agent.
- Photo links must open without a login.

### Example

> **Client:** Any 2BHK under 50 lakh?
>
> **Bot:** Yes, I found 3. Which area do you prefer?
>
> **Client:** Near the metro. Can I visit one tomorrow?
>
> **Bot:** I'll connect you with our agent to arrange the visit.

## When something breaks

- If the AI or database is down and retries keep failing for about 2 minutes, the Bot sends the Client a short apology with the office number, once per outage.
- We get an alert on Telegram with the error. An outside uptime checker alerts us if the whole server is down.
- After the fix, the Bot answers missed messages that are less than an hour old. For older ones, the Agent gets a list of Clients to contact.

## Tech stack

We are building and testing on Telegram, on a local computer with a local Postgres, until the VPS and Meta app are ready. The table shows the setup for the pilot, which is still on WhatsApp.

| Part | Choice |
|---|---|
| Language | TypeScript on Node.js |
| Web server (receives WhatsApp messages) | Express |
| Background jobs | pg-boss |
| Database | Supabase (Postgres), on the Free plan while building |
| Database access | Drizzle |
| AI | Our own wrapper that works with any model, built on the Vercel AI SDK |
| AI model | OpenAI GPT-6 Luna first. GPT-6.1 Terra if Luna fails our tests |
| WhatsApp | Meta Cloud API, used directly |
| Hosting | Our VPS, for the web server and the worker |
| Error alerts to us | Telegram |

The Supabase Free plan can pause when activity is low and has no backups, so move to Pro before real Clients use the Bot.

## Judging the pilot

The pilot runs for 4 weeks. It has worked if all three targets are met:

| Measure | Target |
|---|---|
| Chats handled correctly, from reading 50 random chats a week | At least 90% |
| Invented homes, prices or details in those chats | Zero |
| Alerts the Agent says were useful, asked once a week | At least 7 in 10 |

We also track the number of Leads each week, without a target. If the targets are met, we add voice notes and look for a second Agency. If not, we fix the Bot first.

## Client data

Chats and Leads are stored. How long we keep them and how they are deleted is **not decided yet** (see Open questions).

## Not in version 1

If a Client asks for one of these, the Bot brings in an Agent:

- Booking property visits
- Negotiating prices
- Loan advice

Also left for later:

- Understanding voice notes (first to add after version 1)
- Understanding photos and documents sent by Clients
- Spoken replies
- Sharing alerts between several Agents
- Follow-up campaigns
- Shops, offices and plots
- Markets outside India
- Regional languages such as Marathi or Tamil

## Planned for later

These will replace the Excel/Sheet as the way to maintain listings:

- **Agent-side bot**: an Agent types a home's details in chat, confirms them, and they are saved to the database.
- **Agent dashboard**: Agents add and update listings on a web page.

Also possible with the dashboard: Agents replying inside the Bot's chat, with the Bot paused while they do.

Also planned: **homes in nearby areas** when nothing matches, or when the Agency has no homes in the area a Client asks for. The Bot should work out which areas are nearby from a map, not guess or need a list from the Agency. What we found on 28 December 2026:

- OpenStreetMap's free lookup (Nominatim) knew most of our Pune areas. It allows one lookup per second, requires us to save the results, and must be credited. Google lets us keep locations for only 30 days, with a narrow exception.
- Areas within 5 km in a straight line looked sensible: Baner has Aundh and Balewadi, and Wakad has Balewadi and Hinjawadi.
- Accept only real localities as a match. "Hinjewadi" matched a flyover in Wakad, while "Hinjawadi" matched the right place.

## Open questions

- How long do we keep chats and Leads, and how are they deleted, including when a Client asks? To settle before real Clients use the Bot, along with a check of India's data protection law (DPDP Act).
- What are the pilot Agency's exact working hours and days?
