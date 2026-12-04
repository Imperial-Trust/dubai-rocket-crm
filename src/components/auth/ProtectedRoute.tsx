import { useState, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth, type AppRole } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import { Loader2 } from 'lucide-react';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /** If set, only users holding one of these roles may open the page; others go to the Inbox. */
  roles?: AppRole[];
}

export function ProtectedRoute({ children, roles: allowedRoles }: ProtectedRouteProps) {
  const { user, loading: authLoading, roles, rolesLoaded } = useAuth();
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
  if (authLoading || checkingProfile || (allowedRoles && user && !rolesLoaded)) {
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

  // Role-gated page: the database enforces access too, this only keeps people out of
  // screens they cannot use.
  if (allowedRoles && !allowedRoles.some((role) => roles.includes(role))) {
    return <Navigate to="/dashboard" replace />;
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
