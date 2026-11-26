/**
 * Full adapter shape (read + write + webhooks). Because it exposes `write`, this entrypoint is
 * restricted like ./write (rule `inv8-totul-write-only-in-actor`). In production `read` and
 * `write` are constructed by different processes with different credentials.
 */
import type { TotulRead } from "./read.js";
import type { TotulWrite } from "./write.js";
import type { TotulWebhooks } from "./webhooks.js";
import type { AdapterLabel } from "./types.js";

export interface TotulAdapter {
  read: TotulRead;
  write: TotulWrite;
  webhooks: TotulWebhooks;
  label: AdapterLabel;
}
