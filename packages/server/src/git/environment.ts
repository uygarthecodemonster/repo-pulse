/** The variables that hold a GitHub token for `gh`, git's credential helpers and other tools. */
const GITHUB_TOKENS: ReadonlySet<string> = new Set([
  'GITHUB_TOKEN',
  'GH_TOKEN',
  'GH_ENTERPRISE_TOKEN',
  'GITHUB_ENTERPRISE_TOKEN',
]);

/**
 * repo-pulse's own variables that hold a credential: the Telegram bot's
 * token and chat today, a read token for another service tomorrow. Its other
 * variables (`REPO_PULSE_CONFIG`, `REPO_PULSE_DATA_DIR`, `REPO_PULSE_PORT`)
 * name no secret and are kept.
 */
const OWN_SECRET = /^REPO_PULSE_\w*(?:TOKEN|CHAT|SECRET|PASSWORD|CREDENTIAL)/;

/**
 * Whether a variable holds a credential that no program repo-pulse starts
 * should see. Names are compared in upper case: Windows treats
 * `github_token` and `GITHUB_TOKEN` as one variable.
 */
export function isSecretVariable(name: string): boolean {
  const upper = name.toUpperCase();
  return GITHUB_TOKENS.has(upper) || OWN_SECRET.test(upper);
}

/**
 * The environment for git and preflight: this process's own, without the
 * GitHub tokens and repo-pulse's own credentials, and with the given
 * settings on top. Both run inside clones, whose
 * hooks, config and aliases may have been written by an agent or by
 * someone else's repository, and neither needs a credential to read. So a
 * program that a clone manages to start learns nothing of repo-pulse's
 * secrets.
 */
export function childEnvironment(
  settings: Readonly<Record<string, string>>,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [name, value] of Object.entries(env)) {
    if (value !== undefined && !isSecretVariable(name)) kept[name] = value;
  }
  return { ...kept, ...settings };
}
