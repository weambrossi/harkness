"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { passcodeMatches } from "@/lib/auth/token";
import { ExamItemsSchema, type ExamItem } from "@/lib/exam/items";
import { classPasscode } from "@/lib/server/env";
import { createLearnerSession, requireLearner, saveItems, signOut } from "@/lib/server/learner";

export type JoinState = { error?: string };

const JoinSchema = z.object({
  name: z.string().trim().min(1, "Tell us your first name").max(60),
  passcode: z.string().default(""),
});

export async function joinClass(_prev: JoinState, form: FormData): Promise<JoinState> {
  const parsed = JoinSchema.safeParse({ name: form.get("name"), passcode: form.get("passcode") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const expected = classPasscode();
  if (expected && !passcodeMatches(parsed.data.passcode, expected)) return { error: "That's not the class passcode." };
  await createLearnerSession(parsed.data.name);
  redirect("/");
}

export async function saveItemsAction(items: ExamItem[]): Promise<{ ok: true } | { ok: false; error: string }> {
  const learner = await requireLearner();
  const parsed = ExamItemsSchema.safeParse(items);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0].message };
  saveItems(learner.id, parsed.data);
  return { ok: true };
}

export async function signOutAction() {
  await signOut();
  redirect("/join");
}
