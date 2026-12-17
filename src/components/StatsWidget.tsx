import React from 'react';
import type { LucideProps } from "lucide-react";

export type StatsRow = { label: string; value: string };

interface StatsWidgetProps {
  title: string;
  value?: string | number;
  icon: React.FC<LucideProps>;
  change?: string;
  changeType?: 'positive' | 'negative' | 'neutral';
  /** Optional: render label/value rows instead of the single value. */
  rows?: StatsRow[];
  /** Optional small grey caption under the value. */
  caption?: string;
}

const StatsWidget: React.FC<StatsWidgetProps> = ({ 
  title, 
  value, 
  icon: Icon,
  change, 
  changeType = 'neutral',
  rows,
  caption,
}) => {
  const changeColor = {
    positive: 'text-green-600',
    negative: 'text-red-600',
    neutral: 'text-gray-600'
  }[changeType];

  const hasRows = !!rows && rows.length > 0;

  return (
    <div className="bg-white p-6 rounded-lg border border-gray-200 shadow-sm">
      <div className={`flex justify-between ${hasRows ? "items-start gap-3" : "items-center"}`}>
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-600">{title}</p>
          {!hasRows && (
            <p className="text-2xl font-bold text-gray-900 mt-1">{value}</p>
          )}
          {!hasRows && caption && (
            <p className="text-xs text-gray-500 mt-1">{caption}</p>
          )}
          {change && (
            <p className={`text-sm mt-1 ${changeColor}`}>{change}</p>
          )}
        </div>

        <div className={`p-3 bg-[#635bff] bg-opacity-10 rounded-lg shrink-0${hasRows ? " -mt-1" : ""}`}>
          <Icon className="w-6 h-6 text-[#635bff]" />
        </div>
      </div>

      {hasRows && (
        <dl className="mt-2 space-y-1.5">
          {rows!.map((r) => (
            <div key={r.label} className="flex items-baseline justify-between gap-2">
              <dt className="min-w-0 text-sm text-gray-600">{r.label}</dt>
              <dd className="shrink-0 whitespace-nowrap text-base font-semibold tabular-nums text-gray-900">
                {r.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
};

export default StatsWidget;
