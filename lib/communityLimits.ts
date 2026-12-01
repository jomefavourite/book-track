/** Shared by the Convex mutations and the forms so both enforce the same limits. */
export const MIN_COMMUNITY_NAME_LENGTH = 4;
export const MIN_CREATION_REASON_LENGTH = 20;
export const MAX_CREATION_REASON_LENGTH = 1000;

/** Returns an error message when the name is too short, otherwise null. */
export function communityNameError(name: string): string | null {
  return name.trim().length < MIN_COMMUNITY_NAME_LENGTH
    ? `Community name must be at least ${MIN_COMMUNITY_NAME_LENGTH} characters.`
    : null;
}
