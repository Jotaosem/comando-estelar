import React from 'react';

interface LaikaIconProps {
  className?: string;
}

/**
 * Ícono vectorial minimalista de perro de perfil (homenaje a Laika, primera perra en el espacio).
 * Usa currentColor para respetar estrictamente los tokens de marca WWP.
 */
export const LaikaIcon: React.FC<LaikaIconProps> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.85"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
  >
    {/* Silueta lateral de la cabeza y cuello de Laika mirando hacia la derecha */}
    <path d="M5 19.5V14.2C5 11.7 6 9.6 7.8 8.3L8.8 3.6L12.7 6.8C14.3 6.7 15.7 7.4 16.6 8.7L20.3 9.7C21.1 9.9 21.5 10.8 21.1 11.6C20.7 12.4 19.8 12.9 18.6 13L15.8 13.2C15.1 14.3 14.1 14.9 12.9 15.1V19.5" />
    {/* Collar espacial curvo */}
    <path d="M4.2 19.6C7 20.6 10.6 20.6 13.8 19.6" />
    {/* Oreja interior sutil */}
    <path d="M9.4 6.2L10.8 7.5" strokeWidth="1.4" />
    {/* Ojo alerta y trufa */}
    <circle cx="14.1" cy="9.6" r="0.9" fill="currentColor" stroke="none" />
    <circle cx="20.4" cy="10.4" r="0.85" fill="currentColor" stroke="none" />
  </svg>
);
