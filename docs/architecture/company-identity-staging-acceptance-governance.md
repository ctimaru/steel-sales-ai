# Company Identity Engine — staging release acceptance decision

Status: PROPOSED governance decision, not an executable authorization. 2026-12-05.

The founder explicitly accepted the product visually and authorized multiple daily merges/deployments for this release. The current protected maintenance runner nevertheless requires a genuine GitHub APPROVED review of the exact PR head by an account other than the PR author. The owner and the connected GitHub session are the same account. No independent approval is recorded on either candidate; the previous Codex review identity has repository permission none. No eligible separate reviewer has been identified through the available connection. No review or owner event is to be fabricated.

## Evidence package for an authorized independent reviewer

- Recovery [#1720](https://github.com/ctimaru/steel-sales-ai/pull/1720), exact head 3c11a1973528e8a44fa9c516ef1b246f5ef2c6b0: [P0](https://github.com/ctimaru/steel-sales-ai/actions/runs/47523698868) and [selective recovery rehearsal](https://github.com/ctimaru/steel-sales-ai/actions/runs/47523698991) SUCCESS. Review only the selective recovery of two private tables and four private routines; production has these objects already. Exact CLI-generated recovery migration is staged outside the global migration stream, Git blob b7c0243dbef1621fd06e59dbff3818f5d0d42de5.
- Engine [#1717](https://github.com/ctimaru/steel-sales-ai/pull/1717), exact head ec7c6a4123c4bb43d217748a565fba50a9c84d58: eight gates SUCCESS (47513588471, 47513588460, 47513588457, 47513588497, 47513588490, 47513588475, 47513588467, 47513588468). Review exact migrations and owner/tenant authorization, immutable decision ledgers, RLS/ACL, evidence/restore fences, shared AI budget disabled, no direct claim dispatch.
- OPS1 [#1723](https://github.com/ctimaru/steel-sales-ai/pull/1723) merged at 2d22d38e2f2bcdff8a70f54873501f6dbc1441f8. Seven gates SUCCESS on candidate 4ccfd2404fc170e20df231e283615b3d036b5d9b; actual isolated [PLAN/rollback/APPLY acceptance](https://github.com/ctimaru/steel-sales-ai/actions/runs/47529567142) applied 1 recovery + 6 Identity migrations and verified ledger/catalog; no hosted writes. Staging ledger 480, recovery 0/1, engine 0/6, shared budget present. Production ledger 698, engine 0/6, shared budget prerequisite absent (previous verified checkpoints).
- Global ledger [#780](https://github.com/ctimaru/steel-sales-ai/issues/780#issuecomment-7439473704). Preserve #1715 concurrent EU work. Do not merge the two open source PRs before their protected staging commands, because current candidate validation requires the exact open PR.

## Current valid route (no policy change)

Invite or identify a genuine authorized independent collaborator; request substantive review of the above exact commits and require real GitHub APPROVED submissions. Resolve any requested changes. The owner then creates the genuine protected PLAN event on #1720:
```
SSS_OPS1_PLAN staging identity-recovery-1720 3c11a1973528e8a44fa9c516ef1b246f5ef2c6b0
```
Only after a successful actual PLAN receipt, the owner creates the corresponding APPLY event with its real run ID and manifest. Verify recovery catalog and exact ledger. Repeat with #1717 and its registered exact head. Do not invent receipt IDs, post a privileged event as a substitute for the owner, or use direct SQL to circumvent the protected runner. Production is a separate readiness/installation sequence.

## Proposed future single-founder governance (not active)

The founder prefers visual owner acceptance instead of a separate human reviewer. This is a material change to the existing separation-of-duties policy, not a review approval and not a technical CI result. If formally adopted through the protected change process, document scope and risk explicitly, use a fresh genuine owner acceptance event tied to immutable product and tooling SHAs, preserve exact CI, authentic owner event, receipt binding, catalog checks, rollback rehearsal, environment fences, no production or broader scope, and reject edits, expired events and unresolved review findings. No executable change is included here; current independent approval requirements remain in effect. Do not use the proposal as an authorization or as a workaround for an active protection.
