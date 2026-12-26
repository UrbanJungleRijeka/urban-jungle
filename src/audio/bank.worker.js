// Synthesises the sound bank away from the game loop: a single buffer can take 50 ms, which would be a dropped frame.
import { render } from './synth.js';
import './arcade.js';
import './places.js';
onmessage = e => { for (const n of e.data) try { const { sr, data } = render(n); postMessage({ n, sr, data }, [data.buffer]); } catch { /* the page makes this one itself */ } postMessage({ done: true }); };
