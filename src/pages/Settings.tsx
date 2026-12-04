import { useState, useEffect } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Settings as SettingsIcon,
  User,
  Bell,
  Shield,
  Building2,
  Bot,
  Save,
  Loader2,
  Mic,
  Mail,
} from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/useAuth';
import { ChangePasswordDialog } from '@/components/auth/ChangePasswordDialog';
import { VoiceSettings } from '@/components/settings/VoiceSettings';
import { supabase } from '@/integrations/supabase/client';
import { sanitizeHtml } from '@/lib/sanitizeHtml';

interface ProfileData {
  full_name: string;
  email: string;
  phone: string;
  preferred_language: string;
  department_id: string | null;
  elevenlabs_voice_id: string | null;
  elevenlabs_voice_name: string | null;
  email_signature: string;
  telegram_chat_id: string;
}

interface Department {
  id: string;
  name: string;
}

const Settings = () => {
  const { user, roles, loading: authLoading } = useAuth();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [showPasswordDialog, setShowPasswordDialog] = useState(false);
  
  const [profile, setProfile] = useState<ProfileData>({
    full_name: '',
    email: '',
    phone: '',
    preferred_language: 'English',
    department_id: null,
    elevenlabs_voice_id: null,
    elevenlabs_voice_name: null,
    email_signature: '',
    telegram_chat_id: '',
  });

  const [company, setCompany] = useState({
    name: 'Imperial Trust Real Estate',
    website: 'https://imperialtrust.ae',
    address: 'Dubai Marina, Dubai, UAE',
    phone: '+971 4 123 4567',
  });

  const [notifications, setNotifications] = useState({
    newLeads: true,
    dealUpdates: true,
    taskReminders: true,
    aiActivity: true,
    emailDigest: false,
  });

  const [ai, setAi] = useState({
    enabled: true,
    responseDelay: '180',
    language: 'auto',
    tone: 'professional',
  });

  // Fetch user profile and departments
  useEffect(() => {
    let isMounted = true;

    const fetchData = async () => {
      // Wait for auth to complete loading before checking user
      if (authLoading) {
        return;
      }
      
      if (!user) {
        if (isMounted) {
          setLoading(false);
        }
        return;
      }
      
      try {
        // Fetch profile and departments in parallel
        const [profileResult, departmentsResult] = await Promise.all([
          supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .maybeSingle(),
          supabase
            .from('departments')
            .select('id, name')
            .order('name')
        ]);

        if (!isMounted) return;

        if (profileResult.error) {
          console.error('Error fetching profile:', profileResult.error);
        }

        if (profileResult.data) {
          setProfile({
            full_name: profileResult.data.full_name || '',
            email: profileResult.data.email || '',
            phone: profileResult.data.phone || '',
            preferred_language: profileResult.data.preferred_language || 'English',
            department_id: profileResult.data.department_id,
            elevenlabs_voice_id: profileResult.data.elevenlabs_voice_id || null,
            elevenlabs_voice_name: profileResult.data.elevenlabs_voice_name || null,
            email_signature: (profileResult.data as any).email_signature || '',
            telegram_chat_id: profileResult.data.telegram_chat_id || '',
          });
        } else {
          // If no profile exists, use auth user data as fallback
          setProfile(prev => ({
            ...prev,
            email: user.email || '',
            full_name: user.user_metadata?.full_name || user.email || '',
          }));
        }

        if (departmentsResult.data) {
          setDepartments(departmentsResult.data);
        }
      } catch (error) {
        console.error('Error fetching profile:', error);
        if (isMounted) {
          toast.error('Failed to load profile data');
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    };

    fetchData();

    return () => {
      isMounted = false;
    };
  }, [user, authLoading]);

  const handleSaveProfile = async () => {
    if (!user) return;
    
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          full_name: profile.full_name,
          phone: profile.phone,
          preferred_language: profile.preferred_language,
          department_id: profile.department_id,
        })
        .eq('id', user.id);

      if (error) throw error;
      toast.success('Profile updated successfully');
    } catch (error) {
      console.error('Error updating profile:', error);
      toast.error('Failed to update profile');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveCompany = () => {
    toast.success('Company settings updated');
  };

  const handleSaveNotifications = () => {
    toast.success('Notification preferences saved');
  };

  const handleSaveAI = () => {
    toast.success('AI settings updated');
  };

  const handleSaveTelegram = async () => {
    if (!user) return;

    const normalizedChatId = profile.telegram_chat_id.trim();
    if (normalizedChatId && !/^-?\d+$/.test(normalizedChatId)) {
      toast.error('Please enter a numeric Telegram Chat ID (from @userinfobot)');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({ telegram_chat_id: normalizedChatId || null })
        .eq('id', user.id);
      if (error) throw error;
      toast.success('Telegram Chat ID saved');
    } catch (error) {
      console.error('Error saving Telegram ID:', error);
      toast.error('Failed to save Telegram Chat ID');
    } finally {
      setSaving(false);
    }
  };

  const displayRole = roles[0] || 'agent';
  const initials = profile.full_name
    ? profile.full_name.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)
    : 'U';

  if (authLoading || loading) {
    return (
      <AppLayout>
        <div className="flex items-center justify-center h-64">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </div>
      </AppLayout>
    );
  }

  if (!user) {
    return (
      <AppLayout>
        <div className="flex flex-col items-center justify-center h-64 text-center">
          <User className="h-12 w-12 text-muted-foreground/30 mb-4" />
          <h2 className="text-xl font-semibold">Not Authenticated</h2>
          <p className="text-muted-foreground mt-1">Please sign in to view your profile settings.</p>
        </div>
      </AppLayout>
    );
  }

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <SettingsIcon className="h-6 w-6" />
            Settings
          </h1>
          <p className="text-muted-foreground mt-1">
            Manage your account and CRM preferences
          </p>
        </div>

        <Tabs defaultValue="profile" className="space-y-6">
          <TabsList className="flex-wrap h-auto gap-2">
            <TabsTrigger value="profile" className="gap-2">
              <User className="h-4 w-4" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="company" className="gap-2">
              <Building2 className="h-4 w-4" />
              Company
            </TabsTrigger>
            <TabsTrigger value="notifications" className="gap-2">
              <Bell className="h-4 w-4" />
              Notifications
            </TabsTrigger>
            <TabsTrigger value="ai" className="gap-2">
              <Bot className="h-4 w-4" />
              AI Settings
            </TabsTrigger>
            <TabsTrigger value="voice" className="gap-2">
              <Mic className="h-4 w-4" />
              Voice
            </TabsTrigger>
            <TabsTrigger value="email-settings" className="gap-2">
              <Mail className="h-4 w-4" />
              Email
            </TabsTrigger>
            <TabsTrigger value="security" className="gap-2">
              <Shield className="h-4 w-4" />
              Security
            </TabsTrigger>
          </TabsList>

          {/* Profile Tab */}
          <TabsContent value="profile">
            <Card>
              <CardHeader>
                <CardTitle>Profile Settings</CardTitle>
                <CardDescription>Manage your personal information</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center gap-4">
                  <Avatar className="h-20 w-20">
                    <AvatarFallback className="text-xl bg-primary/10 text-primary">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <Button variant="outline" size="sm">Change Avatar</Button>
                    <p className="text-xs text-muted-foreground mt-1">JPG, PNG. Max 2MB</p>
                  </div>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="full_name">Full Name</Label>
                    <Input
                      id="full_name"
                      value={profile.full_name}
                      onChange={(e) => setProfile(prev => ({ ...prev, full_name: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email">Email</Label>
                    <Input
                      id="email"
                      type="email"
                      value={profile.email}
                      disabled
                      className="bg-muted"
                    />
                    <p className="text-xs text-muted-foreground">Email cannot be changed</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone</Label>
                    <Input
                      id="phone"
                      value={profile.phone}
                      onChange={(e) => setProfile(prev => ({ ...prev, phone: e.target.value }))}
                      placeholder="+971 50 123 4567"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>Role</Label>
                    <Input value={displayRole} disabled className="capitalize bg-muted" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="language">Preferred Language</Label>
                    <Select 
                      value={profile.preferred_language} 
                      onValueChange={(value) => setProfile(prev => ({ ...prev, preferred_language: value }))}
                    >
                      <SelectTrigger id="language">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="English">English</SelectItem>
                        <SelectItem value="Arabic">Arabic</SelectItem>
                        <SelectItem value="Russian">Russian</SelectItem>
                        <SelectItem value="Chinese">Chinese</SelectItem>
                        <SelectItem value="French">French</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="department">Department</Label>
                    <Select 
                      value={profile.department_id || 'none'} 
                      onValueChange={(value) => setProfile(prev => ({ ...prev, department_id: value === 'none' ? null : value }))}
                    >
                      <SelectTrigger id="department">
                        <SelectValue placeholder="Select department" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No department</SelectItem>
                        {departments.map((dept) => (
                          <SelectItem key={dept.id} value={dept.id}>
                            {dept.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Button onClick={handleSaveProfile} disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Changes
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Company Tab */}
          <TabsContent value="company">
            <Card>
              <CardHeader>
                <CardTitle>Company Settings</CardTitle>
                <CardDescription>Configure your organization details</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label htmlFor="company_name">Company Name</Label>
                    <Input
                      id="company_name"
                      value={company.name}
                      onChange={(e) => setCompany(prev => ({ ...prev, name: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="website">Website</Label>
                    <Input
                      id="website"
                      value={company.website}
                      onChange={(e) => setCompany(prev => ({ ...prev, website: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="address">Address</Label>
                    <Input
                      id="address"
                      value={company.address}
                      onChange={(e) => setCompany(prev => ({ ...prev, address: e.target.value }))}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="company_phone">Phone</Label>
                    <Input
                      id="company_phone"
                      value={company.phone}
                      onChange={(e) => setCompany(prev => ({ ...prev, phone: e.target.value }))}
                    />
                  </div>
                </div>

                <Button onClick={handleSaveCompany}>
                  <Save className="h-4 w-4 mr-2" />
                  Save Changes
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Notifications Tab */}
          <TabsContent value="notifications">
            <Card>
              <CardHeader>
                <CardTitle>Notification Preferences</CardTitle>
                <CardDescription>Choose what notifications you receive</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Telegram Chat ID - at top for visibility */}
                <div className="space-y-3 pb-4 border-b">
                  <div>
                    <Label htmlFor="telegram_chat_id">Telegram Chat ID</Label>
                    <p className="text-sm text-muted-foreground mb-2">
                      Enter your numeric Telegram chat ID to receive instant notifications.
                      Message <a href="https://t.me/userinfobot" target="_blank" rel="noopener noreferrer" className="text-primary underline">@userinfobot</a> on Telegram to get your ID.
                    </p>
                    <div className="flex gap-2">
                      <Input
                        id="telegram_chat_id"
                        value={profile.telegram_chat_id}
                        onChange={(e) => setProfile(prev => ({ ...prev, telegram_chat_id: e.target.value }))}
                        placeholder="e.g. 123456789"
                      />
                      <Button onClick={handleSaveTelegram} disabled={saving} size="sm">
                        {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                        <span className="sr-only">Save Telegram Chat ID</span>
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>New Lead Alerts</Label>
                      <p className="text-sm text-muted-foreground">Get notified when new leads come in</p>
                    </div>
                    <Switch
                      checked={notifications.newLeads}
                      onCheckedChange={(checked) => setNotifications(prev => ({ ...prev, newLeads: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Deal Updates</Label>
                      <p className="text-sm text-muted-foreground">Notifications for deal stage changes</p>
                    </div>
                    <Switch
                      checked={notifications.dealUpdates}
                      onCheckedChange={(checked) => setNotifications(prev => ({ ...prev, dealUpdates: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Task Reminders</Label>
                      <p className="text-sm text-muted-foreground">Reminders for upcoming tasks and callbacks</p>
                    </div>
                    <Switch
                      checked={notifications.taskReminders}
                      onCheckedChange={(checked) => setNotifications(prev => ({ ...prev, taskReminders: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>AI Activity</Label>
                      <p className="text-sm text-muted-foreground">When AI engages with leads</p>
                    </div>
                    <Switch
                      checked={notifications.aiActivity}
                      onCheckedChange={(checked) => setNotifications(prev => ({ ...prev, aiActivity: checked }))}
                    />
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <Label>Daily Email Digest</Label>
                      <p className="text-sm text-muted-foreground">Summary of daily activities via email</p>
                    </div>
                    <Switch
                      checked={notifications.emailDigest}
                      onCheckedChange={(checked) => setNotifications(prev => ({ ...prev, emailDigest: checked }))}
                    />
                  </div>
                </div>

                <Button onClick={handleSaveNotifications}>
                  <Save className="h-4 w-4 mr-2" />
                  Save Preferences
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* AI Settings Tab */}
          <TabsContent value="ai">
            <Card>
              <CardHeader>
                <CardTitle>AI Assistant Settings</CardTitle>
                <CardDescription>Configure how the AI assistant engages with leads</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="flex items-center justify-between">
                  <div>
                    <Label>Enable AI Assistant</Label>
                    <p className="text-sm text-muted-foreground">Allow AI to engage with new leads automatically</p>
                  </div>
                  <Switch
                    checked={ai.enabled}
                    onCheckedChange={(checked) => setAi(prev => ({ ...prev, enabled: checked }))}
                  />
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-2">
                    <Label>Response Delay (seconds)</Label>
                    <Select 
                      value={ai.responseDelay} 
                      onValueChange={(value) => setAi(prev => ({ ...prev, responseDelay: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="60">1 minute</SelectItem>
                        <SelectItem value="180">3 minutes</SelectItem>
                        <SelectItem value="300">5 minutes</SelectItem>
                        <SelectItem value="600">10 minutes</SelectItem>
                      </SelectContent>
                    </Select>
                    <p className="text-xs text-muted-foreground">Time before AI engages if no human response</p>
                  </div>
                  <div className="space-y-2">
                    <Label>Default Language</Label>
                    <Select 
                      value={ai.language} 
                      onValueChange={(value) => setAi(prev => ({ ...prev, language: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="auto">Auto-detect</SelectItem>
                        <SelectItem value="en">English</SelectItem>
                        <SelectItem value="ar">Arabic</SelectItem>
                        <SelectItem value="ru">Russian</SelectItem>
                        <SelectItem value="zh">Chinese</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Tone</Label>
                    <Select 
                      value={ai.tone} 
                      onValueChange={(value) => setAi(prev => ({ ...prev, tone: value }))}
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="professional">Professional</SelectItem>
                        <SelectItem value="friendly">Friendly</SelectItem>
                        <SelectItem value="formal">Formal</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Button onClick={handleSaveAI}>
                  <Save className="h-4 w-4 mr-2" />
                  Save AI Settings
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Voice Tab */}
          <TabsContent value="voice">
            <VoiceSettings
              userId={user.id}
              currentVoiceId={profile.elevenlabs_voice_id}
              currentVoiceName={profile.elevenlabs_voice_name}
              onUpdate={() => {
                // Refetch profile to get updated voice settings
                supabase
                  .from('profiles')
                  .select('elevenlabs_voice_id, elevenlabs_voice_name')
                  .eq('id', user.id)
                  .maybeSingle()
                  .then(({ data }) => {
                    if (data) {
                      setProfile((prev) => ({
                        ...prev,
                        elevenlabs_voice_id: data.elevenlabs_voice_id,
                        elevenlabs_voice_name: data.elevenlabs_voice_name,
                      }));
                    }
                  });
              }}
            />
          </TabsContent>

          {/* Email Settings Tab */}
          <TabsContent value="email-settings">
            <Card>
              <CardHeader>
                <CardTitle>Email Settings</CardTitle>
                <CardDescription>Configure your email signature and preferences</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-2">
                  <Label htmlFor="email-signature">Email Signature</Label>
                  <p className="text-xs text-muted-foreground">
                    This signature will be automatically appended to every email you send. You can use HTML for formatting.
                  </p>
                  <textarea
                    id="email-signature"
                    className="w-full min-h-[150px] rounded-md border bg-background px-3 py-2 text-sm font-mono"
                    value={profile.email_signature}
                    onChange={(e) => setProfile(prev => ({ ...prev, email_signature: e.target.value }))}
                    placeholder={`<p><strong>Your Name</strong></p>\n<p>Sales Agent | Imperial Trust Real Estate</p>\n<p>📞 +971 50 123 4567</p>\n<p>🌐 imperialtrust.ae</p>`}
                  />
                </div>

                {profile.email_signature && (
                  <div className="space-y-2">
                    <Label>Preview</Label>
                    <div className="rounded-lg border p-4 bg-muted/30">
                      <div
                        className="text-sm"
                        dangerouslySetInnerHTML={{ __html: sanitizeHtml(profile.email_signature) }}
                      />
                    </div>
                  </div>
                )}

                <Button
                  onClick={async () => {
                    if (!user) return;
                    setSaving(true);
                    try {
                      const { error } = await supabase
                        .from('profiles')
                        .update({ email_signature: profile.email_signature || null } as any)
                        .eq('id', user.id);
                      if (error) throw error;
                      toast.success('Email signature saved');
                    } catch (error) {
                      toast.error('Failed to save email signature');
                    } finally {
                      setSaving(false);
                    }
                  }}
                  disabled={saving}
                >
                  {saving ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4 mr-2" />
                  )}
                  Save Signature
                </Button>
              </CardContent>
            </Card>
          </TabsContent>

          {/* Security Tab */}
          <TabsContent value="security">
            <Card>
              <CardHeader>
                <CardTitle>Security Settings</CardTitle>
                <CardDescription>Manage your account security</CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                <div className="space-y-4">
                  <div className="p-4 rounded-lg border">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Password</h4>
                        <p className="text-sm text-muted-foreground">Change your account password</p>
                      </div>
                      <Button variant="outline" onClick={() => setShowPasswordDialog(true)}>
                        Change Password
                      </Button>
                    </div>
                  </div>
                  
                  <div className="p-4 rounded-lg border">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Two-Factor Authentication</h4>
                        <p className="text-sm text-muted-foreground">Add an extra layer of security</p>
                      </div>
                      <Button variant="outline">Enable 2FA</Button>
                    </div>
                  </div>

                  <div className="p-4 rounded-lg border">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="font-medium">Active Sessions</h4>
                        <p className="text-sm text-muted-foreground">Manage your logged-in devices</p>
                      </div>
                      <Button variant="outline">View Sessions</Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        <ChangePasswordDialog
          open={showPasswordDialog}
          onOpenChange={setShowPasswordDialog}
          userId={user?.id}
        />
      </div>
    </AppLayout>
  );
};

export default Settings;
