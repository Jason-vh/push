import { useEffect, useState } from "react";
import { todayKey } from "@/lib/keenDays";

const CHECK_INTERVAL_MS = 60_000;

/** Today's date, which can change while the app stays open. */
export function useToday() {
  const [today, setToday] = useState(todayKey);
  useEffect(() => {
    const check = () => setToday(todayKey());
    const timer = window.setInterval(check, CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
    };
  }, []);
  return today;
}
