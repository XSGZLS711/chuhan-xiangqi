import { useEffect, useState } from 'react';
import { dayNumber } from './training';

/** Refresh the challenge if midnight passed with the page open or suspended. */
export function useTrainingDay() {
  const [today, setToday] = useState(() => dayNumber(new Date()));
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function update() {
      clearTimeout(timer);
      const now = new Date();
      setToday(dayNumber(now));
      const midnight = new Date(
        now.getFullYear(),
        now.getMonth(),
        now.getDate() + 1,
      );
      timer = setTimeout(update, midnight.getTime() - now.getTime() + 100);
    }
    update();
    window.addEventListener('pageshow', update);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', update);
      document.removeEventListener('visibilitychange', update);
    };
  }, []);
  return today;
}
