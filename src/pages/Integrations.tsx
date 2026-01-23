import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Switch } from '@/components/ui/switch';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Link as LinkIcon,
  MessageCircle,
  Facebook,
  Mail,
  Phone,
  Globe,
  Settings,
  CheckCircle,
  XCircle,
  AlertCircle,
  ExternalLink,
  Zap,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface Integration {
  id: string;
  name: string;
  description: string;
  icon: React.ElementType;
  iconColor: string;
  status: 'connected' | 'disconnected' | 'error';
  category: 'leads' | 'communication' | 'automation';
}

const integrations: Integration[] = [
  {
    id: 'meta',
    name: 'Meta (Facebook/Instagram)',
    description: 'Import leads from Facebook and Instagram ad campaigns',
    icon: Facebook,
    iconColor: 'text-blue-600',
    status: 'connected',
    category: 'leads',
  },
  {
    id: 'google',
    name: 'Google Ads',
    description: 'Import leads from Google Ads campaigns',
    icon: Globe,
    iconColor: 'text-red-500',
    status: 'connected',
    category: 'leads',
  },
  {
    id: 'whatsapp',
    name: 'WhatsApp Business',
    description: 'Send messages and receive leads via WhatsApp',
    icon: MessageCircle,
    iconColor: 'text-green-500',
    status: 'connected',
    category: 'communication',
  },
  {
    id: 'twilio',
    name: 'Twilio',
    description: 'Voice calls and SMS messaging',
    icon: Phone,
    iconColor: 'text-red-600',
    status: 'disconnected',
    category: 'communication',
  },
  {
    id: 'email',
    name: 'Email (SMTP)',
    description: 'Send emails from the CRM',
    icon: Mail,
    iconColor: 'text-info',
    status: 'connected',
    category: 'communication',
  },
  {
    id: 'webhook',
    name: 'Custom Webhook',
    description: 'Receive leads from any external source via webhook',
    icon: Zap,
    iconColor: 'text-warning',
    status: 'disconnected',
    category: 'automation',
  },
];

