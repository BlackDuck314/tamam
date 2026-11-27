import type { BriefingChoice } from "../model/types.js";

export function Briefing({ choices }: { choices: BriefingChoice[] }) {
  return (
    <div className="briefing">
      <div className="who">your team did this while you were away</div>
      <ul>
        {choices.map((c, i) => (
          <li key={c.id} className="choice">
            <span className="num">{i + 1}</span>
            <div>
              <h3>{c.title}</h3>
              <p>{c.detail}</p>
              <span className="go" role="button" tabIndex={0}>Do this</span>
              <span className="go ghost" role="button" tabIndex={0}>Not now</span>
            </div>
          </li>
        ))}
      </ul>
      <div className="hash">by {choices[0]?.tam ?? "the team"} · within policy · full audit one tap</div>
    </div>
  );
}
