"use client";

import { useState, type ClipboardEvent } from "react";
import {
  dmsHemispheres,
  dmsMaxDegrees,
  formatDms,
  parseDms,
  sanitizeDmsInteger,
  sanitizeDmsSeconds,
  type DmsParts,
  type NocasCoordinateKind,
} from "@/app/utils/nocasCoordinates";

type Props = {
  token: string;
  label: string;
  kind: NocasCoordinateKind;
  value: string;
  readOnly?: boolean;
  onChange: (value: string) => void;
};

const partClass =
  "min-w-0 border-0 bg-transparent px-px py-1.5 text-right text-[12px] leading-snug text-slate-900 outline-none placeholder:text-slate-400";

export default function NocasCoordinateInput({
  token,
  label,
  kind,
  value,
  readOnly,
  onChange,
}: Props) {
  // Local parts keep unfinished segments blank while the stored value is complete.
  const [draft, setDraft] = useState<{ parts: DmsParts; emitted: string } | null>(null);
  const parts = draft && draft.emitted === value ? draft.parts : parseDms(value, kind);

  const update = (patch: Partial<DmsParts>) => {
    if (readOnly) return;
    const next = { ...parts, ...patch };
    const emitted = formatDms(next);
    setDraft({ parts: next, emitted });
    if (emitted !== value) onChange(emitted);
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
    if (numbers.length < 3) return;
    event.preventDefault();
    const parsed = parseDms(text, kind);
    update({
      hemisphere: parsed.hemisphere || parts.hemisphere,
      degrees: sanitizeDmsInteger(parsed.degrees, dmsMaxDegrees(kind)),
      minutes: sanitizeDmsInteger(parsed.minutes, 59),
      seconds: sanitizeDmsSeconds(parsed.seconds),
    });
  };

  return (
    <div
      role="group"
      aria-label={label}
      className="flex w-full min-w-0 items-center rounded border border-slate-200 bg-white px-0.5 text-[12px] text-slate-700 transition-colors hover:border-slate-300 focus-within:border-brand-blue focus-within:ring-2 focus-within:ring-brand-blue/20"
    >
      <select
        value={parts.hemisphere}
        disabled={readOnly}
        onChange={(e) => update({ hemisphere: e.target.value })}
        aria-label={`${label} hemisphere`}
        title="Select direction"
        className={`shrink-0 cursor-pointer appearance-none border-0 bg-transparent text-center text-[12px] outline-none ${
          parts.hemisphere ? "w-4 font-semibold text-brand-navy" : "w-6 text-slate-400"
        }`}
      >
        <option value="">{dmsHemispheres(kind).join("/")}</option>
        {dmsHemispheres(kind).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      <input
        type="text"
        inputMode="numeric"
        data-letter-field-token={token}
        value={parts.degrees}
        readOnly={readOnly}
        onChange={(e) => update({ degrees: sanitizeDmsInteger(e.target.value, dmsMaxDegrees(kind)) })}
        onPaste={handlePaste}
        placeholder="DD"
        aria-label={`${label} degrees`}
        className={`${partClass} ${kind === "lat" ? "w-5" : "w-6"} shrink-0`}
      />
      <span aria-hidden="true">°</span>
      <input
        type="text"
        inputMode="numeric"
        value={parts.minutes}
        readOnly={readOnly}
        onChange={(e) => update({ minutes: sanitizeDmsInteger(e.target.value, 59) })}
        onPaste={handlePaste}
        placeholder="MM"
        aria-label={`${label} minutes`}
        className={`${partClass} w-5 shrink-0`}
      />
      <span aria-hidden="true">&apos;</span>
      <input
        type="text"
        inputMode="decimal"
        value={parts.seconds}
        readOnly={readOnly}
        onChange={(e) => update({ seconds: sanitizeDmsSeconds(e.target.value) })}
        onPaste={handlePaste}
        placeholder="SS.s"
        aria-label={`${label} seconds`}
        style={{ width: `${Math.max(4, parts.seconds.length) + 0.5}ch` }}
        className={`${partClass} ml-1 !text-left`}
      />
      <span aria-hidden="true">&quot;</span>
    </div>
  );
}
