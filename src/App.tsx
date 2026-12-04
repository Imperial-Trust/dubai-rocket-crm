import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { features } from "@/config/features";
import { lazy, Suspense } from "react";
import { AuthProvider } from "@/hooks/useAuth";
import { I18nProvider } from "@/i18n";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
const Leads = lazy(() => import("./pages/Leads"));
const Inbox = lazy(() => import("./pages/Inbox"));
const LeadProfile = lazy(() => import("./pages/LeadProfile"));
const DealsPipeline = lazy(() => import("./pages/DealsPipeline"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Properties = lazy(() => import("./pages/Properties"));
const Brochures = lazy(() => import("./pages/Brochures"));
const QuickMessages = lazy(() => import("./pages/QuickMessages"));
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
const WhatsAppBulk = lazy(() => import("./pages/WhatsAppBulk"));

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
            <Route path="/" element={<Navigate to="/inbox" replace />} />
            <Route path="/inbox" element={<ProtectedRoute><Inbox /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute><Leads /></ProtectedRoute>} />
            <Route path="/leads/:id" element={<ProtectedRoute><LeadProfile /></ProtectedRoute>} />
            <Route path="/deals" element={features.deals ? <ProtectedRoute><DealsPipeline /></ProtectedRoute> : <Navigate to="/leads" replace />} />
            <Route path="/users" element={<Navigate to="/admin/users" replace />} />
            <Route path="/calendar" element={<ProtectedRoute><Calendar /></ProtectedRoute>} />
            <Route path="/properties" element={features.listings ? <ProtectedRoute><Properties /></ProtectedRoute> : <Navigate to="/leads" replace />} />
            <Route path="/brochures" element={features.listings ? <ProtectedRoute><Brochures /></ProtectedRoute> : <Navigate to="/leads" replace />} />
            <Route path="/messages" element={features.templates ? <ProtectedRoute><QuickMessages /></ProtectedRoute> : <Navigate to="/leads" replace />} />
            <Route path="/integrations" element={<ProtectedRoute><Integrations /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/admin/users" element={<ProtectedRoute><AdminUsers /></ProtectedRoute>} />
            <Route path="/ai" element={<Navigate to="/ai-calling" replace />} />
            <Route path="/mailbox" element={<ProtectedRoute><Mailbox /></ProtectedRoute>} />
            <Route path="/campaigns" element={<ProtectedRoute><EmailCampaigns /></ProtectedRoute>} />
            <Route path="/ai-calling" element={<ProtectedRoute><AICalling /></ProtectedRoute>} />
            <Route path="/ai-calling/:id" element={<ProtectedRoute><AICallingCampaign /></ProtectedRoute>} />
            <Route path="/ai-calling/:id/contact/:contactId" element={<ProtectedRoute><AICallingContact /></ProtectedRoute>} />
            <Route path="/docs" element={<Navigate to="/settings" replace />} />
            <Route path="/whatsapp-bulk" element={<ProtectedRoute><WhatsAppBulk /></ProtectedRoute>} />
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
