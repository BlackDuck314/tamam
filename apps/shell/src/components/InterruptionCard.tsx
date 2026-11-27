import type { Interruption } from "../model/types.js";

export function InterruptionCard({ item }: { item: Interruption }) {
  return (
    <div className="urgent" role="alert">
      <div className="tag">immediate decision · only you can approve</div>
      <h2>{item.decision}</h2>
      <p>{item.reason}</p>
      <div className="acts">
        <span className="pri" role="button" tabIndex={0}>Keep blocked</span>
        <span role="button" tabIndex={0}>Release now</span>
      </div>
      <div className="why">
        deadline {item.deadline} · {item.policyRef} · full evidence one tap
        <br />was this worth it? <u>yes</u> / <u>no</u> · quieter next time
      </div>
    </div>
  );
}
