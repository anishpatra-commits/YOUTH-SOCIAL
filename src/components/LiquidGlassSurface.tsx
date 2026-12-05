import React, { useCallback, useRef, useState } from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

type GlassVariant = 'card' | 'subcard' | 'dock' | 'primary' | 'secondary' | 'modal' | 'bare';

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

const SPRING_CONFIG = {
  stiffness: 420,
  damping: 22,
  mass: 0.7,
};

function variantClassName(variant: GlassVariant): string {
  switch (variant) {
    case 'card':
      return 'liquid-glass-material liquid-specular-rim rounded-[28px]';
    case 'subcard':
      return 'liquid-glass-sub liquid-specular-rim rounded-[20px]';
    case 'dock':
      return 'liquid-glass-dock liquid-specular-rim rounded-full';
    case 'primary':
      return 'glass-pill-primary liquid-specular-rim rounded-full';
    case 'secondary':
      return 'glass-pill-secondary liquid-specular-rim rounded-full';
    case 'modal':
      return 'glass-modal liquid-specular-rim rounded-[28px]';
    case 'bare':
    default:
      return '';
  }
}

export interface LiquidGlassSurfaceProps extends React.HTMLAttributes<HTMLElement> {
  as?: 'div' | 'section' | 'article' | 'header' | 'nav' | 'button';
  variant?: GlassVariant;
  interactive?: boolean;
  pressable?: boolean;
  magnetic?: boolean;
  hoverTiltMax?: number;
  pressTiltMax?: number;
  type?: 'button' | 'submit' | 'reset';
  disabled?: boolean;
  contentClassName?: string;
  children: React.ReactNode;
}

