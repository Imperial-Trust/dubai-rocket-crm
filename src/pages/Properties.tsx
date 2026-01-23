import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockProperties } from '@/data/mockData';
import { Property } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Building2,
  Search,
  Plus,
  MapPin,
  Calendar,
  DollarSign,
  Home,
  Edit,
  Trash2,
  Filter,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const Properties = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [properties, setProperties] = useState<Property[]>(mockProperties);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [formData, setFormData] = useState({
    project_name: '',
    developer: '',
    location: '',
    unit_type: '',
    starting_price: '',
    handover_date: '',
    payment_plan: '',
    notes: '',
  });

  // Filter properties
  const filteredProperties = properties.filter(prop => {
    const matchesSearch = prop.project_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      prop.developer?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      prop.location?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesStatus = statusFilter === 'all' || prop.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  const handleOpenDialog = (property?: Property) => {
    if (property) {
      setEditingProperty(property);
      setFormData({
        project_name: property.project_name,
        developer: property.developer || '',
        location: property.location || '',
        unit_type: property.unit_type || '',
        starting_price: property.starting_price?.toString() || '',
        handover_date: property.handover_date || '',
        payment_plan: property.payment_plan || '',
        notes: property.notes || '',
      });
    } else {
      setEditingProperty(null);
      setFormData({
        project_name: '',
        developer: '',
        location: '',
        unit_type: '',
        starting_price: '',
        handover_date: '',
        payment_plan: '',
        notes: '',
      });
    }
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.project_name.trim()) {
      toast.error('Project name is required');
      return;
    }

    const propertyData: Property = {
      id: editingProperty?.id || `prop-${Date.now()}`,
      created_at: editingProperty?.created_at || new Date().toISOString(),
      project_name: formData.project_name,
      developer: formData.developer || undefined,
      location: formData.location || undefined,
      unit_type: formData.unit_type || undefined,
      starting_price: formData.starting_price ? parseInt(formData.starting_price) : undefined,
      handover_date: formData.handover_date || undefined,
      payment_plan: formData.payment_plan || undefined,
      notes: formData.notes || undefined,
      status: editingProperty?.status || 'active',
    };

    if (editingProperty) {
      setProperties(prev => prev.map(p => p.id === editingProperty.id ? propertyData : p));
      toast.success('Property updated successfully');
    } else {
      setProperties(prev => [propertyData, ...prev]);
      toast.success('Property added successfully');
    }

    setDialogOpen(false);
  };

  const handleDelete = (propertyId: string) => {
    setProperties(prev => prev.filter(p => p.id !== propertyId));
    toast.success('Property deleted');
  };

  const formatPrice = (price?: number) => {
    if (!price) return '-';
    if (price >= 1000000) return `AED ${(price / 1000000).toFixed(1)}M`;
    if (price >= 1000) return `AED ${(price / 1000).toFixed(0)}K`;
    return `AED ${price}`;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <Building2 className="h-6 w-6" />
              Properties
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage your property inventory and listings
            </p>
          </div>
          <Button onClick={() => handleOpenDialog()}>
            <Plus className="h-4 w-4 mr-2" />
            Add Property
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search properties..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="w-[150px]">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
              <SelectItem value="sold">Sold</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Properties Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProperties.map(property => (
            <Card key={property.id} className="overflow-hidden group">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div>
                    <CardTitle className="text-lg">{property.project_name}</CardTitle>
                    {property.developer && (
                      <p className="text-sm text-muted-foreground mt-1">by {property.developer}</p>
                    )}
                  </div>
                  <Badge 
                    variant="outline"
                    className={cn(
                      property.status === 'active' && 'bg-success/10 text-success border-success/30',
                      property.status === 'inactive' && 'bg-muted text-muted-foreground',
                      property.status === 'sold' && 'bg-info/10 text-info border-info/30',
                    )}
                  >
                    {property.status}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {property.location && (
                  <div className="flex items-center gap-2 text-sm">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <span>{property.location}</span>
                  </div>
                )}
                {property.unit_type && (
                  <div className="flex items-center gap-2 text-sm">
                    <Home className="h-4 w-4 text-muted-foreground" />
                    <span>{property.unit_type}</span>
                  </div>
                )}
                {property.starting_price && (
                  <div className="flex items-center gap-2 text-sm">
                    <DollarSign className="h-4 w-4 text-muted-foreground" />
                    <span className="font-semibold">{formatPrice(property.starting_price)}+</span>
                  </div>
                )}
                {property.handover_date && (
                  <div className="flex items-center gap-2 text-sm">
                    <Calendar className="h-4 w-4 text-muted-foreground" />
                    <span>Handover: {property.handover_date}</span>
                  </div>
                )}
                {property.payment_plan && (
                  <Badge variant="secondary" className="mt-2">
                    {property.payment_plan} Payment Plan
                  </Badge>
                )}
                
                {/* Actions */}
                <div className="flex items-center gap-2 pt-3 border-t opacity-0 group-hover:opacity-100 transition-opacity">
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="flex-1"
                    onClick={() => handleOpenDialog(property)}
                  >
                    <Edit className="h-4 w-4 mr-1" />
                    Edit
                  </Button>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    className="text-destructive hover:text-destructive"
                    onClick={() => handleDelete(property.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {filteredProperties.length === 0 && (
          <div className="text-center py-12">
            <Building2 className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground">No properties found</p>
            <Button variant="outline" className="mt-4" onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              Add your first property
            </Button>
          </div>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingProperty ? 'Edit Property' : 'Add Property'}
            </DialogTitle>
            <DialogDescription>
              {editingProperty ? 'Update property details' : 'Add a new property to your inventory'}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="project_name">Project Name *</Label>
              <Input
                id="project_name"
                value={formData.project_name}
                onChange={(e) => setFormData(prev => ({ ...prev, project_name: e.target.value }))}
                placeholder="e.g., Dubai Marina Heights"
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="developer">Developer</Label>
                <Input
                  id="developer"
                  value={formData.developer}
                  onChange={(e) => setFormData(prev => ({ ...prev, developer: e.target.value }))}
                  placeholder="e.g., Emaar"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="location">Location</Label>
                <Input
                  id="location"
                  value={formData.location}
                  onChange={(e) => setFormData(prev => ({ ...prev, location: e.target.value }))}
                  placeholder="e.g., Dubai Marina"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="unit_type">Unit Type</Label>
                <Input
                  id="unit_type"
                  value={formData.unit_type}
                  onChange={(e) => setFormData(prev => ({ ...prev, unit_type: e.target.value }))}
                  placeholder="e.g., 1-3BR Apartments"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="starting_price">Starting Price (AED)</Label>
                <Input
                  id="starting_price"
                  type="number"
                  value={formData.starting_price}
                  onChange={(e) => setFormData(prev => ({ ...prev, starting_price: e.target.value }))}
                  placeholder="e.g., 2000000"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="handover_date">Handover Date</Label>
                <Input
                  id="handover_date"
                  value={formData.handover_date}
                  onChange={(e) => setFormData(prev => ({ ...prev, handover_date: e.target.value }))}
                  placeholder="e.g., 2025-Q4"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="payment_plan">Payment Plan</Label>
                <Input
                  id="payment_plan"
                  value={formData.payment_plan}
                  onChange={(e) => setFormData(prev => ({ ...prev, payment_plan: e.target.value }))}
                  placeholder="e.g., 60/40"
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="notes">Notes</Label>
              <Textarea
                id="notes"
                value={formData.notes}
                onChange={(e) => setFormData(prev => ({ ...prev, notes: e.target.value }))}
                placeholder="Additional notes about this property..."
                rows={3}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>
              {editingProperty ? 'Update' : 'Add'} Property
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default Properties;
