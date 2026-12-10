/** Section colours for instrument groups (literal class names so Tailwind keeps them). */
export interface Tone {
  dot: string;
  soft: string;
  text: string;
  ring: string;
}

const TONES: Record<string, Tone> = {
  clarinet: { dot: 'bg-clarinet', soft: 'bg-clarinet-soft', text: 'text-clarinet', ring: 'border-clarinet/25' },
  saxophone: { dot: 'bg-saxophone', soft: 'bg-saxophone-soft', text: 'text-saxophone', ring: 'border-saxophone/25' },
  trumpet: { dot: 'bg-trumpet', soft: 'bg-trumpet-soft', text: 'text-trumpet', ring: 'border-trumpet/25' },
  rhythm: { dot: 'bg-rhythm', soft: 'bg-rhythm-soft', text: 'text-rhythm', ring: 'border-rhythm/25' },
  band: { dot: 'bg-band', soft: 'bg-band-soft', text: 'text-band', ring: 'border-band/25' },
  guest: { dot: 'bg-guest', soft: 'bg-guest-soft', text: 'text-guest', ring: 'border-guest/25' },
  custom: { dot: 'bg-custom', soft: 'bg-custom-soft', text: 'text-custom', ring: 'border-custom/25' },
};

export function toneFor(color: string | null | undefined): Tone {
  return TONES[color ?? 'custom'] ?? TONES.custom!;
}
