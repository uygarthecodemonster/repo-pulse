/** The stand-in token that tests put into the environment and expect never to reach a child. */
export const FAKE_TOKEN = 'not-a-real-token';

/** What a child program was given, as `printEnvironment` reports it. */
export interface SeenEnvironment {
  names: string[];
  leaked: boolean;
  picked: Record<string, string | undefined>;
}

/**
 * A Node program that says what it was given: the names of its variables,
 * whether any holds `FAKE_TOKEN`, and the values of the named variables.
 * Never the other values, so a failing test cannot print a real secret of
 * the machine it runs on.
 */
export function printEnvironment(picked: readonly string[]): string {
  return [
    'const env = process.env;',
    `const picked = Object.fromEntries(${JSON.stringify(picked)}.map((name) => [name, env[name]]));`,
    `const leaked = Object.values(env).includes(${JSON.stringify(FAKE_TOKEN)});`,
    'console.log(JSON.stringify({ names: Object.keys(env), leaked, picked }));',
  ].join('\n');
}
