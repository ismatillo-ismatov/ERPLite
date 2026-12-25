import { useEffect, useLayoutEffect, useRef, useState } from 'react';

/**
 * Toza raqam qiymatini minglik bo'sh joy ajratkichi bilan ko'rinish matniga aylantiradi.
 * Masalan: "12000000" -> "12 000 000", "12500.5" -> "12 500.5", "0." -> "0."
 */
export function formatNumberForDisplay(value) {
  if (value === null || value === undefined || value === '') return '';
  const str = String(value);
  const isNeg = str.startsWith('-');
  const unsigned = isNeg ? str.slice(1) : str;
  const dotIdx = unsigned.indexOf('.');
  const intPart = dotIdx >= 0 ? unsigned.slice(0, dotIdx) : unsigned;
  const decPart = dotIdx >= 0 ? unsigned.slice(dotIdx) : '';
  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${isNeg ? '-' : ''}${formattedInt}${decPart}`;
}

/**
 * Formatlangan matn ichida sigCount ta ahamiyatli belgidan (bo'sh joydan tashqari)
 * keyingi kursor pozitsiyasini topadi.
 */
function findCursorPosInFormatted(formatted, sigCount) {
  if (sigCount <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i += 1) {
    if (formatted[i] !== ' ') {
      seen += 1;
      if (seen === sigCount) {
        return i + 1;
      }
    }
  }
  return formatted.length;
}

/**
 * Foydalanuvchi kiritgan yoki nusxalab qo'ygan matnni toza raqam ko'rinishiga keltiradi
 * hamda kursor pozitsiyasini aniq hisoblab qaytaradi.
 */
export function sanitizeNumberInput(
  rawInput,
  { allowDecimal = false, cursorPos = rawInput.length, isPaste = false } = {}
) {
  let effectiveRaw = String(rawInput ?? '');
  let effectiveCursor = typeof cursorPos === 'number' ? cursorPos : effectiveRaw.length;

  // allowDecimal={false} da nusxalab qo'yilgan "12,500,000.00" kabi matndan kasr qismni olib tashlash
  if (!allowDecimal && isPaste) {
    const dots = [];
    for (let i = 0; i < effectiveRaw.length; i += 1) {
      if (effectiveRaw[i] === '.') dots.push(i);
    }
    if (dots.length === 1) {
      const dIdx = dots[0];
      const afterDotDigits = effectiveRaw.slice(dIdx + 1).replace(/[^\d]/g, '');
      const hasComma = effectiveRaw.includes(',');
      if (afterDotDigits.length > 0 && (hasComma || afterDotDigits.length <= 2)) {
        effectiveRaw = effectiveRaw.slice(0, dIdx);
        effectiveCursor = Math.min(effectiveCursor, effectiveRaw.length);
      }
    }
  }

  let decimalIndex = -1;

  if (allowDecimal) {
    const dotIndices = [];
    const commaIndices = [];
    for (let i = 0; i < effectiveRaw.length; i += 1) {
      if (effectiveRaw[i] === '.') dotIndices.push(i);
      else if (effectiveRaw[i] === ',') commaIndices.push(i);
    }

    if (dotIndices.length === 1 && commaIndices.length === 0) {
      decimalIndex = dotIndices[0];
    } else if (dotIndices.length === 0 && commaIndices.length === 1) {
      decimalIndex = commaIndices[0];
    } else if (dotIndices.length === 0 && commaIndices.length >= 2) {
      // Masalan: "12,500,000" — barcha vergullar minglik ajratkich
      decimalIndex = -1;
    } else if (dotIndices.length >= 2 && commaIndices.length === 0) {
      const noSpaces = effectiveRaw.replace(/[\s\u00A0\u202F]/g, '');
      if (isPaste && /^\d{1,3}(\.\d{3}){2,}$/.test(noSpaces)) {
        // Masalan: "12.500.000" — barcha nuqtalar minglik ajratkich
        decimalIndex = -1;
      } else if (!isPaste && effectiveCursor > 0 && effectiveRaw[effectiveCursor - 1] === '.') {
        // Mavjud nuqta bor paytda yana nuqta bosilganda avvalgi nuqtani saqlab qolamiz
        decimalIndex = dotIndices.find((idx) => idx !== effectiveCursor - 1) ?? dotIndices[0];
      } else {
        decimalIndex = dotIndices[0];
      }
    } else if (dotIndices.length > 0 && commaIndices.length > 0) {
      if (isPaste) {
        const lastDot = dotIndices[dotIndices.length - 1];
        const lastComma = commaIndices[commaIndices.length - 1];
        if (lastDot > lastComma && dotIndices.length === 1) {
          // Masalan: "12,500,000.5"
          decimalIndex = lastDot;
        } else if (lastComma > lastDot && commaIndices.length === 1) {
          // Masalan: "12.500.000,5"
          decimalIndex = lastComma;
        } else {
          decimalIndex = -1;
        }
      } else {
        // Avvalgi nuqta mavjud bo'lib, foydalanuvchi vergul bosganda vergulni e'tiborsiz qoldiramiz
        decimalIndex = dotIndices[0];
      }
    }
  }

  let clean = '';
  let sigBeforeCursor = 0;

  for (let i = 0; i < effectiveRaw.length; i += 1) {
    const ch = effectiveRaw[i];
    if (ch >= '0' && ch <= '9') {
      clean += ch;
      if (i < effectiveCursor) sigBeforeCursor += 1;
    } else if (i === decimalIndex) {
      clean += '.';
      if (i < effectiveCursor) sigBeforeCursor += 1;
    }
  }

  // ".5" -> "0.5", "." -> "0."
  if (clean.startsWith('.')) {
    clean = `0${clean}`;
    if (sigBeforeCursor > 0) sigBeforeCursor += 1;
  }

  // Boshidagi ortiqcha nollarni tozalash: "00500" -> "500", lekin "0" va "0.5" saqlansin
  const dotIdx = clean.indexOf('.');
  let intPart = dotIdx >= 0 ? clean.slice(0, dotIdx) : clean;
  const decPart = dotIdx >= 0 ? clean.slice(dotIdx) : '';

  if (intPart.length > 1 && intPart.startsWith('0')) {
    const strippedInt = intPart.replace(/^0+/, '') || '0';
    const removedCount = intPart.length - strippedInt.length;
    sigBeforeCursor -= Math.min(sigBeforeCursor, removedCount);
    intPart = strippedInt;
    clean = `${intPart}${decPart}`;
  }

  const formattedValue = formatNumberForDisplay(clean);
  const nextCursor = findCursorPosInFormatted(formattedValue, sigBeforeCursor);

  return {
    cleanValue: clean,
    formattedValue,
    cursorPos: nextCursor,
  };
}

export default function FormattedNumberInput({
  value = '',
  onChange,
  allowDecimal = false,
  min,
  max,
  placeholder,
  disabled = false,
  readOnly = false,
  className = '',
  onKeyDown,
  onBlur,
  onPaste,
  ...rest
}) {
  const inputRef = useRef(null);
  const pendingCursorRef = useRef(null);
  const wasPasteRef = useRef(false);
  const [cursorTick, setCursorTick] = useState(0);

  const normalizedPropValue =
    value === null || value === undefined ? '' : String(value);
  const displayValue = formatNumberForDisplay(normalizedPropValue);

  // Kursor pozitsiyasini DOM yangilangandan darhol keyin tiklash
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (pendingCursorRef.current === null || !el) return;
    const pos = Math.min(pendingCursorRef.current, el.value.length);
    pendingCursorRef.current = null;
    if (document.activeElement === el) {
      el.setSelectionRange(pos, pos);
    }
  }, [displayValue, cursorTick]);

  // HTML5 form validatsiyasi uchun min / max tekshiruvi
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;

    const str = normalizedPropValue.trim();
    if (str === '' || str === '.' || str === '-') {
      el.setCustomValidity('');
      return;
    }

    const num = Number(str);
    if (Number.isNaN(num)) {
      el.setCustomValidity("To'g'ri raqam kiriting");
      return;
    }

    if (min !== undefined && min !== null && min !== '' && num < Number(min)) {
      el.setCustomValidity(
        `Qiymat ${formatNumberForDisplay(min)} dan kichik bo'lmasligi kerak`
      );
      return;
    }

    if (max !== undefined && max !== null && max !== '' && num > Number(max)) {
      el.setCustomValidity(
        `Qiymat ${formatNumberForDisplay(max)} dan katta bo'lmasligi kerak`
      );
      return;
    }

    el.setCustomValidity('');
  }, [normalizedPropValue, min, max]);

  const applySanitized = (rawInput, cursorPos, isPaste) => {
    const { cleanValue, cursorPos: nextCursor } = sanitizeNumberInput(rawInput, {
      allowDecimal,
      cursorPos,
      isPaste,
    });

    pendingCursorRef.current = nextCursor;

    if (cleanValue === normalizedPropValue) {
      setCursorTick((n) => n + 1);
    } else {
      onChange?.(cleanValue);
    }
  };

  const handleChange = (e) => {
    if (readOnly || disabled) return;
    const isPaste = wasPasteRef.current;
    wasPasteRef.current = false;
    applySanitized(e.target.value, e.target.selectionStart, isPaste);
  };

  const handlePaste = (e) => {
    wasPasteRef.current = true;
    onPaste?.(e);
  };

  const handleKeyDown = (e) => {
    onKeyDown?.(e);
    if (e.defaultPrevented || readOnly || disabled) return;

    const el = inputRef.current;
    if (!el) return;
    const { selectionStart, selectionEnd } = el;
    if (selectionStart === null || selectionStart !== selectionEnd) return;

    // Bo'sh joy (minglik ajratkich) ustidan Backspace bosilganda undan oldingi raqamni o'chirish
    if (
      e.key === 'Backspace' &&
      selectionStart >= 2 &&
      displayValue[selectionStart - 1] === ' '
    ) {
      e.preventDefault();
      const nextRaw =
        displayValue.slice(0, selectionStart - 2) + displayValue.slice(selectionStart);
      applySanitized(nextRaw, selectionStart - 2, false);
      return;
    }

    // Bo'sh joydan oldin Delete bosilganda undan keyingi raqamni o'chirish
    if (
      e.key === 'Delete' &&
      selectionStart + 1 < displayValue.length &&
      displayValue[selectionStart] === ' '
    ) {
      e.preventDefault();
      const nextRaw =
        displayValue.slice(0, selectionStart) + displayValue.slice(selectionStart + 2);
      applySanitized(nextRaw, selectionStart, false);
    }
  };

  const handleBlur = (e) => {
    if (!readOnly && !disabled && allowDecimal && normalizedPropValue.endsWith('.')) {
      const trimmed = normalizedPropValue.slice(0, -1);
      onChange?.(trimmed);
    }
    onBlur?.(e);
  };

  return (
    <input
      ref={inputRef}
      type="text"
      inputMode={allowDecimal ? 'decimal' : 'numeric'}
      autoComplete="off"
      value={displayValue}
      onChange={handleChange}
      onPaste={handlePaste}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      className={className}
      {...rest}
    />
  );
}
