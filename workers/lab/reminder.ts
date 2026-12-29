import { DurableObject } from "cloudflare:workers";
import { sendPush, type Notice, type Subscription } from "./push.ts";

export type ReminderJob = { subscription: Subscription; notice: Notice; origin: string };
export type ReminderState =
  | { state: "none" }
  | { state: "waiting"; at: number }
  | { state: "sent" | "refused"; at: number; status: number; detail: string };

/** One per device: holds a reminder and sends it when its alarm rings. */
export class TestReminder extends DurableObject<Env> {
  async schedule(job: ReminderJob, delaySeconds: number): Promise<ReminderState> {
    const at = Date.now() + delaySeconds * 1000;
    const state: ReminderState = { state: "waiting", at };
    await this.ctx.storage.put({ job, state });
    await this.ctx.storage.setAlarm(at);
    return state;
  }

  async status(): Promise<ReminderState> {
    return (await this.ctx.storage.get<ReminderState>("state")) ?? { state: "none" };
  }

  async alarm(): Promise<void> {
    const job = await this.ctx.storage.get<ReminderJob>("job");
    if (!job) return;
    const { status, detail } = await sendPush(
      job.subscription,
      job.notice,
      JSON.parse(this.env.VAPID_PRIVATE_JWK),
      job.origin,
    );
    // The phone's address is not kept once it has been used.
    await this.ctx.storage.delete("job");
    await this.ctx.storage.put<ReminderState>("state", {
      state: status >= 200 && status < 300 ? "sent" : "refused",
      at: Date.now(),
      status,
      detail,
    });
  }
}
