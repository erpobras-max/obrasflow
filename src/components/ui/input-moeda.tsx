import { useState, useRef, useEffect } from "react";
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

  // Seleciona tudo DEPOIS do React re-renderizar com o rawText correto
  useEffect(() => {
    if (focused && inputRef.current) {
      inputRef.current.select();
    }
  }, [focused]);

  const handleFocus = () => {
    setRawText(value ? value.toFixed(2).replace(".", ",") : "");
    setFocused(true);
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const sanitized = e.target.value.replace(/[^\d,\.]/g, "");
    setRawText(sanitized);
  };

  const handleBlur = () => {
    setFocused(false);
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
