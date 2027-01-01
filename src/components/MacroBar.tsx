interface MacroBarProps {
  label: string;
  current: number;
  target: number;
  unit: string;
  accent?: 'emerald' | 'blue' | 'amber' | 'rose';
  showRemaining?: boolean;
}

const ACCENT_CLASSES: Record<NonNullable<MacroBarProps['accent']>, string> = {
  emerald: 'bg-emerald-600 dark:bg-emerald-500',
  blue: 'bg-sky-600 dark:bg-sky-500',
  amber: 'bg-amber-500',
  rose: 'bg-rose-600 dark:bg-rose-500',
};

export function MacroBar({
  label,
  current,
  target,
  unit,
  accent = 'emerald',
  showRemaining = true,
}: MacroBarProps) {
  const safeTarget = Math.max(1, target);
  const ratio = current / safeTarget;
  const clampedWidth = Math.min(100, Math.max(0, Math.round(ratio * 100)));
  const remaining = Math.round((target - current) * 10) / 10;
  const isOver = remaining < 0;

  const barColor =
    isOver && accent === 'emerald' ? ACCENT_CLASSES.rose : ACCENT_CLASSES[accent];

  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-medium text-slate-700 dark:text-slate-300">{label}</span>
        <div className="text-right">
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {current} {unit}
          </span>
          <span className="text-slate-400 dark:text-slate-500">
            {' '}
            / {target} {unit}
          </span>
        </div>
      </div>

      <div
        className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
        role="progressbar"
        aria-label={label}
        aria-valuenow={Math.round(current)}
        aria-valuemin={0}
        aria-valuemax={Math.round(target)}
      >
        <div
          className={`h-full rounded-full transition-all duration-300 ${barColor}`}
          style={{ width: `${clampedWidth}%` }}
        />
      </div>

      {showRemaining && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span>{Math.round(ratio * 100)} % erreicht</span>
          <span
            className={
              isOver
                ? 'font-medium text-rose-600 dark:text-rose-400'
                : 'text-slate-600 dark:text-slate-300'
            }
          >
            {isOver
              ? `${Math.abs(remaining)} ${unit} über Ziel`
              : `${remaining} ${unit} übrig`}
          </span>
        </div>
      )}
    </div>
  );
}
