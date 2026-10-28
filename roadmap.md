# Roadmap

- [ ] Add manual campaign contact phone editing, preserve dialing state, and verify saving.

- [ ] Diagnose crm.imperialtrust.ae not accessible (DNS/domain OK; check app/backend)
- [ ] Database pressure check: cause, optimize vs resize, cost trade-off (skill:database-pressure)
- [x] Website check: crm.imperialtrust.ae DNS/domain OK, HTTP 200, backend healthy — user-side cache likely
- [x] DB pressure: not currently critical (mem 70%, disk 20%, conns 21/60); one DiskIO alert Oct 27; cause = unindexed polling on campaign_call_attempts/campaign_contacts; proposed indexes, await user decision before resize
