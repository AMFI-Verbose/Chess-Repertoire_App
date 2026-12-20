/**
 * Ownership rules shared by games, repertoires and anything derived from them.
 *
 * Personal rows belong to the account that created them. Rows saved before
 * accounts existed have `userId = null` and stay visible to everyone, so an
 * upgrade never hides old work.
 */
export type OwnerScope = { OR: Array<{ userId: string } | { userId: null }> } | { userId: null };

/** Prisma `where` fragment for rows the viewer may see. */
export function visibleOwnerScope(viewerId: string | null): OwnerScope {
  return viewerId ? { OR: [{ userId: viewerId }, { userId: null }] } : { userId: null };
}

/** Owner or legacy ownerless row: may be viewed. */
export function canSeeOwned(
  row: { userId: string | null },
  viewerId: string | null,
): boolean {
  return row.userId === null || row.userId === viewerId;
}

/**
 * Repertoires keep the pre-account behaviour for legacy/ownerless rows (anyone
 * at the board may edit), while an owned repertoire is private to its account.
 */
export function canWriteRepertoire(
  row: { userId: string | null },
  viewerId: string | null,
): boolean {
  return row.userId === null || row.userId === viewerId;
}

/** Publishing a game to the community: same rule as viewing your shelf. */
export function canPublishGame(
  row: { userId: string | null },
  viewerId: string,
): boolean {
  return row.userId === null || row.userId === viewerId;
}
