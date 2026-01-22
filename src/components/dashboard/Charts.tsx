import { cn } from '@/lib/utils';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

interface LeadsBySourceChartProps {
  data: { name: string; value: number }[];
  className?: string;
}

const COLORS = [
  'hsl(43 74% 49%)',   // Gold (accent)
  'hsl(220 40% 13%)',  // Navy (primary)
  'hsl(201 96% 32%)',  // Info blue
  'hsl(152 69% 31%)',  // Success green
  'hsl(38 92% 50%)',   // Warning amber
  'hsl(0 72% 51%)',    // Destructive red
  'hsl(215 15% 45%)',  // Muted gray
];

export function LeadsBySourceChart({ data, className }: LeadsBySourceChartProps) {
  return (
    <div className={cn('rounded-xl border bg-card p-6', className)}>
      <h3 className="text-lg font-semibold mb-4">Leads by Source</h3>
      <div className="h-[300px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 10, right: 10, left: -10, bottom: 0 }}>
            <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
            <XAxis 
              dataKey="name" 
              tick={{ fontSize: 12 }}
              className="text-muted-foreground"
            />
            <YAxis 
              tick={{ fontSize: 12 }}
              className="text-muted-foreground"
            />
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '8px',
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
              }}
              labelStyle={{ color: 'hsl(var(--foreground))' }}
            />
            <Bar 
              dataKey="value" 
              fill="hsl(43 74% 49%)" 
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

interface ConversionByStageChartProps {
  data: { name: string; value: number }[];
  className?: string;
}

export function ConversionByStageChart({ data, className }: ConversionByStageChartProps) {
  return (
    <div className={cn('rounded-xl border bg-card p-6', className)}>
      <h3 className="text-lg font-semibold mb-4">Deals by Stage</h3>
      <div className="h-[300px] flex items-center">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={100}
              paddingAngle={2}
              dataKey="value"
            >
              {data.map((_, index) => (
                <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
              ))}
            </Pie>
            <Tooltip
              contentStyle={{
                backgroundColor: 'hsl(var(--card))',
                border: '1px solid hsl(var(--border))',
                borderRadius: '8px',
                boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)',
              }}
            />
          </PieChart>
        </ResponsiveContainer>
        <div className="space-y-2 ml-4 min-w-[140px]">
          {data.map((entry, index) => (
            <div key={entry.name} className="flex items-center gap-2 text-sm">
              <div
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: COLORS[index % COLORS.length] }}
              />
              <span className="text-muted-foreground">{entry.name}</span>
              <span className="font-medium ml-auto">{entry.value}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
