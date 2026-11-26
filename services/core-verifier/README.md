# @tamam/core-verifier

Read-back Verifier (S1-03, FR-SC-7). No LLM client. Uses only the Totul READ port: compares the sent item with the sealed
canonical payload, writes `ops.verifications` + `verify.ok|verify.failed` in one transaction, alerts after repeated failure.
