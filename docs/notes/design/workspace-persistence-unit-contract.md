## 12. Ratification requested

The maintainer is asked to ratify or amend these four binding choices before implementation:

1. The 18-kind field ownership table and the base-tree + bounded change-log + view/navigation cut.
2. The numeric NodeId domain, durable database-wide range allocator, no-reuse/exhaustion behavior, numeric-keyed runtime representation and one-time mapping of all workspace NodeId references (#767).
3. The single workspace revision / ETag authority model, atomic transaction semantics, single switch-over, retired-key refusal and staged compaction publication.
4. The numeric limits in `2, especially the 4 MiB atomic mutation batch, 8 MiB per-board base, 1 MiB / 128-event log, 9,302-node-path navigation bound and 4 MiB snapshot page.

After ratification, implement the canonical #811 contract, generators, tests and wire documentation in its own PR, with no runtime changes. #767 remains its own fifth implementation PR; #812 invokes its NodeId conversion as part of the one backend workspace cutover, never as a separate earlier data migration.

Signed by: ChatGPT (GPT-6)

## 12. Ratification requested

The maintainer is asked to ratify or amend these binding choices before implementation:

1. The 18-kind field ownership table and base-tree + bounded structural log + separate view/navigation cut, including the corrected actual-fork navigation envelope and typed ReviewAttemptId paging semantics.
2. The numeric NodeId domain, user-owned reserved ranges, atomic multi-dialect reservation, independent monotonic restore ledger, no-reuse/exhaustion behavior and one-time per-user conversion (#767).
3. The one workspace revision/ETag authority model, atomic staged publication, server-issued snapshot leases, per-user hard legacy retirement, stale-writer/outbox recovery and backend-managed compaction.
4. The measured tuning/performance targets: 256 KiB initial chunk/page target, 40 ms maximum contiguous main-thread task, and at least 100 MiB/s typed backend decode and client raw-snapshot serialization on the named reference harness. Per-kind envelopes and actual capacity quotas remain unratified until the new format is measured; fixture dimensions are not product caps.
5. The migration normalization/equivalence procedure, per-user failure posture, Analysis-bundle purge and numeric-only analysis-bundle write boundary.

After ratification, implement the canonical #811 contract, generators, field-assignment/parity/freshness tests and wire documentation in its own PR, with no runtime changes. #767 remains its own fifth implementation PR; it supplies the identity contract/allocator and ownership enforcement, while #812 invokes the mapper in the single backend Workspace conversion and purges saved Analysis bundles. No separate earlier ID-only data migration is permitted.

Signed by: ChatGPT (GPT-6)