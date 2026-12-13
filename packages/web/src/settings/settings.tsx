import type { Settings } from '@repo-pulse/shared';
import type { ReactNode } from 'react';
import { useSettings } from '../lib/queries';
import { ActionButton } from '../ui/action-button';
import { Glyph } from '../ui/glyph';
import { ConductorState } from './conductor-state';
import { sectionsOf, SOURCE_WORDS, TOKEN_WORDS, valueWords } from './logic';
import { NotificationState } from './notifications';
import { TelegramState } from './telegram-state';

function Fact({ name, children }: { name: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[200px_minmax(0,1fr)] gap-x-6 border-b border-line-subtle px-2 py-2 max-sm:grid-cols-1">
      <dt className="text-muted">{name}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

/** What this installation is running on: nothing here is a setting, and nothing here is a secret. */
function Installation({ settings }: { settings: Settings }) {
  const token = TOKEN_WORDS[settings.token];
  return (
    <section aria-labelledby="settings-installation" className="mb-8">
      <h2
        id="settings-installation"
        className="border-b border-line px-2 pb-1 text-md font-semibold"
      >
        This installation
      </h2>
      <dl>
        <Fact name="Version">{settings.version}</Fact>
        <Fact name="GitHub token">
          <p className="flex items-center gap-2">
            <Glyph kind={token.glyph} />
            <span className="font-medium">{token.text}</span>
          </p>
          <p className="text-sm text-muted">{token.detail}</p>
        </Fact>
        <Fact name="Access to GitHub">
          <p>Read-only</p>
          <p className="text-sm text-muted">
            repo-pulse never writes to GitHub. Every button that acts opens GitHub or your editor.
          </p>
        </Fact>
        <Fact name="Configuration file">
          {settings.file === null ? (
            <p className="text-muted">None. Every setting has its default.</p>
          ) : (
            <>
              <p className="break-all">
                <span className="mono">{settings.file.path}</span>
              </p>
              <p className="mb-2 text-sm text-muted">
                {settings.file.found
                  ? 'Found. A change takes effect when repo-pulse is restarted.'
                  : 'Not there yet, so every setting has its default. Create it to change one.'}
              </p>
              <ActionButton
                action={{ label: 'Copy path', method: 'copy', target: settings.file.path }}
              />
            </>
          )}
        </Fact>
        <Fact name="Desktop notifications">
          <NotificationState settings={settings.settings} />
        </Fact>
        <Fact name="Telegram">
          <TelegramState telegram={settings.telegram} />
        </Fact>
        <Fact name="Conductor">
          <ConductorState conductor={settings.conductor} store={settings.store} />
        </Fact>
        <Fact name="Cache">
          {settings.dataDir === null ? (
            <p className="text-muted">In memory. Nothing is kept when repo-pulse stops.</p>
          ) : (
            <p className="break-all">
              <span className="mono">{settings.dataDir}</span>
            </p>
          )}
        </Fact>
      </dl>
    </section>
  );
}

function Value({ name, value }: { name: string; value: Settings['settings'][number]['value'] }) {
  const words = valueWords(name, value);
  if (!Array.isArray(words)) return <>{words}</>;
  // A list is folders or repository names: code-like, one to a line.
  return (
    <ul>
      {words.map((entry) => (
        <li key={entry} className="break-all">
          <span className="mono">{entry}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The configuration in effect, and where each value came from. The page
 * only reads: a setting is changed in the configuration file, so there is
 * one place where the truth is.
 */
export function SettingsPage() {
  const query = useSettings();
  const settings = query.data;

  return (
    <div className="max-w-[1000px]">
      <header className="mb-4">
        <h1 className="text-xl font-semibold tracking-[-0.01em]">Settings</h1>
        <p className="text-sm text-muted">
          What is in effect, and where each value comes from. Settings are changed in the
          configuration file, not here.
        </p>
      </header>
      {settings === undefined ? (
        query.isError ? (
          <p className="py-12 text-muted">
            repo-pulse is not answering. This page fills in by itself when it is back.
          </p>
        ) : (
          <div aria-busy="true" aria-label="Loading the settings">
            {Array.from({ length: 12 }, (_, index) => (
              <div key={index} className="h-10 border-b border-line-subtle" />
            ))}
          </div>
        )
      ) : (
        <>
          <Installation settings={settings} />
          {/* Fixed columns: a long name or folder wraps inside its cell and never widens the page. */}
          <table className="w-full table-fixed border-collapse [overflow-wrap:anywhere]">
            <caption className="border-b border-line px-2 pb-1 text-left text-md font-semibold">
              Settings in effect
            </caption>
            <thead>
              <tr className="border-b border-line text-left text-sm text-muted">
                <th scope="col" className="h-9 w-[44%] px-2 font-medium">
                  Setting
                </th>
                <th scope="col" className="h-9 px-2 font-medium">
                  Value
                </th>
                <th scope="col" className="h-9 w-[20%] px-2 font-medium max-sm:w-[26%]">
                  Comes from
                </th>
              </tr>
            </thead>
            {sectionsOf(settings.settings).map((section) => (
              <tbody key={section.name}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={3}
                    className="px-2 pt-5 pb-1 text-left text-sm font-semibold"
                  >
                    {section.name}
                  </th>
                </tr>
                {section.settings.map((setting) => (
                  <tr key={setting.key} className="border-b border-line-subtle align-top">
                    <th scope="row" className="px-2 py-2 text-left font-normal">
                      <p>{setting.about}</p>
                      <p className="text-sm text-muted">
                        <span className="mono">{setting.key}</span>
                      </p>
                    </th>
                    <td className="px-2 py-2">
                      <Value name={setting.key} value={setting.value} />
                    </td>
                    <td className="px-2 py-2">
                      {/* A value someone set stands out from the defaults around it. */}
                      <span className={setting.source === 'default' ? 'text-muted' : 'font-medium'}>
                        {SOURCE_WORDS[setting.source]}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </>
      )}
    </div>
  );
}
