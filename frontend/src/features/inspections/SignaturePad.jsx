import { useEffect, useRef, useState } from 'react';
import { Eraser, PenLine } from 'lucide-react';
import { Button, cx } from '../../components/ui';

/** Touch / mouse / pen signature capture. Calls onChange(dataUrl | null). */
export default function SignaturePad({ onChange, disabled }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const ink = useRef(false);
  const [hasInk, setHasInk] = useState(false);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ratio = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * ratio;
    canvas.height = rect.height * ratio;
    const ctx = canvas.getContext('2d');
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#1f2a5a';
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
  }, []);

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const down = (e) => {
    if (disabled) return;
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvasRef.current.getContext('2d');
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext('2d');
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
    if (!ink.current) {
      ink.current = true;
      setHasInk(true);
    }
  };
  const up = () => {
    if (!drawing.current) return;
    drawing.current = false;
    if (ink.current) onChange(canvasRef.current.toDataURL('image/png'));
  };

  const clear = () => {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, rect.width, rect.height);
    ink.current = false;
    setHasInk(false);
    onChange(null);
  };

  return (
    <div>
      <div className={cx('relative overflow-hidden rounded-xl border bg-white', disabled ? 'border-line opacity-60' : hasInk ? 'border-accent-300' : 'border-dashed border-neutral-300')}>
        <canvas
          ref={canvasRef}
          className="block h-44 w-full touch-none sm:h-48"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerLeave={up}
          aria-label="Client signature pad. Draw a signature with your finger, pen or mouse."
          role="img"
        />
        {!hasInk && (
          <span className="pointer-events-none absolute inset-0 flex items-center justify-center gap-2 text-sm text-neutral-400">
            <PenLine className="h-4 w-4" aria-hidden="true" /> Client representative signs here
          </span>
        )}
        <span className="pointer-events-none absolute bottom-10 left-6 right-6 border-b border-neutral-200" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-11 left-6 text-lg text-neutral-300" aria-hidden="true">
          ×
        </span>
      </div>
      <div className="mt-1.5 flex justify-end">
        <Button size="sm" variant="ghost" icon={Eraser} onClick={clear} disabled={disabled || !hasInk}>
          Clear signature
        </Button>
      </div>
    </div>
  );
}
