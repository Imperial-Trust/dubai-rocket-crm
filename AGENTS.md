# Architecture rules

- Campaign live monitoring is a read-only inline Contacts view using existing campaign snapshots and interaction statuses; queue previews mirror candidate selection without modifying or triggering dialing.
- Manual campaign phone edits share one dialog and normalization helper, update only phone fields under existing access policies, and preserve queue/opt-out state; history displays stored interaction destinations rather than the contact's mutable number.