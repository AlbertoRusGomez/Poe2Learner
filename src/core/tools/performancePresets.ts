import type { CharacterBuild } from '../../types/build';
import type { SystemHardwareDto } from '../../types/ipc';

export type SystemHardwareInfo = SystemHardwareDto;

export type PerformancePresetId = 'auto' | 'max_fps' | 'balanced' | 'quality';
export type HardwareTier = 'low' | 'mid' | 'high' | 'ultra';

export interface PerformancePreset {
  id: PerformancePresetId;
  label: string;
  subtitle: string;
  targetFps: string;
  settings: Record<string, string>;
}

export interface SettingMetadata {
  key: string;
  label: string;
  impact: 'fps' | 'ram' | 'clarity';
  hint: string;
}

export const SETTING_METADATA: Record<string, SettingMetadata> = {
  use_dynamic_particle_culling2: {
    key: 'use_dynamic_particle_culling2',
    label: 'Dynamic Particle Culling',
    impact: 'fps',
    hint: 'Recorta partículas de explosiones (Gas Arrow, Blazing Salvo, Spark, CoC). Clave para evitar caídas a 25–30 FPS.',
  },
  use_dynamic_resolution: {
    key: 'use_dynamic_resolution',
    label: 'Resolución dinámica',
    impact: 'fps',
    hint: 'Baja ligeramente la escala 3D solo en picos de explosiones para sostener el FPS objetivo.',
  },
  dynamic_resolution_fps: {
    key: 'dynamic_resolution_fps',
    label: 'FPS objetivo (Res. dinámica)',
    impact: 'fps',
    hint: 'Debe coincidir con tu objetivo real (60–80 FPS), no 120 FPS si tu equipo no llega estable.',
  },
  upscale: {
    key: 'upscale',
    label: 'Escalado (DLSS / FSR / XeSS)',
    impact: 'fps',
    hint: 'Usa DLSS en GPU NVIDIA RTX para ganar FPS sin emborronar tanto.',
  },
  upscale_quality: {
    key: 'upscale_quality',
    label: 'Calidad de escalado',
    impact: 'fps',
    hint: 'Performance o Balanced recuperan muchos FPS frente a UltraQuality.',
  },
  upscale_resolution: {
    key: 'upscale_resolution',
    label: 'Resolución de escalado',
    impact: 'fps',
    hint: 'Sincronizada con la calidad del upscaler.',
  },
  shadow_type: {
    key: 'shadow_type',
    label: 'Sombras',
    impact: 'fps',
    hint: 'Low reduce mucho la carga de GPU y CPU en packs densos.',
  },
  global_illumination_detail: {
    key: 'global_illumination_detail',
    label: 'Global Illumination',
    impact: 'fps',
    hint: '0 (Off/Low) es la mejora individual más grande en PoE2.',
  },
  light_quality: {
    key: 'light_quality',
    label: 'Calidad de iluminación',
    impact: 'fps',
    hint: 'Bajarlo alivia las explosiones de fuego continuas (Gas Arrow, Firestorm).',
  },
  water_detail: {
    key: 'water_detail',
    label: 'Detalle del agua',
    impact: 'fps',
    hint: '0 ahorra GPU sin afectar jugabilidad.',
  },
  screenspace_effects: {
    key: 'screenspace_effects',
    label: 'Efectos Screen-Space',
    impact: 'fps',
    hint: 'Desactiva distorsiones/reflejos caros durante explosiones masivas.',
  },
  screenspace_effects_resolution: {
    key: 'screenspace_effects_resolution',
    label: 'Resolución Screen-Space',
    impact: 'fps',
    hint: '0 usa resolución reducida para post-procesado.',
  },
  bloom_strength: {
    key: 'bloom_strength',
    label: 'Intensidad de Bloom',
    impact: 'clarity',
    hint: 'Bajarlo a 0.25–0.4 reduce el destello cegador del fuego y mejora visibilidad.',
  },
  time_manipulation_effects: {
    key: 'time_manipulation_effects',
    label: 'Efectos de distorsión temporal',
    impact: 'fps',
    hint: 'Desactivarlo evita tirones en eventos pesados.',
  },
  texture_quality: {
    key: 'texture_quality',
    label: 'Calidad de texturas',
    impact: 'ram',
    hint: 'Medium ahorra bastante VRAM y RAM cuando el sistema ronda el 90%.',
  },
  texture_filtering: {
    key: 'texture_filtering',
    label: 'Filtrado anisotrópico',
    impact: 'ram',
    hint: '4x o 2x es suficiente y consume menos ancho de banda.',
  },
  screen_shake_v2: {
    key: 'screen_shake_v2',
    label: 'Sacudida de cámara',
    impact: 'clarity',
    hint: 'Mejor legibilidad durante explosiones repetidas.',
  },
  channel_count: {
    key: 'channel_count',
    label: 'Canales de sonido',
    impact: 'fps',
    hint: 'low evita cuellos de botella de CPU cuando explotan decenas de enemigos a la vez.',
  },
  reverb_enabled2: {
    key: 'reverb_enabled2',
    label: 'Reverberación de audio',
    impact: 'fps',
    hint: 'false reduce carga de CPU en combate denso.',
  },
};

