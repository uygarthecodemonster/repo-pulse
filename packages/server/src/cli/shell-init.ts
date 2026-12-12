import type { Io, Programs } from './io.js';

export const SHELLS = ['powershell', 'bash', 'zsh'] as const;
export type Shell = (typeof SHELLS)[number];

/** A value inside single quotes in PowerShell, where the only special character is the quote itself. */
function powershellQuote(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

/** A value inside single quotes in a POSIX shell, which cannot hold a single quote: it is closed, escaped and opened again. */
function posixQuote(value: string): string {
  return `'${value.replaceAll("'", `'\\''`)}'`;
}

/**
 * The lines for a shell's profile. They give the terminal the `rp` and
 * `repo-pulse` commands of this installation, without it having to be on
 * the PATH, and say in one line what needs the user when a terminal opens.
 * That line is not printed when nothing needs them.
 */
export function shellSnippet(shell: Shell, programs: Programs): string[] {
  if (shell === 'powershell') {
    const node = powershellQuote(programs.node);
    return [
      '# repo-pulse: the rp command, and one line when a terminal opens and something needs you.',
      '# To keep it, add these lines to your profile (see $PROFILE). repo-pulse never edits it.',
      // An alias wins over a function of the same name, so without this line rp would stay PowerShell's own.
      '# PowerShell has an alias rp of its own, for Remove-ItemProperty. The next line removes it from',
      '# your sessions, so that rp means repo-pulse. Remove-ItemProperty itself stays.',
      'Remove-Item Alias:rp -Force -ErrorAction SilentlyContinue',
      `function rp { & ${node} ${powershellQuote(programs.rp)} @args }`,
      `function repo-pulse { & ${node} ${powershellQuote(programs.repoPulse)} @args }`,
      'rp --if-needed',
    ];
  }
  const node = posixQuote(programs.node);
  const profile = shell === 'zsh' ? '~/.zshrc' : '~/.bashrc';
  return [
    '# repo-pulse: the rp command, and one line when a terminal opens and something needs you.',
    `# To keep it, add these lines to ${profile}. repo-pulse never edits it.`,
    `rp() { ${node} ${posixQuote(programs.rp)} "$@"; }`,
    `repo-pulse() { ${node} ${posixQuote(programs.repoPulse)} "$@"; }`,
    'rp --if-needed',
  ];
}

/** `repo-pulse shell-init <shell>`: prints the snippet. It writes nothing anywhere. */
export function shellInit(io: Io, shell: string | undefined): number {
  if (!SHELLS.some((known) => known === shell)) {
    io.err(
      shell === undefined
        ? `Which shell? One of: ${SHELLS.join(', ')}. For example: repo-pulse shell-init powershell`
        : `"${shell}" is not a shell repo-pulse knows. One of: ${SHELLS.join(', ')}.`,
    );
    return 2;
  }
  for (const line of shellSnippet(shell as Shell, io.programs)) io.out(line);
  return 0;
}
