import { Emote } from "@/components/avatars/emote";
import { Button } from "@/components/ui/button";
import type { Exchange } from "@/lib/session/exchange";
import type { MicStatus } from "./use-speech";
import { MicDot } from "./caption";

/** What the Teacher should do next, when they haven't said anything yet. */
function prompt(name: string, mic: MicStatus) {
  switch (mic) {
    case "paused":
      return `${name} is talking. Your mic comes back on right after.`;
    case "starting":
      return "Starting the microphone…";
    case "hearing":
    case "transcribing":
      return "Hearing you…";
    case "listening":
      return `Your turn. Answer ${name} out loud.`;
    case "off":
      return `Your turn. Type your answer to ${name} below, or press Talk.`;
  }
}

/** The Teacher's half of the dialogue box: their answer as it's heard, then how the student took it. */
export function ReplyPane({
  name,
  exchange,
  heard,
  interim,
  mic,
  onSend,
}: {
  name: string;
  exchange: Exchange;
  /** Finished sentences of the answer, not sent yet. */
  heard: string;
  /** Words still being spoken. */
  interim: string;
  mic: MicStatus;
  onSend: () => void;
}) {
  const { phase, question } = exchange;

  if (phase === "asking") {
    const talking = Boolean(heard || interim);
    return (
      <div className="border-t-3 border-line px-4 py-3" data-phase={phase}>
        <p className="flex items-center gap-2 text-small text-ink-muted">
          <MicDot status={mic} />
          {talking ? (
            <span>
              <span className="font-medium text-ink">You</span>, answering {name}
            </span>
          ) : (
            <span role="status">{prompt(name, mic)}</span>
          )}
        </p>
        {talking && (
          <p className="mt-1 max-h-32 overflow-y-auto text-body">
            {heard} <span className="text-ink-muted">{interim}</span>
          </p>
        )}
        {heard && (
          <div className="mt-2 flex items-center justify-between gap-3">
            <p className="text-small text-ink-muted">{mic === "hearing" ? "Keep going…" : `Goes to ${name} when you stop talking.`}</p>
            <Button variant="primary" onClick={onSend}>
              Send now
            </Button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="border-t-3 border-line px-4 py-3" data-phase={phase}>
      <p className="text-small text-ink-muted">
        <span className="font-medium text-ink">You</span> told {name}
      </p>
      <p className="mt-1 line-clamp-3 text-body">{question.answer}</p>
      <div className="anim-fade mt-3 flex items-center gap-3" role="status" key={phase}>
        <Emote name={phase === "resolved" ? "heart" : phase === "confused" ? "scribble" : phase === "judging" ? "dots" : "smile"} size={34} />
        <p className="min-w-0 text-body">
          {phase === "judging" && `${name} is thinking about your answer…`}
          {phase === "resolved" && `${name} gets it now.`}
          {phase === "heard" && `${name} heard your answer.`}
          {phase === "confused" && (
            <>
              {name} is still confused and may ask again.
              {exchange.stillConfusedAbout && <span className="line-clamp-2 text-small text-ink-muted">Not clear yet: {exchange.stillConfusedAbout}</span>}
            </>
          )}
        </p>
      </div>
    </div>
  );
}
