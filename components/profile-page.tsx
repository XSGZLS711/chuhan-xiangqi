'use client';
import { useEffect, useState } from 'react';
import {
  Settings,
  BookOpen,
  ChevronRight,
  ChevronLeft,
  LogIn,
  LogOut,
  Palette,
  Check,
  Pencil,
} from 'lucide-react';
import { useEffectSettings } from '@/lib/use-effect-settings';
import { EFFECT_SWITCHES } from '@/lib/effect-settings';
import { THEMES, boardTheme, applyBoardTheme } from '@/lib/board-theme';
import { zhMessages } from '@/lib/locales/zh';
import RecentGames, { useRecentGames } from './recent-games';
import SiteLinks from './site-links';
import { initial } from './account-menu';
import { gameRecord } from '@/lib/archive';
import { useEndgameSync } from '@/lib/endgame-sync';
import {
  trainingSession,
  trainingStorage,
  watchTrainingSession,
} from '@/lib/training';
import { localeMeta, playerName } from '@/lib/i18n';
import type { useAccount } from '@/lib/use-account';
import { useLocale } from '@/lib/use-locale';

// A tab kept open across a release can outlive its hashed module. Keep the rest of
// the profile usable and let a reload pick up the current asset names.
function GrowthUnavailable() {
  const { t } = useLocale();
  return (
    <div className="growth-unavailable">
      <output>{t('growth.unavailable')}</output>{' '}
      <button className="text-button" onClick={() => window.location.reload()}>
        {t('review.retry')}
      </button>
    </div>
  );
}

type Growth = typeof import('./growth-panel').default;
// Fetch after the lobby paints so the first slide can already include the
// lessons. A slow or failed import must never hold up a tab change.
// Kept once loaded, so a lobby drawn again (back from a page shown in it)
// draws its panels in the first frame.
let loadedPanel: Growth | undefined;
export function useGrowthPanel(active: boolean) {
  const [panel, setPanel] = useState<Growth | undefined>(() => loadedPanel);
  useEffect(() => {
    if (active && !panel)
      void import('./growth-panel').then(
        (module) => setPanel(() => (loadedPanel = module.default)),
        () => setPanel(() => GrowthUnavailable),
      );
  }, [active, panel]);
  return panel;
}

const detailTitles = {
  settings: 'club.settings',
  trend: 'growth.trend',
  openings: 'growth.openings',
  mates: 'practice.mates',
  book: 'growth.book',
  gallery: 'growth.gallery',
  workshop: 'workshop.title',
} as const;
export type ClubDetail = keyof typeof detailTitles;
type SettingsProps = {
  account: ReturnType<typeof useAccount>;
  onRules: () => void;
};

function ClubSettings({ account, onRules }: SettingsProps) {
  const { t } = useLocale();
  const effects = useEffectSettings();
  const [theme, setTheme] = useState(boardTheme);
  const [saved, setSaved] = useState(true);
  return (
    <div className="club-settings">
      <section className="profile-themes" aria-labelledby="theme-title">
        <h2 id="theme-title">
          <Palette size={18} />
          {t('growth.style')}
        </h2>
        <div className="theme-options">
          {THEMES.map((id) => (
            <button
              key={id}
              data-board-theme={id}
              aria-pressed={theme === id}
              onClick={() => {
                setSaved(applyBoardTheme(id, true));
                setTheme(id);
              }}
            >
              <span className="profile-swatch" aria-hidden="true">
                <span className="swatch-piece red">
                  <span>{zhMessages['piece.red.k']}</span>
                </span>
                <span className="swatch-piece">
                  <span>{zhMessages['piece.black.k']}</span>
                </span>
              </span>
              {theme === id && (
                <span className="theme-check">
                  <Check size={13} strokeWidth={2.6} />
                </span>
              )}
              {t(`growth.${id}`)}
            </button>
          ))}
        </div>
        {!saved && <output>{t('growth.noSave')}</output>}
      </section>
      <div className="profile-preferences">
        {EFFECT_SWITCHES.map((key) => (
          <button
            className="settings-line"
            key={key}
            role="switch"
            aria-checked={effects.settings[key]}
            onClick={() => effects.setSetting(key, !effects.settings[key])}
          >
            {t(`fx.${key}`)}
            <i />
          </button>
        ))}
        <button className="profile-row" onClick={onRules}>
          <BookOpen size={18} />
          {t('room.rules')}
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="profile-legal">
        <SiteLinks />
        {account.user && (
          <p className="profile-account">
            <button
              disabled={account.busy}
              onClick={() => void account.signOut()}
            >
              <LogOut size={14} />
              {t(account.busy ? 'account.wait' : 'account.signOut')}
            </button>
            <button disabled={account.busy} onClick={account.deleteAccount}>
              {t('account.delete')}
            </button>
          </p>
        )}
      </div>
    </div>
  );
}

