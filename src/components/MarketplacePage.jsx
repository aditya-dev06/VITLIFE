import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Bookmark,
  Camera,
  CheckCircle2,
  Flag,
  Link2,
  Lock,
  MapPin,
  MessageSquare,
  Package,
  Phone,
  Plus,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { useTheme } from './theme-provider';
import { useConfirm } from '../hooks/useConfirm';
import { compressImageToFile, compressImageToDataUrl, formatFileSize } from '../utils/imageCompression';
import './MarketplacePage.css';

const SAVED_STORAGE_KEY = 'vitlife_mp_saved_v1';

const CATEGORIES = [
  'All Items',
  'Electronics & Tech',
  'Textbooks & PYQs',
  'Bicycles & Mobility',
  'Lab Coats & Aprons',
  'Hostel & Room Essentials',
  'Snacks & Food',
  'Sports & Fitness'
];

const SAMPLE_IMAGE_PRESETS = [
  { label: 'Calculator', url: 'https://images.unsplash.com/photo-1594980596870-8aa52a78d8cd?w=600&auto=format&fit=crop&q=80' },
  { label: 'Bicycle', url: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=600&auto=format&fit=crop&q=80' },
  { label: 'Lab Coat', url: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80' },
  { label: 'Textbook', url: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80' },
  { label: 'Mattress', url: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=600&auto=format&fit=crop&q=80' },
  { label: 'Monitor', url: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600&auto=format&fit=crop&q=80' },
  { label: 'Snacks & Food', url: 'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=600&auto=format&fit=crop&q=80' }
];

const FALLBACK_IMAGE_DATA_URI =
  "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='640' height='400' viewBox='0 0 640 400'><rect width='640' height='400' fill='%2318181b'/><rect x='260' y='140' width='120' height='88' rx='10' fill='none' stroke='%2352525b' stroke-width='3'/><circle cx='294' cy='170' r='9' fill='%2352525b'/><path d='M270 214l34-30 24 21 19-15 23 24z' fill='%233f3f46'/><text x='320' y='268' fill='%2371717a' font-family='sans-serif' font-size='15' text-anchor='middle'>Image unavailable</text></svg>";

const INITIAL_SEED_ITEMS = [
  {
    id: 'm7',
    title: 'Maggi 12-Pack Family Pack + Cup Noodles Combo',
    category: 'Snacks & Food',
    price: 140,
    condition: 'Like New',
    description: 'Unopened sealed Maggi 12-pack instant noodles + 2 Cup Noodles (Masala). Perfect late night study session hostel snack.',
    sellerName: 'Siddharth Jain',
    sellerReg: '24BCSE1089',
    hostelLocation: 'Boys Hostel Block 2 - Room 108',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1612929633738-8fe44f7ec841?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T21:00:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm1',
    title: 'Casio FX-991EX ClassWiz Scientific Calculator',
    category: 'Electronics & Tech',
    price: 850,
    condition: 'Like New',
    description: 'Essential for Calculus, Physics & Linear Algebra exams. Barely used, battery included with original protective slipcover.',
    sellerName: 'Aarav Sharma',
    sellerReg: '23BCSE1042',
    hostelLocation: 'Boys Hostel Block 2 - Room 412',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1594980596870-8aa52a78d8cd?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T18:00:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm2',
    title: 'Hero Sprint 21-Speed Gear Bicycle (Red/Black)',
    category: 'Bicycles & Mobility',
    price: 3200,
    condition: 'Good Condition',
    description: 'Smooth gear shifting, rear luggage carrier installed, dual disc brakes. Perfect for riding from Block 6 to Academic Block.',
    sellerName: 'Rohan Verma',
    sellerReg: '22BCE1098',
    hostelLocation: 'Boys Hostel Block 5 - Room 204',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1485965120184-e220f721d03e?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T16:30:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm3',
    title: 'White Lab Coat (Size L) + Safety Goggles',
    category: 'Lab Coats & Aprons',
    price: 250,
    condition: 'Like New',
    description: 'Clean, ironed white lab coat required for Chemistry & Physics lab sessions. Includes clear safety goggles.',
    sellerName: 'Ananya Patel',
    sellerReg: '24BCSE1150',
    hostelLocation: 'Girls Hostel Block 1 - Room 308',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T14:15:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm4',
    title: 'Data Structures & Algorithms in C++ (4th Edition - Mark Allen Weiss)',
    category: 'Textbooks & PYQs',
    price: 450,
    condition: 'Good Condition',
    description: 'Standard reference textbook for CSE 2nd year DSA course. Contains highlighted key algorithms and handwritten notes.',
    sellerName: 'Aditya Kumar',
    sellerReg: '23BCE2041',
    hostelLocation: 'Boys Hostel Block 3 - Room 115',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1544716278-ca5e3f4abd8c?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T12:00:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm5',
    title: 'Single Bed Orthopedic Mattress + Soft Pillow (Coirfit 4 inch)',
    category: 'Hostel & Room Essentials',
    price: 1200,
    condition: 'Like New',
    description: 'Super comfortable 4-inch foam mattress used for 1 semester. No stains, smoke-free room, includes washable cotton mattress cover.',
    sellerName: 'Vikram Singh',
    sellerReg: '22BCE1540',
    hostelLocation: 'Boys Hostel Block 1 - Room 502',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1631049307264-da0ec9d70304?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-03T10:45:00.000Z',
    isVerified: true,
    reportsCount: 0
  },
  {
    id: 'm6',
    title: 'Dell 24-inch FHD IPS Monitor (1080p 75Hz HDMI/VGA)',
    category: 'Electronics & Tech',
    price: 4800,
    condition: 'Like New',
    description: 'Great secondary display for coding, web dev, and movie nights. Includes HDMI cable and power adapter. Zero dead pixels.',
    sellerName: 'Priyesh Mehta',
    sellerReg: '23BCE1002',
    hostelLocation: 'Boys Hostel Block 4 - Room 310',
    contactPhone: '',
    imageUrl: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=600&auto=format&fit=crop&q=80',
    createdAt: '2026-08-02T19:20:00.000Z',
    isVerified: true,
    reportsCount: 0
  }
];

function formatPrice(price) {
  const num = Number(price);
  if (!Number.isFinite(num) || num <= 0) return 'Free';
  return `₹${num.toLocaleString('en-IN')}`;
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const diffMs = Date.now() - date.getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins >= 0 && mins < 1) return 'Just now';
  if (mins >= 1 && mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours >= 1 && hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days >= 1 && days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-IN', { month: 'short', day: 'numeric' });
}

function getInitials(name = '') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'V';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function shortCondition(condition = '') {
  if (condition === 'Good Condition') return 'Good';
  return condition || 'Good';
}

function readSavedIds() {
  try {
    const raw = localStorage.getItem(SAVED_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export default function MarketplacePage({ user, onRequireAuth }) {
  const { theme } = useTheme();
  const { confirm: confirmDialog } = useConfirm();
  const isAuthenticated = Boolean(user && !user.isGuest);

  const [items, setItems] = useState(INITIAL_SEED_ITEMS);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All Items');
  const [selectedCondition, setSelectedCondition] = useState('All');
  const [sortBy, setSortBy] = useState('newest');
  const [hideSold, setHideSold] = useState(false);
  const [showSavedOnly, setShowSavedOnly] = useState(false);
  const [showMineOnly, setShowMineOnly] = useState(false);
  const [savedIds, setSavedIds] = useState(readSavedIds);
  const [showSafetyBanner, setShowSafetyBanner] = useState(false);
  const [showPostModal, setShowPostModal] = useState(false);
  const [selectedItem, setSelectedItem] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  // In-App Direct Message State
  const [activeChatSellerItem, setActiveChatSellerItem] = useState(null);
  const [chatMessageText, setChatMessageText] = useState('');
  const [isSendingChatMessage, setIsSendingChatMessage] = useState(false);

  // Post Form State
  const [formData, setFormData] = useState({
    title: '',
    category: 'Electronics & Tech',
    price: '',
    condition: 'Like New',
    description: '',
    hostelLocation: user?.hostelBlock ? `${user.hostelBlock} - Room ${user.roomNo || ''}` : '',
    contactPhone: user?.phone || '',
    imageUrl: SAMPLE_IMAGE_PRESETS[0].url
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageInputMode, setImageInputMode] = useState('upload');

  const showToast = useCallback((msg, type = 'success') => {
    setToastMessage({ text: msg, type });
    setTimeout(() => setToastMessage(null), 3800);
  }, []);

  const isOwnerOf = useCallback(
    (item) => {
      if (!user || !item) return false;
      if (user.role === 'admin') return true;
      return Boolean(
        user.email &&
          item.sellerEmail &&
          user.email.toLowerCase() === item.sellerEmail.toLowerCase()
      );
    },
    [user]
  );

  // Fetch Items with auth header so signed-in users get contactPhone & owner flags
  const fetchItems = useCallback(async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/marketplace/items', {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.items) && data.items.length > 0) {
          setItems(data.items);
        }
      }
    } catch (err) {
      console.error('Failed to load marketplace items:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchItems();
  }, [fetchItems, user?.email, user?.isGuest]);

  // Close active modal on Escape
  useEffect(() => {
    if (!selectedItem && !showPostModal && !activeChatSellerItem) return;
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (activeChatSellerItem) {
        setActiveChatSellerItem(null);
      } else if (showPostModal) {
        setShowPostModal(false);
      } else if (selectedItem) {
        setSelectedItem(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedItem, showPostModal, activeChatSellerItem]);

  const toggleSaveItem = useCallback((id) => {
    setSavedIds((prev) => {
      const exists = prev.includes(id);
      const next = exists ? prev.filter((x) => x !== id) : [id, ...prev];
      try {
        localStorage.setItem(SAVED_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore storage error */
      }
      return next;
    });
  }, []);

  const savedSet = useMemo(() => new Set(savedIds), [savedIds]);

  const categoryCounts = useMemo(() => {
    const counts = { 'All Items': items.length };
    for (const item of items) {
      counts[item.category] = (counts[item.category] || 0) + 1;
    }
    return counts;
  }, [items]);

  const availableCount = useMemo(
    () => items.filter((item) => !item.isSold).length,
    [items]
  );

  const hasActiveFilters =
    searchQuery.trim() !== '' ||
    selectedCategory !== 'All Items' ||
    selectedCondition !== 'All' ||
    hideSold ||
    showSavedOnly ||
    showMineOnly;

  const resetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('All Items');
    setSelectedCondition('All');
    setHideSold(false);
    setShowSavedOnly(false);
    setShowMineOnly(false);
    setSortBy('newest');
  };

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items
      .filter((item) => {
        if (selectedCategory !== 'All Items' && item.category !== selectedCategory) return false;
        if (selectedCondition !== 'All' && item.condition !== selectedCondition) return false;
        if (hideSold && item.isSold) return false;
        if (showSavedOnly && !savedSet.has(item.id)) return false;
        if (showMineOnly && !isOwnerOf(item)) return false;
        if (q) {
          const hay = `${item.title || ''} ${item.description || ''} ${item.sellerName || ''} ${item.hostelLocation || ''} ${item.category || ''}`.toLowerCase();
          return hay.includes(q);
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return Number(a.price) - Number(b.price);
        if (sortBy === 'price-high') return Number(b.price) - Number(a.price);
        return new Date(b.createdAt) - new Date(a.createdAt);
      });
  }, [items, selectedCategory, selectedCondition, hideSold, showSavedOnly, showMineOnly, savedSet, isOwnerOf, searchQuery, sortBy]);

  const handleOpenPostModal = () => {
    if (!isAuthenticated) {
      showToast('Please sign in to post a marketplace listing.', 'info');
      onRequireAuth && onRequireAuth();
      return;
    }
    setShowPostModal(true);
  };

  const handleOpenInAppChat = (item) => {
    if (!isAuthenticated) {
      showToast('Please sign in with your VIT email to message sellers.', 'error');
      onRequireAuth && onRequireAuth();
      return;
    }
    setSelectedItem(null);
    setActiveChatSellerItem(item);
    const firstName = String(item.sellerName || 'there').split(' ')[0];
    setChatMessageText(
      `Hi ${firstName}, is "${item.title}" still available for ${formatPrice(item.price)}?`
    );
  };

  const handleSendInAppChatMessage = async (e) => {
    e.preventDefault();
    if (!chatMessageText.trim() || !activeChatSellerItem) return;
    if (!isAuthenticated) {
      showToast('Please sign in to send messages.', 'error');
      onRequireAuth && onRequireAuth();
      return;
    }

    setIsSendingChatMessage(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const itemRefText = `[Item Inquiry: ${activeChatSellerItem.title} | ${formatPrice(activeChatSellerItem.price)}]\nSeller: ${activeChatSellerItem.sellerName} (${activeChatSellerItem.hostelLocation})\n\n${chatMessageText}`;

      const extractReg = (em) => {
        if (!em) return '';
        const parts = em.split('@')[0].split('.');
        return (parts.length >= 2 ? parts[1] : parts[0]).toUpperCase();
      };
      const userReg = (user.registrationNumber || user.regNo || extractReg(user.email) || 'UNKNOWN').toUpperCase();
      const sellerReg = (
        activeChatSellerItem.sellerReg ||
        extractReg(activeChatSellerItem.sellerEmail) ||
        String(activeChatSellerItem.sellerName || 'SELLER').replace(/\s+/g, '')
      ).toUpperCase();
      const dmChannelId = ('dm_' + [userReg, sellerReg].sort().join('_')).toLowerCase();

      const res = await fetch('/api/chat/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          channel: dmChannelId,
          content: itemRefText,
          authorName: user.name || user.email?.split('@')[0] || 'VITian',
          authorRole: user.role || 'Student',
          marketplaceItem: {
            id: activeChatSellerItem.id,
            title: activeChatSellerItem.title,
            price: activeChatSellerItem.price,
            imageUrl: activeChatSellerItem.imageUrl,
            sellerName: activeChatSellerItem.sellerName,
            hostelLocation: activeChatSellerItem.hostelLocation
          }
        })
      });

      const data = await res.json();
      if (res.ok && data.success !== false) {
        showToast(`Message sent to ${activeChatSellerItem.sellerName}. Check your DMs in Student Chats.`);
        setActiveChatSellerItem(null);
        setChatMessageText('');
      } else {
        showToast(data.error || 'Failed to send message.', 'error');
      }
    } catch (err) {
      console.error('Failed to send in-app message:', err);
      showToast('Network error sending message. Please try again.', 'error');
    } finally {
      setIsSendingChatMessage(false);
    }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WEBP).', 'error');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Image file size must be less than 10MB.', 'error');
      return;
    }

    setUploadingImage(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const compressed = await compressImageToFile(file, {
        maxDim: 1280,
        quality: 0.78,
        minQuality: 0.45,
        targetBytes: 600_000,
        mimeType: 'image/webp'
      });

      const body = new FormData();
      body.append('image', compressed.file);

      const res = await fetch('/api/upload/image', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body
      });
      const data = await res.json();
      if (res.ok && data.url) {
        setFormData((prev) => ({ ...prev, imageUrl: data.url }));
        showToast(
          compressed.wasCompressed && compressed.savedPercent > 0
            ? `Image compressed & uploaded (${formatFileSize(compressed.originalSize)} → ${formatFileSize(compressed.compressedSize)}, ${compressed.savedPercent}% smaller).`
            : 'Image uploaded successfully.'
        );
      } else {
        const fallback = await compressImageToDataUrl(compressed.file, {
          maxDim: 1024,
          quality: 0.72,
          targetBytes: 350_000,
          mimeType: 'image/jpeg'
        });
        setFormData((prev) => ({ ...prev, imageUrl: fallback.dataUrl }));
        showToast('Image compressed & attached locally.');
      }
    } catch {
      try {
        const fallback = await compressImageToDataUrl(file, {
          maxDim: 1024,
          quality: 0.72,
          targetBytes: 350_000,
          mimeType: 'image/jpeg'
        });
        setFormData((prev) => ({ ...prev, imageUrl: fallback.dataUrl }));
        showToast('Image compressed & attached locally.');
      } catch {
        showToast('Could not process image. Please try another file.', 'error');
      }
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmitItem = async (e) => {
    e.preventDefault();
    if (!isAuthenticated) {
      showToast('Please sign in with your VIT email to list an item.', 'error');
      onRequireAuth && onRequireAuth();
      return;
    }
    if (!formData.title.trim() || formData.title.trim().length < 3) {
      showToast('Title must be at least 3 characters.', 'error');
      return;
    }
    if (formData.price === '' || Number(formData.price) < 0) {
      showToast('Please enter a valid price.', 'error');
      return;
    }
    if (!formData.description.trim() || formData.description.trim().length < 10) {
      showToast('Description must be at least 10 characters.', 'error');
      return;
    }
    if (!formData.hostelLocation.trim()) {
      showToast('Please enter your Hostel Block & Room Number.', 'error');
      return;
    }
    if (!formData.contactPhone.trim()) {
      showToast('Please enter a contact phone number.', 'error');
      return;
    }

    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch('/api/marketplace/items', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Your item is now live.');
        setShowPostModal(false);
        setFormData({
          title: '',
          category: 'Electronics & Tech',
          price: '',
          condition: 'Like New',
          description: '',
          hostelLocation: user?.hostelBlock ? `${user.hostelBlock} - Room ${user.roomNo || ''}` : '',
          contactPhone: user?.phone || '',
          imageUrl: SAMPLE_IMAGE_PRESETS[0].url
        });
        fetchItems();
      } else {
        showToast(data.error || 'Failed to list item.', 'error');
      }
    } catch {
      showToast('Network error while creating listing.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteItem = async (id) => {
    const ok = await confirmDialog({
      title: 'Delete Listing',
      message: 'Are you sure you want to permanently remove this listing?',
      confirmLabel: 'Delete',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/marketplace/items/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (res.ok) {
        showToast('Listing removed.');
        setItems((prev) => prev.filter((i) => i.id !== id));
        setSelectedItem((curr) => (curr?.id === id ? null : curr));
      } else {
        showToast(data.error || 'Could not delete item.', 'error');
      }
    } catch {
      showToast('Network error while deleting item.', 'error');
    }
  };

  const handleToggleSold = async (item) => {
    try {
      const token = localStorage.getItem('ds_ai_token');
      const nextSold = !item.isSold;
      const res = await fetch(`/api/marketplace/items/${item.id}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ isSold: nextSold })
      });
      const data = await res.json();
      if (res.ok) {
        setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, isSold: nextSold } : i)));
        setSelectedItem((curr) => (curr?.id === item.id ? { ...curr, isSold: nextSold } : curr));
        showToast(nextSold ? 'Marked as sold.' : 'Marked as available again.');
      } else {
        showToast(data.error || 'Could not update listing.', 'error');
      }
    } catch {
      showToast('Network error updating listing.', 'error');
    }
  };

  const handleReportItem = async (id) => {
    if (!isAuthenticated) {
      showToast('Please sign in to report a listing.', 'error');
      onRequireAuth && onRequireAuth();
      return;
    }
    try {
      const token = localStorage.getItem('ds_ai_token');
      const res = await fetch(`/api/marketplace/items/${id}/report`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        showToast('Listing reported for review.');
      } else {
        showToast(data.error || 'Could not submit report.', 'error');
      }
    } catch {
      showToast('Failed to report listing.', 'error');
    }
  };

  const renderDetailContactActions = (item) => {
    const cleanPhone = String(item.contactPhone || '').replace(/[^0-9]/g, '');
    const hasPhone = cleanPhone.length >= 10 && isAuthenticated;
    const whatsappUrl = hasPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(
          `Hi ${item.sellerName}, I am interested in "${item.title}" listed on VIT Life for ${formatPrice(item.price)}. Is it still available?`
        )}`
      : '';

    return (
      <div className="mp-detail-actions">
        <button
          type="button"
          className="mp-btn-primary"
          disabled={Boolean(item.isSold)}
          onClick={() => handleOpenInAppChat(item)}
        >
          <MessageSquare size={15} strokeWidth={1.9} />
          <span>{item.isSold ? 'Item Sold' : 'Message Seller in App'}</span>
        </button>

        {isAuthenticated ? (
          hasPhone && (
            <div className="mp-detail-contact-row">
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mp-btn-secondary"
              >
                <MessageSquare size={14} strokeWidth={1.8} />
                <span>WhatsApp</span>
              </a>
              <a href={`tel:${item.contactPhone}`} className="mp-btn-secondary">
                <Phone size={14} strokeWidth={1.8} />
                <span>Call</span>
              </a>
            </div>
          )
        ) : (
          <button
            type="button"
            className="mp-btn-secondary"
            onClick={() => {
              setSelectedItem(null);
              onRequireAuth && onRequireAuth();
            }}
          >
            <Lock size={14} strokeWidth={1.8} />
            <span>Sign in to view WhatsApp &amp; Phone</span>
          </button>
        )}

        <div className="mp-detail-util-row">
          <button
            type="button"
            className={`mp-btn-ghost ${savedSet.has(item.id) ? 'is-saved' : ''}`}
            onClick={() => toggleSaveItem(item.id)}
          >
            <Bookmark
              size={14}
              strokeWidth={1.85}
              fill={savedSet.has(item.id) ? 'currentColor' : 'none'}
            />
            <span>{savedSet.has(item.id) ? 'Saved' : 'Save'}</span>
          </button>
          <button
            type="button"
            className="mp-btn-ghost"
            onClick={() => handleReportItem(item.id)}
          >
            <Flag size={14} strokeWidth={1.85} />
            <span>Report</span>
          </button>
        </div>

        {isOwnerOf(item) && (
          <div className="mp-detail-owner-row">
            <button
              type="button"
              className="mp-btn-secondary"
              onClick={() => handleToggleSold(item)}
            >
              {item.isSold ? 'Reopen Listing' : 'Mark as Sold'}
            </button>
            <button
              type="button"
              className="mp-btn-danger"
              onClick={() => handleDeleteItem(item.id)}
            >
              <Trash2 size={14} strokeWidth={1.85} />
              <span>Delete</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`marketplace-container ${theme === 'light' ? 'theme-light' : ''}`}>
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            className={`mp-toast ${toastMessage.type === 'error' ? 'is-error' : ''}`}
            role="status"
          >
            {toastMessage.text}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Compact Editorial Header */}
      <header className="mp-header">
        <div className="mp-header-text">
          <h1 className="mp-title">Buy &amp; Sell</h1>
          <p className="mp-subtitle">
            {availableCount} active {availableCount === 1 ? 'listing' : 'listings'} · Verified VIT Bhopal campus trade
          </p>
        </div>

        <div className="mp-header-actions">
          <button
            type="button"
            className={`mp-btn-secondary ${showSafetyBanner ? 'is-active' : ''}`}
            onClick={() => setShowSafetyBanner((v) => !v)}
          >
            <ShieldCheck size={15} strokeWidth={1.85} />
            <span>Safety Guide</span>
          </button>
          <button type="button" className="mp-btn-primary" onClick={handleOpenPostModal}>
            <Plus size={16} strokeWidth={2.2} />
            <span>Sell an Item</span>
          </button>
        </div>
      </header>

      {/* Collapsible Safety Strip (hidden by default so listings sit above the fold) */}
      <AnimatePresence initial={false}>
        {showSafetyBanner && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="mp-safety-strip"
          >
            <div className="mp-safety-grid">
              <div className="mp-safety-item">
                <MapPin size={14} strokeWidth={1.85} />
                <span>
                  <strong>Meet on campus:</strong> Inspect items at Abhivyakti, Canteen, or Academic Block.
                </span>
              </div>
              <div className="mp-safety-item">
                <ShieldCheck size={14} strokeWidth={1.85} />
                <span>
                  <strong>No advance UPI:</strong> Pay only after physically checking the item.
                </span>
              </div>
              <div className="mp-safety-item">
                <CheckCircle2 size={14} strokeWidth={1.85} />
                <span>
                  <strong>Verified peers:</strong> Listings are tied to authenticated VIT Bhopal accounts.
                </span>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Streamlined Search & Filter Bar */}
      <section className="mp-controls" aria-label="Marketplace filters">
        <div className="mp-controls-row">
          <div className="mp-search-wrap">
            <Search className="mp-search-icon" size={16} strokeWidth={1.85} />
            <input
              type="text"
              className="mp-search-input"
              placeholder="Search items, seller, hostel block..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="mp-search-clear"
                aria-label="Clear search"
                onClick={() => setSearchQuery('')}
              >
                <X size={14} strokeWidth={2} />
              </button>
            )}
          </div>

          <div className="mp-selects">
            <select
              className="mp-select"
              aria-label="Filter by condition"
              value={selectedCondition}
              onChange={(e) => setSelectedCondition(e.target.value)}
            >
              <option value="All">All Conditions</option>
              <option value="Like New">Like New</option>
              <option value="Good Condition">Good Condition</option>
              <option value="Fair">Fair</option>
            </select>

            <select
              className="mp-select"
              aria-label="Sort listings"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="newest">Newest</option>
              <option value="price-low">Price: Low → High</option>
              <option value="price-high">Price: High → Low</option>
            </select>
          </div>

          <div className="mp-quick-toggles">
            <button
              type="button"
              className={`mp-toggle-chip ${hideSold ? 'is-active' : ''}`}
              onClick={() => setHideSold((v) => !v)}
            >
              Hide Sold
            </button>
            <button
              type="button"
              className={`mp-toggle-chip ${showSavedOnly ? 'is-active' : ''}`}
              onClick={() => setShowSavedOnly((v) => !v)}
            >
              <Bookmark size={12} strokeWidth={2} fill={showSavedOnly ? 'currentColor' : 'none'} />
              <span>Saved{savedIds.length > 0 ? ` (${savedIds.length})` : ''}</span>
            </button>
            {isAuthenticated && (
              <button
                type="button"
                className={`mp-toggle-chip ${showMineOnly ? 'is-active' : ''}`}
                onClick={() => setShowMineOnly((v) => !v)}
              >
                My Listings
              </button>
            )}
          </div>
        </div>

        {/* Category Pills with Live Counts */}
        <div className="mp-categories" role="tablist" aria-label="Item categories">
          {CATEGORIES.map((cat) => {
            const count = categoryCounts[cat] || 0;
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                className={`mp-category-pill ${active ? 'is-active' : ''}`}
                onClick={() => setSelectedCategory(cat)}
              >
                <span>{cat}</span>
                <span className="mp-pill-count">{count}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Meta Count / Reset Row */}
      <div className="mp-meta-row">
        <span className="mp-meta-count">
          Showing {filteredItems.length} of {items.length} {items.length === 1 ? 'listing' : 'listings'}
        </span>
        {hasActiveFilters && (
          <button type="button" className="mp-reset-btn" onClick={resetFilters}>
            <RotateCcw size={12} strokeWidth={2} />
            <span>Reset filters</span>
          </button>
        )}
      </div>

      {/* Product Grid */}
      {loading && items.length === 0 ? (
        <div className="mp-grid">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <div key={n} className="mp-skeleton-card" />
          ))}
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="mp-empty-state">
          <Package size={32} strokeWidth={1.5} />
          <h3>No listings match your filters</h3>
          <p>
            {showSavedOnly
              ? 'Save items with the bookmark icon to keep track of them here.'
              : 'Try broadening your search or be the first to list an item for fellow VITians.'}
          </p>
          <div className="mp-empty-actions">
            {hasActiveFilters && (
              <button type="button" className="mp-btn-secondary" onClick={resetFilters}>
                Reset filters
              </button>
            )}
            <button type="button" className="mp-btn-primary" onClick={handleOpenPostModal}>
              <Plus size={15} strokeWidth={2.2} />
              <span>Sell an Item</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="mp-grid">
          {filteredItems.map((item) => {
            const owner = isOwnerOf(item);
            const isSaved = savedSet.has(item.id);
            return (
              <article
                key={item.id}
                className={`marketplace-card mp-card ${item.isSold ? 'is-sold' : ''}`}
                onClick={() => setSelectedItem(item)}
                tabIndex={0}
                role="button"
                aria-label={`View details for ${item.title}`}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setSelectedItem(item);
                  }
                }}
              >
                <div className="mp-card-media">
                  <img
                    src={item.imageUrl || FALLBACK_IMAGE_DATA_URI}
                    alt={item.title}
                    className="mp-card-img"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src = FALLBACK_IMAGE_DATA_URI;
                    }}
                  />
                  <span className="mp-condition-pill">{shortCondition(item.condition)}</span>
                  <button
                    type="button"
                    className={`mp-save-btn ${isSaved ? 'is-saved' : ''}`}
                    aria-label={isSaved ? 'Remove from saved' : 'Save listing'}
                    title={isSaved ? 'Saved' : 'Save listing'}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleSaveItem(item.id);
                    }}
                  >
                    <Bookmark size={14} strokeWidth={2} fill={isSaved ? 'currentColor' : 'none'} />
                  </button>
                  {item.isSold && <span className="mp-sold-overlay">SOLD</span>}
                </div>

                <div className="mp-card-body">
                  <div className="mp-card-top">
                    <span className="mp-card-category">{item.category}</span>
                    <span className="mp-card-time">{formatRelativeTime(item.createdAt)}</span>
                  </div>

                  <div className="mp-card-heading">
                    <h3 className="mp-card-title">{item.title}</h3>
                    <span className="mp-card-price">{formatPrice(item.price)}</span>
                  </div>

                  <p className="mp-card-desc">{item.description}</p>

                  <div className="mp-card-seller">
                    <span className="mp-avatar" aria-hidden="true">
                      {getInitials(item.sellerName)}
                    </span>
                    <div className="mp-seller-meta">
                      <span className="mp-seller-name">
                        {item.sellerName}
                        {item.isVerified !== false && (
                          <CheckCircle2 size={12} strokeWidth={2.2} className="mp-verified-icon" title="Verified VIT student" />
                        )}
                      </span>
                      <span className="mp-seller-loc">{item.hostelLocation}</span>
                    </div>
                  </div>

                  <div className="mp-card-footer" onClick={(e) => e.stopPropagation()}>
                    {owner ? (
                      <>
                        <button
                          type="button"
                          className="mp-btn-secondary mp-flex-1"
                          onClick={() => handleToggleSold(item)}
                        >
                          {item.isSold ? 'Reopen' : 'Mark Sold'}
                        </button>
                        <button
                          type="button"
                          className="mp-btn-danger"
                          onClick={() => handleDeleteItem(item.id)}
                          aria-label="Delete listing"
                        >
                          <Trash2 size={14} strokeWidth={1.9} />
                        </button>
                        <button
                          type="button"
                          className="mp-btn-ghost"
                          onClick={() => setSelectedItem(item)}
                        >
                          Details
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="mp-btn-primary mp-flex-1"
                          disabled={Boolean(item.isSold)}
                          onClick={() => handleOpenInAppChat(item)}
                        >
                          <MessageSquare size={14} strokeWidth={1.9} />
                          <span>{item.isSold ? 'Sold' : 'Message'}</span>
                        </button>
                        <button
                          type="button"
                          className="mp-btn-secondary"
                          onClick={() => setSelectedItem(item)}
                        >
                          Details
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Item Detail Quick-View Modal */}
      {selectedItem && (
        <div className="mp-modal-overlay" onClick={() => setSelectedItem(null)}>
          <div
            className="mp-modal-panel mp-detail-modal"
            role="dialog"
            aria-modal="true"
            aria-label={selectedItem.title}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="mp-modal-close mp-detail-close"
              aria-label="Close item details"
              onClick={() => setSelectedItem(null)}
            >
              <X size={18} strokeWidth={2} />
            </button>

            <div className="mp-detail-grid">
              <div className="mp-detail-media">
                <img
                  src={selectedItem.imageUrl || FALLBACK_IMAGE_DATA_URI}
                  alt={selectedItem.title}
                  onError={(e) => {
                    e.currentTarget.onerror = null;
                    e.currentTarget.src = FALLBACK_IMAGE_DATA_URI;
                  }}
                />
                {selectedItem.isSold && <span className="mp-sold-overlay">SOLD</span>}
              </div>

              <div className="mp-detail-info">
                <div className="mp-detail-meta">
                  <span className="mp-card-category">{selectedItem.category}</span>
                  <span className="mp-detail-dot">·</span>
                  <span className="mp-detail-cond">{selectedItem.condition}</span>
                  {selectedItem.createdAt && (
                    <>
                      <span className="mp-detail-dot">·</span>
                      <span className="mp-card-time">{formatRelativeTime(selectedItem.createdAt)}</span>
                    </>
                  )}
                </div>

                <h2 className="mp-detail-title">{selectedItem.title}</h2>
                <div className="mp-detail-price">{formatPrice(selectedItem.price)}</div>

                <p className="mp-detail-desc">{selectedItem.description}</p>

                <div className="mp-detail-seller-box">
                  <span className="mp-avatar mp-avatar-lg" aria-hidden="true">
                    {getInitials(selectedItem.sellerName)}
                  </span>
                  <div className="mp-seller-meta">
                    <span className="mp-seller-name">
                      {selectedItem.sellerName}
                      {selectedItem.isVerified !== false && (
                        <CheckCircle2 size={13} strokeWidth={2.2} className="mp-verified-icon" />
                      )}
                    </span>
                    <span className="mp-seller-loc">
                      <MapPin size={12} strokeWidth={1.8} /> {selectedItem.hostelLocation}
                    </span>
                  </div>
                </div>

                {renderDetailContactActions(selectedItem)}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Post New Listing Modal */}
      {showPostModal && (
        <div className="mp-modal-overlay" onClick={() => setShowPostModal(false)}>
          <div
            className="mp-modal-panel"
            role="dialog"
            aria-modal="true"
            aria-label="List item for sale"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mp-modal-header">
              <h3 className="mp-modal-title">Sell an Item</h3>
              <button
                type="button"
                className="mp-modal-close"
                aria-label="Close modal"
                onClick={() => setShowPostModal(false)}
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <form onSubmit={handleSubmitItem} className="mp-form">
              <div className="mp-form-group">
                <label className="mp-form-label">Item Title *</label>
                <input
                  type="text"
                  className="mp-input"
                  placeholder="e.g., Casio FX-991EX Calculator"
                  value={formData.title}
                  onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                  required
                />
              </div>

              <div className="mp-form-grid-2">
                <div className="mp-form-group">
                  <label className="mp-form-label">Category *</label>
                  <select
                    className="mp-select mp-select-full"
                    value={formData.category}
                    onChange={(e) => setFormData((prev) => ({ ...prev, category: e.target.value }))}
                  >
                    {CATEGORIES.filter((c) => c !== 'All Items').map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="mp-form-group">
                  <label className="mp-form-label">Price (₹) *</label>
                  <input
                    type="number"
                    className="mp-input"
                    placeholder="e.g., 450"
                    min="0"
                    value={formData.price}
                    onChange={(e) => setFormData((prev) => ({ ...prev, price: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="mp-form-grid-2">
                <div className="mp-form-group">
                  <label className="mp-form-label">Condition *</label>
                  <select
                    className="mp-select mp-select-full"
                    value={formData.condition}
                    onChange={(e) => setFormData((prev) => ({ ...prev, condition: e.target.value }))}
                  >
                    <option value="Like New">Like New</option>
                    <option value="Good Condition">Good Condition</option>
                    <option value="Fair">Fair</option>
                  </select>
                </div>

                <div className="mp-form-group">
                  <label className="mp-form-label">Hostel Block &amp; Room *</label>
                  <input
                    type="text"
                    className="mp-input"
                    placeholder="e.g., Block 2 - Room 412"
                    value={formData.hostelLocation}
                    onChange={(e) => setFormData((prev) => ({ ...prev, hostelLocation: e.target.value }))}
                    required
                  />
                </div>
              </div>

              <div className="mp-form-group">
                <label className="mp-form-label">Contact Phone / WhatsApp *</label>
                <input
                  type="text"
                  className="mp-input"
                  placeholder="+919876543210"
                  value={formData.contactPhone}
                  onChange={(e) => setFormData((prev) => ({ ...prev, contactPhone: e.target.value }))}
                  required
                />
              </div>

              <div className="mp-form-group">
                <label className="mp-form-label">Description *</label>
                <textarea
                  className="mp-textarea"
                  rows="3"
                  placeholder="Condition details, included accessories, pickup preference..."
                  value={formData.description}
                  onChange={(e) => setFormData((prev) => ({ ...prev, description: e.target.value }))}
                  required
                />
              </div>

              <div className="mp-form-group">
                <div className="mp-photo-header">
                  <label className="mp-form-label">Item Photo *</label>
                  <div className="mp-mode-switch">
                    <button
                      type="button"
                      className={`mp-mode-btn ${imageInputMode === 'upload' ? 'is-active' : ''}`}
                      onClick={() => setImageInputMode('upload')}
                    >
                      <Upload size={12} strokeWidth={1.9} /> Upload
                    </button>
                    <button
                      type="button"
                      className={`mp-mode-btn ${imageInputMode === 'url' ? 'is-active' : ''}`}
                      onClick={() => setImageInputMode('url')}
                    >
                      <Link2 size={12} strokeWidth={1.9} /> URL
                    </button>
                  </div>
                </div>

                {imageInputMode === 'upload' ? (
                  <div>
                    <input
                      type="file"
                      id="marketplace-file-input"
                      accept="image/*"
                      onChange={handleFileUpload}
                      style={{ display: 'none' }}
                    />
                    <label htmlFor="marketplace-file-input" className="mp-upload-zone">
                      <Camera size={22} strokeWidth={1.6} />
                      <span className="mp-upload-title">
                        {uploadingImage ? 'Uploading image...' : 'Click to upload from device'}
                      </span>
                      <span className="mp-upload-sub">PNG, JPG, WEBP up to 10MB</span>
                    </label>
                  </div>
                ) : (
                  <div>
                    <input
                      type="text"
                      className="mp-input"
                      placeholder="https://..."
                      value={formData.imageUrl}
                      onChange={(e) => setFormData((prev) => ({ ...prev, imageUrl: e.target.value }))}
                    />
                    <div className="mp-presets">
                      {SAMPLE_IMAGE_PRESETS.map((preset) => (
                        <button
                          key={preset.label}
                          type="button"
                          className="mp-preset-chip"
                          onClick={() => setFormData((prev) => ({ ...prev, imageUrl: preset.url }))}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {formData.imageUrl && (
                  <div className="mp-photo-preview">
                    <img
                      src={formData.imageUrl}
                      alt="Preview"
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                    />
                    <div className="mp-photo-preview-text">
                      <div className="mp-photo-preview-title">Photo attached</div>
                      <div className="mp-photo-preview-url">{formData.imageUrl}</div>
                    </div>
                  </div>
                )}
              </div>

              <button type="submit" className="mp-btn-primary mp-submit-btn" disabled={isSubmitting}>
                {isSubmitting ? 'Publishing...' : 'Publish Listing'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* In-App Direct Message Modal */}
      {activeChatSellerItem && (
        <div className="mp-modal-overlay" onClick={() => setActiveChatSellerItem(null)}>
          <div
            className="mp-modal-panel mp-dm-modal"
            role="dialog"
            aria-modal="true"
            aria-label="Message seller"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mp-modal-header">
              <h3 className="mp-modal-title">Message Seller</h3>
              <button
                type="button"
                className="mp-modal-close"
                aria-label="Close modal"
                onClick={() => setActiveChatSellerItem(null)}
              >
                <X size={18} strokeWidth={2} />
              </button>
            </div>

            <div className="mp-dm-item-ref">
              <img
                src={activeChatSellerItem.imageUrl || FALLBACK_IMAGE_DATA_URI}
                alt={activeChatSellerItem.title}
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = FALLBACK_IMAGE_DATA_URI;
                }}
              />
              <div className="mp-dm-item-meta">
                <div className="mp-dm-item-title">{activeChatSellerItem.title}</div>
                <div className="mp-dm-item-sub">
                  {formatPrice(activeChatSellerItem.price)} · {activeChatSellerItem.sellerName}
                </div>
              </div>
            </div>

            <form onSubmit={handleSendInAppChatMessage} className="mp-form">
              <div className="mp-form-group">
                <label className="mp-form-label">Your Message</label>
                <textarea
                  className="mp-textarea"
                  rows="4"
                  value={chatMessageText}
                  onChange={(e) => setChatMessageText(e.target.value)}
                  placeholder="Ask about condition, price, or pickup spot..."
                  required
                />
              </div>

              <div className="mp-dm-actions">
                <button
                  type="button"
                  className="mp-btn-secondary"
                  onClick={() => setActiveChatSellerItem(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="mp-btn-primary mp-flex-1"
                  disabled={isSendingChatMessage}
                >
                  <MessageSquare size={14} strokeWidth={1.9} />
                  <span>{isSendingChatMessage ? 'Sending...' : 'Send Message'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
