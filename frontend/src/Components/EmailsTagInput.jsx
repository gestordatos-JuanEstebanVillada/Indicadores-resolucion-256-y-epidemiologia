import React, {
  forwardRef,
  useCallback,
  useImperativeHandle,
  useState,
} from "react";
import { X } from "lucide-react";

import {
  dedupeEmailsPreserveOrder,
  isValidLaligaEmail,
  normalizeLaligaEmail,
  splitEmailTokens,
} from "../utils/laligaEmail";

const EmailsTagInput = forwardRef(function EmailsTagInput(
  {
    value = [],
    onChange,
    disabled = false,
    id,
    label = "Correos",
    helpText = 'Solo se permiten correos @laliga.org.co. Presiona Enter, coma o "Agregar".',
    legacyInvalid = [],
    onRemoveLegacyInvalid,
  },
  ref
) {
  const [draft, setDraft] = useState("");
  const [inlineError, setInlineError] = useState("");

  const emails = dedupeEmailsPreserveOrder(value || []);

  const commitTokens = useCallback(
    (tokens) => {
      if (!tokens.length) {
        return [];
      }
      const invalid = [];
      const accepted = [...emails];
      for (const token of tokens) {
        const normalized = normalizeLaligaEmail(token);
        if (!normalized) {
          continue;
        }
        if (!isValidLaligaEmail(normalized)) {
          invalid.push(token);
          continue;
        }
        if (!accepted.includes(normalized)) {
          accepted.push(normalized);
        }
      }
      if (invalid.length) {
        setInlineError(
          `Correo no permitido (solo @laliga.org.co): ${invalid.join(", ")}`
        );
      } else {
        setInlineError("");
      }
      if (accepted.length !== emails.length) {
        onChange?.(accepted);
      }
      return accepted;
    },
    [emails, onChange]
  );

  function tryAddDraft() {
    const tokens = splitEmailTokens(draft);
    if (!tokens.length) {
      return emails;
    }
    const next = commitTokens(tokens);
    setDraft("");
    return next;
  }

  useImperativeHandle(ref, () => ({
    commitPending() {
      if (!draft.trim()) {
        return emails;
      }
      const tokens = splitEmailTokens(draft);
      for (const token of tokens) {
        const normalized = normalizeLaligaEmail(token);
        if (!normalized) {
          continue;
        }
        if (!isValidLaligaEmail(normalized)) {
          setInlineError(
            `Correo no permitido (solo @laliga.org.co): ${token}`
          );
          return null;
        }
      }
      return tryAddDraft();
    },
    getEmails() {
      return emails;
    },
  }));

  function handleKeyDown(event) {
    if (event.key === "Enter" || event.key === "," || event.key === ";") {
      event.preventDefault();
      tryAddDraft();
    } else if (event.key === "Backspace" && !draft && emails.length) {
      onChange?.(emails.slice(0, -1));
    }
  }

  function handlePaste(event) {
    const text = event.clipboardData.getData("text");
    if (!text || !/[,;\s]/.test(text)) {
      return;
    }
    event.preventDefault();
    commitTokens(splitEmailTokens(text));
  }

  function removeAt(index) {
    onChange?.(emails.filter((_, i) => i !== index));
  }

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-gray-700">
        {label}
      </label>
      <p className="mt-0.5 text-xs text-gray-500">{helpText}</p>
      <div
        className={`mt-1 flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-2 ${
          inlineError ? "border-red-400" : "border-gray-300"
        } ${disabled ? "bg-gray-50 opacity-70" : "bg-white"}`}
      >
        {(legacyInvalid || []).map((email) => (
          <span
            key={`invalid-${email}`}
            title="Dominio inválido — corrígelo o elimínalo para guardar"
            className="inline-flex items-center gap-1 rounded-full border border-amber-400 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-900"
          >
            {email}
            {!disabled && onRemoveLegacyInvalid ? (
              <button
                type="button"
                onClick={() => onRemoveLegacyInvalid(email)}
                className="rounded-full p-0.5 text-amber-800 hover:bg-amber-100"
                aria-label={`Quitar ${email}`}
              >
                <X size={12} />
              </button>
            ) : null}
          </span>
        ))}
        {emails.map((email, index) => (
          <span
            key={email}
            className="inline-flex items-center gap-1 rounded-full bg-pink-50 px-2 py-0.5 text-xs font-medium text-pink-900"
          >
            {email}
            {!disabled ? (
              <button
                type="button"
                onClick={() => removeAt(index)}
                className="rounded-full p-0.5 text-pink-700 hover:bg-pink-100"
                aria-label={`Quitar ${email}`}
              >
                <X size={12} />
              </button>
            ) : null}
          </span>
        ))}
        <input
          id={id}
          type="text"
          inputMode="email"
          autoComplete="email"
          disabled={disabled}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (inlineError) {
              setInlineError("");
            }
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePaste}
          onBlur={() => {
            if (draft.trim()) {
              tryAddDraft();
            }
          }}
          placeholder="nombre.apellido@laliga.org.co"
          className="min-w-[12rem] flex-1 border-0 bg-transparent py-1 text-sm outline-none"
        />
        <button
          type="button"
          disabled={disabled || !draft.trim()}
          onClick={tryAddDraft}
          className="shrink-0 rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
        >
          Agregar
        </button>
      </div>
      {inlineError ? (
        <p className="mt-1 text-xs text-red-600">{inlineError}</p>
      ) : null}
    </div>
  );
});

export default EmailsTagInput;