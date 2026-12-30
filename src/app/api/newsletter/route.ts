import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

type NewsletterFrequency = 'daily' | 'weekly' | 'critical_only';

const VALID_FREQUENCIES = new Set<NewsletterFrequency>(['daily', 'weekly', 'critical_only']);
const VALID_CITIES = new Set(['all', 'ushuaia', 'rio_grande', 'tolhuin']);

/**
 * POST /api/newsletter
 * Valida el alta de suscripción al newsletter con frecuencia configurable.
 *
 * TODO: Persistir suscriptores en Cloudflare D1 / KV y conectar un proveedor real de envío
 * (ej. Resend, Brevo o Cloudflare Email Service) para despachar el resumen diario/semanal.
 */
export async function POST(request: Request) {
  try {
    const body = await request.json();
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
    const frequency = (body?.frequency || 'daily') as NewsletterFrequency;
    const city = typeof body?.city === 'string' && VALID_CITIES.has(body.city) ? body.city : 'all';

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Ingresá un correo electrónico válido.' },
        { status: 400 }
      );
    }

    if (!VALID_FREQUENCIES.has(frequency)) {
      return NextResponse.json(
        { error: 'Frecuencia de envío no válida.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      subscription: {
        email,
        frequency,
        city,
        subscribedAt: new Date().toISOString(),
        isMockTodo: true,
      },
      message:
        'Preferencia registrada localmente. TODO: conectar proveedor de envío de correos (Resend / Brevo) para envíos automáticos.',
    });
  } catch {
    return NextResponse.json(
      { error: 'No se pudo procesar la solicitud de suscripción.' },
      { status: 400 }
    );
  }
}
