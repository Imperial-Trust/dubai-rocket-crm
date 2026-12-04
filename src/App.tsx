import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { lazy, Suspense } from "react";
import { AuthProvider } from "@/hooks/useAuth";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
const Dashboard = lazy(() => import("./pages/Dashboard"));
const FreshLeads = lazy(() => import("./pages/FreshLeads"));
const LeadProfile = lazy(() => import("./pages/LeadProfile"));
const DealsPipeline = lazy(() => import("./pages/DealsPipeline"));
const Users = lazy(() => import("./pages/Users"));
const Calendar = lazy(() => import("./pages/Calendar"));
const Properties = lazy(() => import("./pages/Properties"));
const Brochures = lazy(() => import("./pages/Brochures"));
const QuickMessages = lazy(() => import("./pages/QuickMessages"));
const Integrations = lazy(() => import("./pages/Integrations"));
const Settings = lazy(() => import("./pages/Settings"));
import Auth from "./pages/Auth";
const AdminUsers = lazy(() => import("./pages/AdminUsers"));
const AIHub = lazy(() => import("./pages/AIHub"));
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
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
          <Suspense fallback={<PageLoading />}>
          <Routes>
            <Route path="/auth" element={<Auth />} />
            <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/leads" element={<ProtectedRoute><FreshLeads /></ProtectedRoute>} />
            <Route path="/leads/:id" element={<ProtectedRoute><LeadProfile /></ProtectedRoute>} />
            <Route path="/deals" element={<ProtectedRoute><DealsPipeline /></ProtectedRoute>} />
            <Route path="/users" element={<ProtectedRoute><Users /></ProtectedRoute>} />
            <Route path="/calendar" element={<ProtectedRoute><Calendar /></ProtectedRoute>} />
            <Route path="/properties" element={<ProtectedRoute><Properties /></ProtectedRoute>} />
            <Route path="/brochures" element={<ProtectedRoute><Brochures /></ProtectedRoute>} />
            <Route path="/messages" element={<ProtectedRoute><QuickMessages /></ProtectedRoute>} />
            <Route path="/integrations" element={<ProtectedRoute><Integrations /></ProtectedRoute>} />
            <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/admin/users" element={<ProtectedRoute><AdminUsers /></ProtectedRoute>} />
            <Route path="/ai" element={<ProtectedRoute><AIHub /></ProtectedRoute>} />
            <Route path="/mailbox" element={<ProtectedRoute><Mailbox /></ProtectedRoute>} />
            <Route path="/campaigns" element={<ProtectedRoute><EmailCampaigns /></ProtectedRoute>} />
            <Route path="/ai-calling" element={<ProtectedRoute><AICalling /></ProtectedRoute>} />
            <Route path="/ai-calling/:id" element={<ProtectedRoute><AICallingCampaign /></ProtectedRoute>} />
            <Route path="/ai-calling/:id/contact/:contactId" element={<ProtectedRoute><AICallingContact /></ProtectedRoute>} />
            <Route path="/docs" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
            <Route path="/whatsapp-bulk" element={<ProtectedRoute><WhatsAppBulk /></ProtectedRoute>} />
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
