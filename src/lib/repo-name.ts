const OWNER = "[a-z\\d](?:[a-z\\d-]{0,38})";
const NAME = "[\\w.-]{1,100}?";
const PATTERN = new RegExp(`^(?:(?:https?://)?(?:www\\.)?github\\.com/)?(${OWNER})/(${NAME})(?:\\.git)?(?:[/?#].*)?$`, "i");

/** Accepts "owner/name" or a github.com address. Returns "owner/name", or null if it is neither. */
export function parseRepoName(input: string): string | null {
  const [, owner, name] = input.trim().match(PATTERN) ?? [];
  return owner && name && name !== "." && name !== ".." ? `${owner}/${name}` : null;
}
