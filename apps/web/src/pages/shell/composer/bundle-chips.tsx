import { Trans } from "@lingui/react/macro";
import { X } from "lucide-react";
import { clearBundle, removeBundleItem, useBundleItems } from "../../../lib/knowledge/bundle-store";

/**
 * The Knowledge bundle's scope chips, above the composer: the context items the next message
 * carries to the Tam. Removing a chip drops it from the bundle; `clear` empties it.
 */
export function BundleChips() {
  const items = useBundleItems();
  if (items.length === 0) return null;
  return (
    <div className="pointer-events-auto mx-auto mb-1.5 flex max-w-3xl flex-wrap items-center justify-center gap-1.5 px-6 text-xs">
      <span className="text-muted-foreground">
        <Trans>Knowledge</Trans>
      </span>
      {items.map((item) => (
        <span
          key={item.id}
          className="flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5"
          title={item.body}
        >
          <span className="uppercase tracking-wide text-muted-foreground">{item.kind}</span>
          <span className="max-w-[14rem] truncate font-medium">{item.title}</span>
          <button
            type="button"
            aria-label={`Remove ${item.title}`}
            onClick={() => removeBundleItem(item.id)}
            className="opacity-60 hover:opacity-100"
          >
            <X className="size-3" />
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => clearBundle()}
        className="text-muted-foreground underline underline-offset-2"
      >
        <Trans>clear</Trans>
      </button>
    </div>
  );
}
