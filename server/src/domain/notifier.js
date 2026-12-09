const RETRYABLE_STATUSES = new Set([408, 429, 500, 502, 503, 504]);

export function createNotifier(db, { url, timeoutMs, maxAttempts, fetchImpl = fetch, sleep, backoffMs = 200 }) {
  const { Notification, Enrollment, Course } = db;
  const wait = sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  let running = null;
  let rerun = false;

  async function sendOnce(payload) {
    try {
      const response = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": payload.idempotencyKey },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (response.ok) return { delivered: true };
      return { delivered: false, retryable: RETRYABLE_STATUSES.has(response.status), error: `http_${response.status}` };
    } catch (error) {
      const timedOut = error?.name === "TimeoutError" || error?.name === "AbortError";
      return { delivered: false, retryable: true, error: timedOut ? "timeout" : "network_error" };
    }
  }

  async function deliver(notification) {
    const enrollment = await Enrollment.findByPk(notification.enrollmentId, {
      include: [{ model: Course, as: "course", attributes: ["code", "title"] }],
    });
    const payload = {
      idempotencyKey: notification.idempotencyKey,
      type: notification.type,
      userId: notification.userId,
      enrollmentId: notification.enrollmentId,
      course: enrollment ? { code: enrollment.course.code, title: enrollment.course.title } : null,
    };
    let attempts = notification.attempts;
    let outcome = { delivered: false, error: "not_attempted" };
    while (attempts < maxAttempts) {
      attempts += 1;
      outcome = await sendOnce(payload);
      if (outcome.delivered || !outcome.retryable) break;
      if (attempts < maxAttempts) await wait(backoffMs * attempts);
    }
    const status = outcome.delivered ? "sent" : "failed";
    await db.serializeWrite(() => notification.update({ status, attempts, lastError: outcome.delivered ? null : outcome.error }));
    return status;
  }

  async function dispatchPending() {
    const summary = { sent: 0, failed: 0 };
    for (;;) {
      const batch = await Notification.findAll({ where: { status: "pending" }, order: [["id", "ASC"]], limit: 20 });
      if (batch.length === 0) break;
      for (const notification of batch) summary[await deliver(notification)] += 1;
    }
    return summary;
  }

  async function run() {
    let total = { sent: 0, failed: 0 };
    do {
      rerun = false;
      const summary = await dispatchPending();
      total = { sent: total.sent + summary.sent, failed: total.failed + summary.failed };
    } while (rerun);
    return total;
  }

  return {
    dispatch() {
      if (running) {
        rerun = true;
        return running;
      }
      running = run().finally(() => { running = null; });
      return running;
    },

    dispatchSoon() {
      this.dispatch().catch((error) => console.error("notifier dispatch failed:", error.message));
    },

    async retryFailed() {
      await db.serializeWrite(() => Notification.update({ status: "pending", attempts: 0 }, { where: { status: "failed" } }));
      return this.dispatch();
    },

    idle() {
      return running ?? Promise.resolve({ sent: 0, failed: 0 });
    },
  };
}
