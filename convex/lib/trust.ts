import type { Id } from "../_generated/dataModel";
import type { QueryCtx } from "../_generated/server";

// Lists often repeat the same lender, so each user is read once. A deleted
// user is reported as not trusted rather than failing the whole list.
export async function loadTrustedLenderFlags(
  ctx: Pick<QueryCtx, "db">,
  userIds: Id<"users">[],
): Promise<Map<Id<"users">, boolean>> {
  const uniqueIds = [...new Set(userIds)];
  const users = await Promise.all(uniqueIds.map((userId) => ctx.db.get("users", userId)));
  return new Map(
    uniqueIds.map((userId, index) => [userId, users[index]?.isTrustedLender ?? false]),
  );
}
