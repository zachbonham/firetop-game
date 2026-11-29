import { useId, useState, type ReactNode } from "react";
import { Modal } from "./Modal.js";
import { usePrefs, type Prefs } from "./prefs.js";
import { play } from "./audio.js";
import { setSound } from "./useSound.js";

/** The per-seat settings the server keeps (sent as today, not stored per device). */
export interface GameplaySettings { fleeBelow: number; autoLuck: boolean }

const FLEE_MAX = 20;

/** The ⚙ button and the Settings dialog it opens (docs/ui-system.md 5.4). */
export function SettingsButton({ gameplay }: {
  gameplay?: { settings: GameplaySettings; onChange: (s: Partial<GameplaySettings>) => void };
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="settings-toggle" aria-label="Settings" title="Settings" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span aria-hidden="true">⚙</span>
      </button>
      {open && <SettingsDialog gameplay={gameplay} onClose={() => setOpen(false)} />}
    </>
  );
}

function SettingsDialog({ gameplay, onClose }: {
  gameplay?: { settings: GameplaySettings; onChange: (s: Partial<GameplaySettings>) => void };
  onClose: () => void;
}) {
  const [prefs, setPrefs] = usePrefs();
  const titleId = useId();
  return (
    <Modal className="card-overlay settings-overlay" onClose={onClose} labelledBy={titleId}>
      <article className="help settings">
        <h2 id={titleId}>Settings</h2>

        {gameplay && (
          <Section title="Gameplay">
            <Switch
              label="Use Luck automatically in fights"
              hint="Spends Luck to reroll a combat round you're losing."
              checked={gameplay.settings.autoLuck}
              onChange={(v) => gameplay.onChange({ autoLuck: v })}
            />
            <Stepper
              label="Flee when Stamina is below"
              hint="Flees a fight automatically once your Stamina drops below this. 0 means never."
              value={gameplay.settings.fleeBelow}
              min={0}
              max={FLEE_MAX}
              format={(v) => (v === 0 ? "never" : String(v))}
              onChange={(v) => gameplay.onChange({ fleeBelow: v })}
            />
          </Section>
        )}

        <Section title="Display">
          <Radios<Prefs["textSize"]>
            label="Text size"
            value={prefs.textSize}
            options={[[100, "100%"], [125, "125%"], [150, "150%"]]}
            onChange={(v) => setPrefs({ textSize: v })}
          />
          <Switch
            label="High-contrast board"
            hint="Flat colours and thick outlines on the board, no stone textures."
            checked={prefs.highContrast}
            onChange={(v) => setPrefs({ highContrast: v })}
          />
          <Radios<Prefs["reduceMotion"]>
            label="Reduce motion"
            hint="System follows your device setting."
            value={prefs.reduceMotion}
            options={[["system", "System"], ["on", "On"], ["off", "Off"]]}
            onChange={(v) => setPrefs({ reduceMotion: v })}
          />
        </Section>

        <Section title="Sound">
          <Switch
            label="Sound"
            hint="Music and sound effects. Everything a sound tells you is also shown on screen."
            checked={prefs.sound}
            onChange={(v) => setSound(v, prefs, setPrefs)}
          />
          <Slider label="Music volume" value={prefs.musicVolume} disabled={!prefs.sound} onChange={(v) => setPrefs({ musicVolume: v })} />
          <Slider label="Effects volume" value={prefs.effectsVolume} disabled={!prefs.sound} onChange={(v) => setPrefs({ effectsVolume: v })} />
          <button type="button" className="settings-test" disabled={!prefs.sound} onClick={() => play("yourTurn")}>
            Play a test sound
          </button>
        </Section>

        <Section title="Keyboard and lists">
          <Switch
            label="Keyboard shortcuts on the board (M, +, −, 0)"
            hint="On phones: M centres on your token, + and − zoom, 0 resets the zoom."
            checked={prefs.shortcuts}
            onChange={(v) => setPrefs({ shortcuts: v })}
          />
          <Switch
            label="Show the “Where to?” list"
            hint="Lists the squares you can move to under your actions. The board itself also works with the keyboard."
            checked={prefs.whereTo}
            onChange={(v) => setPrefs({ whereTo: v })}
          />
        </Section>

        <button type="button" className="primary settings-done" data-autofocus onClick={onClose}>Done</button>
      </article>
    </Modal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section className="settings-section" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      {children}
    </section>
  );
}

function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  const id = useId();
  return (
    <div className="settings-row">
      <div className="settings-text">
        <span id={`${id}-l`} className="settings-label">{label}</span>
        {hint && <small id={`${id}-h`} className="settings-hint">{hint}</small>}
      </div>
      <button
        type="button"
        role="switch"
        className="settings-switch"
        aria-checked={checked}
        aria-labelledby={`${id}-l`}
        aria-describedby={hint ? `${id}-h` : undefined}
        onClick={() => onChange(!checked)}
      >
        <span className="settings-switch-track" aria-hidden="true"><span className="settings-switch-thumb" /></span>
        <span className="settings-switch-state" aria-hidden="true">{checked ? "On" : "Off"}</span>
      </button>
    </div>
  );
}

function Slider({ label, value, disabled, onChange }: { label: string; value: number; disabled: boolean; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className={`settings-row${disabled ? " is-disabled" : ""}`}>
      <label htmlFor={id} className="settings-label">{label}</label>
      <div className="settings-slider">
        <input
          id={id}
          type="range"
          min={0}
          max={100}
          step={5}
          value={value}
          disabled={disabled}
          aria-valuetext={`${value}%`}
          onChange={(e) => onChange(Number(e.target.value))}
        />
        <output htmlFor={id} aria-hidden="true">{value}%</output>
      </div>
    </div>
  );
}

function Stepper({ label, hint, value, min, max, format, onChange }: {
  label: string; hint?: string; value: number; min: number; max: number;
  format: (v: number) => string; onChange: (v: number) => void;
}) {
  const id = useId();
  // aria-disabled rather than disabled at the ends, so focus stays on the button.
  const set = (v: number) => { const c = Math.min(max, Math.max(min, v)); if (c !== value) onChange(c); };
  return (
    <div className="settings-row" role="group" aria-labelledby={`${id}-l`} aria-describedby={hint ? `${id}-h` : undefined}>
      <div className="settings-text">
        <span id={`${id}-l`} className="settings-label">{label}</span>
        {hint && <small id={`${id}-h`} className="settings-hint">{hint}</small>}
      </div>
      <div className="settings-stepper">
        <button type="button" aria-label={`Decrease: ${label}`} aria-disabled={value <= min} onClick={() => set(value - 1)}>−</button>
        <output className="settings-value" aria-live="polite" aria-labelledby={`${id}-l`}>{format(value)}</output>
        <button type="button" aria-label={`Increase: ${label}`} aria-disabled={value >= max} onClick={() => set(value + 1)}>+</button>
      </div>
    </div>
  );
}

function Radios<T extends string | number>({ label, hint, value, options, onChange }: {
  label: string; hint?: string; value: T; options: [T, string][]; onChange: (v: T) => void;
}) {
  const name = useId();
  return (
    <fieldset className="settings-row settings-radios" aria-describedby={hint ? `${name}-h` : undefined}>
      <legend className="settings-label">{label}</legend>
      {hint && <small id={`${name}-h`} className="settings-hint">{hint}</small>}
      <div className="settings-options">
        {options.map(([v, text]) => (
          <label key={String(v)} className="settings-option">
            <input type="radio" name={name} checked={v === value} onChange={() => onChange(v)} />
            <span>{text}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
