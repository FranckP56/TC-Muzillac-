import React, { useMemo } from 'react';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';
import { ClubEvent, CourseGroupSchedule, DatesCalendrierMap, Rencontre } from '../types/tennis';
import { normalizeDateString, parseDateToJs } from '../utils/dateUtils';
import { getEffectiveMatchDate } from '../utils/competitionFormats';
import { doesCourseOccurOnDate, findReplacingEventForCourseOnDate } from '../utils/courseSchedule';

interface PlanningCalendarGridProps {
  year: number;
  month: number; // 0-11
  onChangeMonth: (year: number, month: number) => void;
  selectedDateKey: string | null; // "JJ/MM/AAAA" ou null (tout le mois)
  onSelectDateKey: (dateKey: string | null) => void;
  rencontres: Rencontre[];
  events: ClubEvent[];
  courses?: CourseGroupSchedule[];
  datesCalendrier?: DatesCalendrierMap;
}

const WEEKDAYS_FR = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function toDateKey(d: Date): string {
  const day = String(d.getDate()).padStart(2, '0');
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const y = d.getFullYear();
  return `${day}/${m}/${y}`;
}

export const PlanningCalendarGrid: React.FC<PlanningCalendarGridProps> = ({
  year,
  month,
  onChangeMonth,
  selectedDateKey,
  onSelectDateKey,
  rencontres,
  events,
  courses = [],
  datesCalendrier,
}) => {
  const todayKey = useMemo(() => toDateKey(new Date()), []);

  const monthLabel = useMemo(() => {
    const raw = new Date(year, month, 1).toLocaleDateString('fr-FR', {
      month: 'long',
      year: 'numeric',
    });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  }, [year, month]);

  // Indexation rapide par date "JJ/MM/AAAA"
  const { matchesCountByDay, eventsCountByDay, coursesCountByDay } = useMemo(() => {
    const mMap = new Map<string, number>();
    const eMap = new Map<string, number>();
    const cMap = new Map<string, number>();

    rencontres.forEach((r) => {
      const key = normalizeDateString(getEffectiveMatchDate(r));
      if (!key) return;
      mMap.set(key, (mMap.get(key) || 0) + 1);
    });

    const monthStart = new Date(year, month, 1);
    const monthEnd = new Date(year, month + 1, 0);

    events.forEach((ev) => {
      const start = parseDateToJs(ev.dateDebut);
      if (!start) return;
      const end = ev.dateFin ? parseDateToJs(ev.dateFin) : null;
      const effectiveEnd = end && end.getTime() >= start.getTime() ? end : start;

      // Ne parcourt que les jours situés dans le mois affiché (évite les boucles longues)
      if (effectiveEnd.getTime() < monthStart.getTime() || start.getTime() > monthEnd.getTime()) {
        return;
      }

      const cursor = new Date(Math.max(start.getTime(), monthStart.getTime()));
      const limitTime = Math.min(effectiveEnd.getTime(), monthEnd.getTime());
      while (cursor.getTime() <= limitTime) {
        const key = toDateKey(cursor);
        eMap.set(key, (eMap.get(key) || 0) + 1);
        cursor.setDate(cursor.getDate() + 1);
      }
    });

    if (courses.length > 0) {
      const daysInMonth = monthEnd.getDate();
      for (let day = 1; day <= daysInMonth; day++) {
        const d = new Date(year, month, day);
        let cnt = 0;
        for (let i = 0; i < courses.length; i++) {
          if (
            doesCourseOccurOnDate(courses[i], d, datesCalendrier) &&
            !findReplacingEventForCourseOnDate(courses[i], d, events)
          ) {
            cnt++;
          }
        }
        if (cnt > 0) {
          cMap.set(toDateKey(d), cnt);
        }
      }
    }

    return { matchesCountByDay: mMap, eventsCountByDay: eMap, coursesCountByDay: cMap };
  }, [rencontres, events, courses, datesCalendrier, year, month]);

  // Grille Lundi → Dimanche
  const calendarDays = useMemo(() => {
    const firstDay = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    // Conversion JS getDay() (0=Dim..6=Sam) -> (0=Lun..6=Dim)
    const startOffset = (firstDay.getDay() + 6) % 7;

    const cells: { dayNum: number; dateKey: string; inMonth: boolean }[] = [];

    // Jours du mois précédent pour compléter la 1re semaine
    const prevMonthLastDate = new Date(year, month, 0).getDate();
    for (let i = startOffset - 1; i >= 0; i--) {
      const d = new Date(year, month - 1, prevMonthLastDate - i);
      cells.push({ dayNum: d.getDate(), dateKey: toDateKey(d), inMonth: false });
    }

    // Jours du mois courant
    for (let day = 1; day <= daysInMonth; day++) {
      const d = new Date(year, month, day);
      cells.push({ dayNum: day, dateKey: toDateKey(d), inMonth: true });
    }

    // Compléter la dernière ligne jusqu'à un multiple de 7
    let nextDay = 1;
    while (cells.length % 7 !== 0) {
      const d = new Date(year, month + 1, nextDay++);
      cells.push({ dayNum: d.getDate(), dateKey: toDateKey(d), inMonth: false });
    }

    return cells;
  }, [year, month]);

  const handlePrevMonth = () => {
    const d = new Date(year, month - 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
    onSelectDateKey(null);
  };

  const handleNextMonth = () => {
    const d = new Date(year, month + 1, 1);
    onChangeMonth(d.getFullYear(), d.getMonth());
    onSelectDateKey(null);
  };

  const handleJumpToday = () => {
    const now = new Date();
    onChangeMonth(now.getFullYear(), now.getMonth());
    onSelectDateKey(null);
  };

  return (
    <div className="bg-[#141820] border border-[#252b37] rounded-3xl p-3.5 sm:p-5 space-y-4 shadow-xl">
      {/* Navigation du mois pleine largeur + Légende et bouton Aujourd'hui sur une ligne */}
      <div className="space-y-3">
        <div className="w-full flex items-center justify-between gap-2 bg-[#0b0e14] border border-zinc-800 rounded-2xl p-1.5">
          <button
            type="button"
            onClick={handlePrevMonth}
            aria-label="Mois précédent"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <h2 className="flex-1 text-center font-heading font-black text-white text-base sm:text-xl px-2 truncate tabular-nums">
            {monthLabel}
          </h2>

          <button
            type="button"
            onClick={handleNextMonth}
            aria-label="Mois suivant"
            className="min-h-[42px] min-w-[42px] rounded-xl bg-[#141820] hover:bg-zinc-800 border border-zinc-800 text-zinc-200 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-4 text-[10px] sm:text-xs text-zinc-400 min-w-0">
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF6D00] shrink-0" />
              <span>Rencontres</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shrink-0" />
              <span>Animations</span>
            </span>
            <span className="inline-flex items-center gap-1 whitespace-nowrap">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shrink-0" />
              <span>Cours</span>
            </span>
          </div>

          <button
            type="button"
            onClick={handleJumpToday}
            className="min-h-[36px] px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#0b0e14] hover:bg-zinc-800 border border-zinc-800 text-zinc-300 hover:text-white text-[11px] sm:text-xs font-bold flex items-center gap-1.5 transition cursor-pointer whitespace-nowrap shrink-0"
          >
            <CalendarIcon className="w-3.5 h-3.5 text-orange-400 shrink-0" />
            <span>Aujourd&apos;hui</span>
          </button>
        </div>
      </div>

      {/* En-tête jours de la semaine */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5 text-center">
        {WEEKDAYS_FR.map((day) => (
          <div
            key={day}
            className="py-1.5 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-zinc-500"
          >
            {day}
          </div>
        ))}
      </div>

      {/* Grille des jours */}
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {calendarDays.map((cell) => {
          const matchCount = cell.inMonth ? matchesCountByDay.get(cell.dateKey) || 0 : 0;
          const eventCount = cell.inMonth ? eventsCountByDay.get(cell.dateKey) || 0 : 0;
          const courseCount = cell.inMonth ? coursesCountByDay.get(cell.dateKey) || 0 : 0;
          const isToday = cell.dateKey === todayKey;
          const isSelected = selectedDateKey === cell.dateKey;
          const hasItems = matchCount > 0 || eventCount > 0 || courseCount > 0;
          const summaryParts: string[] = [];
          if (matchCount > 0) summaryParts.push(`${matchCount} rencontre${matchCount > 1 ? 's' : ''}`);
          if (eventCount > 0) summaryParts.push(`${eventCount} animation${eventCount > 1 ? 's' : ''}`);
          if (courseCount > 0) summaryParts.push(`${courseCount} groupe${courseCount > 1 ? 's' : ''} de cours`);

          return (
            <button
              key={cell.dateKey}
              type="button"
              disabled={!cell.inMonth}
              title={summaryParts.length > 0 ? summaryParts.join(' · ') : undefined}
              onClick={() => {
                if (!cell.inMonth) return;
                onSelectDateKey(cell.dateKey);
              }}
              className={`min-h-[52px] sm:min-h-[68px] p-1.5 sm:p-2 rounded-2xl border flex flex-col items-center justify-between transition text-left ${
                !cell.inMonth
                  ? 'bg-transparent border-transparent text-zinc-700 cursor-default'
                  : isSelected
                    ? 'bg-orange-500/20 border-orange-500 text-white shadow-md shadow-orange-950/30 cursor-pointer'
                    : hasItems
                      ? 'bg-[#0b0e14] border-zinc-700/80 hover:border-zinc-500 text-white cursor-pointer'
                      : 'bg-[#0b0e14]/50 border-zinc-800/70 hover:border-zinc-700 text-zinc-400 cursor-pointer'
              }`}
            >
              <span
                className={`text-xs sm:text-sm font-bold tabular-nums w-6 h-6 sm:w-7 sm:h-7 rounded-full flex items-center justify-center ${
                  isToday
                    ? 'bg-[#E65100] text-white'
                    : isSelected
                      ? 'text-orange-300'
                      : cell.inMonth
                        ? 'text-zinc-200'
                        : 'text-zinc-700'
                }`}
              >
                {cell.dayNum}
              </span>

              {cell.inMonth && hasItems ? (
                <div className="flex items-center justify-center gap-1 sm:gap-1.5 flex-nowrap w-full mt-1">
                  {matchCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-black tabular-nums text-[#FF6D00] shrink-0">
                      <span className="w-2 h-2 rounded-full bg-[#FF6D00]" />
                      <span className="hidden sm:inline">{matchCount}</span>
                    </span>
                  )}
                  {eventCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-black tabular-nums text-emerald-400 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="hidden sm:inline">{eventCount}</span>
                    </span>
                  )}
                  {courseCount > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-black tabular-nums text-purple-400 shrink-0">
                      <span className="w-2 h-2 rounded-full bg-purple-400" />
                      <span className="hidden sm:inline">{courseCount}</span>
                    </span>
                  )}
                </div>
              ) : (
                <span className="h-3" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
};