export function classifyHardwareTier(hw: SystemHardwareInfo): {
  tier: HardwareTier;
  label: string;
  reason: string;
} {
  const vram = hw.vramGb ?? 6;
  const gpu = hw.gpuName.toLowerCase();

  if (vram >= 16 && hw.totalRamGb >= 31 && /4080|4090|7900|3090/.test(gpu)) {
    return {
      tier: 'ultra',
      label: 'Gama Ultra',
      reason: `${hw.gpuName} (${vram} GB VRAM) · ${hw.totalRamGb} GB RAM`,
    };
  }
  if (vram >= 10 && hw.totalRamGb >= 24 && /4070|3080|7800|6800|6900|6950/.test(gpu)) {
    return {
      tier: 'high',
      label: 'Gama Alta',
      reason: `${hw.gpuName} (${vram} GB VRAM) · ${hw.totalRamGb} GB RAM`,
    };
  }
  if (vram >= 6 && hw.totalRamGb >= 15) {
    return {
      tier: 'mid',
      label: 'Gama Media',
      reason: `${hw.gpuName}${hw.vramGb ? ` (${hw.vramGb} GB VRAM)` : ''} · ${hw.totalRamGb} GB RAM`,
    };
  }
  return {
    tier: 'low',
    label: 'Gama Básica / RAM justa',
    reason: `${hw.gpuName}${hw.vramGb ? ` (${hw.vramGb} GB VRAM)` : ''} · ${hw.totalRamGb} GB RAM`,
  };
}

const HEAVY_PARTICLE_SKILLS = [
  'gas arrow',
  'blazing salvo',
  'spark',
  'firestorm',
  'detonate dead',
  'cast on critical',
  'cast on elemental ailment',
  'ice nova',
  'lightning arrow',
  'flame wall',
  'poisonburst arrow',
  'volcanic fissure',
  'rain of arrows',
];

export function detectHeavyParticleSkills(build: CharacterBuild | null | undefined): string[] {
  if (!build) return [];
  const hits: string[] = [];
  for (const s of build.skills) {
    const lower = s.name.trim().toLowerCase();
    if (HEAVY_PARTICLE_SKILLS.some((k) => lower.includes(k))) {
      hits.push(s.name);
    }
  }
  return Array.from(new Set(hits));
}

