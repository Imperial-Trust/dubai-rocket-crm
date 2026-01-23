import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import Dashboard from "./pages/Dashboard";
import FreshLeads from "./pages/FreshLeads";
import LeadProfile from "./pages/LeadProfile";
import DealsPipeline from "./pages/DealsPipeline";
import Users from "./pages/Users";
import Activities from "./pages/Activities";
import Properties from "./pages/Properties";
import Brochures from "./pages/Brochures";
import QuickMessages from "./pages/QuickMessages";
import Integrations from "./pages/Integrations";
import Settings from "./pages/Settings";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/leads" element={<FreshLeads />} />
          <Route path="/leads/:id" element={<LeadProfile />} />
          <Route path="/deals" element={<DealsPipeline />} />
          <Route path="/users" element={<Users />} />
          <Route path="/activities" element={<Activities />} />
          <Route path="/properties" element={<Properties />} />
          <Route path="/brochures" element={<Brochures />} />
          <Route path="/messages" element={<QuickMessages />} />
          <Route path="/integrations" element={<Integrations />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="/docs" element={<Settings />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