export function LiquidGlassSurface({
  as = 'div',
  variant = 'card',
  interactive = true,
  pressable,
  magnetic = false,
  hoverTiltMax,
  pressTiltMax,
  type = 'button',
  disabled = false,
  className = '',
  contentClassName = '',
  style,
  children,
  onPointerMove,
  onPointerDown,
  onPointerUp,
  onPointerLeave,
  onPointerCancel,
  ...rest
}: LiquidGlassSurfaceProps) {
  const prefersReducedMotion = useReducedMotion();
  const rootRef = useRef<HTMLElement | null>(null);
  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const pressedRef = useRef(false);

  const isButton = as === 'button';
  const enablePress = (pressable ?? isButton) && !disabled && !prefersReducedMotion;
  const maxHoverTilt = hoverTiltMax ?? (isButton || variant === 'subcard' ? 6 : 3);
  const maxPressTilt = pressTiltMax ?? (isButton || variant === 'subcard' ? 10 : 5);

  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rawScale = useMotionValue(1);
  const rawZ = useMotionValue(0);
  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);

  const rotateX = useSpring(rawRotateX, SPRING_CONFIG);
  const rotateY = useSpring(rawRotateY, SPRING_CONFIG);
  const scale = useSpring(rawScale, SPRING_CONFIG);
  const z = useSpring(rawZ, SPRING_CONFIG);
  const x = useSpring(rawX, SPRING_CONFIG);
  const y = useSpring(rawY, SPRING_CONFIG);

  const updatePointerGeometry = useCallback(
    (clientX: number, clientY: number, isDown: boolean) => {
      const el = rootRef.current;
      if (!el || disabled) return;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;

      const localX = clientX - rect.left;
      const localY = clientY - rect.top;
      el.style.setProperty('--mx', `${localX.toFixed(1)}px`);
      el.style.setProperty('--my', `${localY.toFixed(1)}px`);
      el.style.setProperty('--spot-opacity', isDown ? '1' : '0.85');
      el.style.setProperty('--rim-opacity', isDown ? '0.96' : '0.68');

      if (prefersReducedMotion || !interactive) return;

      // Normalized [-1, 1] relative to center
      const nx = Math.max(-1, Math.min(1, (localX / rect.width - 0.5) * 2));
      const ny = Math.max(-1, Math.min(1, (localY / rect.height - 0.5) * 2));

      const tiltFactor = isDown ? maxPressTilt : maxHoverTilt;
      // Touching top tilts top edge away/into glass; touching right tilts right edge in
      rawRotateX.set(-ny * tiltFactor);
      rawRotateY.set(nx * tiltFactor);

      if (magnetic && !isDown) {
        rawX.set(nx * 3.5);
        rawY.set(ny * 2.5);
      }
    },
    [disabled, interactive, magnetic, maxHoverTilt, maxPressTilt, prefersReducedMotion, rawRotateX, rawRotateY, rawX, rawY]
  );

  const resetPhysics = useCallback(() => {
    pressedRef.current = false;
    rawRotateX.set(0);
    rawRotateY.set(0);
    rawScale.set(1);
    rawZ.set(0);
    rawX.set(0);
    rawY.set(0);
    const el = rootRef.current;
    if (el) {
      el.style.setProperty('--spot-opacity', '0');
      el.style.setProperty('--rim-opacity', '0.28');
    }
  }, [rawRotateX, rawRotateY, rawScale, rawX, rawY, rawZ]);

  const handleMove = (e: React.PointerEvent<HTMLElement>) => {
    if (interactive && e.pointerType !== 'touch') {
      updatePointerGeometry(e.clientX, e.clientY, pressedRef.current);
    }
    onPointerMove?.(e);
  };

  const handleDown = (e: React.PointerEvent<HTMLElement>) => {
    const targetEl = e.target as HTMLElement | null;
    const isNestedFormControl =
      !isButton &&
      Boolean(targetEl?.closest('input, textarea, select, [data-no-press="true"]'));

    if (!isNestedFormControl && !disabled) {
      const el = rootRef.current;
      if (el) {
        const rect = el.getBoundingClientRect();
        const rx = e.clientX - rect.left;
        const ry = e.clientY - rect.top;

        if (!prefersReducedMotion && (enablePress || interactive)) {
          const id = Date.now() + Math.random();
          setRipples((prev) => [...prev.slice(-2), { id, x: rx, y: ry }]);
          window.setTimeout(() => {
            setRipples((prev) => prev.filter((r) => r.id !== id));
          }, 560);
        }
      }

      if (enablePress) {
        pressedRef.current = true;
        updatePointerGeometry(e.clientX, e.clientY, true);
        rawScale.set(0.965);
        rawZ.set(-8);
      }
    }
    onPointerDown?.(e);
  };

  const handleUp = (e: React.PointerEvent<HTMLElement>) => {
    if (pressedRef.current) {
      pressedRef.current = false;
      rawScale.set(1);
      rawZ.set(0);
      if (e.pointerType !== 'touch' && interactive) {
        updatePointerGeometry(e.clientX, e.clientY, false);
      } else {
        resetPhysics();
      }
    }
    onPointerUp?.(e);
  };

  const handleLeave = (e: React.PointerEvent<HTMLElement>) => {
    resetPhysics();
    onPointerLeave?.(e);
  };

  const handleCancel = (e: React.PointerEvent<HTMLElement>) => {
    resetPhysics();
    onPointerCancel?.(e);
  };

  const MotionTag =
    as === 'button'
      ? motion.button
      : as === 'section'
      ? motion.section
      : as === 'article'
      ? motion.article
      : as === 'header'
      ? motion.header
      : as === 'nav'
      ? motion.nav
      : motion.div;

  const baseClasses = variantClassName(variant);

  return (
    <MotionTag
      ref={rootRef as React.Ref<never>}
      {...(isButton ? { type, disabled } : {})}
      onPointerMove={handleMove}
      onPointerDown={handleDown}
      onPointerUp={handleUp}
      onPointerLeave={handleLeave}
      onPointerCancel={handleCancel}
      style={{
        transformPerspective: 900,
        transformStyle: 'preserve-3d',
        rotateX: prefersReducedMotion ? 0 : rotateX,
        rotateY: prefersReducedMotion ? 0 : rotateY,
        scale: prefersReducedMotion ? 1 : scale,
        z: prefersReducedMotion ? 0 : z,
        x: prefersReducedMotion ? 0 : x,
        y: prefersReducedMotion ? 0 : y,
        willChange: interactive || enablePress ? 'transform' : undefined,
        ...style,
      }}
      className={`${baseClasses} ${className} overflow-hidden`}
      {...(rest as Record<string, unknown>)}
    >
      {/* Live radial cursor specular spotlight */}
      {interactive && <span aria-hidden="true" className="liquid-specular-spotlight" />}

      {/* Expanding luminous tap ripples */}
      {ripples.map((r) => (
        <span
          key={r.id}
          aria-hidden="true"
          className="liquid-tap-ripple-ring"
          style={{ left: `${r.x}px`, top: `${r.y}px` }}
        />
      ))}

      {/* Content */}
      <div
        className={
          isButton
            ? `relative z-10 inline-flex items-center justify-center gap-2 w-full ${contentClassName}`
            : `relative z-10 h-full ${contentClassName}`
        }
      >
        {children}
      </div>
    </MotionTag>
  );
}
