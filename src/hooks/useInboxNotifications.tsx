import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

interface InboxNotification {
  id: string;
  subject: string;
  fromName: string;
  createdAt: string;
}

const MAX_VISIBLE_NOTIFICATIONS = 5;

export function useInboxNotifications() {
  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);

  const fetchInboxNotifications = useCallback(async () => {
    if (!user) {
      setUnreadCount(0);
      setNotifications([]);
      setLoading(false);
      return;
    }

    const { data, error } = await supabase
      .from('emails')
      .select('id, subject, from_name, from_address, created_at')
      .eq('direction', 'inbound')
      .is('read_at', null)
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      console.error('Error loading inbox notifications:', error);
      setLoading(false);
      return;
    }

    const rows = data ?? [];
    setUnreadCount(rows.length);
    setNotifications(
      rows.slice(0, MAX_VISIBLE_NOTIFICATIONS).map((row) => ({
        id: row.id,
        subject: row.subject || '(No Subject)',
        fromName: row.from_name || row.from_address,
        createdAt: row.created_at,
      }))
    );
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchInboxNotifications();

    if (!user) return;

    const channel = supabase
      .channel(`inbox-notifications-${user.id}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'emails' }, () => {
        fetchInboxNotifications();
      })
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [fetchInboxNotifications, user]);

  return {
    loading,
    unreadCount,
    notifications,
    refreshNotifications: fetchInboxNotifications,
  };
}
