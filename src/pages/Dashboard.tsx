import { AppLayout } from '@/components/layout/AppLayout';
import { KPICard } from '@/components/dashboard/KPICard';
import { AlertsPanel } from '@/components/dashboard/AlertsPanel';
import { LeadsBySourceChart, ConversionByStageChart } from '@/components/dashboard/Charts';
import { LeadsTable } from '@/components/leads/LeadsTable';
import { mockLeads, mockDeals, mockDashboardKPIs } from '@/data/mockData';
import {
  Users,
  Clock,
  AlertTriangle,
  TrendingUp,
  Trophy,
  UserCheck,
} from 'lucide-react';

const Dashboard = () => {
  // Calculate chart data
  const leadsBySource = mockLeads.reduce((acc, lead) => {
    const existing = acc.find(item => item.name === lead.source);
    if (existing) {
      existing.value += 1;
    } else {
      acc.push({ name: lead.source, value: 1 });
    }
    return acc;
  }, [] as { name: string; value: number }[]);

  const dealsByStage = mockDeals.reduce((acc, deal) => {
    const existing = acc.find(item => item.name === deal.stage);
    if (existing) {
      existing.value += 1;
    } else {
      acc.push({ name: deal.stage, value: 1 });
    }
    return acc;
  }, [] as { name: string; value: number }[]);

  const recentLeads = mockLeads
    .filter(l => l.status === 'New')
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  const alerts = [
    {
      id: '1',
      type: 'sla' as const,
      title: 'SLA Breach',
      description: 'Lead "James Richardson" not answered within 3 minutes',
      timestamp: '2 min ago',
      actionLabel: 'View Lead',
    },
    {
      id: '2',
      type: 'ai' as const,
      title: 'AI Engaged',
      description: 'AI is qualifying lead "Olga Petrova"',
      timestamp: '5 min ago',
      actionLabel: 'Take Over',
    },
    {
      id: '3',
      type: 'overdue' as const,
      title: 'Overdue Task',
      description: 'Follow-up call with Michael Thompson',
      timestamp: '1 hour ago',
      actionLabel: 'Complete',
    },
  ];

  const formatCurrency = (value: number) => {
    if (value >= 1000000) return `AED ${(value / 1000000).toFixed(1)}M`;
    if (value >= 1000) return `AED ${(value / 1000).toFixed(0)}K`;
    return `AED ${value}`;
  };

  return (
    <AppLayout pageTitle="Dashboard">
      <div className="space-y-4 md:space-y-6">
        {/* Page Header */}
        <div>
          <h1 className="text-xl md:text-2xl font-bold tracking-tight">Dashboard</h1>
          <p className="text-sm md:text-base text-muted-foreground">
            Your sales performance overview
          </p>
        </div>

        {/* KPI Cards - Mobile: 2 cols, Tablet: 3 cols, Desktop: 6 cols */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3 md:gap-4">
          <KPICard
            title="New Leads Today"
            value={mockDashboardKPIs.newLeadsToday}
            icon={Users}
            trend={{ value: 12, isPositive: true }}
            variant="accent"
          />
          <KPICard
            title="Avg Response Time"
            value={`${mockDashboardKPIs.avgResponseTime} min`}
            icon={Clock}
            subtitle="Target: < 3 min"
            variant="default"
          />
          <KPICard
            title="SLA Breaches"
            value={mockDashboardKPIs.leadsNotAnsweredIn3Min}
            icon={AlertTriangle}
            subtitle="Leads waiting > 3 min"
            variant={mockDashboardKPIs.leadsNotAnsweredIn3Min > 0 ? 'destructive' : 'success'}
          />
          <KPICard
            title="Pipeline Value"
            value={formatCurrency(mockDashboardKPIs.pipelineTotalValue)}
            icon={TrendingUp}
            trend={{ value: 8, isPositive: true }}
            variant="default"
          />
          <KPICard
            title="Won This Month"
            value={mockDashboardKPIs.wonDealsThisMonth}
            icon={Trophy}
            trend={{ value: 25, isPositive: true }}
            variant="success"
          />
          <KPICard
            title="Top Agent"
            value={mockDashboardKPIs.agentPerformance[0]?.userName.split(' ')[0] || '-'}
            icon={UserCheck}
            subtitle={`${mockDashboardKPIs.agentPerformance[0]?.dealsWon || 0} deals won`}
            variant="default"
          />
        </div>

        {/* Charts and Alerts Row - Stack on mobile */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 md:gap-6">
          <AlertsPanel alerts={alerts} className="lg:col-span-1 order-first lg:order-last" />
          <LeadsBySourceChart data={leadsBySource} className="lg:col-span-1" />
          <ConversionByStageChart data={dealsByStage} className="lg:col-span-1" />
        </div>

        {/* Fresh Leads Table - Hidden on mobile, shown on tablet+ */}
        <div className="hidden md:block space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold">Fresh Leads</h2>
              <p className="text-sm text-muted-foreground">Leads requiring immediate attention</p>
            </div>
          </div>
          <LeadsTable leads={recentLeads} />
        </div>
      </div>
    </AppLayout>
  );
};

export default Dashboard;
