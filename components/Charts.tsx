import React, { useMemo } from 'react';
import {
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  Cell,
  TooltipProps,
} from 'recharts';
import { useLanguage } from '../context/LanguageContext';
import { formatCurrency } from '../utils/formatters';

// Color palette for charts
const COLORS = {
  primary: '#3b82f6',
  success: '#10b981',
  warning: '#f59e0b',
  danger: '#ef4444',
  info: '#06b6d4',
  purple: '#8b5cf6',
  pink: '#ec4899',
  indigo: '#6366f1',
};

const CHART_COLORS = [
  COLORS.primary,
  COLORS.success,
  COLORS.warning,
  COLORS.danger,
  COLORS.info,
  COLORS.purple,
  COLORS.pink,
  COLORS.indigo,
];

// Custom tooltip component
interface CustomTooltipProps extends TooltipProps<number, string> {
  payload?: any[];
  label?: string;
  currency?: boolean;
  formatter?: (value: number) => string;
}

const CustomTooltip: React.FC<CustomTooltipProps> = ({
  active,
  payload,
  label,
  currency = false,
  formatter,
}) => {
  if (!active || !payload || !payload.length) return null;

  return (
    <div className="bg-white dark:bg-dark-card p-3 rounded-lg shadow-lg border border-light-border dark:border-dark-border">
      <p className="text-sm font-semibold mb-2 text-light-text dark:text-dark-text">
        {label}
      </p>
      {payload.map((entry, index) => (
        <div key={index} className="flex items-center gap-2 text-sm">
          <div
            className="w-3 h-3 rounded-full"
            style={{ backgroundColor: entry.color }}
          />
          <span className="text-light-textSec dark:text-dark-textSec">
            {entry.name}:
          </span>
          <span className="font-semibold text-light-text dark:text-dark-text">
            {formatter
              ? formatter(entry.value as number)
              : currency
              ? formatCurrency(entry.value as number)
              : entry.value}
          </span>
        </div>
      ))}
    </div>
  );
};

// Chart container with title and export
interface ChartContainerProps {
  title: string;
  children: React.ReactNode;
  height?: number;
  onExport?: () => void;
  className?: string;
}

export const ChartContainer: React.FC<ChartContainerProps> = ({
  title,
  children,
  height = 340,
  onExport,
  className = '',
}) => {
  const chartAreaHeight = Math.max(220, height - 72);

  const chartContent = useMemo(() => {
    if (!React.isValidElement(children)) {
      return children;
    }

    const childProps = children.props as { height?: number };
    if (childProps.height !== undefined) {
      return children;
    }

    return React.cloneElement(children, { height: chartAreaHeight });
  }, [children, chartAreaHeight]);

  return (
    <div className={`bg-white dark:bg-dark-card rounded-lg p-4 shadow-sm ${className}`} style={{ height: `${height}px` }}>
      <div className="flex items-center justify-between mb-4 min-h-8">
        <h3 className="text-lg font-semibold text-light-text dark:text-dark-text">
          {title}
        </h3>
        {onExport && (
          <button
            onClick={onExport}
            className="text-sm text-[var(--iris)] hover:text-[color:var(--iris)]/80 dark:text-[var(--iris)]"
          >
            Export
          </button>
        )}
      </div>
      <div className="h-full" style={{ height: `${chartAreaHeight}px` }}>
        {chartContent}
      </div>
    </div>
  );
};

// Line Chart Component
interface LineChartData {
  name: string;
  [key: string]: string | number;
}

interface LineChartComponentProps {
  data: LineChartData[];
  lines: { dataKey: string; name: string; color?: string }[];
  height?: number;
  currency?: boolean;
  xAxisKey?: string;
}

export const LineChartComponent: React.FC<LineChartComponentProps> = ({
  data,
  lines,
  height = 300,
  currency = false,
  xAxisKey = 'name',
}) => {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={data} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis
          dataKey={xAxisKey}
          stroke="var(--text-secondary)"
          style={{ fontSize: '12px' }}
        />
        <YAxis stroke="var(--text-secondary)" style={{ fontSize: '12px' }} />
        <Tooltip content={<CustomTooltip currency={currency} />} />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        {lines.map((line, index) => (
          <Line
            key={line.dataKey}
            type="monotone"
            dataKey={line.dataKey}
            name={line.name}
            stroke={line.color || CHART_COLORS[index % CHART_COLORS.length]}
            strokeWidth={2}
            dot={{ r: 4 }}
            activeDot={{ r: 6 }}
          />
        ))}
      </LineChart>
    </ResponsiveContainer>
  );
};

// Bar Chart Component
interface BarChartComponentProps {
  data: LineChartData[];
  bars: { dataKey: string; name: string; color?: string }[];
  height?: number;
  currency?: boolean;
  xAxisKey?: string;
  stacked?: boolean;
}

