import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import { lazy, Suspense } from "react";
import { AuthProvider, type AppRole } from "@/hooks/useAuth";
import { I18nProvider } from "@/i18n";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
const Leads = lazy(() => import("./pages/Leads"));
const Inbox = lazy(() => import("./pages/Inbox"));
const Dashboard = lazy(() => import("./pages/Dashboard"));
const LeadProfile = lazy(() => import("./pages/LeadProfile"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Integrations = lazy(() => import("./pages/Integrations"));
const Settings = lazy(() => import("./pages/Settings"));
import Auth from "./pages/Auth";
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const Mailbox = lazy(() => import("./pages/Mailbox"));
const EmailCampaigns = lazy(() => import("./pages/EmailCampaigns"));
const AICalling = lazy(() => import("./pages/AICalling"));
const AICallingCampaign = lazy(() => import("./pages/AICallingCampaign"));
const AICallingContact = lazy(() => import("./pages/AICallingContact"));
const NotFound = lazy(() => import("./pages/NotFound"));
const Help = lazy(() => import("./pages/Help"));
const Reports = lazy(() => import("./pages/Reports"));
const Deals = lazy(() => import("./pages/Deals"));
const Listings = lazy(() => import("./pages/Listings"));
const Templates = lazy(() => import("./pages/settings/Templates"));
const Company = lazy(() => import("./pages/settings/Company"));
const Notifications = lazy(() => import("./pages/settings/Notifications"));
const CallingPolicy = lazy(() => import("./pages/settings/CallingPolicy"));
const SystemHealth = lazy(() => import("./pages/settings/SystemHealth"));
const WhatsAppBulk = lazy(() => import("./pages/WhatsAppBulk"));

/** Keeps old bookmarks working: /ai-calling/x/contact/y becomes /campaigns/calls/x/contact/y. */
function LegacyRedirect({ from, to }: { from: string; to: string }) {
  const { pathname, search } = useLocation();
  return <Navigate to={`${to}${pathname.slice(from.length)}${search}`} replace />;
}

// Bulk campaigns are for admins and managers.
const PRIVILEGED: AppRole[] = ["admin", "manager"];

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, refetchOnWindowFocus: false } },
});

// Each page is its own chunk, so the first visit downloads only the page it opens.
const PageLoading = () => (
  <div className="flex h-screen items-center justify-center" role="status" aria-label="Loading">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-muted border-t-primary" />
  </div>
);

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <I18nProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/" element={<Navigate to="/dashboard" replace />} />
            <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute><Leads /></ProtectedRoute>} />
            <Route path="/leads/:id" element={<ProtectedRoute><LeadProfile /></ProtectedRoute>} />
            <Route path="/deals" element={<ProtectedRoute><Deals /></ProtectedRoute>} />
            <Route path="/users" element={<Navigate to="/settings/team" replace />} />
            <Route path="/calendar" element={<ProtectedRoute><Calendar /></ProtectedRoute>} />
            <Route path="/listings" element={<ProtectedRoute><Listings /></ProtectedRoute>} />
            <Route path="/properties" element={<Navigate to="/listings" replace />} />
            <Route path="/brochures" element={<Navigate to="/listings?tab=media" replace />} />
            <Route path="/messages" element={<Navigate to="/settings/templates" replace />} />
            <Route path="/integrations" element={<Navigate to="/settings/integrations" replace />} />
            <Route path="/reports" element={<ProtectedRoute><Reports /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/settings/team" element={<ProtectedRoute roles={["admin"]}><AdminUsers /></ProtectedRoute>} />
            <Route path="/settings/integrations" element={<ProtectedRoute roles={["admin"]}><Integrations /></ProtectedRoute>} />
            <Route path="/settings/help" element={<ProtectedRoute><Help /></ProtectedRoute>} />
            <Route path="/settings/templates" element={<ProtectedRoute><Templates /></ProtectedRoute>} />
            <Route path="/settings/company" element={<ProtectedRoute><Company /></ProtectedRoute>} />
            <Route path="/settings/notifications" element={<ProtectedRoute><Notifications /></ProtectedRoute>} />
            <Route path="/settings/calling-policy" element={<ProtectedRoute><CallingPolicy /></ProtectedRoute>} />
            <Route path="/settings/system-health" element={<ProtectedRoute roles={["admin", "manager"]}><SystemHealth /></ProtectedRoute>} />
            <Route path="/admin/users" element={<Navigate to="/settings/team" replace />} />
            <Route path="/ai" element={<Navigate to="/campaigns/calls" replace />} />
            <Route path="/mailbox" element={<ProtectedRoute><Mailbox /></ProtectedRoute>} />
            <Route path="/campaigns" element={<Navigate to="/campaigns/email" replace />} />
            <Route path="/campaigns/email" element={<ProtectedRoute roles={PRIVILEGED}><EmailCampaigns /></ProtectedRoute>} />
            <Route path="/campaigns/whatsapp" element={<ProtectedRoute roles={PRIVILEGED}><WhatsAppBulk /></ProtectedRoute>} />
            <Route path="/campaigns/calls" element={<ProtectedRoute roles={PRIVILEGED}><AICalling /></ProtectedRoute>} />
            <Route path="/campaigns/calls/:id" element={<ProtectedRoute roles={PRIVILEGED}><AICallingCampaign /></ProtectedRoute>} />
            <Route path="/campaigns/calls/:id/contact/:contactId" element={<ProtectedRoute roles={PRIVILEGED}><AICallingContact /></ProtectedRoute>} />
            <Route path="/ai-calling/*" element={<LegacyRedirect from="/ai-calling" to="/campaigns/calls" />} />
            <Route path="/docs" element={<Navigate to="/settings/help" replace />} />
            <Route path="/whatsapp-bulk" element={<Navigate to="/campaigns/whatsapp" replace />} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
      </I18nProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
