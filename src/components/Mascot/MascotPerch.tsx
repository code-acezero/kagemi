"use client";

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import PageMascot, { MascotReaction, PetFinish } from './PageMascot';
import { cn } from '@/lib/utils';
import { recordDailyTaskProgress } from '@/lib/dailyTasks';

export interface MascotCharacter {
  id: string;
  name: string;
  title: string;
  icon: string;
  supportedStyles?: string[];
  quotes: string[];
}

export const MASCOT_ROSTER: MascotCharacter[] = [
  {
    id: 'cat',
    name: 'Kage',
    title: 'Shadow Familiar',
    icon: '🐱',
    quotes: [
      "Meow~ Watching from the shadows!",
      "Did somebody say streaming marathon?",
      "Purr... poking me won't pause the video!",
      "Master, your next episode awaits!",
      "Kage bunshin no jutsu!",
    ],
  },
  {
    id: 'panda',
    name: 'Bao',
    title: 'Zen Master',
    icon: '🐼',
    quotes: [
      "Zen mode engaged... chill and watch.",
      "Bamboo snacks ready for the season finale!",
      "Slow down, traveler. Breathe and enjoy.",
      "Big soft hugs from the shadows!",
    ],
  },
  {
    id: 'fox',
    name: 'Kitsune',
    title: 'Shadow Spirit',
    icon: 'F',
    supportedStyles: ['color', 'ink', 'sketch', 'riso', 'paper'],
    quotes: [
      "Spotted your cursor.",
      "Shadow Garden's fluffiest agent.",
      "Boop received.",
      "Nine tails, zero regrets.",
    ],
  },
  {
    id: 'knight',
    name: 'Paladin',
    title: 'Order Guardian',
    icon: '🛡️',
    quotes: [
      "Shields ready, Master!",
      "Guarding your watchlist with my life!",
      "A true warrior never skips the intro!",
      "By the solemn oath of Shadow Garden!",
      "Honor! Glory! High-bitrate streaming!",
    ],
  },
  {
    id: 'wizard',
    name: 'Mage',
    title: 'Dark Sorcerer',
    icon: '🧙',
    quotes: [
      "Casting spell: Infinite Anime!",
      "Arcane frequency stabilized!",
      "Abracadabra... boop!",
      "The mana flows through your clicks!",
      "Knowledge is power. Anime is life.",
    ],
  },
  {
    id: 'drone',
    name: 'Scout-07',
    title: 'Cyber Recon',
    icon: '🛸',
    quotes: [
      "BEEP BOOP. Otaku detected.",
      "Scanning perimeter... all streams clear.",
      "Recon flight path locked to cursor.",
      "System firmware: Shadow OS v2.4.",
      "Thermal signatures nominal. Nice click!",
    ],
  },
  {
    id: 'frog',
    name: 'Shinobi',
    title: 'Ninja Amphibian',
    icon: '🐸',
    quotes: [
      "Ribbit! Stealth mode activated!",
      "Leaping across your screen!",
      "Secret ninja art: Instant Stream!",
      "You cannot catch the ninja frog!",
    ],
  },
  {
    id: 'dino',
    name: 'Rex',
    title: 'Chibi Kaiju',
    icon: '🦖',
    quotes: [
      "Rawr! (That means I like anime!)",
      "Tiny arms, huge love for cinema!",
      "Kaiju power roaring within!",
      "Don't extinguish my watch party!",
    ],
  },
];

export const STYLE_OPTIONS: { id: string; label: string; suffix: string; finish?: PetFinish }[] = [
  { id: 'noir', label: 'Noir Mint', suffix: '', finish: 'noir' },
  { id: 'carbon', label: 'Soft Muted', suffix: '', finish: 'carbon' },
  { id: 'mint', label: 'Mint Aura', suffix: '', finish: 'mint' },
  { id: 'ivory', label: 'Warm Frost', suffix: '', finish: 'ivory' },
  { id: 'color', label: 'Original Color', suffix: '', finish: 'original' },
  { id: 'ink', label: 'Manga Ink', suffix: '-ink', finish: 'original' },
  { id: 'sketch', label: 'Sketch', suffix: '-sketch', finish: 'original' },
  { id: 'riso', label: 'Two-Tone Riso', suffix: '-riso', finish: 'original' },
  { id: 'paper', label: 'Paper Craft', suffix: '-paper', finish: 'original' },
];

export interface MascotConfig {
  characterId: string;
  styleId: string;
  soundEnabled: boolean;
  hidden: boolean;
}

export const DEFAULT_CONFIG: MascotConfig = {
  characterId: 'cat',
  styleId: 'noir',
  soundEnabled: true,
  hidden: false,
};

