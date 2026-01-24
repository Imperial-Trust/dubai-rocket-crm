import { useState, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading: authLoading } = useAuth();
  const location = useLocation();
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [requiresPasswordChange, setRequiresPasswordChange] = useState(false);

  useEffect(() => {
    let isMounted = true;

    const checkTempPassword = async () => {
      // Wait for auth to finish loading
      if (authLoading) {
        return;
      }
      
      // If no user, we can stop checking
      if (!user) {
        if (isMounted) {
          setCheckingProfile(false);
        }
        return;
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('temp_password_set')
          .eq('id', user.id)
          .maybeSingle();

        if (isMounted) {
          if (error) {
            console.error('Error checking profile:', error);
          } else if (data?.temp_password_set) {
            setRequiresPasswordChange(true);
          }
          setCheckingProfile(false);
        }
      } catch (error) {
        console.error('Error checking temp password:', error);
        if (isMounted) {
          setCheckingProfile(false);
        }
      }
    };

    checkTempPassword();

    return () => {
      isMounted = false;
    };
  }, [user, authLoading]);

  // Show loading state while auth or profile check is in progress
  if (authLoading || checkingProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  // Redirect to auth if not logged in
  if (!user) {
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  return (
    <>
      {children}
      <ChangePasswordDialog
        open={requiresPasswordChange}
        onOpenChange={setRequiresPasswordChange}
        isRequired={true}
        userId={user.id}
        onSuccess={() => setRequiresPasswordChange(false)}
      />
    </>
  );
}
