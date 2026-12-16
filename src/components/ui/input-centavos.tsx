import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

interface InputCentavosProps {
  valueCentavos: number;
  onChangeCentavos: (centavos: number) => void;
  className?: string;
  disabled?: boolean;
}

function textoParaCentavos(texto: string): number {
  if (!texto) return 0;
  const limpo = texto
    .replace(/[^\d.,]/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const n = Number(limpo);
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.round(n * 100));
}

function centavosParaTexto(centavos: number): string {
  return (Math.max(0, centavos || 0) / 100).toFixed(2).replace(".", ",");
}

export function InputCentavos({ valueCentavos, onChangeCentavos, className, disabled }: InputCentavosProps) {
  const [texto, setTexto] = useState(() => centavosParaTexto(valueCentavos));
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!focused) {
      setTexto(centavosParaTexto(valueCentavos));
    }
  }, [valueCentavos, focused]);

  useEffect(() => {
    if (focused && inputRef.current) {
      inputRef.current.select();
    }
  }, [focused]);

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      disabled={disabled}
      className={cn("font-mono", className)}
      value={texto}
      onChange={(e) => {
        const cru = e.target.value.replace(/[^\d.,]/g, "");
        setTexto(cru);
        onChangeCentavos(textoParaCentavos(cru));
      }}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setTexto(centavosParaTexto(valueCentavos));
      }}
    />
  );
}
