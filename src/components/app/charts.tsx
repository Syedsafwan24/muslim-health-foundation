"use client";

import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

// Chart ramp from docs/04 §2. Every series has a legend or direct label, never colour alone.
export const RAMP = ["#1B2A5B", "#0E7A5F", "#A86A0B", "#4A3E86", "#2B5FA8", "#8A6A1F", "#6E4A6B", "#4C6B5A"];

const inr = (n: number) =>
  n >= 1e7 ? `₹${(n / 1e7).toFixed(1)}Cr` : n >= 1e5 ? `₹${(n / 1e5).toFixed(1)}L` : n >= 1e3 ? `₹${Math.round(n / 1e3)}K` : `₹${n}`;
const inrFull = (n: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const month = (m: string) => {
  const [y, mm] = m.split("-").map(Number);
  return `${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][mm - 1]} ${String(y).slice(2)}`;
};
const axis = { fontSize: 12, fill: "#5A6683" };
const tooltipStyle = { borderRadius: 10, border: "1px solid #D7DCE7", boxShadow: "0 8px 24px -8px rgba(22,33,61,.18)", fontSize: 13 };

export function FlowChart({ data }: { data: { month: string; donations: number; disbursed: number }[] }) {
  return (
    <div className="h-72" role="img" aria-label="Line chart of donations received and amount paid by month">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#D7DCE7" vertical={false} />
          <XAxis dataKey="month" tickFormatter={month} tick={axis} tickLine={false} axisLine={{ stroke: "#D7DCE7" }} />
          <YAxis tickFormatter={inr} tick={axis} tickLine={false} axisLine={false} width={64} />
          <Tooltip formatter={(v: number) => inrFull(v)} labelFormatter={month} contentStyle={tooltipStyle} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          <Line type="monotone" dataKey="donations" name="Donations" stroke={RAMP[1]} strokeWidth={2} dot={false} isAnimationActive={false} />
          <Line type="monotone" dataKey="disbursed" name="Paid" stroke={RAMP[0]} strokeWidth={2} strokeDasharray="6 3" dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function Donut({ data, label, unit = "cases" }: { data: { name: string; value: number }[]; label: string; unit?: string }) {
  const total = data.reduce((s, d) => s + d.value, 0);
  return (
    <div className="grid items-center gap-5 sm:grid-cols-[170px_1fr]" role="img" aria-label={label}>
      <div className="relative h-[170px]">
        <ResponsiveContainer>
          <PieChart>
            <Pie data={data} dataKey="value" nameKey="name" innerRadius="70%" outerRadius="96%" stroke="#fff" strokeWidth={2} isAnimationActive={false}>
              {data.map((_, i) => <Cell key={i} fill={RAMP[i % RAMP.length]} />)}
            </Pie>
            <Tooltip contentStyle={tooltipStyle} />
          </PieChart>
        </ResponsiveContainer>
        {/* Total in the hole */}
        <div aria-hidden className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          <span className="text-caption leading-4 text-slate-body">{unit}</span>
          <span className="font-display text-[26px] leading-8 font-extrabold tabular-nums text-navy-900">{total.toLocaleString("en-IN")}</span>
        </div>
      </div>
      {/* direct labels */}
      <ul className="min-w-0 space-y-2 text-ui">
        {data.slice(0, 8).map((d, i) => (
          <li key={d.name} className="flex min-w-0 items-center gap-2.5">
            <span aria-hidden className="size-2.5 shrink-0 rounded-full" style={{ background: RAMP[i % RAMP.length] }} />
            <span className="min-w-0 flex-1 truncate">{d.name}</span>
            <span className="font-display font-bold tabular-nums text-navy-900">{d.value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Horizontal bars as plain rows: a rounded track, the largest value in navy and the rest light. */
export function HBars({ data, label }: { data: { name: string; amount: number }[]; label: string }) {
  const max = Math.max(1, ...data.map((d) => d.amount));
  return (
    <ul className="space-y-2" role="img" aria-label={label}>
      {data.map((d) => (
        <li key={d.name} className="grid grid-cols-[minmax(0,7.5rem)_1fr_auto] items-center gap-3 text-caption sm:grid-cols-[minmax(0,10rem)_1fr_6.5rem]">
          <span className="truncate text-navy-900">{/^\d{4}-\d{2}$/.test(d.name) ? month(d.name).replace(/ (\d\d)$/, " 20$1") : d.name}</span>
          <span className="h-3 overflow-hidden rounded-full bg-navy-50">
            <span className={`block h-full rounded-full ${d.amount === max ? "bg-navy-700" : "bg-navy-200"}`} style={{ width: `${Math.max(2, (d.amount / max) * 100)}%` }} />
          </span>
          <span className="text-right font-display font-bold tabular-nums text-navy-900">{inrFull(d.amount)}</span>
        </li>
      ))}
    </ul>
  );
}

export function MonthBars({ data, dataKey, name, money = true }: { data: Record<string, string | number>[]; dataKey: string; name: string; money?: boolean }) {
  const max = Math.max(0, ...data.map((d) => Number(d[dataKey]) || 0));
  return (
    <div className="h-64" role="img" aria-label={`Bar chart: ${name} by month`}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 22, right: 4, bottom: 0, left: 4 }}>
          <XAxis dataKey="month" tickFormatter={(m: string) => month(m).split(" ")[0]} tick={axis} tickLine={false} axisLine={false} interval={0} />
          <YAxis hide domain={[0, "dataMax"]} />
          <Tooltip formatter={(v: number) => (money ? inrFull(v) : v)} labelFormatter={month} contentStyle={tooltipStyle} cursor={{ fill: "#F2F4FA" }} />
          {/* Light bars, the busiest month in navy; values printed above (in lakh for money). */}
          <Bar dataKey={dataKey} name={name} radius={[8, 8, 8, 8]} maxBarSize={30} minPointSize={3} isAnimationActive={false}
            label={{ position: "top", fontSize: 12, fontWeight: 600, fill: "#16213D", formatter: (v: number) => (v ? (money ? (v / 1e5).toFixed(1) : v) : "") }}>
            {data.map((d, i) => <Cell key={i} fill={max && Number(d[dataKey]) === max ? "#1B2A5B" : "#C3CCE6"} />)}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function MonthLine({ data, dataKey, name }: { data: Record<string, string | number>[]; dataKey: string; name: string }) {
  return (
    <div className="h-64" role="img" aria-label={`Line chart: ${name} by month`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#D7DCE7" vertical={false} />
          <XAxis dataKey="month" tickFormatter={month} tick={axis} tickLine={false} axisLine={{ stroke: "#D7DCE7" }} interval="preserveStartEnd" />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={32} />
          <Tooltip labelFormatter={month} contentStyle={tooltipStyle} />
          <Line type="monotone" dataKey={dataKey} name={name} stroke={RAMP[0]} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function GroupedBars({ data, keys, category, label }: { data: Record<string, string | number>[]; keys: string[]; category: string; label: string }) {
  return (
    <div className="h-64" role="img" aria-label={label}>
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="#D7DCE7" vertical={false} />
          <XAxis dataKey={category} tick={axis} tickLine={false} axisLine={{ stroke: "#D7DCE7" }} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={32} />
          <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#F2F4FA" }} />
          <Legend wrapperStyle={{ fontSize: 13 }} />
          {keys.map((k, i) => <Bar key={k} dataKey={k} fill={RAMP[i % RAMP.length]} radius={[4, 4, 0, 0]} isAnimationActive={false} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
