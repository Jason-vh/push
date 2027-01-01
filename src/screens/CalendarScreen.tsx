import { useMemo } from "react";
import { useSearchParams } from "wouter";
import { KeenCalendar } from "@/components/KeenCalendar";
import { isValidDateKey } from "@/lib/keenDays";
import { useToday } from "@/lib/useToday";
import { useData } from "@/sync/react";
import { keenDays, venueSuggestions } from "@/sync/selectors";

export function CalendarScreen() {
  const data = useData();
  const today = useToday();
  const [searchParams] = useSearchParams();
  const date = searchParams.get("date");
  const initialDate = date && isValidDateKey(date) && date >= today ? date : null;
  const days = useMemo(() => keenDays(data, today), [data, today]);

  return (
    <main className="shell keen-shell">
      <KeenCalendar
        days={days}
        today={today}
        userId={data.me.id}
        venueSuggestions={venueSuggestions(data)}
        initialDate={initialDate}
      />
    </main>
  );
}
