import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockDeals } from '@/data/mockData';
import { Deal, DealStage } from '@/types/crm';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';

const stages: DealStage[] = ['New', 'Contacted', 'Qualified', 'Meeting', 'Negotiation', 'Won', 'Lost'];

const stageColors: Record<DealStage, string> = {
  New: 'border-t-info',
  Contacted: 'border-t-accent',
  Qualified: 'border-t-success',
  Meeting: 'border-t-primary',
  Negotiation: 'border-t-warning',
  Won: 'border-t-success',
  Lost: 'border-t-destructive',
};

const formatCurrency = (value?: number) => {
  if (!value) return '-';
  return `AED ${(value / 1000000).toFixed(1)}M`;
};

const DealsPipeline = () => {
  const [deals] = useState<Deal[]>(mockDeals);

  const dealsByStage = stages.reduce((acc, stage) => {
    acc[stage] = deals.filter(d => d.stage === stage);
    return acc;
  }, {} as Record<DealStage, Deal[]>);

  const stageValue = (stage: DealStage) => 
    dealsByStage[stage].reduce((sum, d) => sum + (d.value || 0), 0);

  return (
    <AppLayout>
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Deals Pipeline</h1>
          <p className="text-muted-foreground">Drag and drop deals between stages</p>
        </div>

        <div className="flex gap-4 overflow-x-auto pb-4">
          {stages.map((stage) => (
            <div key={stage} className="flex-shrink-0 w-72">
              <div className="bg-muted/30 rounded-lg p-3">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-semibold text-sm">{stage}</h3>
                  <Badge variant="secondary" className="text-xs">
                    {dealsByStage[stage].length}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground mb-3">
                  {formatCurrency(stageValue(stage))}
                </p>
                <div className="space-y-2">
                  {dealsByStage[stage].map((deal) => (
                    <div
                      key={deal.id}
                      className={cn(
                        'bg-card rounded-lg border border-t-4 p-3 cursor-pointer hover:shadow-md transition-shadow',
                        stageColors[stage]
                      )}
                    >
                      <p className="font-medium text-sm mb-2">{deal.deal_name}</p>
                      <p className="text-lg font-bold text-accent">{formatCurrency(deal.value)}</p>
                      {deal.assigned_user && (
                        <div className="flex items-center gap-2 mt-3 pt-2 border-t">
                          <Avatar className="h-5 w-5">
                            <AvatarFallback className="text-[10px]">
                              {deal.assigned_user.full_name.split(' ').map(n => n[0]).join('')}
                            </AvatarFallback>
                          </Avatar>
                          <span className="text-xs text-muted-foreground">
                            {deal.assigned_user.full_name.split(' ')[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AppLayout>
  );
};

export default DealsPipeline;
