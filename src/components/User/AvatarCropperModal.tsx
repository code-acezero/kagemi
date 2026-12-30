"use client";

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import KagemiIcon from '@/components/UIx/KagemiIcons';
import FantasyFrame from './FantasyFrame';

interface AvatarCropperModalProps {
  isOpen: boolean;
  imageSrc: string | null;
  activeFrameId?: string;
  onClose: () => void;
  onCropComplete: (croppedDataUrl: string) => void;
}

export default function AvatarCropperModal({
  isOpen,
  imageSrc,
  activeFrameId = 'default',
  onClose,
  onCropComplete,
}: AvatarCropperModalProps) {
  const [zoom, setZoom] = useState<number>(1);
  const [position, setPosition] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [imgSize, setImgSize] = useState<{ width: number; height: number }>({ width: 512, height: 512 });
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [dragStart, setDragStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const imageRef = useRef<HTMLImageElement>(null);

  const displaySrc = (imageSrc && imageSrc.trim() !== '') 
    ? imageSrc 
    : 'https://cdn.myanimelist.net/images/characters/9/310307.jpg';

  // Calculate base display dimensions to cover 240x240 container perfectly
  const CONTAINER_SIZE = 240;
  const aspect = (imgSize.width && imgSize.height) ? imgSize.width / imgSize.height : 1;
  
  let baseWidth = CONTAINER_SIZE;
  let baseHeight = CONTAINER_SIZE;
  if (aspect >= 1) {
    baseHeight = CONTAINER_SIZE;
    baseWidth = CONTAINER_SIZE * aspect;
  } else {
    baseWidth = CONTAINER_SIZE;
    baseHeight = CONTAINER_SIZE / aspect;
  }

  const dispWidth = baseWidth * zoom;
  const dispHeight = baseHeight * zoom;

  const maxX = dispWidth >= CONTAINER_SIZE ? (dispWidth - CONTAINER_SIZE) / 2 : (CONTAINER_SIZE - dispWidth * 0.2) / 2;
  const maxY = dispHeight >= CONTAINER_SIZE ? (dispHeight - CONTAINER_SIZE) / 2 : (CONTAINER_SIZE - dispHeight * 0.2) / 2;

  const clampedX = Math.max(-maxX, Math.min(maxX, position.x));
  const clampedY = Math.max(-maxY, Math.min(maxY, position.y));

  // Reset controls when a new image is loaded or modal opens
  useEffect(() => {
    if (isOpen) {
      setZoom(1);
      setPosition({ x: 0, y: 0 });
    }
  }, [isOpen, imageSrc]);

  // Lock background page & IosScrollGlide scrolling while cropper modal is open
  useEffect(() => {
    if (!isOpen) return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevDocOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevDocOverflow;
    };
  }, [isOpen]);

  const handleImageLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const target = e.currentTarget;
    if (target.naturalWidth && target.naturalHeight) {
      setImgSize({ width: target.naturalWidth, height: target.naturalHeight });
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    setIsDragging(true);
    setDragStart({ x: e.clientX - clampedX, y: e.clientY - clampedY });
  };

  const handleMouseMove = useCallback((e: MouseEvent) => {
    if (!isDragging) return;
    const rawX = e.clientX - dragStart.x;
    const rawY = e.clientY - dragStart.y;
    setPosition({
      x: Math.max(-maxX, Math.min(maxX, rawX)),
      y: Math.max(-maxY, Math.min(maxY, rawY)),
    });
  }, [isDragging, dragStart, maxX, maxY]);

  const handleMouseUp = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      setDragStart({
        x: e.touches[0].clientX - clampedX,
        y: e.touches[0].clientY - clampedY,
      });
    }
  };

  const handleTouchMove = useCallback((e: TouchEvent) => {
    if (!isDragging || e.touches.length !== 1) return;
    const rawX = e.touches[0].clientX - dragStart.x;
    const rawY = e.touches[0].clientY - dragStart.y;
    setPosition({
      x: Math.max(-maxX, Math.min(maxX, rawX)),
      y: Math.max(-maxY, Math.min(maxY, rawY)),
    });
  }, [isDragging, dragStart, maxX, maxY]);

  const handleTouchEnd = useCallback(() => {
    setIsDragging(false);
  }, []);

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    setZoom((z) => Math.min(3, Math.max(0.3, +(z + delta).toFixed(2))));
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      window.addEventListener('touchmove', handleTouchMove);
      window.addEventListener('touchend', handleTouchEnd);
    }
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isDragging, handleMouseMove, handleMouseUp, handleTouchMove, handleTouchEnd]);

  const handleReset = () => {
    setZoom(1);
    setPosition({ x: 0, y: 0 });
  };

  const handleApply = async () => {
    if (!displaySrc) return;
    setIsProcessing(true);

    try {
      let img = new Image();

      try {
        if (!displaySrc.startsWith('data:') && !displaySrc.startsWith('blob:')) {
          img.crossOrigin = 'anonymous';
        }
        img.src = displaySrc;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
      } catch (corsErr) {
        img = new Image();
        img.src = displaySrc;
        await new Promise((resolve, reject) => {
          img.onload = resolve;
          img.onerror = reject;
        });
      }

      const canvas = document.createElement('canvas');
      const OUTPUT_SIZE = 512;
      canvas.width = OUTPUT_SIZE;
      canvas.height = OUTPUT_SIZE;
      const ctx = canvas.getContext('2d');

      if (!ctx) throw new Error('Could not get canvas context');

      // Circular clip mask
      ctx.beginPath();
      ctx.arc(OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, OUTPUT_SIZE / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();

      const sf = OUTPUT_SIZE / CONTAINER_SIZE;
      const drawW = dispWidth * sf;
      const drawH = dispHeight * sf;
      const drawX = (OUTPUT_SIZE / 2) - (drawW / 2) + (clampedX * sf);
      const drawY = (OUTPUT_SIZE / 2) - (drawH / 2) + (clampedY * sf);

      ctx.drawImage(img, drawX, drawY, drawW, drawH);

      let croppedDataUrl = displaySrc;
      try {
        croppedDataUrl = canvas.toDataURL('image/png', 0.95);
      } catch (taintedErr) {
        console.warn('Canvas tainted by CORS, returning original displaySrc:', taintedErr);
      }

      onCropComplete(croppedDataUrl);
    } catch (err) {
      console.error('Failed to crop image:', err);
      onCropComplete(displaySrc);
    } finally {
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  const displayFont = {
    fontFamily: 'var(--font-m3-display), var(--font-m3-body), ui-rounded, sans-serif',
  };

  const modalContent = (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[100020] flex items-center justify-center pt-[74px] pb-[88px] px-3 sm:px-5 overflow-hidden overscroll-contain"
        style={{
          backgroundColor: 'rgba(6, 6, 9, 0.6)',
          backdropFilter: 'blur(20px) saturate(1.25)',
          WebkitBackdropFilter: 'blur(20px) saturate(1.25)',
          ...displayFont,
        }}
        onClick={(e) => { if (e.target === e.currentTarget && !isProcessing) onClose(); }}
      >
        <motion.div
          initial={{ scale: 0.96, opacity: 0, y: 14 }}
          animate={{ scale: 1, opacity: 1, y: 0 }}
          exit={{ scale: 0.97, opacity: 0, y: 10 }}
          transition={{ duration: 0.24, ease: [0.32, 0.72, 0, 1] }}
          className="relative w-full max-w-lg sm:max-w-xl max-h-full rounded-[34px] flex flex-col overflow-hidden mx-auto text-white"
          style={{
            backgroundColor: 'rgba(18, 18, 22, 0.9)',
            backdropFilter: 'blur(34px) saturate(1.5)',
            WebkitBackdropFilter: 'blur(34px) saturate(1.5)',
            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.1), 0 32px 90px rgba(0,0,0,0.85)',
          }}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-6 pt-6 pb-3 shrink-0">
            <div>
              <h3 className="text-[22px] font-semibold text-white tracking-tight leading-tight">
                Edit Avatar
              </h3>
              <p className="text-[13.5px] text-zinc-400 font-medium mt-0.5">
                Drag to reposition, pinch or slide to zoom
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close editor"
              className="w-10 h-10 flex items-center justify-center rounded-full bg-white/[0.08] hover:bg-white/[0.16] text-zinc-200 hover:text-white transition-colors ios-tap shrink-0"
            >
              <KagemiIcon name="close" size={18} strokeWidth={2.7} />
            </button>
          </div>

          {/* Interactive Circular Viewport */}
          <div className="px-6 py-5 flex flex-col items-center justify-center overflow-y-auto min-h-0 flex-1 no-scrollbar">
            <div
              ref={containerRef}
              onMouseDown={handleMouseDown}
              onTouchStart={handleTouchStart}
              onWheel={handleWheel}
              className="relative w-[240px] h-[240px] rounded-full overflow-hidden cursor-grab active:cursor-grabbing select-none group touch-none bg-zinc-950 flex items-center justify-center"
              style={{
                boxShadow: '0 0 0 3px rgba(45, 212, 191, 0.45), 0 0 42px rgba(20, 184, 166, 0.18), 0 20px 50px rgba(0,0,0,0.6)',
              }}
            >
              <div
                className="absolute inset-0 flex items-center justify-center pointer-events-none"
                style={{
                  transform: `translate(${clampedX}px, ${clampedY}px)`,
                  transition: isDragging ? 'none' : 'transform 0.05s ease-out',
                }}
              >
                <img
                  ref={imageRef}
                  src={displaySrc}
                  alt="Avatar Crop Preview"
                  onLoad={handleImageLoad}
                  referrerPolicy="no-referrer"
                  style={{
                    width: `${dispWidth}px`,
                    height: `${dispHeight}px`,
                    maxWidth: 'none',
                    maxHeight: 'none',
                  }}
                  className="object-cover select-none pointer-events-none shrink-0"
                  draggable={false}
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://cdn.myanimelist.net/images/characters/9/310307.jpg';
                  }}
                />
              </div>

              {/* Minimal Rule-of-Thirds Grid */}
              <div className="absolute inset-0 rounded-full pointer-events-none grid grid-cols-3 grid-rows-3 opacity-0 group-hover:opacity-55 transition-opacity z-10">
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-r border-b border-white/25" />
                <div className="border-b border-white/25" />
                <div className="border-r border-white/25" />
                <div className="border-r border-white/25" />
                <div />
              </div>

              {/* Subtle Hover Hint */}
              <div className="absolute bottom-3 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none z-10">
                <span className="px-3 py-1 rounded-full bg-black/70 backdrop-blur-md text-[11.5px] font-medium text-white whitespace-nowrap">
                  Drag to move
                </span>
              </div>

              {/* Equipped Frame Preview */}
              {activeFrameId && activeFrameId !== 'default' && activeFrameId !== 'none' && (
                <div className="absolute inset-0 pointer-events-none z-20">
                  <FantasyFrame frameId={activeFrameId} transparentBg className="w-full h-full scale-[1.15]">
                    <div className="w-full h-full" />
                  </FantasyFrame>
                </div>
              )}
            </div>

            {/* Borderless Zoom Controls */}
            <div className="w-full mt-7 p-4 rounded-[26px] space-y-3" style={{ backgroundColor: 'rgba(255, 255, 255, 0.048)' }}>
              <div className="flex items-center justify-between text-[13.5px] font-semibold">
                <span className="text-zinc-200">
                  Zoom <span className="text-teal-300 ml-1">{Math.round(zoom * 100)}%</span>
                </span>
                <button
                  type="button"
                  onClick={handleReset}
                  className="h-7 px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.14] flex items-center gap-1.5 text-[12px] text-zinc-200 transition-colors ios-tap"
                >
                  <KagemiIcon name="refresh" size={13} strokeWidth={2.5} /> Reset
                </button>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.3, +(z - 0.1).toFixed(2)))}
                  aria-label="Zoom out"
                  className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-100 transition-colors ios-tap shrink-0"
                >
                  <KagemiIcon name="minus" size={16} />
                </button>

                <input
                  type="range"
                  min="0.3"
                  max="3"
                  step="0.02"
                  value={zoom}
                  onChange={(e) => setZoom(parseFloat(e.target.value))}
                  className="flex-1 h-2 bg-white/[0.12] rounded-full cursor-pointer"
                  style={{ accentColor: '#2dd4bf' }}
                />

                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, +(z + 0.1).toFixed(2)))}
                  aria-label="Zoom in"
                  className="w-9 h-9 rounded-full bg-white/[0.08] hover:bg-white/[0.15] flex items-center justify-center text-zinc-100 transition-colors ios-tap shrink-0"
                >
                  <KagemiIcon name="plus" size={16} />
                </button>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="px-6 pb-6 pt-2 flex items-center justify-end gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onClose}
              disabled={isProcessing}
              className="h-11 px-6 rounded-full bg-white/[0.08] hover:bg-white/[0.14] text-[14.5px] font-semibold text-zinc-200 hover:text-white transition-colors ios-tap"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApply}
              disabled={isProcessing}
              className="h-11 px-7 rounded-full bg-white hover:bg-zinc-200 text-[#09090b] text-[14.5px] font-semibold inline-flex items-center gap-2 transition-colors ios-tap disabled:opacity-50"
            >
              {isProcessing ? (
                <span>Saving…</span>
              ) : (
                <>
                  <KagemiIcon name="check" size={16} strokeWidth={3} /> Save Avatar
                </>
              )}
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );

  if (typeof window !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}
