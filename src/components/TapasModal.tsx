'use client';

import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ZoomIn, ZoomOut, RotateCcw, ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, Globe, Flag, Map, MessageCircle, Send, ArrowUp } from 'lucide-react';
import { isValidUrl } from '@/utils/telegramInstantView';

interface TapasItem {
  id: string;
  name: string;
  category: 'internacionales' | 'nacionales' | 'provinciales';
  url: string;
  coverUrl: string;
  countryOrRegion: string;
  date: string;
  order?: number;
}

const CATEGORY_CHUNKS: Record<'internacionales' | 'nacionales' | 'provinciales', number[]> = {
  internacionales: [0, 1],
  nacionales: [0, 1, 2, 3, 4],
  provinciales: [1, 2],
};

// If an img.kiosko.net/YYYY/MM/DD/... image isn't published yet for today, step back 1 day (up to 2 times)
function handleKioskoImageError(e: React.SyntheticEvent<HTMLImageElement>) {
  const img = e.currentTarget;
  const retries = Number(img.dataset.kioskoRetry || '0');
  if (retries >= 2) return;
  const match = img.src.match(/^(https:\/\/img\.kiosko\.net\/)(\d{4})\/(\d{2})\/(\d{2})(\/.+)$/i);
  if (!match) return;
  const [, prefix, yyyy, mm, dd, suffix] = match;
  const prev = new Date(Date.UTC(Number(yyyy), Number(mm) - 1, Number(dd) - 1));
  const nextUrl = `${prefix}${prev.getUTCFullYear()}/${String(prev.getUTCMonth() + 1).padStart(2, '0')}/${String(prev.getUTCDate()).padStart(2, '0')}${suffix}`;
  img.dataset.kioskoRetry = String(retries + 1);
  img.src = nextUrl;
}

function isPdfCoverUrl(url?: string): boolean {
  if (!url) return false;
  return /\.pdf(?:$|[?#&%])/i.test(decodeURIComponent(url));
}

let pdfJsLoadPromise: Promise<any> | null = null;
function loadPdfJs(): Promise<any> {
  if (typeof window === 'undefined') return Promise.resolve(null);
  if ((window as any).pdfjsLib) return Promise.resolve((window as any).pdfjsLib);
  if (pdfJsLoadPromise) return pdfJsLoadPromise;
  pdfJsLoadPromise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
    script.async = true;
    script.onload = () => {
      const lib = (window as any).pdfjsLib;
      if (lib) {
        lib.GlobalWorkerOptions.workerSrc =
          'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        resolve(lib);
      } else {
        reject(new Error('pdfjsLib unavailable'));
      }
    };
    script.onerror = () => reject(new Error('Failed to load pdf.js'));
    document.head.appendChild(script);
  });
  return pdfJsLoadPromise;
}

async function renderPdfFirstPageToJpg(pdfUrl: string): Promise<{ objectUrl: string; blob: Blob } | null> {
  let pdf: any = null;
  try {
    const pdfjsLib = await loadPdfJs();
    if (!pdfjsLib) return null;
    // disableStream + disableAutoFetch fuerza Range Requests (HTTP 206): solo descarga la Página 1, no todo el PDF
    const loadingTask = pdfjsLib.getDocument({
      url: pdfUrl,
      disableAutoFetch: true,
      disableStream: true,
      rangeChunkSize: 65536,
    });
    pdf = await loadingTask.promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 1.5 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport }).promise;
    const blob: Blob | null = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) return null;
    return { objectUrl: URL.createObjectURL(blob), blob };
  } catch (err) {
    console.warn('PDF cover render warning:', err);
    return null;
  } finally {
    try {
      if (pdf) await pdf.destroy();
    } catch {
      // ignore cleanup errors
    }
  }
}

interface TapasModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function TapasModal({ isOpen, onClose }: TapasModalProps) {
  const [loadingCategories, setLoadingCategories] = useState<Record<string, boolean>>({});
  const loadedCategoriesRef = useRef<Set<string>>(new Set());
  const [data, setData] = useState<{
    internacionales: TapasItem[];
    nacionales: TapasItem[];
    provinciales: TapasItem[];
  }>({ internacionales: [], nacionales: [], provinciales: [] });