export const BarChartComponent: React.FC<BarChartComponentProps> = ({
  data,
  bars,
  height = 300,
  currency = false,
  xAxisKey = 'name',
  stacked = false,
}) => {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis
          dataKey={xAxisKey}
          stroke="var(--text-secondary)"
          style={{ fontSize: '12px' }}
        />
        <YAxis stroke="var(--text-secondary)" style={{ fontSize: '12px' }} />
        <Tooltip content={<CustomTooltip currency={currency} />} />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        {bars.map((bar, index) => (
          <Bar
            key={bar.dataKey}
            dataKey={bar.dataKey}
            name={bar.name}
            fill={bar.color || CHART_COLORS[index % CHART_COLORS.length]}
            stackId={stacked ? 'stack' : undefined}
          />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
};

// Area Chart Component
interface AreaChartComponentProps {
  data: LineChartData[];
  areas: { dataKey: string; name: string; color?: string }[];
  height?: number;
  currency?: boolean;
  xAxisKey?: string;
  stacked?: boolean;
}

export const AreaChartComponent: React.FC<AreaChartComponentProps> = ({
  data,
  areas,
  height = 300,
  currency = false,
  xAxisKey = 'name',
  stacked = false,
}) => {
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 5, right: 30, left: 20, bottom: 5 }}>
        <defs>
          {areas.map((area, index) => (
            <linearGradient
              key={area.dataKey}
              id={`color${area.dataKey}`}
              x1="0"
              y1="0"
              x2="0"
              y2="1"
            >
              <stop
                offset="5%"
                stopColor={area.color || CHART_COLORS[index % CHART_COLORS.length]}
                stopOpacity={0.8}
              />
              <stop
                offset="95%"
                stopColor={area.color || CHART_COLORS[index % CHART_COLORS.length]}
                stopOpacity={0.1}
              />
            </linearGradient>
          ))}
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
        <XAxis
          dataKey={xAxisKey}
          stroke="var(--text-secondary)"
          style={{ fontSize: '12px' }}
        />
        <YAxis stroke="var(--text-secondary)" style={{ fontSize: '12px' }} />
        <Tooltip content={<CustomTooltip currency={currency} />} />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
        {areas.map((area, index) => (
          <Area
            key={area.dataKey}
            type="monotone"
            dataKey={area.dataKey}
            name={area.name}
            stroke={area.color || CHART_COLORS[index % CHART_COLORS.length]}
            fill={`url(#color${area.dataKey})`}
            stackId={stacked ? 'stack' : undefined}
          />
        ))}
      </AreaChart>
    </ResponsiveContainer>
  );
};

// Pie Chart Component
interface PieChartData {
  name: string;
  value: number;
  color?: string;
}

interface PieChartComponentProps {
  data: PieChartData[];
  height?: number;
  currency?: boolean;
  innerRadius?: number;
  showLabels?: boolean;
}

export const PieChartComponent: React.FC<PieChartComponentProps> = ({
  data,
  height = 300,
  currency = false,
  innerRadius = 0,
  showLabels = true,
}) => {
  const RADIAN = Math.PI / 180;

  const renderCustomizedLabel = ({
    cx,
    cy,
    midAngle,
    innerRadius,
    outerRadius,
    percent,
  }: any) => {
    const radius = innerRadius + (outerRadius - innerRadius) * 0.5;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);

    return (
      <text
        x={x}
        y={y}
        fill="white"
        textAnchor={x > cx ? 'start' : 'end'}
        dominantBaseline="central"
        style={{ fontSize: '12px', fontWeight: 'bold' }}
      >
        {`${(percent * 100).toFixed(0)}%`}
      </text>
    );
  };

  return (
    <ResponsiveContainer width="100%" height={height}>
      <PieChart>
        <Pie
          data={data}
          cx="50%"
          cy="50%"
          labelLine={false}
          label={showLabels ? renderCustomizedLabel : undefined}
          outerRadius={80}
          innerRadius={innerRadius}
          fill="#8884d8"
          dataKey="value"
        >
          {data.map((entry, index) => (
            <Cell
              key={`cell-${index}`}
              fill={entry.color || CHART_COLORS[index % CHART_COLORS.length]}
            />
          ))}
        </Pie>
        <Tooltip content={<CustomTooltip currency={currency} />} />
        <Legend wrapperStyle={{ fontSize: '12px' }} />
      </PieChart>
    </ResponsiveContainer>
  );
};

// KPI Card Component
interface KPICardProps {
  title: string;
  value: string | number;
  change?: number;
  trend?: 'up' | 'down' | 'neutral';
  icon?: React.ReactNode;
  color?: 'primary' | 'success' | 'warning' | 'danger';
  currency?: boolean;
}

export const KPICard: React.FC<KPICardProps> = ({
  title,
  value,
  change,
  trend,
  icon,
  color = 'primary',
  currency = false,
}) => {
  const colorClasses = {
    primary: 'bg-[color:var(--iris)]/12 dark:bg-[color:var(--iris)]/20 text-[var(--iris)] dark:text-[var(--iris)]',
    success: 'bg-[color:var(--mint)]/12 dark:bg-[color:var(--mint)]/20 text-[var(--mint)] dark:text-[var(--mint)]',
    warning: 'bg-[color:var(--amber)]/12 dark:bg-[color:var(--amber)]/20 text-[var(--amber)] dark:text-[var(--amber)]',
    danger: 'bg-[color:var(--coral)]/12 dark:bg-[color:var(--coral)]/20 text-[var(--coral)] dark:text-[var(--coral)]',
  };

  const trendColor = trend === 'up' ? 'text-[var(--mint)]' : trend === 'down' ? 'text-[var(--coral)]' : 'text-light-textSec dark:text-dark-textSec';

  return (
    <div className="bg-white dark:bg-dark-card rounded-lg p-6 shadow-sm">
      <div className="flex items-center justify-between mb-4">
        <span className="text-sm font-medium text-light-textSec dark:text-dark-textSec">
          {title}
        </span>
        {icon && (
          <div className={`p-2 rounded-lg ${colorClasses[color]}`}>
            {icon}
          </div>
        )}
      </div>
      <div className="flex items-end justify-between">
        <div>
          <div className="text-2xl font-bold text-light-text dark:text-dark-text">
            {currency && typeof value === 'number' ? formatCurrency(value) : value}
          </div>
          {change !== undefined && (
            <div className={`text-sm mt-1 ${trendColor}`}>
              {change > 0 ? '+' : ''}{change.toFixed(1)}%
              <span className="text-light-textSec dark:text-dark-textSec ml-1">vs last period</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export { COLORS, CHART_COLORS };
