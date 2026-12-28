'use client';

import React from 'react';

/**
 * Ícono oficial de Boletín Oficial (Flaticon #15876132 alojado localmente en /icons/boletin-oficial.png).
 * Usa mask-image para heredar automáticamente el color activo (currentColor) en sidebar, menús y cabeceras.
 */
export function BoletinOficialIcon({ className = 'w-5 h-5' }: { className?: string }) {
  return (
    <span
      role="img"
      aria-label="Boletín Oficial"
      className={`inline-block shrink-0 bg-current ${className}`}
      style={{
        WebkitMaskImage: 'url(/icons/boletin-oficial.png)',
        maskImage: 'url(/icons/boletin-oficial.png)',
        WebkitMaskSize: 'contain',
        maskSize: 'contain',
        WebkitMaskRepeat: 'no-repeat',
        maskRepeat: 'no-repeat',
        WebkitMaskPosition: 'center',
        maskPosition: 'center',
      }}
    />
  );
}

export default BoletinOficialIcon;
