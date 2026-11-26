# @tamam/policy-rules

Versioned, hashed YAML rule tables for the policy engine (S1-02). `rules/v1.yaml` is the table of record;
`loadRules()` parses it strictly (unknown keys, actions, outcomes or approver expressions fail) and returns
`{ id, sha256, yaml, table }`. `id` = `pol_v<version>_<sha256 prefix>` and is recorded on every decision.
A change to the file changes the hash, so a decision always names the exact rules it ran under.
