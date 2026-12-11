"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { getMotion } from "@/lib/motion";
import { holdShipArrival, subscribeShipPick, type ShipClass } from "@/lib/ship";
import { playSample, prepareSample, type Sample } from "@/lib/sound";
import styles from "./ShipCutscene.module.css";

/*
  The ship-switch cutscene (D-217): picking a ship that has one plays a short film over the whole
  page (rendered in Blender by Mesh Mill: `celestial-reveal`, the ship waking in the dark and
  jumping to warp). The ship's arrival in the scene is held meanwhile, so when the film fades out
  the live ship warps in to its place. A click, a key or the Skip button ends it at once; with
  reduced motion it never plays. If the film fails to load, the ship simply warps in. Its sound
  track is one of the site's effects (`reveal` in `lib/sound.ts`), so the Sound button rules it and
  the music dips under it; it starts when the film does and fades if the film is skipped.
*/

const CUTSCENES: Partial<
  Record<ShipClass, { film: string; model: string; sound: Sample }>
> = {
  celestial: {
    film: "/video/celestial-reveal.webm",
    model: "/models/celestial.glb",
    sound: "reveal",
  },
};

/** How long the film takes to fade out (ms); matches the CSS. */
const FADE_MS = 450;
/** The film ends on its own by now (ms) even if it stalls or never starts (it runs 7 s). */
const LONGEST_MS = 10_000;

export function ShipCutscene() {
  const [film, setFilm] = useState<string | null>(null);
  const [sound, setSound] = useState<Sample | null>(null);
  const hush = useRef<(() => void) | null>(null);
  const [leaving, setLeaving] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deadline = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () =>
      subscribeShipPick((ship) => {
        if (timer.current) clearTimeout(timer.current);
        if (deadline.current) clearTimeout(deadline.current);
        const cut = CUTSCENES[ship];
        setLeaving(false);
        if (!cut || getMotion() !== "on") {
          holdShipArrival(false);
          setFilm(null);
          return;
        }
        // the scene rests during the film, so fetch the ship's model now: it is cached when the ship warps in
        fetch(cut.model).catch(() => {});
        // the pick is a gesture: wake the audio and fetch the track, so it is ready when the film starts
        prepareSample(cut.sound);
        hush.current?.();
        hush.current = null;
        holdShipArrival(true);
        setSound(cut.sound);
        setFilm(cut.film);
      }),
    [],
  );

  // on leaving the start page mid-film, let the ship go
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      if (deadline.current) clearTimeout(deadline.current);
      hush.current?.();
      holdShipArrival(false);
    },
    [],
  );

  const end = () => {
    if (!film || leaving) return;
    if (deadline.current) clearTimeout(deadline.current);
    hush.current?.(); // a skipped film's sound fades with it (at its natural end the track is over)
    hush.current = null;
    holdShipArrival(false); // the live ship warps in under the fading film
    setLeaving(true);
    timer.current = setTimeout(() => {
      setFilm(null);
      setLeaving(false);
    }, FADE_MS);
  };

  const endRef = useRef(end);
  useEffect(() => {
    endRef.current = end;
  });

  // a stalled or blocked film still ends
  useEffect(() => {
    if (!film) return;
    deadline.current = setTimeout(() => endRef.current(), LONGEST_MS);
    return () => {
      if (deadline.current) clearTimeout(deadline.current);
    };
  }, [film]);

  useEffect(() => {
    if (!film) return;
    const skip = (event: KeyboardEvent) => {
      // a held key (the Enter that picked the ship) or a lone modifier does not skip
      if (
        event.repeat ||
        ["Tab", "Shift", "Control", "Alt", "Meta"].includes(event.key)
      )
        return;
      end();
    };
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  });

  if (!film) return null;
  return createPortal(
    <div
      className={styles.cutscene}
      data-leaving={leaving ? "" : undefined}
      onClick={end}
      role="presentation"
    >
      <video
        className={styles.film}
        src={film}
        autoPlay
        muted
        playsInline
        onPlaying={() => {
          // once per film (a stall and resume fires this again)
          if (sound && !hush.current && !leaving)
            hush.current = playSample(sound);
        }}
        onEnded={end}
        onError={end}
        aria-label="The Celestial wakes and jumps to warp"
      />
      <button
        type="button"
        className={styles.skip}
        onClick={(event) => {
          event.stopPropagation();
          end();
        }}
      >
        Skip
      </button>
    </div>,
    document.body,
  );
}
