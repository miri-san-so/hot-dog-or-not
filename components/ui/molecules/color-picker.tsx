"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { TextField } from "@/components/ui/atoms/text-field";
import { normalizeHex } from "@/lib/brand-color";
import { clamp, hexToHsv, hsvToHex, parseHexInput, type Hsv } from "@/lib/color";
import {
  COLOR_PICKER_GAP,
  COLOR_PICKER_HUE_MAX,
  COLOR_PICKER_KEY_STEP,
  COLOR_PICKER_KEY_STEP_LARGE,
  COLOR_PICKER_VIEWPORT_MARGIN,
} from "@/lib/constants";
import { useT } from "@/lib/i18n";

/** Props for {@link ColorPicker}. */
export interface ColorPickerProps {
  /** The colour as six digit hex, such as "#3805f0". */
  value: string;
  /** Called with the new colour as lowercase six digit hex, on every change while dragging. */
  onChange: (value: string) => void;
  /** Id of the trigger button, so a `<label htmlFor>` names and focuses it. */
  id?: string;
  /** Ids of the hint and error elements. */
  "aria-describedby"?: string;
  /** Colours to offer as one-press swatches, as six digit hex. Six to eight fit the popover. */
  presets?: readonly string[];
  /** Accessible name of the popover. */
  label: string;
}

/** The picker's working colour, and the `value` it was last in step with. */
interface PickerModel {
  source: string;
  hsv: Hsv;
}

/** Colour used when `value` is not a valid hex: black. */
const FALLBACK_HSV: Hsv = { hue: 0, saturation: 0, brightness: 0 };

/**
 * Colour picker molecule: a button showing the colour and its hex, and a native popover with a
 * saturation and brightness area, a hue slider, a hex field and preset swatches. Every change
 * calls `onChange` straight away, so the page can preview the colour while it is dragged.
 *
 * The area is two visually hidden range inputs (saturation and brightness) behind a pointer
 * surface: screen readers announce each value and the native arrow keys work, with Shift for
 * larger steps. Hue, saturation and brightness are kept as typed in state, so the hue holds when
 * the colour passes through grey or black.
 *
 * @example
 * <ColorPicker id={accentId} value={accent} presets={BRAND_ACCENT_PRESETS} label="Choose colour" onChange={setAccent} />
 *
 * @param props - Colour picker props.
 * @returns The trigger and its popover.
 */
