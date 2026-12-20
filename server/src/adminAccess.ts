import {
  Client,
  CommunityEvent,
  ReadOnlyMemberGroup,
  UserGuid,
  rootServer,
} from "@rootsdk/server-app";

let communityOwnerId: UserGuid | undefined;

function readAdmins(): ReadOnlyMemberGroup | undefined {
  return rootServer.globalSettings?.general?.admins as
    | ReadOnlyMemberGroup
    | undefined;
}

/**
 * The Root community owner is always an administrator.
 * Additional administrators can be selected in the app's Root settings.
 * No community role or server environment variable is required for the owner.
 */
export async function configureAdminAccess(): Promise<void> {
  const community = await rootServer.community.communities.get();
  communityOwnerId = community.ownerUserId;

  // Keep owner permissions correct if community ownership is transferred.
  rootServer.community.communities.on(
    CommunityEvent.CommunityEdited,
    (event) => {
      communityOwnerId = event.ownerUserId;
    },
  );
}

export async function isCommunityAdmin(client: Client): Promise<boolean> {
  if (communityOwnerId && client.userId === communityOwnerId) {
    return true;
  }

  const admins = readAdmins();
  if (!admins) return false;

  try {
    return await admins.isMember({ userId: client.userId });
  } catch (error) {
    console.error("[adminAccess] Unable to verify app administrator:", error);
    return false;
  }
}

/** Propriétaire, administrateurs de l'app et modérateurs autorisés du tournoi. */
export function listModeratorIds(authorizedAdminIds: string[] = []): string[] {
  const ids = new Set<string>(authorizedAdminIds);
  if (communityOwnerId) ids.add(communityOwnerId);
  for (const id of readAdmins()?.memberUserIds ?? []) ids.add(id);
  return [...ids];
}

export async function requireAdmin(client: Client): Promise<void> {
  if (!(await isCommunityAdmin(client))) {
    throw new Error("Cette action est réservée aux administrateurs de l’application.");
  }
}

export async function requireTournamentModerator(
  client: Client,
  authorizedAdminIds: string[] = [],
): Promise<void> {
  if (
    !(await isCommunityAdmin(client)) &&
    !authorizedAdminIds.includes(client.userId)
  ) {
    throw new Error("Cette action est réservée aux modérateurs autorisés de ce tournoi.");
  }
}
