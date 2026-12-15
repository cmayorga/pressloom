import type { Prisma, PrismaClient } from "@pressloom/database";

/** Either the root client or an interactive transaction client. */
export type Db = PrismaClient | Prisma.TransactionClient;

export class EditorialError extends Error {
  constructor(
    readonly code:
      | "NOT_FOUND"
      | "CONCURRENT_MODIFICATION"
      | "INVALID_INPUT"
      | "NO_ACTIVE_CONFIG"
      | "NOT_EDITABLE",
    message: string,
  ) {
    super(message);
    this.name = "EditorialError";
  }
}

/** Writes an outbox row in the caller's transaction. */
export async function enqueueOutbox(
  tx: Prisma.TransactionClient,
  topic: string,
  payload: Prisma.InputJsonValue,
): Promise<void> {
  await tx.outboxEvent.create({ data: { topic, payload } });
}
