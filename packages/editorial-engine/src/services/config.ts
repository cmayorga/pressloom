import { editorialConfigSchema, type EditorialConfig } from "@pressloom/config";
import type { PrismaClient } from "@pressloom/database";
import { actorToString, type Actor } from "../actor.ts";
import { EditorialError, type Db } from "./db.ts";

export interface ActiveConfig {
  version: number;
  config: EditorialConfig;
}

/** The active configuration, validated on read so a corrupt row can never drive the gates. */
export async function getActiveConfig(db: Db): Promise<ActiveConfig> {
  const row = await db.editorialConfiguration.findFirst({ where: { active: true } });
  if (!row) throw new EditorialError("NO_ACTIVE_CONFIG", "no active editorial configuration");
  return { version: row.version, config: editorialConfigSchema.parse(row.config) };
}

/** Creates a new version and activates it atomically. Only humans/system may change config. */
export async function publishConfigVersion(
  prisma: PrismaClient,
  input: { config: unknown; actor: Actor; comment?: string },
): Promise<ActiveConfig> {
  if (input.actor.type !== "user" && input.actor.type !== "system") {
    throw new EditorialError(
      "INVALID_INPUT",
      "only users or the system can change the configuration",
    );
  }
  const config = editorialConfigSchema.parse(input.config);
  return prisma.$transaction(async (tx) => {
    const last = await tx.editorialConfiguration.findFirst({ orderBy: { version: "desc" } });
    const version = (last?.version ?? 0) + 1;
    await tx.editorialConfiguration.updateMany({
      where: { active: true },
      data: { active: false },
    });
    await tx.editorialConfiguration.create({
      data: {
        version,
        config,
        active: true,
        createdBy: actorToString(input.actor),
        comment: input.comment ?? null,
      },
    });
    await tx.auditLog.create({
      data: {
        actorType: input.actor.type,
        actorId: input.actor.id,
        action: "editorial_config.publish",
        entityType: "editorial_configuration",
        entityId: String(version),
        ...(last ? { before: { version: last.version } } : {}),
        after: { version },
        reason: input.comment ?? null,
      },
    });
    return { version, config };
  });
}

/** Rollback = re-activating an existing version (history is never rewritten). */
export async function activateConfigVersion(
  prisma: PrismaClient,
  version: number,
  actor: Actor,
): Promise<ActiveConfig> {
  if (actor.type !== "user" && actor.type !== "system") {
    throw new EditorialError(
      "INVALID_INPUT",
      "only users or the system can change the configuration",
    );
  }
  return prisma.$transaction(async (tx) => {
    const target = await tx.editorialConfiguration.findUnique({ where: { version } });
    if (!target) throw new EditorialError("NOT_FOUND", `config version ${version} not found`);
    const config = editorialConfigSchema.parse(target.config);
    await tx.editorialConfiguration.updateMany({
      where: { active: true },
      data: { active: false },
    });
    await tx.editorialConfiguration.update({ where: { version }, data: { active: true } });
    await tx.auditLog.create({
      data: {
        actorType: actor.type,
        actorId: actor.id,
        action: "editorial_config.activate",
        entityType: "editorial_configuration",
        entityId: String(version),
      },
    });
    return { version, config };
  });
}
