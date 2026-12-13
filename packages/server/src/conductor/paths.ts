import { CONDUCTOR_AGENT_NAME, CONDUCTOR_ID } from '@repo-pulse/shared';

/*
 * Conductor's worktrees (contract §4.2). Every agent of a team works in
 * `<home>/worktrees/<project-slug>/<mission-id>/<agent-slug>`, so a session's
 * folder alone says which team it works for, even where the hook could not
 * read Conductor's marks from its environment. Only the path is looked at:
 * nothing under Conductor's home is ever read or written here.
 */

/** What a worktree's path says of the session that works in it. */
export interface FolderMark {
  mission: string;
  /** The agent's short name, or null when that part of the path is not one. */
  agentName: string | null;
  /** The project's short name: the repository's name, made unique by Conductor when two owners share one. */
  slug: string;
}

/** A project's short name in a path: a folder's name, never `.` or `..`. */
const SLUG = /^(?!\.{1,2}$)[\w.-]{1,100}$/;

/** A path with forward slashes and no slash at the end. */
function slashed(folder: string): string {
  return folder.replaceAll('\\', '/').replace(/\/+$/, '');
}

/**
 * The team a folder belongs to, when it is one of Conductor's worktrees
 * under `home` or a folder inside one, else null. Either kind of slash is
 * read, and on Windows (a path with a drive letter) case does not matter
 * for the part that is Conductor's home. The ids are taken as they are
 * written, since an id's case is its own.
 */
export function markOfFolder(home: string, cwd: string): FolderMark | null {
  if (home === '' || cwd === '') return null;
  const root = `${slashed(home)}/worktrees/`;
  const folder = slashed(cwd);
  const head = folder.slice(0, root.length);
  const windows = /^[a-z]:/i.test(root);
  if (windows ? head.toLowerCase() !== root.toLowerCase() : head !== root) return null;
  const [slug, mission, agent] = folder.slice(root.length).split('/');
  if (slug === undefined || mission === undefined || agent === undefined) return null;
  if (!SLUG.test(slug) || !CONDUCTOR_ID.test(mission)) return null;
  return { mission, agentName: CONDUCTOR_AGENT_NAME.test(agent) ? agent : null, slug };
}