  const [activeCategory, setActiveCategory] = useState<'internacionales' | 'nacionales' | 'provinciales'>('internacionales');
  const [selectedItemIndex, setSelectedItemIndex] = useState<number | null>(null);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [pdfJpgMap, setPdfJpgMap] = useState<Record<string, { objectUrl: string; blob: Blob }>>({});
  const pdfRequestedRef = useRef<Set<string>>(new Set());
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  
  // Zoom & Pan state for the detail viewer
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });
  const imageRef = useRef<HTMLImageElement>(null);

  // Lazy-fetch only the active category in small Worker-safe chunks (keeps each Worker call < 3 ms CPU)
  useEffect(() => {
    if (!isOpen) return;
    if (loadedCategoriesRef.current.has(activeCategory)) return;

    loadedCategoriesRef.current.add(activeCategory);
    setLoadingCategories(prev => ({ ...prev, [activeCategory]: true }));

    const chunks = CATEGORY_CHUNKS[activeCategory];
    let pending = chunks.length;

    chunks.forEach((chunk) => {
      fetch(`/api/tapas?category=${activeCategory}&chunk=${chunk}`)
        .then(res => (res.ok ? res.json() : null))
        .then(json => {
          if (json && Array.isArray(json.items) && json.items.length > 0) {
            setData(prev => {
              const byId: Record<string, TapasItem> = {};
              prev[activeCategory].forEach(it => { byId[it.id] = it; });
              (json.items as TapasItem[]).forEach(it => { byId[it.id] = it; });
              const merged = Object.values(byId).sort(
                (a, b) => (a.order ?? 999) - (b.order ?? 999)
              );
              return { ...prev, [activeCategory]: merged };
            });
          }
        })
        .catch(err => {
          console.error(`Error fetching tapas (${activeCategory} chunk ${chunk}):`, err);
        })
        .finally(() => {
          pending -= 1;
          if (pending <= 0) {
            setLoadingCategories(prev => ({ ...prev, [activeCategory]: false }));
          }
        });
    });
  }, [isOpen, activeCategory]);

  const currentList = data[activeCategory] || [];
  const loading = Boolean(loadingCategories[activeCategory]) && currentList.length === 0;
  const selectedItem = selectedItemIndex !== null ? currentList[selectedItemIndex] : null;

  // Render Page 1 of any PDF front-page edition (e.g. El Día Bolivia) into a real JPG automatically
  useEffect(() => {
    if (!isOpen) return;
    currentList.forEach((item) => {
      if (isPdfCoverUrl(item.coverUrl) && !pdfRequestedRef.current.has(item.id)) {
        pdfRequestedRef.current.add(item.id);
        renderPdfFirstPageToJpg(item.coverUrl).then((rendered) => {
          if (rendered) {
            setPdfJpgMap((prev) => ({ ...prev, [item.id]: rendered }));
          }
        });
      }
    });
  }, [isOpen, currentList]);

  const getDisplayCoverUrl = (item: TapasItem | null) => {
    if (!item) return '';
    if (pdfJpgMap[item.id]) return pdfJpgMap[item.id].objectUrl;
    return item.coverUrl;
  };

  // Reset zoom & pan when switching selected newspaper
  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, [selectedItemIndex, activeCategory]);

  // Reset vertical scroll to top when switching category or opening modal
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTo({ top: 0, behavior: 'auto' });
    }
    setShowBackToTop(false);
  }, [activeCategory, isOpen]);

  const handleScrollToTop = () => {
    scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Keyboard navigation & zoom
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (selectedItemIndex !== null) {
        if (e.key === 'ArrowRight') {
          setSelectedItemIndex(prev => (prev !== null && prev < currentList.length - 1) ? prev + 1 : 0);
        } else if (e.key === 'ArrowLeft') {
          setSelectedItemIndex(prev => (prev !== null && prev > 0) ? prev - 1 : currentList.length - 1);
        } else if (e.key === 'Escape') {
          setSelectedItemIndex(null);
        } else if (e.key === '+' || e.key === '=') {
          handleZoomIn();
        } else if (e.key === '-') {
          handleZoomOut();
        }
      } else {
        if (e.key === 'Escape') {
          onClose();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedItemIndex, currentList]);

  // Zoom handlers
  const handleZoomIn = () => setZoom(prev => Math.min(prev + 0.25, 4));
  const handleZoomOut = () => {
    setZoom(prev => {
      const nextZoom = Math.max(prev - 0.25, 1);
      if (nextZoom === 1) setPan({ x: 0, y: 0 }); // Center if zoom is back to 1
      return nextZoom;
    });
  };
  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Mouse pan drag logic
  const handleMouseDown = (e: React.MouseEvent) => {
    if (zoom <= 1) return;
    e.preventDefault();
    setIsDragging(true);
    dragStart.current = { x: e.clientX - pan.x, y: e.clientY - pan.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setPan({
      x: e.clientX - dragStart.current.x,
      y: e.clientY - dragStart.current.y
    });
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  // Touch pan logic for mobile
  const handleTouchStart = (e: React.TouchEvent) => {
    if (zoom <= 1) return;
    const touch = e.touches[0];
    setIsDragging(true);
    dragStart.current = { x: touch.clientX - pan.x, y: touch.clientY - pan.y };
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDragging) return;
    const touch = e.touches[0];
    setPan({
      x: touch.clientX - dragStart.current.x,
      y: touch.clientY - dragStart.current.y
    });
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
  };

  // Double click to toggle zoom
  const handleDoubleClick = () => {
    if (zoom > 1) {
      handleResetZoom();
    } else {
      setZoom(2);
    }
  };

  // Convierte cualquier coverUrl a URL absoluta (soporta rutas /api/tapas/image.jpg?url=...)
  const resolveAbsoluteCoverUrl = (coverUrl: string, fallbackUrl: string) => {
    if (!coverUrl) return fallbackUrl;
    if (coverUrl.startsWith('/') && typeof window !== 'undefined') {
      return `${window.location.origin}${coverUrl}`;
    }
    return isValidUrl(coverUrl) ? coverUrl : fallbackUrl;
  };

  // Devuelve la URL proxied en mismo origen para descargar/compartir como archivo JPG sin bloqueo CORS
  const getProxiedJpgUrl = (coverUrl: string) => {
    if (!coverUrl) return '';
    if (coverUrl.startsWith('/api/tapas/image.jpg')) return coverUrl;
    if (isValidUrl(coverUrl)) {
      return `/api/tapas/image.jpg?url=${encodeURIComponent(coverUrl)}`;
    }
    return coverUrl;
  };

  // Helper to trigger direct JPG image download
  const handleDownload = async (url: string, filename: string, itemId?: string) => {
    try {
      let blob: Blob;
      if (itemId && pdfJpgMap[itemId]) {
        blob = pdfJpgMap[itemId].blob;
      } else {
        const fetchUrl = getProxiedJpgUrl(url);
        const res = await fetch(fetchUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        blob = await res.blob();
      }
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = filename.endsWith('.jpg') ? filename : `${filename}.jpg`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(blobUrl);
    } catch (e) {
      // Fallback: open in new tab
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  };

  // Helper unificado para compartir solo Portada del día + Nombre del diario + Fecha como JPG
  const shareCover = async (item: TapasItem, platform: 'whatsapp' | 'telegram') => {
    const shareText = [
      '📰 Portada del día',
      `*${item.name}*`,
      `📅 ${item.date}`
    ].join('\n');

    const coverLink = isPdfCoverUrl(item.coverUrl)
      ? item.url
      : resolveAbsoluteCoverUrl(item.coverUrl, item.url);

    if (navigator.share && navigator.canShare) {
      try {
        let blob: Blob | null = pdfJpgMap[item.id]?.blob || null;
        if (!blob && !isPdfCoverUrl(item.coverUrl)) {
          const response = await fetch(getProxiedJpgUrl(item.coverUrl));
          if (response.ok) blob = await response.blob();
        }
        if (blob) {
          const file = new File([blob], `${item.id}-tapa.jpg`, { type: 'image/jpeg' });

          if (navigator.canShare({ files: [file] })) {
            await navigator.share({
              files: [file],
              title: `Portada del día — ${item.name}`,
              text: shareText,
            });
            return;
          }
        }
      } catch (err) {
        console.warn('Native share failed or aborted', err);
      }
    }

    if (platform === 'whatsapp') {
      const whatsappText = coverLink ? `${shareText}\n${coverLink}` : shareText;
      window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(whatsappText)}`, '_blank', 'noopener,noreferrer');
    } else {
      const tgUrl = coverLink
        ? `https://t.me/share/url?url=${encodeURIComponent(coverLink)}&text=${encodeURIComponent(shareText)}`
        : `https://t.me/share/url?url=&text=${encodeURIComponent(shareText)}`;
      window.open(tgUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleShare = (platform: 'whatsapp' | 'telegram') => {
    if (!selectedItem) return;
    shareCover(selectedItem, platform);
  };

  const handleQuickShare = (item: TapasItem, platform: 'whatsapp' | 'telegram') => {
    shareCover(item, platform);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[100] flex flex-col bg-slate-50/98 backdrop-blur-xl text-slate-900 select-none overflow-hidden"
        >
          {/* Header */}
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-4 py-3 md:px-6 md:py-4 border-b border-slate-200 bg-white/95 backdrop-blur-md z-10 shrink-0 safe-top shadow-xs">
            <div className="flex items-center gap-3 w-full sm:w-auto">
              <span className="p-2 bg-[#0f4c81]/10 text-[#0f4c81] rounded-xl border border-[#0f4c81]/20 shrink-0">
                <Globe className="w-5 h-5" />
              </span>
              <div className="min-w-0">
                <h2 className="text-sm md:text-base font-black text-slate-900 uppercase tracking-wider leading-none">Tapas de Diarios</h2>
                <span className="text-[9px] md:text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-0.5 block">Portadas del Día</span>
              </div>
              {/* Close Button — mobile: top right */}
              <button
                onClick={onClose}
                className="ml-auto sm:hidden p-2 bg-slate-100 hover:bg-red-500/15 text-slate-600 hover:text-red-600 rounded-full border border-slate-200 transition-all"
                title="Cerrar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center gap-2 w-full sm:w-auto">
              {/* Category tabs */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-full border border-slate-200 flex-1 sm:flex-initial">
                {[
                  { id: 'internacionales', label: 'Internacional', shortLabel: 'INT', icon: Globe },
                  { id: 'nacionales', label: 'Nacional', shortLabel: 'NAC', icon: Flag },
                  { id: 'provinciales', label: 'Provincial', shortLabel: 'PROV', icon: Map }
                ].map(cat => {
                  const Icon = cat.icon;
                  const active = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      onClick={() => {
                        setActiveCategory(cat.id as any);
                        setSelectedItemIndex(null);
                      }}
                      className={`flex items-center justify-center gap-1.5 px-2.5 md:px-4 py-1.5 rounded-full text-[10px] md:text-xs font-bold uppercase transition-all flex-1 sm:flex-initial ${active ? 'bg-[#0f4c81] text-white shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
                    >
                      <Icon className="w-3 h-3 md:w-3.5 md:h-3.5" />
                      <span className="hidden sm:inline">{cat.label}</span>
                      <span className="sm:hidden">{cat.shortLabel}</span>
                      {(data[cat.id as keyof typeof data] || []).length > 0 && (
                        <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${active ? 'bg-white/20 text-white' : 'bg-slate-200/80 text-slate-600'}`}>
                          {(data[cat.id as keyof typeof data] || []).length}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Close Button — desktop */}
              <button
                onClick={onClose}
                className="hidden sm:flex p-2.5 bg-slate-100 hover:bg-red-500/15 text-slate-600 hover:text-red-600 rounded-full border border-slate-200 transition-all"
                title="Cerrar Portadas (Esc)"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Main Content Area */}
          <div className="flex-1 overflow-hidden relative flex flex-col">
            {loading ? (
              <div className="flex-1 flex flex-col items-center justify-center gap-4 text-center p-6">
                <Loader2 className="w-10 h-10 text-[#0f4c81] animate-spin" />
                <div>
                  <h3 className="text-sm font-black uppercase tracking-widest text-slate-700">Escaneando Kioskos y Portales...</h3>
                  <p className="text-xs text-slate-500 mt-1">Extrayendo las últimas ediciones impresas</p>
                </div>
              </div>
            ) : currentList.length === 0 ? (
              <div className="flex-1 flex items-center justify-center text-slate-500 text-center py-10">
                <p className="text-sm">No se encontraron tapas disponibles.</p>
              </div>
            ) : selectedItemIndex === null ? (
              /* Scroll vertical completo de principio a fin según sección elegida */
              <div
                ref={scrollContainerRef}
                onScroll={(e) => setShowBackToTop(e.currentTarget.scrollTop > 220)}
                className="flex-1 overflow-y-auto scroll-smooth px-4 py-5 md:px-8 md:py-7"
              >
                <div className="w-full max-w-[1440px] mx-auto">
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 md:gap-6 items-start">
                    {currentList.map((item, idx) => (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ delay: Math.min(idx * 0.03, 0.35) }}
                        onClick={() => setSelectedItemIndex(idx)}
                        className="bg-white border border-slate-200 rounded-2xl overflow-hidden cursor-pointer hover:border-[#0f4c81]/50 hover:shadow-xl transition-all group flex flex-col press-effect shadow-sm"
                      >
                        <div className="w-full overflow-hidden bg-slate-100 relative">
                          {isPdfCoverUrl(item.coverUrl) && !pdfJpgMap[item.id] ? (
                            <div className="aspect-[3/4] w-full flex flex-col items-center justify-center gap-2 text-slate-500 p-4 text-center">
                              <Loader2 className="w-6 h-6 text-[#0f4c81] animate-spin" />
                              <span className="text-[10px] font-bold uppercase tracking-wider">Renderizando tapa JPG...</span>
                            </div>
                          ) : (
                            <img
                              src={getDisplayCoverUrl(item)}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              onError={handleKioskoImageError}
                              className="w-full h-auto block object-contain group-hover:scale-[1.02] transition-transform duration-500"
                              loading="lazy"
                            />
                          )}
                          <div className="absolute top-3 right-3 bg-white/95 backdrop-blur-md border border-slate-200 rounded-full px-3 py-1 text-[9px] font-black uppercase tracking-wider text-[#0f4c81] shadow-xs">
                            {item.countryOrRegion}
                          </div>
                        </div>

                        <div className="p-4 flex flex-col justify-between flex-grow gap-2" onClick={(e) => {
                          if ((e.target as HTMLElement).closest('.share-btn')) {
                            e.stopPropagation();
                          }
                        }}>
                          <div>
                            <h3 className="text-sm font-black text-slate-900 leading-tight group-hover:text-[#0f4c81] transition-colors uppercase">
                              {item.name}
                            </h3>
                            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mt-1 block">
                              Edición: {item.date}
                            </span>
                          </div>

                          <div className="flex items-center justify-end gap-1.5 mt-2">
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickShare(item, 'whatsapp');
                              }}
                              className="share-btn p-2 bg-emerald-500/15 hover:bg-emerald-600 text-emerald-600 hover:text-white border border-emerald-500/25 rounded-xl transition-all flex items-center justify-center"
                              title="Compartir en WhatsApp"
                              aria-label="Compartir en WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                            </button>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickShare(item, 'telegram');
                              }}
                              className="share-btn p-2 bg-sky-500/15 hover:bg-sky-600 text-sky-600 hover:text-white border border-sky-500/25 rounded-xl transition-all flex items-center justify-center"
                              title="Compartir en Telegram"
                              aria-label="Compartir en Telegram"
                            >
                              <Send className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>

                  {/* Pie de sección con botón fijo para volver al inicio */}
                  <div className="flex flex-col items-center justify-center gap-3 pt-8 pb-6 mt-6 border-t border-slate-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
                      Mostrando las {currentList.length} portadas de esta sección
                    </span>
                    <button
                      onClick={handleScrollToTop}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#0f4c81] hover:bg-[#0c3b66] text-white rounded-full text-xs font-bold uppercase tracking-wider shadow-md hover:shadow-lg transition-all active:scale-95"
                    >
                      <ArrowUp className="w-4 h-4" />
                      <span>Volver al inicio</span>
                    </button>
                  </div>
                </div>

                {/* Botón flotante "Volver al inicio" al desplazarse */}
                <AnimatePresence>
                  {showBackToTop && (
                    <motion.button
                      initial={{ opacity: 0, y: 16, scale: 0.9 }}
                      animate={{ opacity: 1, y: 0, scale: 1 }}
                      exit={{ opacity: 0, y: 16, scale: 0.9 }}
                      onClick={handleScrollToTop}
                      className="fixed bottom-5 right-5 md:bottom-8 md:right-8 z-30 inline-flex items-center gap-2 px-4 py-3 bg-[#0f4c81] hover:bg-[#0c3b66] text-white rounded-full shadow-xl border border-white/20 text-xs font-black uppercase tracking-wider transition-all active:scale-95"
                      title="Volver al inicio"
                      aria-label="Volver al inicio"
                    >
                      <ArrowUp className="w-4 h-4" />
                      <span className="hidden sm:inline">Inicio</span>
                    </motion.button>
                  )}
                </AnimatePresence>
              </div>
            ) : (
              /* Immersive Lightbox detail view with zoom controls */
              <div className="flex-1 overflow-hidden p-3 md:p-6 flex items-center justify-center">
                <div className="w-full h-full max-w-[1400px] flex flex-col lg:flex-row gap-4 md:gap-6 relative overflow-y-auto lg:overflow-hidden">
                    
                    {/* Left Panel: Big Image Viewer with Pan & Zoom */}
                    <div className="flex-1 bg-white border border-slate-200 rounded-2xl md:rounded-3xl overflow-hidden relative flex items-center justify-center min-h-[280px] md:min-h-[400px] shadow-sm">
                      
                      {/* Navigate Left */}
                      <button
                        onClick={() => setSelectedItemIndex(idx => (idx !== null && idx > 0) ? idx - 1 : currentList.length - 1)}
                        className="absolute left-4 z-20 p-3 bg-white/95 hover:bg-[#0f4c81] text-slate-800 hover:text-white rounded-full border border-slate-200 shadow-lg transition-all"
                        title="Anterior (Flechita Izquierda)"
                      >
                        <ChevronLeft className="w-5 h-5" />
                      </button>

                      {/* Navigate Right */}
                      <button
                        onClick={() => setSelectedItemIndex(idx => (idx !== null && idx < currentList.length - 1) ? idx + 1 : 0)}
                        className="absolute right-4 z-20 p-3 bg-white/95 hover:bg-[#0f4c81] text-slate-800 hover:text-white rounded-full border border-slate-200 shadow-lg transition-all"
                        title="Siguiente (Flechita Derecha)"
                      >
                        <ChevronRight className="w-5 h-5" />
                      </button>

                      {/* Zoom Controls Overlay */}
                      <div className="absolute bottom-4 md:bottom-6 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 md:gap-1.5 bg-white/95 backdrop-blur-xl border border-slate-200 px-3 md:px-4 py-2 md:py-2.5 rounded-full shadow-lg">
                        <button
                          onClick={handleZoomOut}
                          disabled={zoom <= 1}
                          className="p-1.5 hover:bg-slate-100 text-slate-800 disabled:text-slate-300 rounded-lg transition-colors"
                          title="Zoom Menos (-)"
                        >
                          <ZoomOut className="w-4 h-4" />
                        </button>
                        <span className="text-[10px] font-black font-mono w-12 text-center text-[#0f4c81]">
                          {Math.round(zoom * 100)}%
                        </span>
                        <button
                          onClick={handleZoomIn}
                          disabled={zoom >= 4}
                          className="p-1.5 hover:bg-slate-100 text-slate-800 disabled:text-slate-300 rounded-lg transition-colors"
                          title="Zoom Mas (+)"
                        >
                          <ZoomIn className="w-4 h-4" />
                        </button>
                        <div className="w-px h-4 bg-slate-200 mx-1"></div>
                        <button
                          onClick={handleResetZoom}
                          disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                          className="p-1.5 hover:bg-slate-100 text-slate-800 disabled:text-slate-300 rounded-lg transition-colors"
                          title="Resetear Vista"
                        >
                          <RotateCcw className="w-4 h-4" />
                        </button>
                      </div>

                      {/* Cover Viewer Window */}
                      <div 
                        className="w-full h-full flex items-center justify-center p-2 md:p-4 overflow-hidden relative"
                        style={{ cursor: zoom > 1 ? (isDragging ? 'grabbing' : 'grab') : 'default' }}
                        onMouseDown={handleMouseDown}
                        onMouseMove={handleMouseMove}
                        onMouseUp={handleMouseUpOrLeave}
                        onMouseLeave={handleMouseUpOrLeave}
                        onTouchStart={handleTouchStart}
                        onTouchMove={handleTouchMove}
                        onTouchEnd={handleTouchEnd}
                      >
                        <motion.img
                          ref={imageRef}
                          src={getDisplayCoverUrl(selectedItem)}
                          alt={selectedItem?.name}
                          referrerPolicy="no-referrer"
                          onError={handleKioskoImageError}
                          className="max-w-full max-h-[55vh] md:max-h-[80vh] object-contain shadow-xl select-none"
                          style={{
                            transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                            transition: isDragging ? 'none' : 'transform 0.15s ease-out'
                          }}
                          onDoubleClick={handleDoubleClick}
                          draggable={false}
                        />
                      </div>
                    </div>

                    {/* Right Panel: Information & Controls */}
                    <div className="w-full lg:w-72 xl:w-80 bg-white border border-slate-200 rounded-2xl md:rounded-3xl p-4 md:p-6 flex flex-col justify-between shrink-0 shadow-sm">
                      <div className="space-y-6">
                        {/* Newspaper Metadata */}
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="bg-[#0f4c81]/10 text-[#0f4c81] px-2 py-0.5 rounded text-[9px] font-black uppercase border border-[#0f4c81]/20">
                              {selectedItem?.countryOrRegion}
                            </span>
                            <span className="text-[10px] text-slate-500 font-bold uppercase tracking-widest">
                              {selectedItem?.category}
                            </span>
                          </div>
                          
                          <h3 className="text-xl font-black mt-2 leading-tight uppercase text-slate-900">
                            {selectedItem?.name}
                          </h3>
                          <p className="text-xs text-slate-500 mt-1">
                            Edición del {selectedItem?.date}
                          </p>
                        </div>

                        {/* Compartir Portada */}
                        <div className="bg-slate-50 border border-slate-200 p-3.5 rounded-2xl flex flex-col gap-3">
                          <span className="text-[9px] font-black uppercase text-[#0f4c81] tracking-wider">Compartir Portada del Día</span>

                          <div className="flex items-center justify-center gap-2.5">
                            <button
                              onClick={() => handleShare('whatsapp')}
                              className="flex-1 py-2.5 px-3 bg-emerald-500/15 hover:bg-emerald-600 active:scale-95 transition-all text-emerald-700 hover:text-white border border-emerald-500/25 rounded-xl flex items-center justify-center gap-2 text-xs font-bold shadow-xs"
                              title="Compartir en WhatsApp"
                              aria-label="Compartir en WhatsApp"
                            >
                              <MessageCircle className="w-4 h-4" />
                              <span>WhatsApp</span>
                            </button>
                            <button
                              onClick={() => handleShare('telegram')}
                              className="flex-1 py-2.5 px-3 bg-sky-500/15 hover:bg-sky-600 active:scale-95 transition-all text-sky-700 hover:text-white border border-sky-500/25 rounded-xl flex items-center justify-center gap-2 text-xs font-bold shadow-xs"
                              title="Compartir en Telegram"
                              aria-label="Compartir en Telegram"
                            >
                              <Send className="w-4 h-4" />
                              <span>Telegram</span>
                            </button>
                          </div>
                        </div>

                        {/* Reading Advice */}
                        <div className="bg-slate-50 border border-slate-200 p-3 md:p-4 rounded-2xl flex flex-col gap-1.5 hidden md:flex">
                          <span className="text-[9px] font-black uppercase text-[#0f4c81] tracking-wider">Modo Lectura Activo</span>
                          <p className="text-[11px] text-slate-500 leading-relaxed">
                            Arrastre para desplazarse cuando el zoom esté activo.
                          </p>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex flex-col sm:flex-row lg:flex-col gap-2 pt-4 md:pt-6 border-t border-slate-200">
                        <button
                          onClick={() => handleDownload(selectedItem?.coverUrl || '', `${selectedItem?.id}-tapa-${selectedItem?.date.replace(/\//g, '-')}.jpg`, selectedItem?.id)}
                          className="flex-1 py-2.5 md:py-3 bg-[#0f4c81] hover:bg-[#0c3b66] text-white rounded-xl text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 shadow-sm transition-all"
                        >
                          <Download className="w-4 h-4" />
                          <span>Descargar</span>
                        </button>
                        
                        <a
                          href={selectedItem?.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex-1 py-2.5 md:py-3 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 rounded-xl text-[10px] md:text-xs font-black uppercase tracking-widest flex items-center justify-center gap-2 transition-all"
                        >
                          <ExternalLink className="w-4 h-4" />
                          <span>Sitio Web</span>
                        </a>

                        <button
                          onClick={() => setSelectedItemIndex(null)}
                          className="flex-1 py-2.5 md:py-3 bg-transparent hover:bg-slate-100 text-slate-600 hover:text-slate-900 rounded-xl text-[10px] md:text-xs font-bold uppercase tracking-wider transition-all"
                        >
                          Volver
                        </button>
                      </div>
                    </div>

                  </div>
                </div>
              )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