export function ColorPicker({
  value,
  onChange,
  id,
  "aria-describedby": describedBy,
  presets,
  label,
}: ColorPickerProps) {
  const translate = useT();
  const popoverId = useId();
  const hexId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const saturationRef = useRef<HTMLInputElement>(null);
  const wasOpenOnPress = useRef(false);
  const [isOpen, setIsOpen] = useState(false);
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const currentHex = normalizeHex(value) ?? "#000000";
  const [model, setModel] = useState<PickerModel>(() => ({
    source: currentHex,
    hsv: hexToHsv(currentHex) ?? FALLBACK_HSV,
  }));

  // `value` changed from outside (a preset elsewhere, a reset): take the new colour. A change this
  // picker made is already in the model, so the hue the person chose is kept.
  if (model.source !== currentHex) {
    setModel({ source: currentHex, hsv: hexToHsv(currentHex) ?? model.hsv });
  }

  const { hsv } = model;

  useEffect(() => {
    const popover = popoverRef.current;
    if (!popover) {
      return undefined;
    }

    /**
     * Keep the open state in step with the popover, however it was closed (Escape, click outside).
     *
     * @param event - The popover's toggle event.
     */
    function handleToggle(event: Event): void {
      try {
        const open = (event as ToggleEvent).newState === "open";
        setIsOpen(open);
        if (!open) {
          setHexDraft(null);
        }
      } catch {
        // The open state stays as it was.
      }
    }

    popover.addEventListener("toggle", handleToggle);
    return () => popover.removeEventListener("toggle", handleToggle);
  }, []);

  useEffect(() => {
    if (!isOpen) {
      return undefined;
    }

    /**
     * Keep the popover under the trigger while the page scrolls or resizes.
     */
    function handleViewportChange(): void {
      try {
        positionPopover();
      } catch {
        // The popover keeps its last position.
      }
    }

    window.addEventListener("scroll", handleViewportChange, true);
    window.addEventListener("resize", handleViewportChange);
    return () => {
      window.removeEventListener("scroll", handleViewportChange, true);
      window.removeEventListener("resize", handleViewportChange);
    };
  }, [isOpen]);

  /**
   * Place the open popover under the trigger with right edges aligned. It flips to left-aligned
   * when it would leave the viewport on the left, and above the trigger when it does not fit below.
   * Sizes come from the layout size, which the entrance scale does not change.
   */
  function positionPopover(): void {
    try {
      const trigger = triggerRef.current;
      const popover = popoverRef.current;
      if (!trigger || !popover) {
        return;
      }
      const anchor = trigger.getBoundingClientRect();
      const width = popover.offsetWidth;
      const height = popover.offsetHeight;
      const margin = COLOR_PICKER_VIEWPORT_MARGIN;
      const fitsLeft = anchor.right - width >= margin;
      const fitsBelow = anchor.bottom + COLOR_PICKER_GAP + height <= window.innerHeight - margin;
      const fitsAbove = anchor.top - COLOR_PICKER_GAP - height >= margin;
      const isAbove = !fitsBelow && fitsAbove;
      const rawLeft = fitsLeft ? anchor.right - width : anchor.left;
      const maxLeft = window.innerWidth - margin - width;
      const left = Math.max(margin, Math.min(rawLeft, maxLeft));
      const top = isAbove ? anchor.top - COLOR_PICKER_GAP - height : anchor.bottom + COLOR_PICKER_GAP;
      popover.style.left = `${left}px`;
      popover.style.top = `${Math.max(margin, top)}px`;
      popover.dataset.side = isAbove ? "top" : "bottom";
      popover.dataset.align = fitsLeft ? "end" : "start";
    } catch {
      // The popover keeps its last position.
    }
  }

  /**
   * Remember whether the popover was open before this press: a click outside closes it first,
   * so the click that follows on the trigger must not reopen it.
   */
  function handleTriggerPointerDown(): void {
    try {
      wasOpenOnPress.current = Boolean(popoverRef.current?.matches(":popover-open"));
    } catch {
      wasOpenOnPress.current = false;
    }
  }

  /**
   * Open the popover and move focus into it, or close it when the press that just happened
   * closed it already.
   */
  function handleTriggerClick(): void {
    try {
      const popover = popoverRef.current;
      const shouldSkip = wasOpenOnPress.current;
      wasOpenOnPress.current = false;
      if (!popover || shouldSkip) {
        return;
      }
      if (popover.matches(":popover-open")) {
        popover.hidePopover();
        return;
      }
      popover.showPopover();
      positionPopover();
      saturationRef.current?.focus({ preventScroll: true });
    } catch {
      // The popover stays closed.
    }
  }

  /**
   * Use a new colour and tell the page. The page is only told when the hex changes.
   *
   * @param next - The new colour.
   */
  function applyHsv(next: Hsv): void {
    try {
      const nextHex = hsvToHex(next);
      const hasChanged = nextHex !== model.source;
      setModel({ source: nextHex, hsv: next });
      if (hasChanged) {
        onChange?.(nextHex);
      }
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Use a colour given as hex, such as a preset or a typed value.
   *
   * @param hex - A six digit hex colour.
   */
  function applyHex(hex: string): void {
    try {
      const next = hexToHsv(hex);
      if (!next) {
        return;
      }
      // Keep the hue the person had when the new colour is a grey, which has none of its own.
      const hasHue = next.saturation > 0 && next.brightness > 0;
      applyHsv(hasHue ? next : { ...next, hue: hsv.hue });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Set saturation and brightness from a pointer position inside the area.
   *
   * @param event - The pointer event on the area.
   */
  function updateFromPointer(event: PointerEvent<HTMLDivElement>): void {
    try {
      const bounds = event.currentTarget.getBoundingClientRect();
      if (bounds.width === 0 || bounds.height === 0) {
        return;
      }
      const across = clamp((event.clientX - bounds.left) / bounds.width, 0, 1);
      const down = clamp((event.clientY - bounds.top) / bounds.height, 0, 1);
      applyHsv({ hue: hsv.hue, saturation: across * 100, brightness: (1 - down) * 100 });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Start a drag: capture the pointer so it keeps working outside the area, and jump to the press.
   *
   * @param event - The pointer event on the area.
   */
  function handleAreaPointerDown(event: PointerEvent<HTMLDivElement>): void {
    try {
      if (!event.isPrimary || event.button !== 0) {
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      saturationRef.current?.focus({ preventScroll: true });
      updateFromPointer(event);
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Follow the pointer while it is captured.
   *
   * @param event - The pointer event on the area.
   */
  function handleAreaPointerMove(event: PointerEvent<HTMLDivElement>): void {
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        updateFromPointer(event);
      }
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * End a drag.
   *
   * @param event - The pointer event on the area.
   */
  function handleAreaPointerEnd(event: PointerEvent<HTMLDivElement>): void {
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // The pointer is released with the gesture.
    }
  }

  /**
   * Set saturation from its range input.
   *
   * @param event - Change event from the input.
   */
  function handleSaturationChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      applyHsv({ ...hsv, saturation: clamp(event.target.valueAsNumber, 0, 100) });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Set brightness from its range input.
   *
   * @param event - Change event from the input.
   */
  function handleBrightnessChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      applyHsv({ ...hsv, brightness: clamp(event.target.valueAsNumber, 0, 100) });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Move a range input by the large step when Shift is held. Plain arrows use the native step.
   *
   * @param event - Key event from the input.
   * @param field - Which part of the colour the input sets.
   */
  function handleRangeKeyDown(event: KeyboardEvent<HTMLInputElement>, field: "saturation" | "brightness"): void {
    try {
      if (!event.shiftKey) {
        return;
      }
      const direction =
        event.key === "ArrowUp" || event.key === "ArrowRight"
          ? 1
          : event.key === "ArrowDown" || event.key === "ArrowLeft"
            ? -1
            : 0;
      if (direction === 0) {
        return;
      }
      event.preventDefault();
      const next = clamp(hsv[field] + direction * COLOR_PICKER_KEY_STEP_LARGE, 0, 100);
      applyHsv({ ...hsv, [field]: next });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Set the hue from the hue slider.
   *
   * @param event - Change event from the slider.
   */
  function handleHueChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      applyHsv({ ...hsv, hue: clamp(event.target.valueAsNumber, 0, COLOR_PICKER_HUE_MAX) });
    } catch {
      // The colour stays as it was.
    }
  }

  /**
   * Keep the hex as typed, without changing its case.
   *
   * @param event - Change event from the hex field.
   */
  function handleHexChange(event: ChangeEvent<HTMLInputElement>): void {
    try {
      setHexDraft(event.target.value);
    } catch {
      // The field keeps its previous text.
    }
  }

  /**
   * Use the typed hex when it is valid, and show the current colour again when it is not.
   */
  function commitHex(): void {
    try {
      const parsed = parseHexInput(hexDraft);
      if (parsed) {
        applyHex(parsed);
      }
      setHexDraft(null);
    } catch {
      setHexDraft(null);
    }
  }

  /**
   * Commit the hex on Enter.
   *
   * @param event - Key event from the hex field.
   */
  function handleHexKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    try {
      if (event.key === "Enter") {
        event.preventDefault();
        commitHex();
      }
    } catch {
      // The draft stays as typed.
    }
  }

  const hue = Math.round(hsv.hue);
  const popoverStyle = { "--picker-hue": hsv.hue } as CSSProperties;
  const thumbStyle = {
    left: `${hsv.saturation}%`,
    top: `${100 - hsv.brightness}%`,
    background: currentHex,
  } as CSSProperties;

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        id={id}
        className="color-picker__trigger"
        aria-haspopup="dialog"
        aria-expanded={isOpen}
        aria-controls={popoverId}
        aria-describedby={describedBy}
        onPointerDown={handleTriggerPointerDown}
        onClick={handleTriggerClick}
      >
        <span className="color-picker__swatch" style={{ background: currentHex }} aria-hidden="true" />
        <span className="color-picker__hex">{currentHex.toUpperCase()}</span>
      </button>
      <div
        ref={popoverRef}
        id={popoverId}
        popover="auto"
        role="dialog"
        aria-label={label}
        className="color-picker__popover"
        style={popoverStyle}
        data-side="bottom"
        data-align="end"
      >
        <div
          className="color-picker__area"
          role="group"
          aria-label={translate("colorPicker.area")}
          onPointerDown={handleAreaPointerDown}
          onPointerMove={handleAreaPointerMove}
          onPointerUp={handleAreaPointerEnd}
          onPointerCancel={handleAreaPointerEnd}
        >
          <input
            ref={saturationRef}
            type="range"
            className="color-picker__area-input visually-hidden"
            min={0}
            max={100}
            step={COLOR_PICKER_KEY_STEP}
            value={Math.round(hsv.saturation)}
            aria-label={translate("colorPicker.saturation")}
            onChange={handleSaturationChange}
            onKeyDown={(event) => handleRangeKeyDown(event, "saturation")}
          />
          <input
            type="range"
            className="color-picker__area-input visually-hidden"
            min={0}
            max={100}
            step={COLOR_PICKER_KEY_STEP}
            value={Math.round(hsv.brightness)}
            aria-label={translate("colorPicker.brightness")}
            onChange={handleBrightnessChange}
            onKeyDown={(event) => handleRangeKeyDown(event, "brightness")}
          />
          <span className="color-picker__thumb" style={thumbStyle} aria-hidden="true" />
        </div>
        <input
          type="range"
          className="color-picker__hue"
          min={0}
          max={COLOR_PICKER_HUE_MAX}
          step={1}
          value={hue}
          aria-label={translate("colorPicker.hue")}
          onChange={handleHueChange}
        />
        <div className="color-picker__hex-row">
          <label htmlFor={hexId} className="color-picker__hex-label">
            {translate("colorPicker.hex")}
          </label>
          <TextField
            id={hexId}
            className="color-picker__hex-input"
            value={hexDraft ?? currentHex}
            maxLength={7}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={handleHexChange}
            onBlur={commitHex}
            onKeyDown={handleHexKeyDown}
          />
        </div>
        {presets && presets.length > 0 ? (
          <div className="color-picker__presets" role="group" aria-label={translate("colorPicker.presets")}>
            {presets.map((preset) => {
              const presetHex = normalizeHex(preset);
              if (!presetHex) {
                return null;
              }
              return (
                <button
                  key={presetHex}
                  type="button"
                  className="color-picker__preset"
                  style={{ background: presetHex }}
                  aria-label={presetHex}
                  aria-pressed={presetHex === currentHex}
                  onClick={() => applyHex(presetHex)}
                />
              );
            })}
          </div>
        ) : null}
      </div>
    </>
  );
}
