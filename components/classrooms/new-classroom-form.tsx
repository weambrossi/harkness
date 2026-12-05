"use client";

import { useActionState, useState } from "react";
import { createClassroomAction } from "@/app/actions/classrooms";
import { Button } from "@/components/ui/button";
import { FieldError, Input, Label } from "@/components/ui/form";
import { ColorPicker } from "./color-picker";
import { colorHex, type ClassroomColor } from "@/lib/palette";
import { StickyNote } from "@/components/stationery/sticky-note";

export function NewClassroomForm() {
  const [state, action, pending] = useActionState(createClassroomAction, undefined);
  const [color, setColor] = useState<ClassroomColor>("yellow");
  const [name, setName] = useState("");

  return (
    <form action={action} className="flex flex-col gap-6">
      <div className="flex flex-col gap-2">
        <Label htmlFor="name">Subject</Label>
        <Input
          id="name"
          name="name"
          placeholder="e.g. Database Fundamentals"
          autoFocus
          required
          maxLength={80}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <FieldError>{state?.fieldErrors?.name}</FieldError>
      </div>

      <div className="flex flex-col gap-2">
        <Label>Colour</Label>
        <ColorPicker name="color" value={color} onChange={setColor} />
        <FieldError>{state?.fieldErrors?.color}</FieldError>
      </div>

      <div className="flex items-end justify-between gap-6">
        <StickyNote seed={name || "preview"} color={colorHex(color)} className="flex h-24 w-36 items-end">
          <span className="line-clamp-2 text-h3">{name || "Your classroom"}</span>
        </StickyNote>
        <Button type="submit" variant="primary" size="lg" disabled={pending}>
          {pending ? "Creating…" : "Create classroom"}
        </Button>
      </div>
    </form>
  );
}