export const MascotPerch: React.FC<{ 
  className?: string; 
  embedded?: boolean;
  size?: number;
  noMessages?: boolean;
  noEdit?: boolean;
  overrideCharacterId?: string;
  onBoopSpeech?: (text: string) => void;
}> = ({ 
  className, 
  embedded = false,
  size,
  noMessages = false,
  noEdit = false,
  overrideCharacterId,
  onBoopSpeech
}) => {
  const [config, setConfig] = useState<MascotConfig>(DEFAULT_CONFIG);
  const [mounted, setMounted] = useState(false);
  const [speech, setSpeech] = useState<string | null>(null);
  const bubbleTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Load saved config and listen for live updates from Settings page
  useEffect(() => {
    setMounted(true);
    try {
      const saved = localStorage.getItem('shadow_mascot_config');
      if (saved) {
        setConfig((prev) => ({ ...prev, ...JSON.parse(saved) }));
      }
    } catch {
      // Ignore
    }

    const handleConfigChange = (e: Event) => {
      const customEvent = e as CustomEvent<MascotConfig>;
      if (customEvent.detail) {
        setConfig(customEvent.detail);
      } else {
        try {
          const fresh = localStorage.getItem('shadow_mascot_config');
          if (fresh) setConfig((prev) => ({ ...prev, ...JSON.parse(fresh) }));
        } catch {}
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'shadow_mascot_config' && e.newValue) {
        try {
          setConfig(JSON.parse(e.newValue));
        } catch {}
      }
    };

    window.addEventListener('shadow_mascot_config_changed', handleConfigChange);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('shadow_mascot_config_changed', handleConfigChange);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const currentCharacter = useMemo(() => {
    const charId = overrideCharacterId || config.characterId;
    return MASCOT_ROSTER.find((c) => c.id === charId) || MASCOT_ROSTER[0];
  }, [overrideCharacterId, config.characterId]);

  // Compute finish palette + sprite sheet paths
  const activeStyle = useMemo(
    () => STYLE_OPTIONS.find((s) => s.id === config.styleId) || STYLE_OPTIONS[0],
    [config.styleId]
  );

  const finish: PetFinish = activeStyle.finish || 'noir';

  const { directionsPath, reactionsPath } = useMemo(() => {
    const char = currentCharacter;
    let filePrefix = char.id;

    if (char.supportedStyles && char.supportedStyles.includes(config.styleId) && activeStyle.suffix) {
      filePrefix = `${char.id}${activeStyle.suffix}`;
    }

    return {
      directionsPath: `/mascots/${filePrefix}-directions.webp`,
      reactionsPath: `/mascots/${filePrefix}-reactions.webp`,
    };
  }, [currentCharacter, config.styleId, activeStyle]);

  // Say something cute in the speech bubble
  const triggerSpeech = (customText?: string) => {
    const text = customText || currentCharacter.quotes[Math.floor(Math.random() * currentCharacter.quotes.length)];
    if (onBoopSpeech) {
      onBoopSpeech(text);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('shadow_pet_speak', { 
        detail: { text, petId: currentCharacter.id, petName: currentCharacter.name } 
      }));
    }
    if (noMessages) return;
    if (bubbleTimerRef.current) clearTimeout(bubbleTimerRef.current);
    setSpeech(text);
    bubbleTimerRef.current = setTimeout(() => {
      setSpeech(null);
    }, 3800);
  };

  const handleBoop = (info: { count: number; reaction: MascotReaction | null; isDizzy: boolean }) => {
    try {
      recordDailyTaskProgress('boop_pet', 1);
      recordDailyTaskProgress('weekly_routine_sun', 1);
    } catch (_) {}

    if (info.isDizzy) {
      triggerSpeech("Whoa, dizzy now.");
    } else if (info.reaction === 'heart') {
      triggerSpeech("Appreciate you.");
    } else if (info.reaction === 'sparkle') {
      triggerSpeech("Mint surge ready.");
    } else {
      triggerSpeech();
    }
  };

  // Occasional random friendly quip
  useEffect(() => {
    if (!mounted || config.hidden || noMessages) return;
    const interval = setInterval(() => {
      if (Math.random() > 0.65) {
        triggerSpeech();
      }
    }, 45000);
    return () => clearInterval(interval);
  }, [mounted, config.hidden, currentCharacter, noMessages]);

  if (!mounted || config.hidden) {
    return null;
  }

  return (
    <div className={cn("relative pointer-events-auto flex items-center justify-center select-none group shrink-0", className)}>
      {/* Clean Borderless Frosted Speech Bubble */}
      <AnimatePresence>
        {!noMessages && speech && (
          <motion.div
            initial={{ opacity: 0, y: -6, scale: 0.92 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -4, scale: 0.94 }}
            transition={{ duration: 0.2, ease: [0.32, 0.72, 0, 1] }}
            className="absolute top-full mt-2.5 left-1/2 -translate-x-1/2 z-[120] pointer-events-none whitespace-nowrap"
          >
            <div
              className="relative px-3.5 py-1.5 rounded-full text-zinc-100 text-[12.5px] font-medium tracking-tight shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
              style={{
                backgroundColor: 'rgba(20, 20, 25, 0.78)',
                backdropFilter: 'blur(20px) saturate(1.4)',
                WebkitBackdropFilter: 'blur(20px) saturate(1.4)',
                fontFamily: 'var(--font-m3-display), var(--font-poppins), ui-rounded, sans-serif',
              }}
            >
              <span>{speech}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <PageMascot
        directions={directionsPath}
        reactions={reactionsPath}
        finish={finish}
        size={size || (embedded ? 32 : 40)}
        label={currentCharacter.name}
        enableSound={config.soundEnabled}
        onBoop={handleBoop}
        className="transition-transform active:scale-95 cursor-pointer"
      />
    </div>
  );
};

export default MascotPerch;
