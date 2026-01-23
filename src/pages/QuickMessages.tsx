import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockQuickMessages } from '@/data/mockData';
import { QuickMessage } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import {
  MessageSquare,
  Search,
  Plus,
  Star,
  Send,
  Edit,
  Trash2,
  Copy,
  Mail,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const QuickMessages = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [messages, setMessages] = useState<QuickMessage[]>(mockQuickMessages);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingMessage, setEditingMessage] = useState<QuickMessage | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    message: '',
    channel: 'whatsapp' as 'whatsapp' | 'email',
    is_often_used: false,
  });

  // Filter messages
  const whatsappMessages = messages.filter(m => m.channel === 'whatsapp' && m.is_active);
  const emailMessages = messages.filter(m => m.channel === 'email' && m.is_active);

  // Often used messages
  const oftenUsedMessages = messages.filter(m => m.is_often_used && m.is_active);

  const handleOpenDialog = (message?: QuickMessage) => {
    if (message) {
      setEditingMessage(message);
      setFormData({
        title: message.title,
        message: message.message,
        channel: message.channel,
        is_often_used: message.is_often_used,
      });
    } else {
      setEditingMessage(null);
      setFormData({
        title: '',
        message: '',
        channel: 'whatsapp',
        is_often_used: false,
      });
    }
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.title.trim() || !formData.message.trim()) {
      toast.error('Title and message are required');
      return;
    }

    const messageData: QuickMessage = {
      id: editingMessage?.id || `qm-${Date.now()}`,
      created_at: editingMessage?.created_at || new Date().toISOString(),
      title: formData.title,
      message: formData.message,
      channel: formData.channel,
      is_often_used: formData.is_often_used,
      is_active: true,
    };

    if (editingMessage) {
      setMessages(prev => prev.map(m => m.id === editingMessage.id ? messageData : m));
      toast.success('Message updated successfully');
    } else {
      setMessages(prev => [messageData, ...prev]);
      toast.success('Message added successfully');
    }

    setDialogOpen(false);
  };

  const handleDelete = (messageId: string) => {
    setMessages(prev => prev.map(m => m.id === messageId ? { ...m, is_active: false } : m));
    toast.success('Message deleted');
  };

  const handleCopy = (message: QuickMessage) => {
    navigator.clipboard.writeText(message.message);
    toast.success('Message copied to clipboard');
  };

  const handleSend = (message: QuickMessage) => {
    toast.success(`Ready to send: ${message.title}`, {
      description: 'Select a lead to send this message',
    });
  };

  const toggleOftenUsed = (messageId: string) => {
    setMessages(prev => prev.map(m => 
      m.id === messageId ? { ...m, is_often_used: !m.is_often_used } : m
    ));
  };

  const MessageCard = ({ message }: { message: QuickMessage }) => (
    <Card className="group">
      <CardHeader className="pb-2">
        <div className="flex items-start justify-between">
          <div className="flex items-center gap-2">
            {message.channel === 'whatsapp' ? (
              <div className="w-8 h-8 rounded-full bg-accent/10 text-accent flex items-center justify-center">
                <MessageSquare className="h-4 w-4" />
              </div>
            ) : (
              <div className="w-8 h-8 rounded-full bg-info/10 text-info flex items-center justify-center">
                <Mail className="h-4 w-4" />
              </div>
            )}
            <CardTitle className="text-sm">{message.title}</CardTitle>
          </div>
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => toggleOftenUsed(message.id)}
          >
            <Star className={cn(
              'h-4 w-4',
              message.is_often_used && 'fill-warning text-warning'
            )} />
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-muted-foreground line-clamp-3 mb-3 whitespace-pre-wrap">
          {message.message}
        </p>
        
        <div className="flex items-center gap-2 pt-3 border-t">
          <Button 
            variant="default" 
            size="sm" 
            className="flex-1"
            onClick={() => handleSend(message)}
          >
            <Send className="h-4 w-4 mr-1" />
            Use
          </Button>
          <Button 
            variant="outline" 
            size="icon"
            className="h-8 w-8"
            onClick={() => handleCopy(message)}
          >
            <Copy className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="icon"
            className="h-8 w-8"
            onClick={() => handleOpenDialog(message)}
          >
            <Edit className="h-4 w-4" />
          </Button>
          <Button 
            variant="outline" 
            size="icon"
            className="h-8 w-8 text-destructive hover:text-destructive"
            onClick={() => handleDelete(message.id)}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      </CardContent>
    </Card>
  );

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <MessageSquare className="h-6 w-6" />
              Quick Messages
            </h1>
            <p className="text-muted-foreground mt-1">
              Saved message templates for fast communication
            </p>
          </div>
          <Button onClick={() => handleOpenDialog()}>
            <Plus className="h-4 w-4 mr-2" />
            Add Message
          </Button>
        </div>

        {/* Often Used Section */}
        {oftenUsedMessages.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Star className="h-4 w-4 text-warning fill-warning" />
                Quick Access
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {oftenUsedMessages.map(msg => (
                  <Button
                    key={msg.id}
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => handleSend(msg)}
                  >
                    {msg.channel === 'whatsapp' ? (
                      <MessageSquare className="h-4 w-4 text-accent" />
                    ) : (
                      <Mail className="h-4 w-4 text-info" />
                    )}
                    {msg.title}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Search */}
        <div className="relative max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search messages..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Messages by Channel */}
        <Tabs defaultValue="whatsapp" className="w-full">
          <TabsList>
            <TabsTrigger value="whatsapp" className="gap-2">
              <MessageSquare className="h-4 w-4" />
              WhatsApp ({whatsappMessages.length})
            </TabsTrigger>
            <TabsTrigger value="email" className="gap-2">
              <Mail className="h-4 w-4" />
              Email ({emailMessages.length})
            </TabsTrigger>
          </TabsList>
          
          <TabsContent value="whatsapp" className="mt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {whatsappMessages
                .filter(m => m.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                  m.message.toLowerCase().includes(searchQuery.toLowerCase()))
                .map(msg => <MessageCard key={msg.id} message={msg} />)
              }
            </div>
            {whatsappMessages.length === 0 && (
              <div className="text-center py-12">
                <MessageSquare className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground">No WhatsApp messages</p>
              </div>
            )}
          </TabsContent>
          
          <TabsContent value="email" className="mt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {emailMessages
                .filter(m => m.title.toLowerCase().includes(searchQuery.toLowerCase()) || 
                  m.message.toLowerCase().includes(searchQuery.toLowerCase()))
                .map(msg => <MessageCard key={msg.id} message={msg} />)
              }
            </div>
            {emailMessages.length === 0 && (
              <div className="text-center py-12">
                <Mail className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
                <p className="text-muted-foreground">No email templates</p>
              </div>
            )}
          </TabsContent>
        </Tabs>
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingMessage ? 'Edit Message' : 'Add Message'}
            </DialogTitle>
            <DialogDescription>
              {editingMessage ? 'Update message template' : 'Create a new quick message template'}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="title">Title *</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., Initial Greeting"
              />
            </div>
            <div className="space-y-2">
              <Label>Channel</Label>
              <Tabs 
                value={formData.channel} 
                onValueChange={(value: 'whatsapp' | 'email') => setFormData(prev => ({ ...prev, channel: value }))}
              >
                <TabsList className="w-full">
                  <TabsTrigger value="whatsapp" className="flex-1 gap-2">
                    <MessageSquare className="h-4 w-4" />
                    WhatsApp
                  </TabsTrigger>
                  <TabsTrigger value="email" className="flex-1 gap-2">
                    <Mail className="h-4 w-4" />
                    Email
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
            <div className="space-y-2">
              <Label htmlFor="message">Message *</Label>
              <Textarea
                id="message"
                value={formData.message}
                onChange={(e) => setFormData(prev => ({ ...prev, message: e.target.value }))}
                placeholder="Type your message template..."
                rows={6}
              />
              <p className="text-xs text-muted-foreground">
                Use [Client Name], [Agent Name], [Property Name] as placeholders
              </p>
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="is_often_used">Add to quick access</Label>
              <Switch
                id="is_often_used"
                checked={formData.is_often_used}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, is_often_used: checked }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>
              {editingMessage ? 'Update' : 'Add'} Message
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default QuickMessages;
