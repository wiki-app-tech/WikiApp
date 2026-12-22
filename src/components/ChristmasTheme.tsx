'use client';

import React from 'react';

interface StarSpec {
  id: number;
  left: string;
  top: string;
  size: number;
  duration: string;
  delay: string;
  color: string;
  variant: 'star4' | 'glint';
}

// Estrellas y destellos cálidos de Navidad de verano austral (distribuidos con equilibrio para no molestar la lectura)
const SUMMER_STARS: StarSpec[] = [
  { id: 1, left: '4%', top: '12%', size: 15, duration: '4.2s', delay: '0s', color: '#d97706', variant: 'star4' },
  { id: 2, left: '11%', top: '28%', size: 9, duration: '5.1s', delay: '1.2s', color: '#f59e0b', variant: 'glint' },
  { id: 3, left: '19%', top: '10%', size: 12, duration: '4.8s', delay: '0.6s', color: '#ca8a04', variant: 'star4' },
  { id: 4, left: '31%', top: '15%', size: 8, duration: '5.6s', delay: '2.1s', color: '#eab308', variant: 'glint' },
  { id: 5, left: '46%', top: '9%', size: 13, duration: '4.5s', delay: '1.5s', color: '#d97706', variant: 'star4' },
  { id: 6, left: '62%', top: '13%', size: 9, duration: '5.3s', delay: '0.4s', color: '#f59e0b', variant: 'glint' },
  { id: 7, left: '76%', top: '10%', size: 14, duration: '4.1s', delay: '1.9s', color: '#ca8a04', variant: 'star4' },
  { id: 8, left: '89%', top: '16%', size: 16, duration: '4.9s', delay: '0.8s', color: '#d97706', variant: 'star4' },
  { id: 9, left: '95%', top: '32%', size: 10, duration: '5.4s', delay: '2.4s', color: '#f59e0b', variant: 'glint' },
  { id: 10, left: '6%', top: '54%', size: 12, duration: '5.0s', delay: '1.7s', color: '#eab308', variant: 'star4' },
  { id: 11, left: '93%', top: '58%', size: 13, duration: '4.6s', delay: '0.3s', color: '#d97706', variant: 'star4' },
  { id: 12, left: '8%', top: '80%', size: 14, duration: '4.7s', delay: '2.0s', color: '#ca8a04', variant: 'star4' },
  { id: 13, left: '24%', top: '88%', size: 9, duration: '5.5s', delay: '0.9s', color: '#f59e0b', variant: 'glint' },
  { id: 14, left: '78%', top: '86%', size: 10, duration: '5.2s', delay: '1.4s', color: '#eab308', variant: 'glint' },
  { id: 15, left: '91%', top: '82%', size: 15, duration: '4.4s', delay: '2.6s', color: '#d97706', variant: 'star4' },
];

const LIGHT_BULBS = [
  { color: '#dc2626', glow: 'rgba(220, 38, 38, 0.45)', delay: '0s', dur: '3.4s' },
  { color: '#d97706', glow: 'rgba(217, 119, 6, 0.45)', delay: '0.7s', dur: '4.1s' },
  { color: '#059669', glow: 'rgba(5, 150, 105, 0.45)', delay: '1.4s', dur: '3.7s' },
  { color: '#0284c7', glow: 'rgba(2, 132, 199, 0.45)', delay: '2.1s', dur: '4.4s' },
];

/**
 * Capa sutil de estrellas doradas y destellos de luz cálida (Navidad de verano argentino).
 * pointer-events: none para no interferir con la lectura ni los clics.
 */
