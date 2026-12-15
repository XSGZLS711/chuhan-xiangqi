'use client';
/* oxlint-disable next/no-html-link-for-pages -- 残局闯关 is on the isolated AI document. */
import { lazy, Suspense, useEffect, useState } from 'react';
import {
  Settings,
  BookOpen,
  ChevronRight,
  LogIn,
  LogOut,
  Flag,
} from 'lucide-react';
import { useEffectSettings } from '@/lib/use-effect-settings';
import { EFFECT_SWITCHES } from '@/lib/effect-settings';
import LanguageSwitch from './language-switch';
import RecentGames, { useRecentGames } from './recent-games';
import SiteLinks from './site-links';
import { initial } from './account-menu';
import { gameRecord } from '@/lib/archive';
import { readLiked, readStars, starTotals } from '@/lib/endgames';
import { onEndgamesSynced, useEndgameSync } from '@/lib/endgame-sync';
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

const GrowthPanel = lazy(() =>
  import('./growth-panel').catch(() => ({ default: GrowthUnavailable })),
);

function endgameProgress() {
  try {
    return {
      ...starTotals(readStars(window.localStorage)),
      liked: readLiked(window.localStorage).length,
    };
  } catch {
    return { passed: 0, stars: 0, liked: 0 };
  }
}

/** 我的: who is playing (and sign-in), their results, 残局闯关 and 最近对局, the lobby's
 * history kept off the lobby so that it fits one screen. For everyone: before sign-in it
 * shows what this browser keeps. */
export default function ProfilePage({
  account,
  name: localName,
  practice,
  onPractice,
  onRules,
}: {
  account: ReturnType<typeof useAccount>;
  /** The name this browser plays under, until the account's takes over. */
  name: string;
  practice: boolean;
  onPractice: () => void;
  /** 对局规则, which the lobby's corner leaves to this page. */
  onRules: () => void;
}) {
  const { locale, t } = useLocale();
  const { user } = account;
  const effects = useEffectSettings();
  const name = playerName(locale, user?.name ?? localName);
  const recent = useRecentGames(!!user);
  const record = gameRecord(recent.games);
  useEndgameSync(!!user);
  const [settings, setSettings] = useState(false);
  const [levels, setLevels] = useState(endgameProgress);
  useEffect(() => onEndgamesSynced(() => setLevels(endgameProgress())), []);
  return (
    <section className="profile-page" aria-labelledby="profile-title">
      <div className="profile-bar">
        <h1 id="profile-title">
          {t(practice ? 'review.tab.practice' : 'profile.title')}
        </h1>
        {!practice && (
          <button
            className="text-button"
            aria-expanded={settings}
            aria-label={t('club.settings')}
            onClick={() => setSettings(!settings)}
          >
            <Settings size={20} />
          </button>
        )}
      </div>
      {practice ? (
        <Suspense fallback={<p>{t('recent.loading')}</p>}>
          <GrowthPanel games={recent.games} passed={levels.passed} />
        </Suspense>
      ) : (
        <>
          {settings && (
            <div className="club-settings">
              <div className="settings-line">
                {t('locale.label')}
                <LanguageSwitch />
              </div>
              {EFFECT_SWITCHES.map((key) => (
                <button
                  className="settings-line"
                  key={key}
                  role="switch"
                  aria-checked={effects.settings[key]}
                  onClick={() =>
                    effects.setSetting(key, !effects.settings[key])
                  }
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
              <SiteLinks />
              {user && (
                <p className="profile-account">
                  <button
                    disabled={account.busy}
                    onClick={() => void account.signOut()}
                  >
                    <LogOut size={14} />
                    {t(account.busy ? 'account.wait' : 'account.signOut')}
                  </button>
                  <button
                    disabled={account.busy}
                    onClick={account.deleteAccount}
                  >
                    {t('account.delete')}
                  </button>
                </p>
              )}
            </div>
          )}
          <div className="profile-card">
            <span className="profile-avatar" aria-hidden="true">
              {initial(name, localeMeta(locale).intl, t('account.initial'))}
            </span>
            <span className="profile-who">
              <strong>{name}</strong>
              <small>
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
                [recent.games.length, 'profile.games'],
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
          <RecentGames signedIn={!!user} recent={recent} />
          <div className="profile-links">
            <Suspense fallback={<p>{t('recent.loading')}</p>}>
              <GrowthPanel games={recent.games} onPractice={onPractice} />
            </Suspense>
            <a className="profile-row" href="./ai/?endgames">
              <Flag size={18} /> {t('lobby.endgames')}{' '}
              <small>
                {t('profile.endgames', { n: levels.passed })}
                {levels.liked ? ` · ♡ ${levels.liked}` : ''}
              </small>
              <ChevronRight size={16} />
            </a>
          </div>
        </>
      )}
    </section>
  );
}
