import { useState, useRef } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface InputMoedaProps {
  value: number;
  onChange: (val: number) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
}

/**
 * Input de valor monetário em pt-BR.
 * - Em foco: edição livre (vírgula como separador decimal)
 * - Ao sair: formata para "1.000,50"
 * - Aceita "1000", "1000,50", "1.000,50" → todos viram o valor correto
 */
export function InputMoeda({
  value,
  onChange,
  className,
  placeholder = "0,00",
  disabled,
  readOnly,
}: InputMoedaProps) {
  const [focused, setFocused] = useState(false);
  const [rawText, setRawText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const formatted =
    value != null && value !== 0
      ? value.toLocaleString("pt-BR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : "";

  const handleFocus = () => {
    setFocused(true);
    // Mostra o valor atual editável com vírgula decimal
    setRawText(value ? value.toFixed(2).replace(".", ",") : "");
    // Seleciona tudo para facilitar a substituição
    setTimeout(() => inputRef.current?.select(), 0);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    // Permite dígitos, vírgula e ponto
    const sanitized = e.target.value.replace(/[^\d,\.]/g, "");
    setRawText(sanitized);
  };

  const handleBlur = () => {
    setFocused(false);
    // Remove pontos de milhar, troca vírgula decimal por ponto
    const normalized = rawText.replace(/\./g, "").replace(",", ".");
    const parsed = parseFloat(normalized);
    onChange(isNaN(parsed) ? 0 : Math.round(parsed * 100) / 100);
  };

  return (
    <Input
      ref={inputRef}
      type="text"
      inputMode="decimal"
      value={focused ? rawText : formatted}
      onChange={handleChange}
      onFocus={handleFocus}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      className={cn("font-mono", className)}
    />
  );
}
