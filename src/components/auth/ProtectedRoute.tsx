import { useState, useEffect } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { ChangePasswordDialog } from './ChangePasswordDialog';

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { user, loading } = useAuth();
  const location = useLocation();
  const [checkingProfile, setCheckingProfile] = useState(true);
  const [requiresPasswordChange, setRequiresPasswordChange] = useState(false);

  useEffect(() => {
    const checkTempPassword = async () => {
      // Don't proceed until auth loading is complete
      if (loading) {
        return;
      }
      
      if (!user) {
        setCheckingProfile(false);
        return;
      }

      try {
        const { data, error } = await supabase
          .from('profiles')
          .select('temp_password_set')
          .eq('id', user.id)
          .maybeSingle();

        if (error) {
          console.error('Error checking profile:', error);
        } else if (data?.temp_password_set) {
          setRequiresPasswordChange(true);
        }
      } catch (error) {
        console.error('Error checking temp password:', error);
      } finally {
        setCheckingProfile(false);
      }
    };

    checkTempPassword();
  }, [user, loading]);

  if (loading || checkingProfile) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <div className="text-muted-foreground">Loading...</div>
      </div>
    );
  }

  if (!user) {
    // Redirect to auth page, preserving the intended destination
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
