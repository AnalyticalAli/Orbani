# AI Orb

A real-time liquid-glass assistant orb: Three.js + custom GLSL, transparent background, no video or images.

## Run
    npm install
    npm run dev            # live demo
    npm run build          # production build in dist/
    npm run build:single   # one self-contained file: standalone/ai-orb-demo.html

## Use
```js
import { createAIOrb } from './src/AIOrb.js';
const orb = createAIOrb(document.querySelector('#orb'), { size: 110 }); // omit size to fill the container
orb.set({ speed: 1.4, glow: 0.6 });   // live changes
orb.pause(); orb.play();
orb.destroy();                         // stops the loop and frees WebGL resources
```
The container needs a width and height (or pass `size`). As a custom element: call `defineAIOrbElement()`, then `<ai-orb size="110"></ai-orb>`.

In React, no wrapper library is needed:
```jsx
useEffect(() => { const o = createAIOrb(ref.current, { size: 110 }); return () => o.destroy(); }, []);
return <div ref={ref} />;
```

## Parameters (defaults in `DEFAULTS`, `src/AIOrb.js`)
"Auto" values change below 180 px.

| Option | Uniform | Default (large / small) | Controls |
|---|---|---|---|
| deform | uDeform | 0.15 / x0.66 | Size of the large lumps |
| fold | uFold | 0.036 / x0.35 | Depth of the soft creases |
| noiseScale | uNoiseScale | 0.76 / x0.92 | Higher gives more, smaller lumps |
| twist | uTwist | 1.05 | How much creases curl |
| breath | uBreath | 0.022 / x1.35 | Pulse amount |
| loopSeconds | uPhase | 10 | Length of the seamless loop |
| speed | - | 1 | Playback rate |
| turns | - | 1 | Whole rotations per loop |
| gradient | uC0-uC3, uStops | your 4 stops | Colours and positions |
| colorDepth | uColorDepth | 1 / x1.1 | Strength of blue and indigo |
| colorCycles | uColorCycles | auto 1 / 4 | Colour swirls per loop |
| detail | uDetail | auto 0.62 / 0.3 | How much creases shape the colour |
| swirl | uSwirl | auto 0.14 / 0.95 | Curling colour ribbon |
| gloss | uGloss | 1 / x0.7 | Specular highlights |
| fresnel | uFresnel | 1 / x0.8 | Edge light |
| softness | uSoftness | auto 0.13 / 0.46 | Edge feathering |
| glow | uGlow | 0.42 | Outer halo |
| maxPixelRatio | - | 2 | Resolution cap |

Halo radius is `uRadius` in `AIOrb.js`. Highlight positions (`l1`, `l2`) and the underside band are in the fragment shader in `src/shaders.js`.

## Notes
- Rendering pauses when the orb is off screen or the tab is hidden; reduced-motion preference slows it to a quarter speed.
- Each orb owns one WebGL context. Browsers cap these (about 16), so don't put a live orb on every chat message.
- Translucency is simulated in the shader; the orb does not refract the page behind it.
- 3D simplex noise: Ashima Arts / Stefan Gustavson (MIT).