export function buildPerformancePresets(
  hw: SystemHardwareInfo,
  currentSettings: Record<string, string>,
  build?: CharacterBuild | null
): { recommendedId: PerformancePresetId; presets: PerformancePreset[]; heavySkills: string[] } {
  const { tier } = classifyHardwareTier(hw);
  const heavySkills = detectHeavyParticleSkills(build);
  const isNvidiaRtx = /nvidia|rtx/i.test(hw.gpuName);
  const preferredUpscaler = isNvidiaRtx
    ? 'DLSS'
    : currentSettings.upscale && currentSettings.upscale !== 'Off'
      ? currentSettings.upscale
      : 'FSR';

  const maxFps: PerformancePreset = {
    id: 'max_fps',
    label: 'Máximo FPS (Explosiones)',
    subtitle: 'Ideal para Gas Arrow, Blazing Salvo, Spark, CoC y mapas densos. Reduce al máximo partículas, bloom y RAM.',
    targetFps: '60–100 FPS estables',
    settings: {
      use_dynamic_particle_culling2: 'true',
      use_dynamic_resolution: 'true',
      dynamic_resolution_fps: '60',
      upscale: preferredUpscaler,
      upscale_quality: 'Performance',
      upscale_resolution: 'Performance',
      shadow_type: 'Low',
      global_illumination_detail: '0',
      light_quality: '0',
      water_detail: '0',
      screenspace_effects: '0',
      screenspace_effects_resolution: '0',
      bloom_strength: '0.25',
      time_manipulation_effects: 'false',
      texture_quality: 'Medium',
      texture_filtering: '2',
      screen_shake_v2: 'false',
      channel_count: 'low',
      reverb_enabled2: 'false',
    },
  };

  const balanced: PerformancePreset = {
    id: 'balanced',
    label: 'Equilibrado (Recomendado mapping)',
    subtitle: 'Activa Particle Culling y baja el consumo de RAM/VRAM manteniendo buena nitidez.',
    targetFps: '60–80 FPS estables',
    settings: {
      use_dynamic_particle_culling2: 'true',
      use_dynamic_resolution: 'true',
      dynamic_resolution_fps: '60',
      upscale: preferredUpscaler,
      upscale_quality: 'Balanced',
      upscale_resolution: 'Balanced',
      shadow_type: 'Low',
      global_illumination_detail: '0',
      light_quality: '0',
      water_detail: '0',
      screenspace_effects: '1',
      screenspace_effects_resolution: '0',
      bloom_strength: '0.35',
      time_manipulation_effects: 'false',
      texture_quality: hw.totalRamGb >= 24 && (hw.vramGb ?? 6) >= 8 ? 'Medium' : 'Low',
      texture_filtering: '4',
      screen_shake_v2: 'false',
      channel_count: 'low',
      reverb_enabled2: 'false',
    },
  };

  const quality: PerformancePreset = {
    id: 'quality',
    label: 'Calidad Visual (con culling)',
    subtitle: 'Para GPUs potentes; mantiene texturas altas pero activa culling para no caer en picos.',
    targetFps: '60+ FPS en gama alta',
    settings: {
      use_dynamic_particle_culling2: 'true',
      use_dynamic_resolution: 'false',
      dynamic_resolution_fps: '60',
      upscale: preferredUpscaler,
      upscale_quality: 'Quality',
      upscale_resolution: 'Quality',
      shadow_type: 'High',
      global_illumination_detail: '0',
      light_quality: '1',
      water_detail: '1',
      screenspace_effects: '2',
      screenspace_effects_resolution: '0',
      bloom_strength: '0.5',
      time_manipulation_effects: 'true',
      texture_quality: 'High',
      texture_filtering: '8',
      screen_shake_v2: 'false',
      channel_count: 'low',
      reverb_enabled2: 'false',
    },
  };

  // Auto-select recommended preset: heavy explosion builds OR tight RAM/low GPU push to max_fps
  const recommendedId: PerformancePresetId =
    tier === 'low' || heavySkills.length > 0 || hw.ramUsedPct >= 82
      ? 'max_fps'
      : tier === 'mid'
        ? 'balanced'
        : 'quality';

  const autoPreset =
    recommendedId === 'max_fps'
      ? maxFps
      : recommendedId === 'balanced'
        ? balanced
        : quality;

  return {
    recommendedId,
    presets: [
      {
        ...autoPreset,
        id: 'auto',
        label: 'Auto para tu PC',
        subtitle:
          heavySkills.length > 0
            ? `Ajustado a tu ${hw.gpuName} + build pesada en partículas (${heavySkills.join(', ')}).`
            : `Ajustado automáticamente a tu hardware (${hw.gpuName}, ${hw.totalRamGb} GB RAM).`,
      },
      maxFps,
      balanced,
      quality,
    ],
    heavySkills,
  };
}