/** Top-level club tabs share the archive. Only their detail pages replace the bottom bar. */
export default function ProfilePage({
  account,
  name: localName,
  growth: GrowthPanel,
  practice,
  detail,
  onDetail,
  onRules,
  onRename,
}: SettingsProps & {
  name: string;
  growth: Growth | undefined;
  practice: boolean;
  detail: ClubDetail | null;
  onDetail: (detail: ClubDetail | null) => void;
  onRename: () => void;
}) {
  const { locale, t } = useLocale();
  const { user } = account;
  const name = playerName(locale, user?.name ?? localName);
  // This tab owns the archive even while the settings screen hides it.
  const [session] = useState(() => trainingSession(trainingStorage()));
  useEffect(() => watchTrainingSession(session), [session]);
  const recent = useRecentGames(!!user);
  const record = gameRecord(recent.games);
  useEndgameSync(!!user);
  const profile = !practice && !detail;
  const heading = detail
    ? detailTitles[detail]
    : practice
      ? 'review.tab.practice'
      : 'profile.title';
  return (
    <section
      className={`profile-page ${profile ? 'profile-main' : practice ? 'profile-practice' : ''}`}
      aria-labelledby="profile-title"
    >
      <div className="profile-bar">
        {detail && (
          <button
            className="profile-back"
            aria-label={t('dock.back')}
            onClick={() => onDetail(null)}
          >
            <ChevronLeft size={22} />
          </button>
        )}
        <h1 id="profile-title">{t(heading)}</h1>
        {profile && (
          <button
            className="profile-settings"
            aria-label={t('club.settings')}
            onClick={() => onDetail('settings')}
          >
            <Settings size={21} />
          </button>
        )}
      </div>
      {profile && (
        <>
          <div className="profile-card">
            <span className="profile-avatar" aria-hidden="true">
              {initial(name, localeMeta(locale).intl, t('account.initial'))}
            </span>
            <span className="profile-who">
              {user ? (
                <strong className="profile-name">{name}</strong>
              ) : (
                <button
                  className="profile-name profile-rename"
                  aria-label={`${t('room.rename')}: ${name}`}
                  onClick={onRename}
                >
                  <span>{name}</span>
                  <Pencil size={14} aria-hidden="true" />
                </button>
              )}
              <small title={user?.email}>
                {user ? user.email || t('profile.synced') : t('profile.guest')}
              </small>
            </span>
            {!user && account.google && (
              <button
                className="profile-sign-in"
                aria-label={t('account.signIn.label')}
                title={t('account.signIn.label')}
                onClick={account.signIn}
              >
                <LogIn size={15} /> {t('account.signIn')}
              </button>
            )}
          </div>
          <div className="profile-stats">
            {(
              [
                // The games the record is made of; 最近对局 below lists the others too.
                [record.won + record.drawn + record.lost, 'profile.games'],
                [record.won, 'result.won'],
                [record.drawn, 'result.tally.drawn'],
                [record.lost, 'result.lost'],
              ] as const
            ).map(([n, k]) => (
              <div key={k}>
                <strong>{n}</strong>
                <small>{t(k)}</small>
              </div>
            ))}
          </div>
        </>
      )}
      {detail === 'settings' ? (
        <ClubSettings account={account} onRules={onRules} />
      ) : GrowthPanel ? (
        <GrowthPanel
          games={recent.games}
          archiveLoading={recent.loading}
          archiveError={recent.error}
          syncError={recent.syncError}
          practice={practice}
          detail={detail}
          onDetail={onDetail}
        />
      ) : (
        <p>{t('recent.loading')}</p>
      )}
      {profile && <RecentGames signedIn={!!user} recent={recent} />}
    </section>
  );
}
