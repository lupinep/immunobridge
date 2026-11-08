'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { recordingFile } from '../lib/audio';

/**
 * Microphone recording with a timer.
 *   const rec = useRecorder();
 *   await rec.start();               // throws if the microphone is unavailable
 *   const file = await rec.stop();   // { blob, name } or null when empty
 *   rec.cancel();                    // discard
 */
export function useRecorder({ maxSeconds = 60, basename = 'recording' } = {}) {
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const session = useRef(null);

  const finish = useCallback(async (discard) => {
    const current = session.current;
    if (!current) return null;
    session.current = null;
    clearInterval(current.timer);
    current.discard = discard;
    if (current.recorder.state !== 'inactive') current.recorder.stop();
    setRecording(false);
    return current.done;
  }, []);

  const start = useCallback(async () => {
    if (session.current) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      throw new Error('This browser cannot record audio.');
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      throw new Error('Microphone access was blocked. Allow it in your browser settings.');
    }
    const recorder = new MediaRecorder(stream);
    const chunks = [];
    const current = { recorder, discard: false, timer: null };
    recorder.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    current.done = new Promise((resolve) => {
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        resolve(current.discard || !chunks.length ? null : recordingFile(recorder, chunks, basename));
      };
    });
    current.timer = setInterval(() => setSeconds((s) => s + 1), 1000);
    session.current = current;
    recorder.start();
    setSeconds(0);
    setRecording(true);
  }, [basename]);

  const stop = useCallback(() => finish(false), [finish]);
  const cancel = useCallback(() => finish(true), [finish]);

  useEffect(() => () => { finish(true); }, [finish]);

  return { recording, seconds, start, stop, cancel, limitReached: recording && seconds >= maxSeconds };
}
