import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/hooks/useAuth";
import { ProtectedRoute } from "@/components/auth/ProtectedRoute";
import Dashboard from "./pages/Dashboard";
import FreshLeads from "./pages/FreshLeads";
import LeadProfile from "./pages/LeadProfile";
import DealsPipeline from "./pages/DealsPipeline";
import Users from "./pages/Users";
import Calendar from "./pages/Calendar";
import Properties from "./pages/Properties";
import Brochures from "./pages/Brochures";
import QuickMessages from "./pages/QuickMessages";
import Integrations from "./pages/Integrations";
import Settings from "./pages/Settings";
import Auth from "./pages/Auth";
import AdminUsers from "./pages/AdminUsers";
import AIHub from "./pages/AIHub";
import Mailbox from "./pages/Mailbox";
import EmailCampaigns from "./pages/EmailCampaigns";
import AICalling from "./pages/AICalling";
import AICallingCampaign from "./pages/AICallingCampaign";
import AICallingContact from "./pages/AICallingContact";
import NotFound from "./pages/NotFound";
import WhatsAppBulk from "./pages/WhatsAppBulk";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <AuthProvider>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <BrowserRouter>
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
        </BrowserRouter>
      </TooltipProvider>
    </AuthProvider>
  </QueryClientProvider>
);

export default App;
