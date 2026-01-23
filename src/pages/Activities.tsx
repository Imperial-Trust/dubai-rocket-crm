import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockActivities, mockLeads, mockUsers } from '@/data/mockData';
import { Activity } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Calendar } from '@/components/ui/calendar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  CalendarCheck,
  Search,
  Phone,
  MessageCircle,
  Mail,
  Calendar as CalendarIcon,
  StickyNote,
  CheckSquare,
  Zap,
  FileText,
  ArrowRightLeft,
  Bot,
  User,
  Clock,
  Filter,
  Plus,
} from 'lucide-react';
import { formatDistanceToNow, format, isToday, isTomorrow, isPast } from 'date-fns';
import { cn } from '@/lib/utils';
import { useNavigate } from 'react-router-dom';

const activityIcons: Record<string, React.ElementType> = {
  call: Phone,
  whatsapp: MessageCircle,
  email: Mail,
  meeting: CalendarIcon,
  note: StickyNote,
  task: CheckSquare,
  system: Zap,
  file_sent: FileText,
  status_change: ArrowRightLeft,
};

const Activities = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<Date | undefined>();
  const [activities] = useState<Activity[]>(mockActivities);

  // Filter activities
  const filteredActivities = activities.filter(activity => {
    const matchesSearch = activity.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      activity.body?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesType = typeFilter === 'all' || activity.type === typeFilter;
    return matchesSearch && matchesType;
  }).sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

  // Get upcoming tasks
  const upcomingTasks = activities.filter(a => 
    a.type === 'task' && 
    !a.completed && 
    a.due_date
  ).sort((a, b) => new Date(a.due_date!).getTime() - new Date(b.due_date!).getTime());

  // Get overdue tasks
  const overdueTasks = upcomingTasks.filter(a => isPast(new Date(a.due_date!)));

  // Get today's activities
  const todayActivities = filteredActivities.filter(a => isToday(new Date(a.created_at)));

  const getLeadName = (leadId?: string) => {
    if (!leadId) return null;
    const lead = mockLeads.find(l => l.id === leadId);
    return lead?.full_name;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <CalendarCheck className="h-6 w-6" />
              Activities
            </h1>
            <p className="text-muted-foreground mt-1">
              Track all interactions and scheduled tasks
            </p>
          </div>
          <Button>
            <Plus className="h-4 w-4 mr-2" />
            Add Activity
          </Button>
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Today's Activities</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{todayActivities.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Pending Tasks</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{upcomingTasks.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Overdue</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-destructive">{overdueTasks.length}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Total This Week</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{activities.length}</div>
            </CardContent>
          </Card>
        </div>

        {/* Main Content */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Activity List */}
          <div className="lg:col-span-2 space-y-4">
            {/* Filters */}
            <div className="flex flex-col sm:flex-row gap-3">
              <div className="relative flex-1">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search activities..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-9"
                />
              </div>
              <Select value={typeFilter} onValueChange={setTypeFilter}>
                <SelectTrigger className="w-[180px]">
                  <Filter className="h-4 w-4 mr-2" />
                  <SelectValue placeholder="All Types" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types</SelectItem>
                  <SelectItem value="call">Calls</SelectItem>
                  <SelectItem value="whatsapp">WhatsApp</SelectItem>
                  <SelectItem value="email">Email</SelectItem>
                  <SelectItem value="meeting">Meetings</SelectItem>
                  <SelectItem value="note">Notes</SelectItem>
                  <SelectItem value="task">Tasks</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Activity List */}
            <Card>
              <CardContent className="p-0">
                <div className="divide-y">
                  {filteredActivities.map((activity) => {
                    const Icon = activityIcons[activity.type] || Zap;
                    const leadName = getLeadName(activity.lead_id);
                    
                    return (
                      <div 
                        key={activity.id}
                        className="flex items-start gap-4 p-4 hover:bg-muted/50 transition-colors cursor-pointer"
                        onClick={() => activity.lead_id && navigate(`/leads/${activity.lead_id}`)}
                      >
                        <div className={cn(
                          'flex-shrink-0 w-10 h-10 rounded-full flex items-center justify-center border',
                          activity.type === 'call' && 'bg-success/10 text-success border-success/30',
                          activity.type === 'whatsapp' && 'bg-accent/10 text-accent border-accent/30',
                          activity.type === 'email' && 'bg-info/10 text-info border-info/30',
                          activity.type === 'meeting' && 'bg-primary/10 text-primary border-primary/30',
                          activity.type === 'note' && 'bg-warning/10 text-warning border-warning/30',
                          activity.type === 'task' && 'bg-muted text-muted-foreground border-border',
                          activity.type === 'system' && 'bg-muted text-muted-foreground border-border',
                        )}>
                          {activity.created_by_type === 'AI' ? (
                            <Bot className="h-5 w-5" />
                          ) : (
                            <Icon className="h-5 w-5" />
                          )}
                        </div>
                        
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-medium text-sm">{activity.title}</h4>
                            <Badge variant="outline" className="text-xs capitalize">
                              {activity.type.replace('_', ' ')}
                            </Badge>
                            {activity.completed && (
                              <Badge className="text-xs bg-success/10 text-success border-success/30">
                                Completed
                              </Badge>
                            )}
                          </div>
                          
                          {activity.body && (
                            <p className="text-sm text-muted-foreground mt-1 line-clamp-2">
                              {activity.body}
                            </p>
                          )}
                          
                          <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Clock className="h-3 w-3" />
                              {formatDistanceToNow(new Date(activity.created_at), { addSuffix: true })}
                            </span>
                            {leadName && (
                              <span className="flex items-center gap-1">
                                <User className="h-3 w-3" />
                                {leadName}
                              </span>
                            )}
                            {activity.creator && (
                              <span className="flex items-center gap-1">
                                <Avatar className="h-4 w-4">
                                  <AvatarFallback className="text-[8px]">
                                    {activity.creator.full_name.split(' ').map(n => n[0]).join('')}
                                  </AvatarFallback>
                                </Avatar>
                                {activity.creator.full_name}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  
                  {filteredActivities.length === 0 && (
                    <div className="text-center py-12">
                      <CalendarCheck className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
                      <p className="text-muted-foreground">No activities found</p>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Sidebar - Calendar & Upcoming */}
          <div className="space-y-6">
            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium">Calendar</CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                <Calendar
                  mode="single"
                  selected={dateFilter}
                  onSelect={setDateFilter}
                  className="rounded-md border"
                />
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-sm font-medium flex items-center justify-between">
                  Upcoming Tasks
                  <Badge variant="secondary">{upcomingTasks.length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-0">
                {upcomingTasks.length > 0 ? (
                  <div className="space-y-3">
                    {upcomingTasks.slice(0, 5).map((task) => (
                      <div 
                        key={task.id} 
                        className="p-3 rounded-lg bg-muted/50 border cursor-pointer hover:bg-muted transition-colors"
                        onClick={() => task.lead_id && navigate(`/leads/${task.lead_id}`)}
                      >
                        <p className="text-sm font-medium">{task.title}</p>
                        {task.due_date && (
                          <p className={cn(
                            'text-xs mt-1',
                            isPast(new Date(task.due_date)) && 'text-destructive',
                            isToday(new Date(task.due_date)) && 'text-warning',
                            isTomorrow(new Date(task.due_date)) && 'text-info',
                          )}>
                            {isPast(new Date(task.due_date)) && 'Overdue: '}
                            {format(new Date(task.due_date), 'MMM d, h:mm a')}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="text-center py-6">
                    <CheckSquare className="h-8 w-8 text-muted-foreground/30 mx-auto mb-2" />
                    <p className="text-sm text-muted-foreground">No upcoming tasks</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AppLayout>
  );
};

export default Activities;
