"use client";

import { useActionState } from "react";
import { joinClass, type JoinState } from "@/app/actions/learner";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form";

export function JoinForm({ needsPasscode }: { needsPasscode: boolean }) {
  const [state, action, pending] = useActionState<JoinState, FormData>(joinClass, {});
  return (
    <form action={action} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="name">First name</Label>
        <Input id="name" name="name" autoComplete="given-name" required maxLength={60} autoFocus />
      </div>
      {needsPasscode && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="passcode">Class passcode</Label>
          <Input id="passcode" name="passcode" type="password" autoComplete="off" required />
        </div>
      )}
      <FieldError>{state.error}</FieldError>
      <Button type="submit" variant="primary" size="lg" disabled={pending}>
        {pending ? "Joining…" : "Join"}
      </Button>
      <p className="text-small text-ink-muted">No account needed. This browser remembers you; your items and practice exams stay with it.</p>
    </form>
  );
}
