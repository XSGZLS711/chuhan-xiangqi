/* oxlint-disable next/no-html-link-for-pages -- Not a Next.js app: `?me` is the lobby page itself. */
import type { MouseEvent } from 'react';
import { UserRound } from 'lucide-react';
import { localeMeta, playerName } from '@/lib/i18n';
import type { useAccount } from '@/lib/use-account';
import { useLocale } from '@/lib/use-locale';

// The first character as people see it, even for an emoji or a combined glyph; a browser
// without Intl.Segmenter (Chrome before 87) takes the first code point.
export const initial = (name: string, language: string, fallback: string) =>
  (typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(language, { granularity: 'grapheme' })
        .segment(name)
        [Symbol.iterator]()
        .next().value?.segment
    : Array.from(name)[0]) ?? fallback;

/** 我的 in the page header, for everyone: the account's initial once signed in, a figure
 * before. It opens the 我的 page (`components/profile-page.tsx`), where sign-in is. */
export default function AccountMenu({
  account,
  onOpen,
}: {
  account: ReturnType<typeof useAccount>;
  /** Opens the page in place; without it the link loads it. */
  onOpen?: () => void;
}) {
  const { locale, t } = useLocale();
  const { user } = account;
  const name = user && playerName(locale, user.name);
  const open = (event: MouseEvent) => {
    if (!onOpen) return;
    event.preventDefault();
    onOpen();
  };
  return (
    <a
      href="./?me"
      className={`text-button account-button ${user ? 'signed-in' : ''}`}
      aria-label={name ? t('account.label', { name }) : t('profile.title')}
      title={name || t('profile.title')}
      onClick={open}
    >
      {name ? (
        <span className="account-initial" aria-hidden="true">
          {initial(name, localeMeta(locale).intl, t('account.initial'))}
        </span>
      ) : (
        <>
          <UserRound size={18} />{' '}
          <span className="tool-label">{t('profile.title')}</span>
        </>
      )}
    </a>
  );
}