export function ChristmasStarlight({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;

  return (
    <div
      aria-hidden="true"
      className="fixed inset-0 z-[45] pointer-events-none overflow-hidden select-none xmas-motion-safe"
    >
      {SUMMER_STARS.map((star) => (
        <span
          key={star.id}
          className="xmas-sparkle"
          style={{
            left: star.left,
            top: star.top,
            width: `${star.size}px`,
            height: `${star.size}px`,
            animationDuration: star.duration,
            animationDelay: star.delay,
          }}
        >
          {star.variant === 'star4' ? (
            <svg
              viewBox="0 0 24 24"
              className="w-full h-full drop-shadow-[0_0_5px_rgba(245,158,11,0.55)]"
              fill={star.color}
            >
              <path d="M12 1.5 L14.2 9.8 L22.5 12 L14.2 14.2 L12 22.5 L9.8 14.2 L1.5 12 L9.8 9.8 Z" />
            </svg>
          ) : (
            <span
              className="block w-full h-full rounded-full"
              style={{
                background: `radial-gradient(circle, #ffffff 0%, ${star.color} 45%, transparent 75%)`,
                boxShadow: `0 0 8px 2px rgba(245, 158, 11, 0.35)`,
              }}
            />
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Guirnalda finísima de luces navideñas debajo de la cabecera principal.
 * Discreta (10 px de alto), con brillo lento tipo respiración.
 */
export function ChristmasHeaderLights({ enabled }: { enabled: boolean }) {
  if (!enabled) return null;

  const bulbCount = 24;

  return (
    <div
      aria-hidden="true"
      className="absolute left-0 right-0 -bottom-[9px] h-[12px] pointer-events-none overflow-hidden select-none z-30"
    >
      {/* Cable sutil ondulado */}
      <svg
        viewBox="0 0 1200 12"
        preserveAspectRatio="none"
        className="w-full h-[8px] text-slate-300/80"
        fill="none"
      >
        <path
          d="M0 1 Q 30 9, 60 1 T 120 1 T 180 1 T 240 1 T 300 1 T 360 1 T 420 1 T 480 1 T 540 1 T 600 1 T 660 1 T 720 1 T 780 1 T 840 1 T 900 1 T 960 1 T 1020 1 T 1080 1 T 1140 1 T 1200 1"
          stroke="currentColor"
          strokeWidth="1"
        />
      </svg>
      {/* Focos miniatura */}
      <div className="absolute inset-x-2 top-[3px] flex items-center justify-between">
        {Array.from({ length: bulbCount }).map((_, idx) => {
          const spec = LIGHT_BULBS[idx % LIGHT_BULBS.length];
          return (
            <span
              key={idx}
              className="xmas-bulb block w-[5px] h-[7px] rounded-full"
              style={{
                backgroundColor: spec.color,
                boxShadow: `0 0 6px 1px ${spec.glow}`,
                animationDuration: spec.dur,
                animationDelay: `${((idx * 0.35) % 3.2).toFixed(2)}s`,
              }}
            />
          );
        })}
      </div>
    </div>
  );
}

/**
 * Mini gorro navideño animado en SVG para apoyar suavemente sobre el logo.
 */
export function ChristmasSantaHat({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 28"
      aria-hidden="true"
      className={`pointer-events-none select-none xmas-hat-sway ${className}`}
      fill="none"
    >
      {/* Cuerpo rojo del gorro */}
      <path
        d="M5 20 C 8 8, 19 3, 29 9 C 24 11, 23 15, 24 20 Z"
        fill="#dc2626"
        stroke="#991b1b"
        strokeWidth="1"
        strokeLinejoin="round"
      />
      {/* Brillo sutil */}
      <path
        d="M10 15 C 12 10, 17 7, 22 8"
        stroke="#fca5a5"
        strokeWidth="1.3"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Borde blanco peluche */}
      <rect x="3" y="18.5" width="22.5" height="5.2" rx="2.6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
      {/* Pompón */}
      <circle cx="30.5" cy="10.5" r="3.4" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.9" />
    </svg>
  );
}

/**
 * Insignia navideña interactiva ("Felices Fiestas") con arbolito SVG animado que permite
 * activar o pausar los destellos, estrellas y luces con un clic.
 */
export function ChristmasFestiveBadge({
  enabled,
  onToggle,
}: {
  enabled: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onToggle}
      title={enabled ? 'Pausar luces y destellos navideños' : 'Activar luces y destellos navideños'}
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wide transition-all cursor-pointer border select-none ${
        enabled
          ? 'bg-gradient-to-r from-red-50 via-amber-50/90 to-emerald-50 border-amber-300/80 text-red-800 shadow-[0_1px_4px_rgba(217,119,6,0.14)] hover:border-amber-400'
          : 'bg-slate-100 border-slate-200 text-slate-500 hover:bg-slate-200/70'
      }`}
    >
      {/* Mini arbolito navideño animado */}
      <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" fill="none" aria-hidden="true">
        {/* Estrella titilante */}
        <path
          d="M12 1.8 L13.1 4.1 L15.6 4.4 L13.8 6.1 L14.2 8.5 L12 7.3 L9.8 8.5 L10.2 6.1 L8.4 4.4 L10.9 4.1 Z"
          fill="#f59e0b"
          className={enabled ? 'xmas-star-twinkle' : ''}
        />
        {/* Pino */}
        <path d="M12 6.5 L6.5 13.5 H17.5 Z" fill="#15803d" />
        <path d="M12 10.5 L5 18.5 H19 Z" fill="#16a34a" />
        {/* Tronco */}
        <rect x="10.6" y="18.5" width="2.8" height="3.2" rx="0.6" fill="#92400e" />
        {/* Esferas miniatura */}
        <circle cx="10.2" cy="14.5" r="1" fill="#ef4444" className={enabled ? 'xmas-bulb' : ''} />
        <circle cx="14.2" cy="16.2" r="1" fill="#fbbf24" className={enabled ? 'xmas-bulb' : ''} style={{ animationDelay: '0.9s' }} />
        <circle cx="9.2" cy="17.2" r="0.9" fill="#38bdf8" className={enabled ? 'xmas-bulb' : ''} style={{ animationDelay: '1.6s' }} />
      </svg>
      <span className="hidden sm:inline">Felices Fiestas</span>
      <span className="sm:hidden">Navidad</span>
      <span
        className={`w-1.5 h-1.5 rounded-full transition-colors ${
          enabled ? 'bg-amber-500' : 'bg-slate-400'
        }`}
      />
    </button>
  );
}
