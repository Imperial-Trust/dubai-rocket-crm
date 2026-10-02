# AI Calling: fix the 1,000-contact display cap

## What was found (no changes made)
- **Database:** the campaign "Damac Lagoon - 5 Bedroom Corner Townhouse" holds all **3,838** contacts, all "pending": 3,836 in the main queue and 2 in the secondary-phone queue.
- **What causes the 1,000:** the campaign page fetches every contact in one request and counts that list in the browser. The request asks for up to 5,000 rows, but the server never returns more than 1,000 at a time. So "Total Contacts" and "Remaining Contacts" stop at 1,000, and the contact list only shows the first 1,000.
- **The campaigns list page is fine:** it uses exact server counts, so it shows 3,838 there.
- **The calling engine is not capped:** each run asks for only 5 eligible contacts at a time, filtered and sorted on the server. Its counts for "remaining" and "main queue left" are exact server counts. Contacts 1,001 and beyond will be picked once earlier ones are done. **All 3,838 contacts stay eligible.**
- **Other 1,000-row limits:**
  - The call history on this page has the same 5,000-vs-1,000 problem. Once there are more than 1,000 calls, Total Call Minutes, Conversations and the "last call" for each contact will undercount.
  - The "Start" button only checks the first 1,000 contacts for a pending one. That's harmless today, but it could wrongly block Start later.
  - The engine finishes at most 100 in-progress calls per minute. Calls happen one at a time, so this isn't a real limit.

## Proposed fix (only if you approve)
1. Work out the stat cards from exact server counts instead of counting the loaded list.
2. Load the contact list page by page, for example in pages of 1,000 or with a "Load more" button, so every contact can be viewed.
3. Load the call history page by page too, or total it on the server.
4. Base the Start check on a server count.

No change to the calling engine, the opt-out rules, Adam's instructions or Email Campaigns. Nothing published.
