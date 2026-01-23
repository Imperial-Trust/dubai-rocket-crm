import { useState } from 'react';
import { AppLayout } from '@/components/layout/AppLayout';
import { mockBrochures } from '@/data/mockData';
import { Brochure, BrochureCategory } from '@/types/crm';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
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
import { Switch } from '@/components/ui/switch';
import {
  FileText,
  Search,
  Plus,
  Star,
  Download,
  Send,
  Edit,
  Trash2,
  Filter,
  Eye,
  File,
  Image,
  Link,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

const categoryLabels: Record<BrochureCategory, string> = {
  offplan: 'Off-Plan',
  ready: 'Ready',
  investment: 'Investment',
  golden_visa: 'Golden Visa',
  developer: 'Developer',
  project: 'Project',
  other: 'Other',
};

const Brochures = () => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [brochures, setBrochures] = useState<Brochure[]>(mockBrochures);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingBrochure, setEditingBrochure] = useState<Brochure | null>(null);
  const [formData, setFormData] = useState({
    title: '',
    description: '',
    category: 'other' as BrochureCategory,
    file_url: '',
    file_type: 'pdf' as 'pdf' | 'image' | 'link',
    is_often_used: false,
  });

  // Filter brochures
  const filteredBrochures = brochures.filter(brochure => {
    const matchesSearch = brochure.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      brochure.description?.toLowerCase().includes(searchQuery.toLowerCase());
    const matchesCategory = categoryFilter === 'all' || brochure.category === categoryFilter;
    return matchesSearch && matchesCategory && brochure.is_active;
  });

  // Often used brochures
  const oftenUsedBrochures = brochures.filter(b => b.is_often_used && b.is_active);

  const handleOpenDialog = (brochure?: Brochure) => {
    if (brochure) {
      setEditingBrochure(brochure);
      setFormData({
        title: brochure.title,
        description: brochure.description || '',
        category: brochure.category,
        file_url: brochure.file_url,
        file_type: brochure.file_type,
        is_often_used: brochure.is_often_used,
      });
    } else {
      setEditingBrochure(null);
      setFormData({
        title: '',
        description: '',
        category: 'other',
        file_url: '',
        file_type: 'pdf',
        is_often_used: false,
      });
    }
    setDialogOpen(true);
  };

  const handleSave = () => {
    if (!formData.title.trim()) {
      toast.error('Title is required');
      return;
    }

    const brochureData: Brochure = {
      id: editingBrochure?.id || `brochure-${Date.now()}`,
      created_at: editingBrochure?.created_at || new Date().toISOString(),
      title: formData.title,
      description: formData.description || undefined,
      category: formData.category,
      file_url: formData.file_url || '/brochures/placeholder.pdf',
      file_type: formData.file_type,
      is_often_used: formData.is_often_used,
      is_active: true,
    };

    if (editingBrochure) {
      setBrochures(prev => prev.map(b => b.id === editingBrochure.id ? brochureData : b));
      toast.success('Brochure updated successfully');
    } else {
      setBrochures(prev => [brochureData, ...prev]);
      toast.success('Brochure added successfully');
    }

    setDialogOpen(false);
  };

  const handleDelete = (brochureId: string) => {
    setBrochures(prev => prev.map(b => b.id === brochureId ? { ...b, is_active: false } : b));
    toast.success('Brochure deleted');
  };

  const handleSendBrochure = (brochure: Brochure) => {
    toast.success(`Ready to send: ${brochure.title}`, {
      description: 'Select a lead to send this brochure via WhatsApp',
    });
  };

  const toggleOftenUsed = (brochureId: string) => {
    setBrochures(prev => prev.map(b => 
      b.id === brochureId ? { ...b, is_often_used: !b.is_often_used } : b
    ));
  };

  const FileIcon = ({ type }: { type: string }) => {
    if (type === 'image') return <Image className="h-5 w-5" />;
    if (type === 'link') return <Link className="h-5 w-5" />;
    return <File className="h-5 w-5" />;
  };

  return (
    <AppLayout>
      <div className="space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
              <FileText className="h-6 w-6" />
              Brochures
            </h1>
            <p className="text-muted-foreground mt-1">
              Manage and send property brochures to leads
            </p>
          </div>
          <Button onClick={() => handleOpenDialog()}>
            <Plus className="h-4 w-4 mr-2" />
            Add Brochure
          </Button>
        </div>

        {/* Often Used Section */}
        {oftenUsedBrochures.length > 0 && (
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-sm font-medium flex items-center gap-2">
                <Star className="h-4 w-4 text-warning fill-warning" />
                Often Used
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex flex-wrap gap-2">
                {oftenUsedBrochures.map(brochure => (
                  <Button
                    key={brochure.id}
                    variant="outline"
                    size="sm"
                    className="gap-2"
                    onClick={() => handleSendBrochure(brochure)}
                  >
                    <FileIcon type={brochure.file_type} />
                    {brochure.title}
                    <Send className="h-3 w-3" />
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search brochures..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9"
            />
          </div>
          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-[180px]">
              <Filter className="h-4 w-4 mr-2" />
              <SelectValue placeholder="Category" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Categories</SelectItem>
              {Object.entries(categoryLabels).map(([value, label]) => (
                <SelectItem key={value} value={value}>{label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Brochures Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredBrochures.map(brochure => (
            <Card key={brochure.id} className="overflow-hidden group">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-2">
                    <div className={cn(
                      'w-10 h-10 rounded-lg flex items-center justify-center',
                      brochure.file_type === 'pdf' && 'bg-destructive/10 text-destructive',
                      brochure.file_type === 'image' && 'bg-info/10 text-info',
                      brochure.file_type === 'link' && 'bg-accent/10 text-accent',
                    )}>
                      <FileIcon type={brochure.file_type} />
                    </div>
                    <div>
                      <CardTitle className="text-sm line-clamp-1">{brochure.title}</CardTitle>
                      <Badge variant="outline" className="text-xs mt-1">
                        {categoryLabels[brochure.category]}
                      </Badge>
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => toggleOftenUsed(brochure.id)}
                  >
                    <Star className={cn(
                      'h-4 w-4',
                      brochure.is_often_used && 'fill-warning text-warning'
                    )} />
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                {brochure.description && (
                  <p className="text-sm text-muted-foreground line-clamp-2 mb-3">
                    {brochure.description}
                  </p>
                )}
                
                {/* Actions */}
                <div className="flex items-center gap-2 pt-3 border-t">
                  <Button 
                    variant="default" 
                    size="sm" 
                    className="flex-1"
                    onClick={() => handleSendBrochure(brochure)}
                  >
                    <Send className="h-4 w-4 mr-1" />
                    Send
                  </Button>
                  <Button 
                    variant="outline" 
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => toast.info('Preview opening...')}
                  >
                    <Eye className="h-4 w-4" />
                  </Button>
                  <Button 
                    variant="outline" 
                    size="icon"
                    className="h-8 w-8"
                    onClick={() => handleOpenDialog(brochure)}
                  >
                    <Edit className="h-4 w-4" />
                  </Button>
                  <Button 
                    variant="outline" 
                    size="icon"
                    className="h-8 w-8 text-destructive hover:text-destructive"
                    onClick={() => handleDelete(brochure.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>

        {filteredBrochures.length === 0 && (
          <div className="text-center py-12">
            <FileText className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
            <p className="text-muted-foreground">No brochures found</p>
            <Button variant="outline" className="mt-4" onClick={() => handleOpenDialog()}>
              <Plus className="h-4 w-4 mr-2" />
              Add your first brochure
            </Button>
          </div>
        )}
      </div>

      {/* Add/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>
              {editingBrochure ? 'Edit Brochure' : 'Add Brochure'}
            </DialogTitle>
            <DialogDescription>
              {editingBrochure ? 'Update brochure details' : 'Add a new brochure to your library'}
            </DialogDescription>
          </DialogHeader>
          
          <div className="space-y-4 pt-4">
            <div className="space-y-2">
              <Label htmlFor="title">Title *</Label>
              <Input
                id="title"
                value={formData.title}
                onChange={(e) => setFormData(prev => ({ ...prev, title: e.target.value }))}
                placeholder="e.g., Palm Jumeirah Villas 2024"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="description">Description</Label>
              <Textarea
                id="description"
                value={formData.description}
                onChange={(e) => setFormData(prev => ({ ...prev, description: e.target.value }))}
                placeholder="Brief description of this brochure..."
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Category</Label>
                <Select 
                  value={formData.category} 
                  onValueChange={(value: BrochureCategory) => setFormData(prev => ({ ...prev, category: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(categoryLabels).map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>File Type</Label>
                <Select 
                  value={formData.file_type} 
                  onValueChange={(value: 'pdf' | 'image' | 'link') => setFormData(prev => ({ ...prev, file_type: value }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pdf">PDF</SelectItem>
                    <SelectItem value="image">Image</SelectItem>
                    <SelectItem value="link">Link</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="file_url">File URL</Label>
              <Input
                id="file_url"
                value={formData.file_url}
                onChange={(e) => setFormData(prev => ({ ...prev, file_url: e.target.value }))}
                placeholder="https://..."
              />
            </div>
            <div className="flex items-center justify-between">
              <Label htmlFor="is_often_used">Mark as often used</Label>
              <Switch
                id="is_often_used"
                checked={formData.is_often_used}
                onCheckedChange={(checked) => setFormData(prev => ({ ...prev, is_often_used: checked }))}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleSave}>
              {editingBrochure ? 'Update' : 'Add'} Brochure
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppLayout>
  );
};

export default Brochures;