const Integrations = () => {
  const [integrationsState, setIntegrationsState] = useState(integrations);
  const [configDialogOpen, setConfigDialogOpen] = useState(false);
  const [selectedIntegration, setSelectedIntegration] = useState<Integration | null>(null);
  const [formData, setFormData] = useState({
    apiKey: '',
    secret: '',
    webhookUrl: '',
  });

  const getStatusBadge = (status: Integration['status']) => {
    switch (status) {
      case 'connected':
        return (
          <Badge className="bg-success/10 text-success border-success/30">
            <CheckCircle className="h-3 w-3 mr-1" />
            Connected
          </Badge>
        );
      case 'disconnected':
        return (
          <Badge variant="secondary">
            <XCircle className="h-3 w-3 mr-1" />
            Disconnected
          </Badge>
        );
      case 'error':
        return (
          <Badge className="bg-destructive/10 text-destructive border-destructive/30">
            <AlertCircle className="h-3 w-3 mr-1" />
            Error
          </Badge>
        );
    }
  };

  const handleConfigure = (integration: Integration) => {
    setSelectedIntegration(integration);
    setFormData({ apiKey: '', secret: '', webhookUrl: '' });
    setConfigDialogOpen(true);
  };

  const handleSaveConfig = () => {
    if (!selectedIntegration) return;

    setIntegrationsState(prev => prev.map(i => 
      i.id === selectedIntegration.id 
        ? { ...i, status: 'connected' as const }
        : i
    ));

    toast.success(`${selectedIntegration.name} connected successfully`);
    setConfigDialogOpen(false);
  };

  const handleDisconnect = (integrationId: string) => {
    setIntegrationsState(prev => prev.map(i => 
      i.id === integrationId 
        ? { ...i, status: 'disconnected' as const }
        : i
    ));
    toast.success('Integration disconnected');
  };

  const leadIntegrations = integrationsState.filter(i => i.category === 'leads');
  const commIntegrations = integrationsState.filter(i => i.category === 'communication');
  const autoIntegrations = integrationsState.filter(i => i.category === 'automation');

  const IntegrationCard = ({ integration }: { integration: Integration }) => {
    const Icon = integration.icon;
    return (
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-start justify-between">
            <div className="flex items-center gap-3">
              <div className={cn(
                'w-12 h-12 rounded-xl flex items-center justify-center bg-muted',
                integration.iconColor
              )}>
                <Icon className="h-6 w-6" />
              </div>
              <div>
                <CardTitle className="text-base">{integration.name}</CardTitle>
                <CardDescription className="mt-1">
                  {integration.description}
                </CardDescription>
              </div>
            </div>
            {getStatusBadge(integration.status)}
          </div>
        </CardHeader>
        <CardContent className="pt-0">
          <div className="flex items-center gap-2">
            {integration.status === 'connected' ? (
              <>
                <Button variant="outline" size="sm" onClick={() => handleConfigure(integration)}>
                  <Settings className="h-4 w-4 mr-1" />
                  Configure
                </Button>
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="text-destructive hover:text-destructive"
                  onClick={() => handleDisconnect(integration.id)}
                >
                  Disconnect
                </Button>
              </>
            ) : (
              <Button size="sm" onClick={() => handleConfigure(integration)}>
                <LinkIcon className="h-4 w-4 mr-1" />
                Connect
              </Button>
            )}
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <LinkIcon className="h-6 w-6" />
              Integrations
            </h1>
            <p className="text-muted-foreground mt-1">
              Connect external services to automate lead capture and communication
            </p>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Connected</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-success">
                {integrationsState.filter(i => i.status === 'connected').length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Available</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {integrationsState.filter(i => i.status === 'disconnected').length}
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Errors</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-destructive">
                {integrationsState.filter(i => i.status === 'error').length}
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Lead Sources */}
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Lead Sources</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {leadIntegrations.map(integration => (
              <IntegrationCard key={integration.id} integration={integration} />
            ))}
          </div>
        </div>

        {/* Communication */}
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Communication</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {commIntegrations.map(integration => (
              <IntegrationCard key={integration.id} integration={integration} />
            ))}
          </div>
        </div>

        {/* Automation */}
        <div className="space-y-4">
          <h2 className="text-lg font-semibold">Automation</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {autoIntegrations.map(integration => (
              <IntegrationCard key={integration.id} integration={integration} />
            ))}
          </div>
        </div>
      </div>

      {/* Configuration Dialog */}
      <Dialog open={configDialogOpen} onOpenChange={setConfigDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {selectedIntegration && (
                <selectedIntegration.icon className={cn('h-5 w-5', selectedIntegration.iconColor)} />
              )}
              Configure {selectedIntegration?.name}
            </DialogTitle>
            <DialogDescription>
              Enter your API credentials to connect this integration
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="apiKey">API Key</Label>
              <Input
                id="apiKey"
                type="password"
                value={formData.apiKey}
                onChange={(e) => setFormData(prev => ({ ...prev, apiKey: e.target.value }))}
                placeholder="Enter your API key"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="secret">API Secret</Label>
              <Input
                id="secret"
                type="password"
                value={formData.secret}
                onChange={(e) => setFormData(prev => ({ ...prev, secret: e.target.value }))}
                placeholder="Enter your API secret"
              />
            </div>
            {selectedIntegration?.id === 'webhook' && (
              <div className="space-y-2">
                <Label htmlFor="webhookUrl">Webhook URL</Label>
                <Input
                  id="webhookUrl"
                  value={formData.webhookUrl}
                  onChange={(e) => setFormData(prev => ({ ...prev, webhookUrl: e.target.value }))}
                  placeholder="https://your-webhook-url.com"
                />
              </div>
            )}
            
            <div className="p-3 rounded-lg bg-muted/50 border">
              <p className="text-sm text-muted-foreground flex items-center gap-2">
                <ExternalLink className="h-4 w-4" />
                <a href="#" className="text-primary hover:underline">
                  View documentation for {selectedIntegration?.name}
                </a>
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setConfigDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSaveConfig}>
              Save & Connect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default Integrations;
