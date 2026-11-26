# @tamam/core-reconciler

Reconciler v0 (S1-16; FR-SC-11, INV-7). No LLM client. Lists what Tamam senders sent via the Totul READ port and maps each
item to a `done` Actor op; anything unexplained raises `reconciler.unexplained_action`, an `ops.alerts` row and the alert hook.
Mail only in v0; calendar events need a "created by write identity since" read capability (port gap, see the S1 report).
