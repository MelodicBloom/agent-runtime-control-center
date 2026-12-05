# Governed Builder v0.1: decision and coexistence protocol
This is a read-only rehearsal, not a GitHub client. The registry and handoff validators remain the input authority. No tokens, writes, release approvals, polling, or model calls.

## Procedure
1. Freeze the question, immutable source refs, required checks, and non-negotiables. Identify an evidence owner and receipt for each outcome. Snapshot collection is external to this code; do not feed free-form comments or model judgments directly to a release gate.
2. If a confirmed hard blocker exists, then stop the affected action, because a passing signal cannot override it. If evidence is missing, stale, or inconsistent, then block rather than assume. An eligible release still needs separate authorization.
3. If two approaches survive, write the strongest case and failure condition for each. Select the tests most likely to resolve consequential uncertainty or demonstrate coexistence. Prefer a faster, safer test only when it produces comparable evidence; respect agreed scope and cost limits. Run both when each provides distinct evidence.
4. Evaluate A and B independently, then A+B under the identical constraint set. If shared operation fails, test separation by mode, stage or boundary. Record receipts for the individual, combined, and separated runs. If evidence remains inconclusive or integration fails, preserve both individual outcomes and the exact unresolved conflict instead of forcing a choice.
5. Keep the evaluator deterministic; the model can suggest tests and explain results, never change input evidence, waive a hard constraint or authorize a write.

## Evidence and failure
The sample uses normalized inputs with trusted receipt references and a constraint-set identifier, not a production trust system. A later connector must verify refs, checks, identities, receipt integrity, review state and authorization freshness before using it. Until then, no external actions. For production, derive the constraint-set identifier from a canonical hashed rule document and retain original evidence separately. Fail this proof if a conflict with green checks becomes eligible, a relaxed constraint yields coexistence, a tie silently becomes a verdict, or identical normalized evidence produces different decision/receipt bytes.

## Run
From the repository root after placing the files: `node --test governed-builder/decision.test.mjs`. No dependencies. The GitHub workflow runs the same command and does not deploy or mutate other repositories.
