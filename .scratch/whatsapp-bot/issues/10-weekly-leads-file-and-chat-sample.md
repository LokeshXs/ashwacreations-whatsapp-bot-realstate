# 10: Weekly leads file and chat sample

**What to build:** The operator creates the Agency's Leads file with one command, and a sample of chats to review with another.

Spec: `.scratch/whatsapp-bot/spec.md`

**Blocked by:** 09: Alert the agent

**Status:** done

- [x] The Leads file is an Excel file with name, phone number, need, Listings asked about, date of last message, and whether an Agent was alerted
- [x] Text from Clients cannot run as an Excel formula
- [x] The chat sample contains 50 random chats from the past week, or all of them if there are fewer
- [x] Both contain only the chosen Agency's data, and are kept out of git
- [x] The file test checks the Leads file's contents

## Comments

- `npm run leads -- "<Agency>"` and `npm run chat-sample -- "<Agency>"` save into `exports/`, which git ignores. The time is in
  the file name, so a new file never replaces one with notes in it.
- The Leads file has all Leads, not only the week's, the latest message first. "Agent alerted" is Yes, No, or On its way when
  an alert is not sent yet, such as at night, or is being sent again because the Client shared their number later.
- The chat sample is an Excel file too, with one row per message, so the reader can filter it and add notes. It counts a chat if
  the Client wrote in the past 7 days, and shows it from the start, so that the reader sees what the replies build on. It has no names or numbers of its own, but a
  Client may have typed theirs.
- Text cells have Excel's Text format, so that "=..." stays text even when someone edits the cell.
