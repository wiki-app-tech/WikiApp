'use client';

import React, { useEffect, useState } from 'react';
import { CheckCircle2, Mail } from 'lucide-react';
import { CITY_LABELS, type TdfCity } from '@/utils/tdfIntelligence';

type Frequency = 'daily' | 'weekly' | 'critical_only';

interface StoredNewsletter {
  email: string;
  frequency: Frequency;
  city: TdfCity;
  subscribedAt: string;
}

const STORAGE_KEY = 'wikiapp_tdf_newsletter_sub';

const FREQUENCY_LABELS: Record<Frequency, string> = {
  daily: 'Resumen diario (07:30 hs)',
  weekly: 'Resumen semanal (domingos)',
  critical_only: 'Solo alertas críticas',
};

/**
 * Fase 4 #5: Alta de newsletter por email con frecuencia configurable.
 */
export default function TdfNewsletterCard({ selectedCity }: { selectedCity: TdfCity }) {
  const [email, setEmail] = useState('');
  const [frequency, setFrequency] = useState<Frequency>('daily');
  const [city, setCity] = useState<TdfCity>(selectedCity);
  const [savedSub, setSavedSub] = useState<StoredNewsletter | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setCity(selectedCity);
  }, [selectedCity]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as StoredNewsletter;
        if (parsed?.email) {
          setSavedSub(parsed);
          setEmail(parsed.email);
          setFrequency(parsed.frequency || 'daily');
          setCity(parsed.city || 'all');
        }
      }
    } catch {
      // ignore
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, frequency, city }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || 'Revisá el correo ingresado.');
        return;
      }
      const next: StoredNewsletter = {
        email: data.subscription.email,
        frequency: data.subscription.frequency,
        city: data.subscription.city,
        subscribedAt: data.subscription.subscribedAt,
      };
      setSavedSub(next);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      setError('No se pudo conectar con el servicio de suscripción.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUnsubscribe = () => {
    setSavedSub(null);
    setEmail('');
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  return (
    <section
      aria-label="Suscripción a newsletter por email"
      className="rounded-2xl border p-4 sm:p-5 space-y-3"
      style={{
        backgroundColor: 'var(--color-surface-elevated)',
        borderColor: 'var(--color-border-subtle)',
      }}
    >
      <div className="flex items-start gap-3">
        <span
          className="w-9 h-9 rounded-xl border flex items-center justify-center shrink-0"
          style={{
            backgroundColor: 'var(--color-surface-sunken)',
            borderColor: 'var(--color-border-subtle)',
            color: 'var(--color-brand)',
          }}
        >
          <Mail className="w-4 h-4" strokeWidth={1.5} />
        </span>
        <div>
          <h2
            className="text-[16px] sm:text-[20px] font-bold leading-[1.35]"
            style={{ color: 'var(--color-text-primary)' }}
          >
            Newsletter WikiApp TDF
          </h2>
          <p className="text-[12px] sm:text-[14px]" style={{ color: 'var(--color-text-secondary)' }}>
            Recibí el resumen de Tierra del Fuego, estado de Ruta 3 y alertas con la frecuencia que prefieras.
          </p>
        </div>
      </div>

      {savedSub ? (
        <div
          className="alert-card-info rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2
              className="w-4 h-4 mt-0.5 shrink-0"
              strokeWidth={1.5}
              style={{ color: 'var(--color-alert-info)' }}
            />
            <div className="text-[12px] sm:text-[14px]">
              <p className="font-bold" style={{ color: 'var(--color-text-primary)' }}>
                Suscripción configurada para {savedSub.email}
              </p>
              <p style={{ color: 'var(--color-text-secondary)' }}>
                {FREQUENCY_LABELS[savedSub.frequency]} · Zona: {CITY_LABELS[savedSub.city]} (TODO: envío SMTP/Resend pendiente de configurar).
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleUnsubscribe}
            className="px-3 py-1.5 rounded-lg text-[12px] font-semibold border cursor-pointer shrink-0 self-start sm:self-center"
            style={{
              backgroundColor: 'var(--color-surface-elevated)',
              borderColor: 'var(--color-border-subtle)',
              color: 'var(--color-text-secondary)',
            }}
          >
            Cambiar / dar de baja
          </button>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end">
          <div className="md:col-span-5 space-y-1">
            <label
              htmlFor="newsletter-email"
              className="block text-[12px] font-semibold"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Tu correo electrónico
            </label>
            <input
              id="newsletter-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nombre@ejemplo.com"
              className="w-full px-3 py-2 rounded-xl text-[14px] border focus:outline-none"
              style={{
                backgroundColor: 'var(--color-bg)',
                borderColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
              }}
            />
          </div>

          <div className="md:col-span-4 space-y-1">
            <label
              htmlFor="newsletter-freq"
              className="block text-[12px] font-semibold"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              Frecuencia
            </label>
            <select
              id="newsletter-freq"
              value={frequency}
              onChange={(e) => setFrequency(e.target.value as Frequency)}
              className="w-full px-3 py-2 rounded-xl text-[14px] border focus:outline-none"
              style={{
                backgroundColor: 'var(--color-bg)',
                borderColor: 'var(--color-border-subtle)',
                color: 'var(--color-text-primary)',
              }}
            >
              <option value="daily">Diario (07:30 hs)</option>
              <option value="weekly">Semanal (domingos)</option>
              <option value="critical_only">Solo alertas críticas</option>
            </select>
          </div>

          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={submitting}
              className="w-full px-4 py-2 rounded-xl text-[14px] font-semibold transition-colors cursor-pointer disabled:opacity-60"
              style={{
                backgroundColor: 'var(--color-brand)',
                color: 'var(--color-text-on-brand)',
              }}
            >
              {submitting ? 'Guardando...' : 'Suscribirme'}
            </button>
          </div>

          {error && (
            <p
              className="md:col-span-12 text-[12px] font-semibold"
              style={{ color: 'var(--color-alert-critical)' }}
            >
              {error}
            </p>
          )}
        </form>
      )}
    </section>
  );
}
