import { useCallback, useEffect, useRef, useState } from 'react';
import { useSharedValue } from 'react-native-reanimated';

export function usePlayhead(duration: number, reduced: boolean, allowLoop = true) {
  const elapsed = useSharedValue(0);
  const at = useRef(0);
  const slider = useRef<HTMLInputElement>(null);
  const readout = useRef<HTMLOutputElement>(null);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [loop, setLoop] = useState(false);
  const repeating = loop && allowLoop;
  const readTime = useCallback(() => at.current, []);
  const bindSlider = useCallback((element: HTMLInputElement | null) => {
    slider.current = element;
    if (element) element.value = String(Math.round(at.current));
  }, []);
  const bindReadout = useCallback((element: HTMLOutputElement | null) => {
    readout.current = element;
    if (element) element.value = `${(at.current / 1000).toFixed(3)} s`;
  }, []);

  const sample = useCallback((ms: number) => {
    at.current = ms;
    elapsed.set(ms);
    if (slider.current) slider.current.value = String(Math.round(ms));
    if (readout.current) readout.current.value = `${(ms / 1000).toFixed(3)} s`;
  }, [elapsed]);

  useEffect(() => {
    if (!playing || reduced || !duration) return;
    let request = 0;
    let last: number | undefined;
    const resetTimestamp = () => { last = undefined; };
    const tick = (now: number) => {
      if (!document.hidden && last !== undefined) {
        const next = at.current + (now - last) * speed;
        if (next >= duration && !repeating) {
          sample(duration);
          setPlaying(false);
          return;
        }
        sample(next % duration);
      }
      last = now;
      request = requestAnimationFrame(tick);
    };
    document.addEventListener('visibilitychange', resetTimestamp);
    request = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(request);
      document.removeEventListener('visibilitychange', resetTimestamp);
    };
  }, [duration, repeating, playing, reduced, sample, speed]);

  function seek(ms: number) {
    setPlaying(false);
    sample(Math.max(0, Math.min(ms, duration)));
  }
  function start(ms = 0) {
    sample(ms);
    setPlaying(!reduced);
  }
  function toggle() {
    if (!playing && at.current >= duration) sample(0);
    setPlaying(!playing && !reduced);
  }

  return { elapsed, readTime, bindSlider, bindReadout, playing: playing && !reduced, speed, setSpeed, loop: repeating, setLoop,
    seek, start, toggle, step: (direction: number) => seek(at.current + direction * 1000 / 60) };
}
